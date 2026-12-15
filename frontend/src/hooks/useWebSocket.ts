import { useEffect, useRef, useCallback } from 'react';
import { useAuthStore } from '../store/authStore';
import { useChatStore } from '../store/chatStore';
import { useToastStore } from '../store/toastStore';
import { playFriendRequestSound, playFriendAcceptedSound } from '../utils/notificationSound';
import type { Message, Conversation, Reaction } from '../api/types';

export function useWebSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttempts = useRef(0);
  const hasConnectedRef = useRef(false);
  const pendingSendsRef = useRef(new Map<string, Record<string, unknown>>());
  const typingExpiryRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const tokens = useAuthStore((s) => s.tokens);
  const addToast = useToastStore((s) => s.addToast);

  const connect = useCallback(() => {
    if (!tokens?.access) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/chat/?token=${tokens.access}`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      const isReconnect = hasConnectedRef.current;
      hasConnectedRef.current = true;
      reconnectAttempts.current = 0;
      // Start heartbeat every 30s
      heartbeatRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ action: 'heartbeat' }));
        }
      }, 30000);

      // Join active conversation if set
      const activeId = useChatStore.getState().activeConversationId;
      if (activeId) {
        ws.send(JSON.stringify({ action: 'join_conversation', data: { conversation_id: activeId } }));
      }

      // A send is retained until the server acknowledges queueing it. Replaying
      // uses client_id, so the backend's idempotency rule prevents duplicates.
      pendingSendsRef.current.forEach((data) => {
        ws.send(JSON.stringify({ action: 'chat.message', data }));
      });

      if (isReconnect) {
        useChatStore.getState().syncAfterReconnect();
      }
    };

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        handleEvent(payload);
      } catch {
        // ignore malformed messages
      }
    };

    ws.onclose = (event) => {
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }
      // Don't reconnect on auth errors
      if (event.code === 4401 || event.code === 4403) return;

      // Exponential backoff reconnect
      const delay = Math.min(1000 * 2 ** reconnectAttempts.current, 30000);
      reconnectTimeoutRef.current = setTimeout(() => {
        reconnectAttempts.current++;
        connect();
      }, delay);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, [tokens?.access]);

  const handleEvent = useCallback(
    (payload: { event: string; data: Record<string, unknown> }) => {
      const { event, data } = payload;
      const store = useChatStore.getState();
      const currentUser = useAuthStore.getState().user;

      switch (event) {
        case 'message.new': {
          const msg = data as unknown as Message;
          store.addMessage(msg.conversation_id, msg, currentUser?.id);

          const clientSentAt = (data as { client_sent_at?: number }).client_sent_at;
          if (!msg.id.startsWith('pending_') && clientSentAt && msg.sender.id === currentUser?.id) {
            console.info(`[chat] send-to-receive latency: ${Math.round(performance.now() - clientSentAt)}ms`);
          }

          // Receipt is persisted server-side, while read is emitted only after
          // ChatWindow confirms the message is visible.
          if (store.activeConversationId === msg.conversation_id && msg.sender.id !== currentUser?.id) {
            wsRef.current?.readyState === WebSocket.OPEN && wsRef.current.send(JSON.stringify({
              action: 'chat.delivered',
              data: { conversation_id: msg.conversation_id, message_ids: [msg.id] },
            }));
          }
          break;
        }
        case 'message.queued': {
          const d = data as { client_id: string };
          pendingSendsRef.current.delete(d.client_id);
          break;
        }
        case 'message.failed': {
          const d = data as { conversation_id: string; client_id: string; message?: string };
          pendingSendsRef.current.delete(d.client_id);
          store.markMessageFailed(d.conversation_id, d.client_id);
          addToast({ type: 'error', title: 'Message not sent', message: d.message || 'Please try again.' });
          break;
        }
        case 'message.reaction': {
          const d = data as {
            conversation_id: string;
            message_id: string;
            reactions: Reaction[];
          };
          if (d.conversation_id && d.message_id && d.reactions) {
            store.updateMessageReaction(d.conversation_id, d.message_id, d.reactions);
          }
          break;
        }
        case 'message.deleted': {
          const d = data as {
            conversation_id: string;
            message_id: string;
          };
          if (d.conversation_id && d.message_id) {
            store.softDeleteMessageInStore(d.conversation_id, d.message_id);
          }
          break;
        }
        case 'conversation.new': {
          const d = data as {
            conversation: Conversation;
          };
          if (d.conversation) {
            store.addOrUpdateConversation(d.conversation);
            // Ensure socket joins this new conversation room
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(
                JSON.stringify({
                  action: 'join_conversation',
                  data: { conversation_id: d.conversation.id },
                })
              );
            }
          }
          break;
        }
        case 'typing.status': {
          const d = data as {
            conversation_id: string;
            user_id: string;
            display_name: string;
            is_typing: boolean;
            activity?: string;
          };
          store.setTypingUser(d.conversation_id, d.user_id, d.display_name, d.is_typing, d.activity);
          const expiryKey = `${d.conversation_id}:${d.user_id}`;
          const existingExpiry = typingExpiryRef.current.get(expiryKey);
          if (existingExpiry) clearTimeout(existingExpiry);
          if (d.is_typing) {
            typingExpiryRef.current.set(expiryKey, setTimeout(() => {
              useChatStore.getState().clearTypingUser(d.conversation_id, d.user_id);
              typingExpiryRef.current.delete(expiryKey);
            }, 3500));
          } else {
            typingExpiryRef.current.delete(expiryKey);
          }
          break;
        }
        case 'message.status_update': {
          const d = data as {
            conversation_id: string;
            message_ids: string[];
            status: string;
          };
          if (d.message_ids) {
            d.message_ids.forEach((mid) => {
              store.updateMessageStatus(d.conversation_id, mid, d.status);
            });
          }
          break;
        }
        case 'friend_request.new': {
          const d = data as {
            friend_request_id: string;
            from_user: {
              id: string;
              display_name: string;
              full_name: string;
              avatar: string | null;
            };
          };
          playFriendRequestSound();
          addToast({
            type: 'friend_request',
            title: 'New friend request',
            message: `${d.from_user.display_name} wants to be your friend!`,
            duration: 8000,
            actionLabel: 'View',
            actionOnClick: () => {
              window.dispatchEvent(new CustomEvent('navigate-to-friends'));
            },
          });
          window.dispatchEvent(new CustomEvent('friend-request-received'));
          break;
        }
        case 'friend_request.accepted': {
          const d = data as {
            from_user: {
              id: string;
              display_name: string;
              full_name: string;
            };
          };
          playFriendAcceptedSound();
          addToast({
            type: 'success',
            title: 'Friend request accepted!',
            message: `${d.from_user.display_name} is now your friend.`,
            duration: 5000,
          });
          break;
        }
        default:
          break;
      }
    },
    [addToast]
  );

  // Connect on mount / token change
  useEffect(() => {
    connect();
    return () => {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      typingExpiryRef.current.forEach((timeout) => clearTimeout(timeout));
      typingExpiryRef.current.clear();
      if (wsRef.current) wsRef.current.close();
    };
  }, [connect]);

  // Join conversation group when active chat changes (WITHOUT leaving others)
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    if (activeConversationId) {
      ws.send(JSON.stringify({ action: 'join_conversation', data: { conversation_id: activeConversationId } }));
    }
  }, [activeConversationId]);

  const sendMessage = useCallback(
    (conversationId: string, content: string, clientId?: string) => {
      const client_id = clientId || crypto.randomUUID();
      const client_sent_at = performance.now();

      // Optimistic UI: add message to store immediately
      const currentUser = useAuthStore.getState().user;
      if (currentUser) {
        const optimisticMsg: Message = {
          id: `temp_${client_id}`,
          conversation_id: conversationId,
          sender: {
            id: currentUser.id,
            email: currentUser.email,
            first_name: currentUser.first_name,
            last_name: currentUser.last_name,
            full_name: currentUser.full_name,
            display_name: currentUser.display_name,
            avatar: currentUser.avatar,
            about: currentUser.about,
            is_online: currentUser.is_online,
            last_seen: currentUser.last_seen,
          },
          message_type: 'TEXT',
          content,
          parent_message: null,
          client_id,
          is_deleted: false,
          attachments: [],
          statuses: [],
          reactions: [],
          delivery_status: 'PENDING',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        useChatStore.getState().addMessage(conversationId, optimisticMsg, currentUser.id);
      }

      const data = { conversation_id: conversationId, content, client_id, client_sent_at };
      pendingSendsRef.current.set(client_id, data);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ action: 'chat.message', data }));
      }
    },
    []
  );

  const sendTyping = useCallback((conversationId: string, isTyping: boolean, activity: string = 'typing') => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          action: 'chat.typing',
          data: { conversation_id: conversationId, is_typing: isTyping, activity },
        })
      );
    }
  }, []);

  const markRead = useCallback((conversationId: string, messageId?: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          action: 'chat.read',
          data: {
            conversation_id: conversationId,
            up_to_message_id: messageId,
          },
        })
      );
    }
  }, []);

  return { sendMessage, sendTyping, markRead };
}

