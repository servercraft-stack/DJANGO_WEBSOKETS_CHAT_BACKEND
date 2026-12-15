import { create } from 'zustand';
import type { Conversation, Message, Reaction } from '../api/types';
import { chatAPI } from '../api/client';

interface ChatState {
  conversations: Conversation[];
  activeConversationId: string | null;
  messages: Record<string, Message[]>; // conversationId -> messages
  isLoadingConversations: boolean;
  isLoadingMessages: boolean;
  hasMoreMessages: Record<string, boolean>;
  cursors: Record<string, string | null>;
  typingUsers: Record<string, { userId: string; displayName: string; activity?: string }[]>;

  fetchConversations: () => Promise<void>;
  selectConversation: (id: string) => Promise<void>;
  fetchMoreMessages: (conversationId: string) => Promise<void>;
  syncAfterReconnect: () => Promise<void>;
  addMessage: (conversationId: string, message: Message, currentUserId?: string) => void;
  updateMessageStatus: (conversationId: string, messageId: string, status: string) => void;
  markMessageFailed: (conversationId: string, clientId: string) => void;
  updateMessageReaction: (conversationId: string, messageId: string, reactions: Reaction[]) => void;
  softDeleteMessageInStore: (conversationId: string, messageId: string) => void;
  addOrUpdateConversation: (conversation: Conversation) => void;
  setTypingUser: (conversationId: string, userId: string, displayName: string, isTyping: boolean, activity?: string) => void;
  clearTypingUser: (conversationId: string, userId: string) => void;
  updateConversationLastMessage: (conversationId: string, message: Message, incrementUnread?: boolean) => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  conversations: [],
  activeConversationId: null,
  messages: {},
  isLoadingConversations: false,
  isLoadingMessages: false,
  hasMoreMessages: {},
  cursors: {},
  typingUsers: {},

  fetchConversations: async () => {
    set({ isLoadingConversations: true });
    try {
      const data = await chatAPI.getConversations();
      set({ conversations: data.results || [], isLoadingConversations: false });
    } catch {
      set({ isLoadingConversations: false });
    }
  },

  selectConversation: async (id: string) => {
    set((state) => {
      // Clear unread count for the selected conversation
      const updatedConversations = state.conversations.map((c) =>
        c.id === id ? { ...c, unread_count: 0 } : c
      );
      return {
        activeConversationId: id,
        conversations: updatedConversations,
        isLoadingMessages: true,
      };
    });

    try {
      const data = await chatAPI.getMessages(id);
      const messages = (data.results || []).reverse(); // API returns newest first, we want oldest first
      set((state) => ({
        messages: { ...state.messages, [id]: messages },
        hasMoreMessages: { ...state.hasMoreMessages, [id]: !!data.next },
        cursors: { ...state.cursors, [id]: data.next ? extractCursor(data.next) : null },
        isLoadingMessages: false,
      }));
      // Mark conversation as read
      if (messages.length > 0) {
        const lastMsg = messages[messages.length - 1];
        chatAPI.markRead(id, lastMsg.id).catch(() => {});
      }
    } catch {
      set({ isLoadingMessages: false });
    }
  },

  fetchMoreMessages: async (conversationId: string) => {
    const { cursors, hasMoreMessages } = get();
    if (!hasMoreMessages[conversationId] || !cursors[conversationId]) return;

    try {
      const data = await chatAPI.getMessages(conversationId, cursors[conversationId]!);
      const olderMessages = (data.results || []).reverse();
      set((state) => ({
        messages: {
          ...state.messages,
          [conversationId]: [...olderMessages, ...(state.messages[conversationId] || [])],
        },
        hasMoreMessages: { ...state.hasMoreMessages, [conversationId]: !!data.next },
        cursors: { ...state.cursors, [conversationId]: data.next ? extractCursor(data.next) : null },
      }));
    } catch {
      // ignore
    }
  },

  syncAfterReconnect: async () => {
    await get().fetchConversations();
    const conversationId = get().activeConversationId;
    if (!conversationId) return;

    try {
      const data = await chatAPI.getMessages(conversationId);
      const received = (data.results || []).reverse();
      set((state) => {
        const current = state.messages[conversationId] || [];
        const merged = [...current];
        for (const message of received) {
          const index = merged.findIndex((item) =>
            item.id === message.id || (message.client_id && item.client_id === message.client_id)
          );
          if (index === -1) merged.push(message);
          else merged[index] = message;
        }
        return { messages: { ...state.messages, [conversationId]: merged } };
      });
    } catch {
      // The socket remains usable; the next reconnect will retry the catch-up.
    }
  },

