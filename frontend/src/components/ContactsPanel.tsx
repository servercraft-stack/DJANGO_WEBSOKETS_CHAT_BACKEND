import { useState, useEffect, useRef, useCallback } from 'react';
import { chatAPI, friendsAPI } from '../api/client';
import { useChatStore } from '../store/chatStore';
import type { User } from '../api/types';

interface ContactsPanelProps {
  onConversationCreated: (id: string) => void;
  onProfileClick?: (userId: string) => void;
}

interface FriendshipStatus {
  is_friend: boolean;
  has_pending_request: boolean;
}

export default function ContactsPanel({ onConversationCreated, onProfileClick }: ContactsPanelProps) {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [friendshipMap, setFriendshipMap] = useState<Record<string, FriendshipStatus>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [sendingFriendId, setSendingFriendId] = useState<string | null>(null);
  const [friendRequestSent, setFriendRequestSent] = useState<Set<string>>(new Set());
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const fetchConversations = useChatStore((s) => s.fetchConversations);

  const fetchFriendshipStatus = useCallback(async (userList: User[]) => {
    if (userList.length === 0) return;
    try {
      const data = await friendsAPI.getFriendshipStatus(userList.map((u) => u.id));
      setFriendshipMap(data.data || {});
    } catch {
      // silent fail
    }
  }, []);

  const searchUsers = useCallback(async (q: string) => {
    setIsLoading(true);
    try {
      const data = await chatAPI.getUsers(q || undefined);
      const userList = data.results || data || [];
      setUsers(userList);
      await fetchFriendshipStatus(userList);
    } catch {
      setUsers([]);
    } finally {
      setIsLoading(false);
    }
  }, [fetchFriendshipStatus]);

  // Load all users on mount
  useEffect(() => {
    searchUsers('');
  }, [searchUsers]);

  const handleQueryChange = (value: string) => {
    setQuery(value);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => searchUsers(value), 300);
  };

  const handleStartChat = async (user: User) => {
    setCreatingId(user.id);
    try {
      const conv = await chatAPI.createConversation({
        type: 'DIRECT',
        recipient_id: user.id,
      });
      await fetchConversations();
      selectConversation(conv.id);
      onConversationCreated(conv.id);
    } catch {
      // silent fail
    } finally {
      setCreatingId(null);
    }
  };

  const handleSendFriendRequest = async (user: User) => {
    setSendingFriendId(user.id);
    try {
      await friendsAPI.sendRequest(user.id);
      setFriendRequestSent((prev) => new Set(prev).add(user.id));
      setFriendshipMap((prev) => ({
        ...prev,
        [user.id]: { is_friend: false, has_pending_request: true },
      }));
    } catch {
      // silent fail
    } finally {
      setSendingFriendId(null);
    }
  };

  const getAvatarUrl = (user: User) => {
    if (user.avatar) {
      return user.avatar.startsWith('http') ? user.avatar : `${window.location.origin}${user.avatar}`;
    }
    return null;
  };

  const getInitials = (user: User) => {
    return (user.first_name?.[0] || '') + (user.last_name?.[0] || '');
  };

  return (
    <div className="flex-1 flex flex-col bg-surface-bright min-w-0 relative z-0 overflow-hidden">
      {/* Header */}
      <header className="bg-surface-bright dark:bg-surface-dim border-b border-outline-variant flex items-center w-full px-6 h-16 flex-shrink-0 z-10">
        <span className="material-symbols-outlined text-on-surface mr-3 text-[24px]">group</span>
        <h1 className="font-headline-md text-on-surface" style={{ fontSize: '24px', lineHeight: '32px', fontWeight: 600 }}>
          Contacts
        </h1>
        <span className="ml-3 font-label-sm text-on-surface-variant" style={{ fontSize: '11px', letterSpacing: '0.03em' }}>
          {users.length} user{users.length !== 1 ? 's' : ''}
        </span>
      </header>

      {/* Search */}
      <div className="px-6 py-4 border-b border-surface-variant">
        <div className="relative">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]">
            search
          </span>
          <input
            type="text"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            className="w-full bg-surface-container-low border-none rounded-full py-2.5 pl-10 pr-4 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:outline-none transition-shadow"
            style={{ fontSize: '14px', lineHeight: '20px' }}
            placeholder="Search by name or email..."
          />
          {isLoading && (
            <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px] animate-spin">
              progress_activity
            </span>
          )}
        </div>
      </div>

      {/* User Grid */}
      <div className="flex-1 overflow-y-auto p-6">
        {users.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {users.map((user) => {
              const avatarUrl = getAvatarUrl(user);
              const isCreating = creatingId === user.id;
              const status = friendshipMap[user.id];
              const isFriend = status?.is_friend || false;
              const hasPending = status?.has_pending_request || friendRequestSent.has(user.id);

              return (
                <div
                  key={user.id}
                  className="bg-surface-container-lowest rounded-xl border border-outline-variant p-5 flex flex-col items-center text-center hover:shadow-md transition-shadow"
                >
                  {/* Avatar — clickable for profile */}
                  <div
                    className="relative mb-3 cursor-pointer"
                    onClick={() => onProfileClick?.(user.id)}
                  >
                    {avatarUrl ? (
                      <div className="w-16 h-16 rounded-full overflow-hidden">
                        <img alt={user.display_name} className="w-full h-full object-cover" src={avatarUrl} />
                      </div>
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center text-xl font-semibold">
                        {getInitials(user)}
                      </div>
                    )}
                    {user.is_online && (
                      <div className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-green-500 border-2 border-surface-container-lowest rounded-full" />
                    )}
                  </div>

                  {/* Name — clickable for profile */}
                  <h3
                    className="font-label-lg text-on-surface truncate w-full cursor-pointer hover:underline"
                    style={{ fontSize: '14px', fontWeight: 600 }}
                    onClick={() => onProfileClick?.(user.id)}
                  >
                    {user.display_name}
                  </h3>

                  {/* Email */}
                  <p className="font-body-md text-on-surface-variant truncate w-full mt-0.5" style={{ fontSize: '13px' }}>
                    {user.email}
                  </p>

                  {/* About */}
                  {user.about && user.about !== "Hey there! I am using Streams." && (
                    <p className="font-body-md text-on-surface-variant truncate w-full mt-1 opacity-70" style={{ fontSize: '12px' }}>
                      {user.about}
                    </p>
                  )}

                  {/* Status */}
                  <p className="font-label-sm mt-2" style={{ fontSize: '11px', letterSpacing: '0.03em' }}>
                    {user.is_online ? (
                      <span className="text-green-600 dark:text-green-400">Online</span>
                    ) : user.last_seen ? (
                      <span className="text-on-surface-variant">
                        Last seen {formatLastSeen(user.last_seen)}
                      </span>
                    ) : (
                      <span className="text-on-surface-variant opacity-50">Offline</span>
                    )}
                    {isFriend && (
                      <span className="ml-2 text-primary font-semibold">• Friends</span>
                    )}
                  </p>

                  {/* Actions */}
                  <div className="mt-3 w-full flex gap-2">
                    {isFriend ? (
                      <button
                        onClick={() => handleStartChat(user)}
                        disabled={isCreating}
                        className="flex-1 flex items-center justify-center gap-2 bg-primary text-on-primary font-label-lg py-2 rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        style={{ fontSize: '13px', fontWeight: 600 }}
                      >
                        {isCreating ? (
                          <span className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
                        ) : (
                          <span className="material-symbols-outlined text-[18px]">chat</span>
                        )}
                        {isCreating ? 'Starting...' : 'Message'}
                      </button>
                    ) : !hasPending ? (
                      <button
                        onClick={() => handleSendFriendRequest(user)}
                        disabled={sendingFriendId === user.id}
                        className="flex-1 flex items-center justify-center gap-1 bg-secondary-container text-on-secondary-container font-label-lg py-2 rounded-lg hover:opacity-80 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Send friend request"
                      >
                        {sendingFriendId === user.id ? (
                          <span className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
                        ) : (
                          <span className="material-symbols-outlined text-[18px]">person_add</span>
                        )}
                        {sendingFriendId === user.id ? 'Sending...' : 'Add Friend'}
                      </button>
                    ) : (
                      <div
                        className="flex-1 flex items-center justify-center gap-1 bg-surface-container border border-outline-variant rounded-lg py-2"
                        title="Friend request pending"
                      >
                        <span className="material-symbols-outlined text-[18px] text-on-surface-variant">schedule</span>
                        <span className="font-label-md text-on-surface-variant" style={{ fontSize: '13px', fontWeight: 600 }}>Request Pending</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : !isLoading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <span className="material-symbols-outlined text-[64px] text-on-surface-variant opacity-30">person_search</span>
            <p className="text-on-surface-variant mt-3" style={{ fontSize: '16px' }}>
              {query ? `No users found for "${query}"` : 'No other users yet'}
            </p>
            <p className="text-on-surface-variant opacity-60 mt-1" style={{ fontSize: '14px' }}>
              {query ? 'Try a different search term' : 'Invite people to join Streams'}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function formatLastSeen(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHrs = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHrs < 24) return `${diffHrs}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
