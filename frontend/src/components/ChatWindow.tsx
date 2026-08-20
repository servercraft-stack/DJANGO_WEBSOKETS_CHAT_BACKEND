import { useState, useRef, useEffect, useCallback } from 'react';
import { useChatStore } from '../store/chatStore';
import { useAuthStore } from '../store/authStore';
import type { Message } from '../api/types';
import MessageBubble from './MessageBubble';
import TypingIndicator from './TypingIndicator';

interface ChatWindowProps {
  onSendMessage: (conversationId: string, content: string) => void;
  onTyping: (conversationId: string, isTyping: boolean) => void;
}

const EMPTY_ARRAY: never[] = [];

export default function ChatWindow({ onSendMessage, onTyping }: ChatWindowProps) {
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const messages = useChatStore((s) => s.messages[activeConversationId || ''] || EMPTY_ARRAY);
  const conversations = useChatStore((s) => s.conversations);
  const typingUsers = useChatStore((s) => s.typingUsers[activeConversationId || ''] || EMPTY_ARRAY);
  const currentUser = useAuthStore((s) => s.user);
  const fetchMoreMessages = useChatStore((s) => s.fetchMoreMessages);
  const hasMoreMessages = useChatStore((s) => s.hasMoreMessages[activeConversationId || '']);

  const activeConversation = conversations.find((c) => c.id === activeConversationId);

  const otherParticipant = activeConversation?.participants?.find((p) => p.id !== currentUser?.id);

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

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length]);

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

    if (!isTyping) {
      setIsTyping(true);
      onTyping(activeConversationId, true);
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      onTyping(activeConversationId, false);
    }, 2000);
  }, [activeConversationId, isTyping, onTyping]);

  // Send message
  const handleSend = useCallback(() => {
    if (!inputValue.trim() || !activeConversationId) return;

    onSendMessage(activeConversationId, inputValue.trim());
    setInputValue('');
    if (textareaRef.current) {
      textareaRef.current.style.height = '';
    }

    // Stop typing indicator
    if (isTyping) {
      setIsTyping(false);
      onTyping(activeConversationId, false);
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
  }, [inputValue, activeConversationId, isTyping, onSendMessage, onTyping]);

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

  // No conversation selected
  if (!activeConversationId || !activeConversation) {
    return (
      <main className="flex-1 flex flex-col bg-surface-bright min-w-0 relative z-0 items-center justify-center">
        <div className="text-center">
          <span className="material-symbols-outlined text-[80px] text-on-surface-variant opacity-30">chat</span>
          <p className="text-on-surface-variant mt-4" style={{ fontSize: '16px', lineHeight: '24px' }}>
            Select a conversation to start messaging
          </p>
        </div>
      </main>
    );
  }

  const avatarUrl = getAvatarUrl();
  const displayName = activeConversation.display_title;
  const onlineStatus = otherParticipant?.is_online ? 'Active Now' : otherParticipant?.last_seen
    ? `Last seen ${new Date(otherParticipant.last_seen).toLocaleString()}`
    : '';

  return (
    <main className="flex-1 flex flex-col bg-surface-bright min-w-0 relative z-0">
      {/* TopAppBar */}
      <header className="bg-surface-bright dark:bg-surface-dim border-b border-outline-variant flex justify-between items-center w-full px-6 h-16 flex-shrink-0 z-10">
        {/* Left side: Contact Info */}
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3">
            {avatarUrl ? (
              <div className="w-10 h-10 rounded-full overflow-hidden">
                <img
                  alt="Chat partner avatar"
                  className="w-full h-full object-cover"
                  src={avatarUrl}
                />
              </div>
            ) : activeConversation.type === 'GROUP' ? (
              <div className="w-10 h-10 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center" style={{ fontSize: '20px', lineHeight: '28px', fontWeight: 600 }}>
                #
              </div>
            ) : (
              <div className="w-10 h-10 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center text-sm font-semibold">
                {getInitials()}
              </div>
            )}
            <div className="flex flex-col">
              <span
                className="font-headline-md text-headline-md font-extrabold text-primary dark:text-primary-fixed leading-none"
                style={{ fontSize: '24px', lineHeight: '32px', letterSpacing: '-0.01em' }}
              >
                Messages
              </span>
              <span className="font-label-sm text-label-sm text-on-surface-variant mt-1" style={{ fontSize: '11px', lineHeight: '16px', fontWeight: 600, letterSpacing: '0.03em' }}>
                {displayName}{onlineStatus ? ` • ${onlineStatus}` : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Right side: Actions */}
        <div className="flex items-center gap-2">
          <button
            aria-label="videocam"
            className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:text-primary dark:hover:text-primary-fixed transition-colors cursor-pointer active:opacity-80"
          >
            <span className="material-symbols-outlined text-[24px]">videocam</span>
          </button>
          <button
            aria-label="call"
            className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:text-primary dark:hover:text-primary-fixed transition-colors cursor-pointer active:opacity-80"
          >
            <span className="material-symbols-outlined text-[24px]">call</span>
          </button>
          <button
            aria-label="info"
            className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:text-primary dark:hover:text-primary-fixed transition-colors cursor-pointer active:opacity-80"
          >
            <span className="material-symbols-outlined text-[24px]">info</span>
          </button>
        </div>
      </header>

      {/* Message Thread Area */}
      <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-4">
        {/* Date Divider */}
        {messages.length > 0 && (
          <div className="flex justify-center my-4">
            <span className="bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm px-3 py-1 rounded-full" style={{ fontSize: '11px', lineHeight: '16px', fontWeight: 600, letterSpacing: '0.03em' }}>
              {formatDateDivider(messages[0].created_at)}
            </span>
          </div>
        )}

        {/* Load more button */}
        {hasMoreMessages && (
          <div className="flex justify-center">
            <button
              onClick={() => activeConversationId && fetchMoreMessages(activeConversationId)}
              className="text-primary text-sm hover:underline"
            >
              Load older messages
            </button>
          </div>
        )}

        {/* Messages */}
        {groupedMessages.map(({ message, isConsecutive, showAvatar }) => (
          <MessageBubble
            key={message.id}
            message={message}
            isConsecutive={isConsecutive}
            showAvatar={showAvatar}
          />
        ))}

        {/* Typing Indicator */}
        {typingUsers.length > 0 && (
          <TypingIndicator displayName={typingUsers.map((u) => u.displayName).join(', ')} />
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Section */}
      <div className="p-6 pt-4 border-t border-outline-variant/30 bg-surface-bright flex-shrink-0 z-10">
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl flex items-end p-2 focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary transition-all shadow-sm">
          {/* Attachments */}
          <button
            aria-label="Attach file"
            className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-primary transition-colors flex-shrink-0"
          >
            <span className="material-symbols-outlined text-[24px]">attach_file</span>
          </button>

          {/* Text Area */}
          <textarea
            ref={textareaRef}
            className="flex-1 bg-transparent border-none font-body-md text-on-surface placeholder:text-on-surface-variant resize-none max-h-[120px] py-2 px-2 focus:ring-0"
            style={{ fontSize: '14px', lineHeight: '20px' }}
            placeholder="Type a message..."
            rows={1}
            value={inputValue}
            onChange={(e) => {
              handleTextareaInput(e);
              handleTyping();
            }}
            onKeyDown={handleKeyDown}
          />

          {/* Emoji & Send */}
          <div className="flex items-center gap-1 flex-shrink-0 pl-2">
            <button
              aria-label="Insert emoji"
              className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-primary transition-colors"
            >
              <span className="material-symbols-outlined text-[24px]">mood</span>
            </button>
            <button
              aria-label="Send message"
              onClick={handleSend}
              disabled={!inputValue.trim()}
              className="w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center hover:bg-primary/90 transition-colors shadow-sm ml-1 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span
                className="material-symbols-outlined text-[20px]"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                send
              </span>
            </button>
          </div>
        </div>
        <div className="text-center mt-2">
          <span className="font-label-sm text-label-sm text-on-surface-variant opacity-70" style={{ fontSize: '11px', lineHeight: '16px', fontWeight: 600, letterSpacing: '0.03em' }}>
            Press Enter to send, Shift + Enter for new line
          </span>
        </div>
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
