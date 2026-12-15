import { memo, useState, useRef, useEffect, useCallback } from 'react';
import { useAuthStore } from '../store/authStore';
import { chatAPI } from '../api/client';
import type { Message, Reaction } from '../api/types';
import AudioMessagePlayer from './AudioMessagePlayer';
import EmojiPicker from './EmojiPicker';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥'];

interface MessageBubbleProps {
  message: Message;
  isConsecutive: boolean;
  showAvatar: boolean;
  conversationType?: string;
  onRetry?: () => void;
}

/**
 * WhatsApp-style check mark SVGs.
 * Single grey = sent, double grey = delivered, double blue = read.
 */
function SingleCheck({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 11" className={className} width="16" height="11">
      <path
        d="M11.071.653a.457.457 0 0 0-.304-.102.493.493 0 0 0-.381.178l-6.19 7.636-2.405-2.272a.46.46 0 0 0-.336-.146.47.47 0 0 0-.343.146l-.311.31a.445.445 0 0 0-.14.337c0 .136.046.25.14.343l2.996 2.996a.724.724 0 0 0 .26.188.686.686 0 0 0 .283.067c.09 0 .184-.022.26-.067a.782.782 0 0 0 .273-.222l6.591-8.128a.449.449 0 0 0 .108-.297.437.437 0 0 0-.147-.321l-.338-.319z"
        fill="currentColor"
      />
    </svg>
  );
}

function DoubleCheck({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 11" className={className} width="16" height="11">
      <path
        d="M11.071.653a.457.457 0 0 0-.304-.102.493.493 0 0 0-.381.178l-6.19 7.636-2.405-2.272a.46.46 0 0 0-.336-.146.47.47 0 0 0-.343.146l-.311.31a.445.445 0 0 0-.14.337c0 .136.046.25.14.343l2.996 2.996a.724.724 0 0 0 .26.188.686.686 0 0 0 .283.067c.09 0 .184-.022.26-.067a.782.782 0 0 0 .273-.222l6.591-8.128a.449.449 0 0 0 .108-.297.437.437 0 0 0-.147-.321l-.338-.319z"
        fill="currentColor"
      />
      <path
        d="M15.071.653a.457.457 0 0 0-.304-.102.493.493 0 0 0-.381.178l-6.19 7.636-1.2-1.133-.311.31 1.774 1.774a.724.724 0 0 0 .26.188.686.686 0 0 0 .283.067c.09 0 .184-.022.26-.067a.782.782 0 0 0 .273-.222l6.591-8.128a.449.449 0 0 0 .108-.297.437.437 0 0 0-.147-.321l-.338-.319-.078-.126z"
        fill="currentColor"
      />
    </svg>
  );
}

