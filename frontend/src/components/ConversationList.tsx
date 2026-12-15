import { useState, useMemo } from 'react';
import { useChatStore } from '../store/chatStore';
import { useAuthStore } from '../store/authStore';
import type { Conversation } from '../api/types';

interface ConversationListProps {
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
}

export default function ConversationList({ onSelectConversation, onNewChat }: ConversationListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const conversations = useChatStore((s) => s.conversations);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const typingUsers = useChatStore((s) => s.typingUsers);
  const currentUser = useAuthStore((s) => s.user);

  const filteredConversations = useMemo(() => {
    let filtered = conversations;

    // Apply search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (c) =>
          c.display_title.toLowerCase().includes(q) ||
          c.last_message?.content.toLowerCase().includes(q)
      );
    }

    // Apply tab filter
    if (activeFilter === 'unread') {
      filtered = filtered.filter((c) => c.unread_count > 0);
    } else if (activeFilter === 'groups') {
      filtered = filtered.filter((c) => c.type === 'GROUP');
    }

    return filtered;
  }, [conversations, searchQuery, activeFilter]);

  const formatTime = (dateStr: string | null) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    }
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return date.toLocaleDateString('en-US', { weekday: 'short' });
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const getOtherParticipant = (conv: Conversation) => {
    return conv.participants?.find((p) => p.id !== currentUser?.id);
  };

  const getAvatar = (conv: Conversation) => {
    if (conv.display_avatar) return conv.display_avatar;
    if (conv.type === 'GROUP') return null;
    const other = getOtherParticipant(conv);
    if (other?.avatar) return other.avatar.startsWith('http') ? other.avatar : `${window.location.origin}${other.avatar}`;
    return null;
  };

  const getInitials = (conv: Conversation) => {
    if (conv.type === 'GROUP') return '#';
    const title = conv.display_title || '';
    return title.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2);
  };

  const getUserAvatarUrl = () => {
    if (currentUser?.avatar) {
      return currentUser.avatar.startsWith('http') ? currentUser.avatar : `${window.location.origin}${currentUser.avatar}`;
    }
    return null;
  };

  const getUserInitials = () => {
    if (!currentUser) return '?';
    return (currentUser.first_name?.[0] || '') + (currentUser.last_name?.[0] || '');
  };

  const isOnline = (conv: Conversation) => {
    if (conv.type === 'GROUP') return false;
    const other = getOtherParticipant(conv);
    return other?.is_online || false;
  };

  const renderMessagePreview = (conv: Conversation) => {
    const convTyping = typingUsers[conv.id];
    if (convTyping && convTyping.length > 0) {
      const isVoiceRecording = convTyping[0].activity === 'recording_audio';
      return (
        <span className="text-whatsapp-teal dark:text-whatsapp-green font-medium flex items-center gap-1 animate-pulse">
          {isVoiceRecording ? (
            <>
              <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>mic</span>
              recording audio...
            </>
          ) : (
            'typing...'
          )}
        </span>
      );
    }

    if (!conv.last_message) return <span className="italic text-whatsapp-text-secondary/70">No messages yet</span>;

    const { sender_name, content, message_type } = conv.last_message;

    if (message_type === 'AUDIO') {
      return (
        <span className="flex items-center gap-1 text-whatsapp-teal dark:text-whatsapp-green font-medium">
          <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>mic</span>
          Voice message
        </span>
      );
    }
    if (message_type === 'IMAGE') {
      return (
        <span className="flex items-center gap-1">
          <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>image</span>
          Photo
        </span>
      );
    }
    if (message_type === 'VIDEO') {
      return (
        <span className="flex items-center gap-1">
          <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>videocam</span>
          Video
        </span>
      );
    }
    if (message_type === 'DOCUMENT') {
      return (
        <span className="flex items-center gap-1">
          <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>description</span>
          Document
        </span>
      );
    }
    if (conv.type === 'GROUP') return `${sender_name}: ${content}`;
    return content;
  };

  const filters = [
    { id: 'all', label: 'All' },
    { id: 'unread', label: 'Unread' },
    { id: 'groups', label: 'Groups' },
  ];

  return (
    <aside className="w-[320px] sm:w-[380px] h-full bg-whatsapp-panel border-r border-whatsapp-border flex flex-col flex-shrink-0 z-10 select-none">
      {/* Header */}
      <div className="bg-whatsapp-panel-header px-4 py-3 flex items-center justify-between border-b border-whatsapp-border">
        <div className="flex items-center gap-3">
          <div className="relative cursor-pointer">
            <div className="w-10 h-10 rounded-full overflow-hidden border border-whatsapp-border/40">
              {getUserAvatarUrl() ? (
                <img
                  alt={currentUser?.display_name || 'User profile'}
                  className="w-full h-full object-cover"
                  src={getUserAvatarUrl()!}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-whatsapp-teal text-white font-semibold text-sm">
                  {getUserInitials()}
                </div>
              )}
            </div>
            <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-whatsapp-online rounded-full border-2 border-whatsapp-panel-header" />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-whatsapp-text font-bold truncate text-base leading-tight">
              {currentUser?.display_name || 'My Chats'}
            </span>
            <span className="text-whatsapp-text-secondary text-xs">
              Online
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={onNewChat}
            className="w-9 h-9 rounded-full flex items-center justify-center text-whatsapp-text-secondary hover:text-whatsapp-teal hover:bg-whatsapp-hover transition-all duration-200"
            title="New Chat"
          >
            <span className="material-symbols-outlined" style={{ fontSize: '22px' }}>edit_square</span>
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="px-3 py-2 bg-whatsapp-panel-header">
        <div className="relative">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-whatsapp-text-secondary" style={{ fontSize: '18px' }}>
            search
          </span>
          <input
            className="w-full bg-whatsapp-search-bg border border-whatsapp-border rounded-xl py-2 pl-9 pr-4 text-whatsapp-text placeholder:text-whatsapp-text-secondary focus:ring-1 focus:ring-whatsapp-teal focus:border-whatsapp-teal focus:outline-none transition-all duration-200 text-xs"
            placeholder="Search or start new chat"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="px-3 py-2 flex gap-1.5 border-b border-whatsapp-border/50 bg-whatsapp-panel-header/50">
        {filters.map((f) => (
          <button
            key={f.id}
            onClick={() => setActiveFilter(f.id)}
            className={`px-3 py-1 rounded-full text-xs font-semibold transition-all duration-200 ${
              activeFilter === f.id
                ? 'bg-whatsapp-teal text-white shadow-sm'
                : 'bg-whatsapp-search-bg text-whatsapp-text-secondary hover:bg-whatsapp-hover'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Conversation List Items */}
      <div className="flex-1 overflow-y-auto bg-whatsapp-panel divide-y divide-whatsapp-border/20">
        {filteredConversations.map((conv) => {
          const isActive = conv.id === activeConversationId;
          const avatarUrl = getAvatar(conv);
          const online = isOnline(conv);

          return (
            <div
              key={conv.id}
              onClick={() => onSelectConversation(conv.id)}
              className={`px-3.5 py-3 cursor-pointer transition-all duration-150 border-l-[3px] ${
                isActive
                  ? 'bg-whatsapp-active border-whatsapp-teal dark:bg-[#202c33]'
                  : 'border-transparent hover:bg-whatsapp-hover'
              }`}
            >
              <div className="flex items-center gap-3">
                {/* Avatar */}
                <div className="relative flex-shrink-0">
                  {avatarUrl ? (
                    <div className="w-12 h-12 rounded-full overflow-hidden border border-whatsapp-border/30">
                      <img
                        alt={conv.display_title}
                        className="w-full h-full object-cover"
                        src={avatarUrl}
                      />
                    </div>
                  ) : conv.type === 'GROUP' ? (
                    <div className="w-12 h-12 rounded-full bg-whatsapp-teal text-white flex items-center justify-center font-bold text-lg border border-whatsapp-border/30">
                      #
                    </div>
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-whatsapp-teal text-white flex items-center justify-center font-bold text-base border border-whatsapp-border/30">
                      {getInitials(conv)}
                    </div>
                  )}
                  {online && (
                    <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-whatsapp-online rounded-full border-2 border-whatsapp-panel shadow-sm" />
                  )}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-baseline mb-0.5">
                    <h3
                      className={`truncate text-sm ${
                        isActive ? 'text-whatsapp-text font-bold' : 'text-whatsapp-text font-semibold'
                      }`}
                    >
                      {conv.display_title}
                    </h3>
                    <span
                      className={`flex-shrink-0 ml-2 text-[11px] ${
                        conv.unread_count > 0 ? 'text-whatsapp-unread font-bold' : 'text-whatsapp-text-secondary'
                      }`}
                    >
                      {formatTime(conv.last_message_at)}
                    </span>
                  </div>

                  <div className="flex justify-between items-center gap-2">
                    <div
                      className={`truncate text-xs ${
                        conv.unread_count > 0 ? 'text-whatsapp-text font-medium' : 'text-whatsapp-text-secondary'
                      }`}
                    >
                      {renderMessagePreview(conv)}
                    </div>

                    {conv.unread_count > 0 && (
                      <div className="min-w-5 h-5 px-1.5 bg-whatsapp-unread rounded-full flex items-center justify-center flex-shrink-0 shadow-sm animate-pulse">
                        <span className="text-white text-[10px] font-bold leading-none">{conv.unread_count}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {filteredConversations.length === 0 && (
          <div className="px-6 py-16 text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-whatsapp-search-bg flex items-center justify-center">
              <span className="material-symbols-outlined text-whatsapp-text-secondary/50" style={{ fontSize: '32px' }}>
                chat_bubble
              </span>
            </div>
            <p className="text-whatsapp-text-secondary font-medium text-sm">No conversations found</p>
          </div>
        )}
      </div>
    </aside>
  );
}

