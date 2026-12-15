import { useState, useRef, useEffect, useCallback } from 'react';
import { useChatStore } from '../store/chatStore';
import { useAuthStore } from '../store/authStore';
import { chatAPI } from '../api/client';
import type { Message } from '../api/types';
import MessageBubble from './MessageBubble';
import TypingIndicator from './TypingIndicator';
import AudioRecorder from './AudioRecorder';
import EmojiPicker from './EmojiPicker';

interface ChatWindowProps {
  onSendMessage: (conversationId: string, content: string, clientId?: string) => void;
  onTyping: (conversationId: string, isTyping: boolean, activity?: string) => void;
  onMarkRead: (conversationId: string, messageId?: string) => void;
}
const EMPTY_ARRAY: never[] = [];

export default function ChatWindow({ onSendMessage, onTyping, onMarkRead }: ChatWindowProps) {
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingLastSentAtRef = useRef(0);
  const lastReadMessageRef = useRef<string | null>(null);

  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const messages = useChatStore((s) => s.messages[activeConversationId || ''] || EMPTY_ARRAY);
  const conversations = useChatStore((s) => s.conversations);
  const typingUsers = useChatStore((s) => s.typingUsers[activeConversationId || ''] || EMPTY_ARRAY);
  const currentUser = useAuthStore((s) => s.user);
  const fetchMoreMessages = useChatStore((s) => s.fetchMoreMessages);
  const hasMoreMessages = useChatStore((s) => s.hasMoreMessages[activeConversationId || '']);

  const activeConversation = conversations.find((c) => c.id === activeConversationId);
  const otherParticipant = activeConversation?.participants?.find((p) => p.id !== currentUser?.id);

  // Close emoji picker on outside click
  useEffect(() => {
    if (!showEmojiPicker) return;
    const handleClick = (e: MouseEvent) => {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(e.target as Node)) {
        setShowEmojiPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showEmojiPicker]);

  const getAvatarUrl = () => {
    if (activeConversation?.display_avatar) return activeConversation.display_avatar;
    if (otherParticipant?.avatar) {
      return otherParticipant.avatar.startsWith('http')
        ? otherParticipant.avatar
        : `${window.location.origin}${otherParticipant.avatar}`;
    }
    return null;
  };

  const getInitials = () => {
    if (!activeConversation) return '?';
    const name = activeConversation.display_title || '';
    return name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2);
  };

  // Keep the live edge visible for new messages and transient typing state.
  useEffect(() => {
    if (messages.length > 0 || typingUsers.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, typingUsers.length]);

  useEffect(() => {
    const target = messagesEndRef.current;
    const lastIncoming = [...messages].reverse().find((message) => message.sender.id !== currentUser?.id);
    if (!target || !activeConversationId || !lastIncoming) return;

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && document.visibilityState === 'visible' && lastReadMessageRef.current !== lastIncoming.id) {
        lastReadMessageRef.current = lastIncoming.id;
        onMarkRead(activeConversationId, lastIncoming.id);
      }
    }, { threshold: 0.95 });
    observer.observe(target);
    return () => observer.disconnect();
  }, [activeConversationId, currentUser?.id, messages, onMarkRead]);

  // Handle textarea auto-resize
  const handleTextareaInput = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const textarea = e.target;
    textarea.style.height = '';
    textarea.style.height = Math.min(textarea.scrollHeight, 120) + 'px';
    setInputValue(textarea.value);
  }, []);

  // Handle typing indicator
  const handleTyping = useCallback(() => {
    if (!activeConversationId) return;

    const now = performance.now();
    if (!isTyping || now - typingLastSentAtRef.current >= 1400) {
      setIsTyping(true);
      onTyping(activeConversationId, true, 'typing');
      typingLastSentAtRef.current = now;
      console.debug('[chat] typing event sent');
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      onTyping(activeConversationId, false, 'typing');
    }, 1800);
  }, [activeConversationId, isTyping, onTyping]);

  const stopTyping = useCallback(() => {
    if (!activeConversationId || !isTyping) return;
    setIsTyping(false);
    typingLastSentAtRef.current = 0;
    onTyping(activeConversationId, false, 'typing');
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
  }, [activeConversationId, isTyping, onTyping]);

  useEffect(() => {
    const conversationId = activeConversationId;
    return () => {
      if (conversationId) onTyping(conversationId, false, 'typing');
    };
  }, [activeConversationId, onTyping]);

  // Send text message
  const handleSend = useCallback(() => {
    if (!inputValue.trim() || !activeConversationId) return;

    onSendMessage(activeConversationId, inputValue.trim());
    setInputValue('');
    if (textareaRef.current) {
      textareaRef.current.style.height = '';
    }

    // Stop typing indicator
    stopTyping();
  }, [inputValue, activeConversationId, onSendMessage, stopTyping]);

  // Handle voice message send
  const handleSendVoiceMessage = async (audioBlob: Blob, durationSeconds: number) => {
    if (!activeConversationId) return;
    setIsRecordingVoice(false);
    onTyping(activeConversationId, false, 'recording_audio');

    const clientId = crypto.randomUUID();
    const tempUrl = URL.createObjectURL(audioBlob);

    // Optimistic voice note bubble
    if (currentUser) {
      const optimisticMsg: Message = {
        id: `temp_${clientId}`,
        conversation_id: activeConversationId,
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
        message_type: 'AUDIO',
        content: '',
        parent_message: null,
        client_id: clientId,
        is_deleted: false,
        attachments: [
          {
            id: `temp-att-${Date.now()}`,
            file: tempUrl,
            file_type: audioBlob.type || 'audio/webm',
            file_size: audioBlob.size,
            thumbnail: null,
            duration_seconds: durationSeconds,
            created_at: new Date().toISOString(),
          },
        ],
        statuses: [],
        reactions: [],
        delivery_status: 'SENT',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      useChatStore.getState().addMessage(activeConversationId, optimisticMsg, currentUser.id);
    }

    try {
      await chatAPI.sendVoiceMessage(activeConversationId, audioBlob, durationSeconds, clientId);
    } catch (err) {
      console.error('Failed to send voice message:', err);
    }
  };

  // Handle emoji insertion into textarea at cursor position
  const handleInsertEmoji = (emoji: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setInputValue((prev) => prev + emoji);
      return;
    }

    const start = textarea.selectionStart || 0;
    const end = textarea.selectionEnd || 0;
    const newText = inputValue.substring(0, start) + emoji + inputValue.substring(end);
    setInputValue(newText);

    // Reposition cursor
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + emoji.length, start + emoji.length);
    }, 0);
  };

  // Handle file attachment selection (image, video, document)
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeConversationId) return;

    setIsUploadingFile(true);
    const clientId = crypto.randomUUID();

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('client_id', clientId);
      if (file.type.startsWith('image/')) formData.append('message_type', 'IMAGE');
      else if (file.type.startsWith('video/')) formData.append('message_type', 'VIDEO');
      else formData.append('message_type', 'DOCUMENT');

      // Optimistic preview if image
      if (currentUser && file.type.startsWith('image/')) {
        const optimisticMsg: Message = {
          id: `temp_${clientId}`,
          conversation_id: activeConversationId,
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
          message_type: 'IMAGE',
          content: '',
          parent_message: null,
          client_id: clientId,
          is_deleted: false,
          attachments: [
            {
              id: `temp-att-${Date.now()}`,
              file: URL.createObjectURL(file),
              file_type: file.type,
              file_size: file.size,
              thumbnail: null,
              duration_seconds: null,
              created_at: new Date().toISOString(),
            },
          ],
          statuses: [],
          reactions: [],
          delivery_status: 'SENT',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        useChatStore.getState().addMessage(activeConversationId, optimisticMsg, currentUser.id);
      }

      await fetch(`/api/v1/chat/conversations/${activeConversationId}/messages/send/`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${useAuthStore.getState().tokens?.access}`,
        },
        body: formData,
      });
    } catch (err) {
      console.error('File upload failed:', err);
    } finally {
      setIsUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Handle keyboard shortcuts
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  // Group messages by consecutive sender
  const groupedMessages = messages.reduce<{ message: Message; isConsecutive: boolean; showAvatar: boolean }[]>(
    (acc, msg, idx) => {
      const prev = messages[idx - 1];
      const isConsecutive = prev ? prev.sender.id === msg.sender.id && !prev.is_deleted : false;
      const next = messages[idx + 1];
      const showAvatar = !next || next.sender.id !== msg.sender.id;
      acc.push({ message: msg, isConsecutive, showAvatar });
      return acc;
    },
    []
  );

  // No conversation selected empty state
  if (!activeConversationId || !activeConversation) {
    return (
      <main className="flex-1 flex flex-col bg-whatsapp-bg min-w-0 relative z-0 items-center justify-center">
        <div className="text-center animate-fade-in p-6">
          <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-whatsapp-panel flex items-center justify-center shadow-lg border border-whatsapp-border/40">
            <span className="material-symbols-outlined text-whatsapp-teal" style={{ fontSize: '42px' }}>forum</span>
          </div>
          <h2 className="text-whatsapp-text font-bold text-xl tracking-tight">
            WhatsApp Web
          </h2>
          <p className="text-whatsapp-text-secondary mt-2 max-w-sm text-sm">
            Send and receive real-time messages, voice notes, and emojis with your friends seamlessly.
          </p>
        </div>
      </main>
    );
  }

  const avatarUrl = getAvatarUrl();
  const displayName = activeConversation.display_title;

  return (
    <main className="flex-1 flex flex-col bg-whatsapp-bg min-w-0 relative z-0">
      {/* WhatsApp-style Teal Header */}
      <header className="bg-whatsapp-teal flex justify-between items-center w-full px-4 h-16 flex-shrink-0 z-10 shadow-sm">
        {/* Left side: Contact Info & Status */}
        <div className="flex items-center gap-3">
          <div className="relative">
            {avatarUrl ? (
              <div className="w-10 h-10 rounded-full overflow-hidden border border-white/20">
                <img
                  alt="Chat partner avatar"
                  className="w-full h-full object-cover"
                  src={avatarUrl}
                />
              </div>
            ) : activeConversation.type === 'GROUP' ? (
              <div className="w-10 h-10 rounded-full bg-whatsapp-teal-dark text-white flex items-center justify-center font-bold text-lg border border-white/20">
                #
              </div>
            ) : (
              <div className="w-10 h-10 rounded-full bg-whatsapp-teal-dark text-white flex items-center justify-center text-sm font-bold border border-white/20">
                {getInitials()}
              </div>
            )}
            {activeConversation.type !== 'GROUP' && otherParticipant?.is_online && (
              <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-whatsapp-green rounded-full border-2 border-whatsapp-teal shadow-sm" />
            )}
          </div>

          <div className="flex flex-col min-w-0">
            <span className="text-whatsapp-header-text font-semibold truncate text-base leading-tight">
              {displayName}
            </span>

            {/* Header Subtitle: Typing / Recording / Online / Last Seen */}
            <div className="text-white/85 text-xs flex items-center gap-1.5 mt-0.5 min-h-[16px]">
              {typingUsers.length > 0 ? (
                typingUsers[0].activity === 'recording_audio' ? (
                  <span className="text-[#a0ffe2] font-medium flex items-center gap-1 animate-pulse">
                    <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>mic</span>
                    {typingUsers.map((u) => u.displayName).join(', ')} is recording audio...
                  </span>
                ) : (
                  <span className="text-[#a0ffe2] font-medium animate-pulse">
                    {typingUsers.map((u) => u.displayName).join(', ')} is typing...
                  </span>
                )
              ) : otherParticipant?.is_online ? (
                <span className="flex items-center gap-1.5 text-white/90 font-medium">
                  <span className="w-1.5 h-1.5 bg-whatsapp-green rounded-full animate-pulse" />
                  online
                </span>
              ) : otherParticipant?.last_seen ? (
                <span className="text-white/70">
                  last seen {new Date(otherParticipant.last_seen).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              ) : (
                <span className="text-white/60">Tap here for contact info</span>
              )}
            </div>
          </div>
        </div>

        {/* Right side: Actions */}
        <div className="flex items-center gap-1">
          <button
            aria-label="Search inside chat"
            className="w-9 h-9 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/10 transition-all duration-200"
          >
            <span className="material-symbols-outlined" style={{ fontSize: '22px' }}>search</span>
          </button>
          <button
            aria-label="Contact information"
            className="w-9 h-9 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/10 transition-all duration-200"
          >
            <span className="material-symbols-outlined" style={{ fontSize: '22px' }}>more_vert</span>
          </button>
        </div>
      </header>

      {/* Message Thread Area */}
      <div
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 flex flex-col gap-1 bg-whatsapp-bg"
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
      >
        {/* Date Divider */}
        {messages.length > 0 && (
          <div className="flex justify-center my-3">
            <span className="bg-whatsapp-panel text-whatsapp-text-secondary px-3 py-1 rounded-lg text-xs font-semibold shadow-sm border border-whatsapp-border/40">
              {formatDateDivider(messages[0].created_at)}
            </span>
          </div>
        )}

        {/* Load older messages button */}
        {hasMoreMessages && (
          <div className="flex justify-center my-2">
            <button
              onClick={() => activeConversationId && fetchMoreMessages(activeConversationId)}
              className="text-whatsapp-teal dark:text-whatsapp-green text-xs font-semibold hover:underline transition-all px-3 py-1 rounded-lg bg-whatsapp-panel/80 hover:bg-whatsapp-panel shadow-sm border border-whatsapp-border/30"
            >
              Load older messages
            </button>
          </div>
        )}

        {/* Messages list */}
        {groupedMessages.map(({ message, isConsecutive, showAvatar }) => (
          <MessageBubble
            key={message.id}
            message={message}
            isConsecutive={isConsecutive}
            showAvatar={showAvatar}
            conversationType={activeConversation.type}
            onRetry={message.delivery_status === 'FAILED' ? () => onSendMessage(message.conversation_id, message.content, message.client_id || undefined) : undefined}
          />
        ))}

        <TypingIndicator users={typingUsers} />

        <div ref={messagesEndRef} />
      </div>

      {/* Input Section */}
      <div className="px-3 sm:px-5 pb-4 pt-2 bg-whatsapp-bg flex-shrink-0 z-20 relative">
        {/* Emoji Picker Popup */}
        {showEmojiPicker && (
          <div
            ref={emojiPickerRef}
            className="absolute bottom-full left-4 mb-2 z-50 animate-slide-up"
          >
            <EmojiPicker
              onSelectEmoji={handleInsertEmoji}
              onClose={() => setShowEmojiPicker(false)}
            />
          </div>
        )}

        {/* Hidden File Input */}
        <input
          type="file"
          ref={fileInputRef}
          className="hidden"
          onChange={handleFileSelect}
          accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt"
        />

        {isRecordingVoice ? (
          /* Live Voice Message Recorder Mode */
          <AudioRecorder
            onSendAudio={handleSendVoiceMessage}
            onCancel={() => {
              setIsRecordingVoice(false);
              onTyping(activeConversationId, false, 'recording_audio');
            }}
            onRecordingStatusChange={(isRec) => onTyping(activeConversationId, isRec, 'recording_audio')}
          />
        ) : (
          /* Standard Input Bar */
          <div className="bg-whatsapp-panel border border-whatsapp-border/90 rounded-2xl flex items-end p-1.5 shadow-sm shadow-black/[0.04] transition-all duration-200 focus-within:border-whatsapp-teal focus-within:shadow-md">
            {/* Attachment Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingFile}
              className="w-10 h-10 rounded-full flex items-center justify-center text-whatsapp-text-secondary hover:text-whatsapp-teal hover:bg-whatsapp-hover transition-all duration-200 flex-shrink-0"
              title="Attach media or document"
            >
              <span className="material-symbols-outlined" style={{ fontSize: '22px' }}>
                {isUploadingFile ? 'sync' : 'attach_file'}
              </span>
            </button>

            {/* Emoji Button */}
            <button
              type="button"
              onClick={() => setShowEmojiPicker((prev) => !prev)}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200 flex-shrink-0 ${
                showEmojiPicker
                  ? 'text-whatsapp-teal bg-whatsapp-hover'
                  : 'text-whatsapp-text-secondary hover:text-whatsapp-teal hover:bg-whatsapp-hover'
              }`}
              title="Insert emoji"
            >
              <span className="material-symbols-outlined" style={{ fontSize: '22px' }}>mood</span>
            </button>

            {/* Text Input Area */}
            <textarea
              ref={textareaRef}
              className="flex-1 bg-transparent border-none text-whatsapp-text placeholder:text-whatsapp-text-secondary resize-none max-h-[120px] py-2 px-2 focus:ring-0 focus:outline-none text-sm"
              placeholder="Type a message"
              rows={1}
              value={inputValue}
              onChange={(e) => {
                handleTextareaInput(e);
                if (e.target.value) handleTyping();
                else stopTyping();
              }}
              onKeyDown={handleKeyDown}
            />

            {/* Send or Voice Record Action Button */}
            {inputValue.trim() ? (
              <button
                type="button"
                onClick={handleSend}
                className="w-10 h-10 rounded-full bg-whatsapp-teal text-white flex items-center justify-center hover:bg-whatsapp-teal-dark transition-all duration-200 shadow-sm ml-1 flex-shrink-0 active:scale-95"
                title="Send text message"
              >
                <span
                  className="material-symbols-outlined"
                  style={{ fontSize: '20px', fontVariationSettings: "'FILL' 1" }}
                >
                  send
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setShowEmojiPicker(false);
                  setIsRecordingVoice(true);
                }}
                className="w-10 h-10 rounded-full bg-whatsapp-teal hover:bg-whatsapp-teal-dark text-white flex items-center justify-center shadow-sm ml-1 flex-shrink-0 transition-all active:scale-95"
                title="Record voice message"
              >
                <span
                  className="material-symbols-outlined"
                  style={{ fontSize: '22px', fontVariationSettings: "'FILL' 1" }}
                >
                  mic
                </span>
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function formatDateDivider(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}