  addMessage: (conversationId: string, message: Message, currentUserId?: string) => {
    set((state) => {
      const existing = state.messages[conversationId] || [];

      // If incoming server message has client_id, replace optimistic placeholder
      let updatedMessages = existing;
      if (message.client_id) {
        const idx = existing.findIndex((m) => m.client_id === message.client_id);
        if (idx !== -1) {
          // Do not replace the sender's optimistic item with the provisional
          // echo; everyone replaces it when the durable message arrives.
          if (!(message.id.startsWith('pending_') && existing[idx].id.startsWith('temp_'))) {
            updatedMessages = [...existing];
            updatedMessages[idx] = message;
          }
        } else if (!existing.some((m) => m.id === message.id)) {
          updatedMessages = [...existing, message];
        }
      } else if (!existing.some((m) => m.id === message.id)) {
        updatedMessages = [...existing, message];
      }

      // Reorder conversation to the top of the list and update preview / unread count
      const isCurrentActive = state.activeConversationId === conversationId;
      const isFromOther = currentUserId ? message.sender.id !== currentUserId : true;
      const shouldIncrementUnread = !isCurrentActive && isFromOther;

      let convFound = false;
      const otherConversations: Conversation[] = [];
      let targetConv: Conversation | null = null;

      for (const c of state.conversations) {
        if (c.id === conversationId) {
          convFound = true;
          targetConv = {
            ...c,
            last_message: {
              id: message.id,
              sender_id: message.sender.id,
              sender_name: message.sender.display_name,
              content: message.content,
              message_type: message.message_type,
              created_at: message.created_at,
            },
            last_message_at: message.created_at,
            unread_count: shouldIncrementUnread ? (c.unread_count || 0) + 1 : (isCurrentActive ? 0 : c.unread_count),
          };
        } else {
          otherConversations.push(c);
        }
      }

      const newConversations = targetConv
        ? [targetConv, ...otherConversations]
        : otherConversations;

      // If conversation was not found in local list, fetch conversation detail in background
      if (!convFound) {
        chatAPI.getConversationDetail(conversationId).then((detail) => {
          if (detail) {
            get().addOrUpdateConversation({
              ...detail,
              display_title: detail.title || 'Chat',
              display_avatar: detail.avatar || null,
              unread_count: shouldIncrementUnread ? 1 : 0,
              participants: detail.memberships?.map((m: { user: Conversation['participants'][0] }) => m.user) || [],
              last_message: {
                id: message.id,
                sender_id: message.sender.id,
                sender_name: message.sender.display_name,
                content: message.content,
                message_type: message.message_type,
                created_at: message.created_at,
              },
            });
          }
        }).catch(() => {});
      }

      return {
        messages: { ...state.messages, [conversationId]: updatedMessages },
        conversations: newConversations,
      };
    });
  },

  updateMessageStatus: (conversationId: string, messageId: string, status: string) => {
    set((state) => {
      const msgs = state.messages[conversationId];
      if (!msgs) return state;
      return {
        messages: {
          ...state.messages,
          [conversationId]: msgs.map((m) =>
            m.id === messageId ? { ...m, delivery_status: status as Message['delivery_status'] } : m
          ),
        },
      };
    });
  },

  markMessageFailed: (conversationId: string, clientId: string) => {
    set((state) => {
      const messages = state.messages[conversationId];
      if (!messages) return state;
      return {
        messages: {
          ...state.messages,
          [conversationId]: messages.map((message) =>
            message.client_id === clientId ? { ...message, delivery_status: 'FAILED' } : message
          ),
        },
      };
    });
  },

  updateMessageReaction: (conversationId: string, messageId: string, reactions: Reaction[]) => {
    set((state) => {
      const msgs = state.messages[conversationId];
      if (!msgs) return state;
      return {
        messages: {
          ...state.messages,
          [conversationId]: msgs.map((m) =>
            m.id === messageId ? { ...m, reactions } : m
          ),
        },
      };
    });
  },

  softDeleteMessageInStore: (conversationId: string, messageId: string) => {
    set((state) => {
      const msgs = state.messages[conversationId];
      if (!msgs) return state;
      return {
        messages: {
          ...state.messages,
          [conversationId]: msgs.map((m) =>
            m.id === messageId ? { ...m, is_deleted: true, content: 'This message was deleted.' } : m
          ),
        },
      };
    });
  },

  addOrUpdateConversation: (conversation: Conversation) => {
    set((state) => {
      const exists = state.conversations.some((c) => c.id === conversation.id);
      if (exists) {
        return {
          conversations: state.conversations.map((c) =>
            c.id === conversation.id ? { ...c, ...conversation } : c
          ),
        };
      }
      return {
        conversations: [conversation, ...state.conversations],
      };
    });
  },

  setTypingUser: (conversationId: string, userId: string, displayName: string, isTyping: boolean, activity?: string) => {
    set((state) => {
      const current = state.typingUsers[conversationId] || [];
      if (isTyping) {
        const filtered = current.filter((u) => u.userId !== userId);
        return {
          typingUsers: {
            ...state.typingUsers,
            [conversationId]: [...filtered, { userId, displayName, activity: activity || 'typing' }],
          },
        };
      } else {
        return {
          typingUsers: {
            ...state.typingUsers,
            [conversationId]: current.filter((u) => u.userId !== userId),
          },
        };
      }
    });
  },

  clearTypingUser: (conversationId: string, userId: string) => {
    set((state) => {
      const current = state.typingUsers[conversationId] || [];
      return {
        typingUsers: {
          ...state.typingUsers,
          [conversationId]: current.filter((u) => u.userId !== userId),
        },
      };
    });
  },

  updateConversationLastMessage: (conversationId: string, message: Message, incrementUnread = false) => {
    set((state) => {
      let targetConv: Conversation | null = null;
      const otherConvs: Conversation[] = [];

      for (const c of state.conversations) {
        if (c.id === conversationId) {
          targetConv = {
            ...c,
            last_message: {
              id: message.id,
              sender_id: message.sender.id,
              sender_name: message.sender.display_name,
              content: message.content,
              message_type: message.message_type,
              created_at: message.created_at,
            },
            last_message_at: message.created_at,
            unread_count: incrementUnread ? (c.unread_count || 0) + 1 : c.unread_count,
          };
        } else {
          otherConvs.push(c);
        }
      }

      if (!targetConv) return state;

      return {
        conversations: [targetConv, ...otherConvs],
      };
    });
  },
}));

function extractCursor(url: string): string | null {
  try {
    const u = new URL(url, window.location.origin);
    return u.searchParams.get('cursor');
  } catch {
    return null;
  }
}