function MessageBubble({ message, isConsecutive, showAvatar, conversationType = 'DIRECT', onRetry }: MessageBubbleProps) {
  const currentUser = useAuthStore((s) => s.user);
  const isOwnMessage = message.sender.id === currentUser?.id;
  const [showQuickPicker, setShowQuickPicker] = useState(false);
  const [showFullPicker, setShowFullPicker] = useState(false);
  const [reactions, setReactions] = useState<Reaction[]>(message.reactions || []);
  const pickerRef = useRef<HTMLDivElement>(null);

  // Sync reactions from props
  useEffect(() => {
    setReactions(message.reactions || []);
  }, [message.reactions]);

  // Close picker on outside click
  useEffect(() => {
    if (!showQuickPicker && !showFullPicker) return;
    const handleClick = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setShowQuickPicker(false);
        setShowFullPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showQuickPicker, showFullPicker]);

  const handleReaction = useCallback(async (emoji: string) => {
    setShowQuickPicker(false);
    setShowFullPicker(false);

    // Optimistic toggle
    const myReaction = reactions.find((r) => r.emoji === emoji && r.user.id === currentUser?.id);
    if (myReaction) {
      setReactions((prev) => prev.filter((r) => r.id !== myReaction.id));
      chatAPI.removeReaction(message.id, emoji).catch(() => {
        setReactions(message.reactions || []);
      });
    } else {
      const tempReaction: Reaction = {
        id: `temp-${Date.now()}`,
        user: currentUser!,
        emoji,
        created_at: new Date().toISOString(),
      };
      setReactions((prev) => [...prev, tempReaction]);
      try {
        await chatAPI.addReaction(message.id, emoji);
      } catch {
        setReactions(message.reactions || []);
      }
    }
  }, [reactions, currentUser, message.id, message.reactions]);

  const formatTime = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  };

  const getSenderAvatar = () => {
    if (message.sender.avatar) {
      return message.sender.avatar.startsWith('http')
        ? message.sender.avatar
        : `${window.location.origin}${message.sender.avatar}`;
    }
    return null;
  };

  const getInitials = () => {
    const name = message.sender.display_name || '';
    return name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2);
  };

  const renderStatusIcon = () => {
    if (!isOwnMessage) return null;
    const status = message.delivery_status;

    if (status === 'FAILED') {
      return <span className="material-symbols-outlined text-red-500" aria-hidden="true" style={{ fontSize: '15px' }}>error</span>;
    }
    if (status === 'PENDING') {
      return <span className="material-symbols-outlined opacity-60" aria-hidden="true" style={{ fontSize: '14px' }}>schedule</span>;
    }
    if (status === 'READ') {
      return <DoubleCheck className="text-[#53bdeb] flex-shrink-0" />;
    }
    if (status === 'DELIVERED') {
      return <DoubleCheck className="text-current opacity-60 flex-shrink-0" />;
    }
    // SENT — single check
    return <SingleCheck className="text-current opacity-60 flex-shrink-0" />;
  };

  const statusLabel = {
    PENDING: 'Sending',
    SENT: 'Sent',
    DELIVERED: 'Delivered',
    READ: 'Seen',
    FAILED: 'Failed to send',
  }[message.delivery_status];

  // Group reactions by emoji
  const groupedReactions = reactions.reduce<Record<string, Reaction[]>>((acc, r) => {
    if (!acc[r.emoji]) acc[r.emoji] = [];
    acc[r.emoji].push(r);
    return acc;
  }, {});

  const bubbleTail = isOwnMessage
    ? isConsecutive ? 'rounded-br-sm' : 'rounded-br-2xl'
    : isConsecutive ? 'rounded-bl-sm' : 'rounded-bl-2xl';

  // Check if message is a voice note / audio
  const audioAttachment = message.attachments?.find(
    (a) => a.file_type.includes('audio') || a.file.endsWith('.webm') || a.file.endsWith('.ogg') || a.file.endsWith('.mp3') || a.file.endsWith('.wav') || a.file.endsWith('.m4a')
  );
  const isAudioMessage = message.message_type === 'AUDIO' || !!audioAttachment;

  // Check if message has image attachments
  const imageAttachment = message.attachments?.find(
    (a) => a.file_type.includes('image') || a.file.match(/\.(jpeg|jpg|gif|png|webp)$/i)
  );

  return (
    <div className={`group/msg flex flex-col gap-0.5 ${isOwnMessage ? 'items-end' : 'items-start'} ${!isConsecutive ? 'mt-3' : 'mt-0.5'} animate-message-appear`}>
      <div className={`flex items-end gap-2 ${isOwnMessage ? 'flex-row-reverse' : ''}`}>
        {/* Avatar (for incoming messages) */}
        {!isOwnMessage && (
          <div className={`w-8 h-8 rounded-full overflow-hidden flex-shrink-0 mb-0.5 ${showAvatar ? '' : 'invisible'}`}>
            {getSenderAvatar() ? (
              <img
                alt={message.sender.display_name}
                className="w-full h-full object-cover"
                src={getSenderAvatar()!}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-whatsapp-teal text-white text-xs font-bold">
                {getInitials()}
              </div>
            )}
          </div>
        )}

        {/* Message Bubble */}
        <div className="relative max-w-[85%] sm:max-w-[75%]">
          <div
            className={`px-3 py-1.5 shadow-sm flex flex-col gap-0.5 ${
              isOwnMessage
                ? 'bg-whatsapp-sent text-whatsapp-text rounded-2xl'
                : 'bg-whatsapp-received text-whatsapp-text border border-whatsapp-border/30 rounded-2xl'
            } ${bubbleTail}`}
            style={{ fontSize: '14px', lineHeight: '20px' }}
          >
            {/* Sender name for group chats */}
            {!isOwnMessage && conversationType === 'GROUP' && showAvatar && (
              <span className="text-xs font-bold mb-0.5" style={{ fontSize: '12px', color: 'var(--color-whatsapp-teal)' }}>
                {message.sender.display_name}
              </span>
            )}

            {/* Message Content Body */}
            {message.is_deleted ? (
              <span className="italic opacity-60 flex items-center gap-1.5 py-1">
                <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>block</span>
                This message was deleted.
              </span>
            ) : isAudioMessage ? (
              /* Voice Message Waveform Player */
              <AudioMessagePlayer
                src={audioAttachment ? audioAttachment.file : message.content}
                durationSeconds={audioAttachment?.duration_seconds}
                isOwnMessage={isOwnMessage}
              />
            ) : imageAttachment ? (
              /* Image attachment */
              <div className="flex flex-col gap-1">
                <div className="rounded-xl overflow-hidden max-w-[280px] sm:max-w-[340px] max-h-[300px]">
                  <img
                    src={imageAttachment.file.startsWith('http') ? imageAttachment.file : `${window.location.origin}${imageAttachment.file}`}
                    alt="attachment"
                    className="w-full h-full object-cover"
                  />
                </div>
                {message.content && <p className="mt-1">{message.content}</p>}
              </div>
            ) : (
              /* Text message */
              <p className="whitespace-pre-wrap break-words">{message.content}</p>
            )}

            {/* Timestamp + status */}
            <div className={`flex items-center gap-1 self-end mt-0.5 ${isOwnMessage ? 'text-whatsapp-text-secondary' : 'text-whatsapp-text-secondary/70'}`}>
              <span className="text-[10px] font-medium" style={{ fontSize: '10px', lineHeight: '14px' }}>
                {formatTime(message.created_at)}
              </span>
              {isOwnMessage && <span role="img" aria-label={statusLabel}>{renderStatusIcon()}</span>}
            </div>
            {isOwnMessage && message.delivery_status === 'FAILED' && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="self-end text-[11px] font-semibold text-red-600 dark:text-red-300 hover:underline"
              >
                Retry
              </button>
            )}
          </div>

          {/* Reaction trigger button on hover */}
          {!message.is_deleted && (
            <button
              onClick={() => {
                setShowQuickPicker((p) => !p);
                setShowFullPicker(false);
              }}
              className={`absolute top-1/2 -translate-y-1/2 opacity-0 group-hover/msg:opacity-100 transition-all duration-200 w-7 h-7 rounded-full bg-whatsapp-panel hover:bg-whatsapp-hover flex items-center justify-center shadow-md z-10 border border-whatsapp-border ${
                isOwnMessage ? '-left-8' : '-right-8'
              }`}
              title="Add reaction"
            >
              <span className="material-symbols-outlined text-whatsapp-text-secondary" style={{ fontSize: '16px' }}>
                add_reaction
              </span>
            </button>
          )}

          {/* Quick Reaction Bar */}
          {showQuickPicker && !showFullPicker && (
            <div
              ref={pickerRef}
              className={`absolute z-30 bg-whatsapp-panel border border-whatsapp-border rounded-2xl px-2 py-1 flex items-center gap-0.5 shadow-xl animate-slide-up ${
                isOwnMessage ? 'right-0 -top-12' : 'left-0 -top-12'
              }`}
            >
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => handleReaction(emoji)}
                  className="w-8 h-8 rounded-lg hover:bg-whatsapp-hover flex items-center justify-center transition-transform active:scale-90 hover:scale-120 text-lg"
                >
                  {emoji}
                </button>
              ))}

              {/* Full Picker '+' button */}
              <button
                onClick={() => {
                  setShowFullPicker(true);
                }}
                className="w-8 h-8 rounded-lg hover:bg-whatsapp-hover flex items-center justify-center text-whatsapp-text-secondary hover:text-whatsapp-teal transition-all ml-0.5"
                title="All emojis"
              >
                <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>add</span>
              </button>
            </div>
          )}

          {/* Full Emoji Picker Modal for Reactions */}
          {showFullPicker && (
            <div
              ref={pickerRef}
              className={`absolute z-40 ${
                isOwnMessage ? 'right-0 bottom-full mb-2' : 'left-0 bottom-full mb-2'
              }`}
            >
              <EmojiPicker
                onSelectEmoji={handleReaction}
                onClose={() => {
                  setShowFullPicker(false);
                  setShowQuickPicker(false);
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Reactions list pill display */}
      {Object.keys(groupedReactions).length > 0 && (
        <div className={`flex flex-wrap gap-1.5 mt-1 ${isOwnMessage ? 'justify-end' : 'justify-start'}`}>
          {Object.entries(groupedReactions).map(([emoji, reactionList]) => {
            const myReaction = reactionList.some((r) => r.user.id === currentUser?.id);
            return (
              <button
                key={emoji}
                onClick={() => handleReaction(emoji)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border transition-all duration-200 active:scale-95 ${
                  myReaction
                    ? 'bg-whatsapp-green-light/60 dark:bg-whatsapp-teal/30 border-whatsapp-green/40 text-whatsapp-text shadow-sm'
                    : 'bg-whatsapp-panel border-whatsapp-border text-whatsapp-text-secondary hover:bg-whatsapp-hover'
                }`}
                title={`Reacted by: ${reactionList.map((r) => r.user.display_name).join(', ')}`}
              >
                <span className="text-sm leading-none">{emoji}</span>
                <span className="text-[10px] font-bold">{reactionList.length}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default memo(MessageBubble);

