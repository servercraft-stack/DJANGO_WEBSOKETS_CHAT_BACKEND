import { useState, useEffect, useRef, useCallback } from 'react';
import { friendsAPI, chatAPI } from '../api/client';
import { useChatStore } from '../store/chatStore';
import type { Friend, FriendRequest, User } from '../api/types';

interface FriendsPanelProps {
  onConversationCreated: (id: string) => void;
}

export default function FriendsPanel({ onConversationCreated }: FriendsPanelProps) {
  const [query, setQuery] = useState('');
  const [friends, setFriends] = useState<Friend[]>([]);
  const [pendingRequests, setPendingRequests] = useState<FriendRequest[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'friends' | 'pending'>('friends');
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const fetchConversations = useChatStore((s) => s.fetchConversations);

  const fetchFriends = useCallback(async (search?: string) => {
    setIsLoading(true);
    try {
      const data = await friendsAPI.getFriends(search || undefined);
      setFriends(data.results || []);
    } catch {
      setFriends([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchPending = useCallback(async () => {
    try {
      const data = await friendsAPI.getPendingRequests();
      setPendingRequests(data.results || []);
    } catch {
      setPendingRequests([]);
    }
  }, []);

  useEffect(() => {
    fetchFriends();
    fetchPending();
  }, [fetchFriends, fetchPending]);

  const handleQueryChange = (value: string) => {
    setQuery(value);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => fetchFriends(value), 300);
  };

  const handleRemoveFriend = async (friendshipId: string) => {
    setRemovingId(friendshipId);
    try {
      await friendsAPI.removeFriend(friendshipId);
      setFriends((prev) => prev.filter((f) => f.friendship_id !== friendshipId));
    } catch {
      // silent fail
    } finally {
      setRemovingId(null);
    }
  };

  const handleAcceptRequest = async (requestId: string) => {
    setProcessingRequestId(requestId);
    try {
      await friendsAPI.acceptRequest(requestId);
      setPendingRequests((prev) => prev.filter((r) => r.id !== requestId));
      // Refresh friends list to show the new friend
      fetchFriends(query || undefined);
    } catch {
      // silent fail
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleRejectRequest = async (requestId: string) => {
    setProcessingRequestId(requestId);
    try {
      await friendsAPI.rejectRequest(requestId);
      setPendingRequests((prev) => prev.filter((r) => r.id !== requestId));
    } catch {
      // silent fail
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleStartChat = async (user: User) => {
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
        <span className="material-symbols-outlined text-on-surface mr-3 text-[24px]">people</span>
        <h1 className="font-headline-md text-on-surface" style={{ fontSize: '24px', lineHeight: '32px', fontWeight: 600 }}>
          Friends
        </h1>
        <span className="ml-3 font-label-sm text-on-surface-variant" style={{ fontSize: '11px', letterSpacing: '0.03em' }}>
          {friends.length} friend{friends.length !== 1 ? 's' : ''}
        </span>
      </header>

      {/* Sub-tabs: Friends / Pending */}
      <div className="px-6 pt-4 pb-2 flex gap-2">
        <button
          onClick={() => setActiveSubTab('friends')}
          className={`px-4 py-1.5 rounded-full font-label-md text-label-md transition-colors ${
            activeSubTab === 'friends'
              ? 'bg-primary text-on-primary'
              : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container border border-outline-variant'
          }`}
        >
          Friends
        </button>
        <button
          onClick={() => setActiveSubTab('pending')}
          className={`px-4 py-1.5 rounded-full font-label-md text-label-md transition-colors relative ${
            activeSubTab === 'pending'
              ? 'bg-primary text-on-primary'
              : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container border border-outline-variant'
          }`}
        >
          Pending
          {pendingRequests.length > 0 && (
            <span className="ml-1.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-error text-on-error text-[10px] font-semibold">
              {pendingRequests.length}
            </span>
          )}
        </button>
      </div>

      {/* Search — only for friends tab */}
      {activeSubTab === 'friends' && (
        <div className="px-6 py-3 border-b border-surface-variant">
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
              placeholder="Search friends by name..."
            />
            {isLoading && (
              <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px] animate-spin">
                progress_activity
              </span>
            )}
          </div>
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {activeSubTab === 'friends' ? (
          /* Friends Grid */
          friends.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {friends.map((f) => {
                const user = f.friend;
                const avatarUrl = getAvatarUrl(user);
                const isRemoving = removingId === f.friendship_id;
                return (
                  <div
                    key={f.friendship_id}
                    className="bg-surface-container-lowest rounded-xl border border-outline-variant p-5 flex flex-col items-center text-center hover:shadow-md transition-shadow"
                  >
                    {/* Avatar */}
                    <div className="relative mb-3">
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

                    {/* Name */}
                    <h3 className="font-label-lg text-on-surface truncate w-full" style={{ fontSize: '14px', fontWeight: 600 }}>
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
                    </p>

                    {/* Actions */}
                    <div className="mt-3 w-full flex gap-2">
                      <button
                        onClick={() => handleStartChat(user)}
                        className="flex-1 flex items-center justify-center gap-2 bg-primary text-on-primary font-label-lg py-2 rounded-lg hover:bg-primary/90 transition-colors"
                        style={{ fontSize: '13px', fontWeight: 600 }}
                      >
                        <span className="material-symbols-outlined text-[18px]">chat</span>
                        Message
                      </button>
                      <button
                        onClick={() => handleRemoveFriend(f.friendship_id)}
                        disabled={isRemoving}
                        className="flex items-center justify-center bg-error-container text-on-error-container font-label-lg px-3 py-2 rounded-lg hover:opacity-80 transition-opacity disabled:opacity-50"
                        title="Remove friend"
                      >
                        {isRemoving ? (
                          <span className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
                        ) : (
                          <span className="material-symbols-outlined text-[18px]">person_remove</span>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : !isLoading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <span className="material-symbols-outlined text-[64px] text-on-surface-variant opacity-30">people</span>
              <p className="text-on-surface-variant mt-3" style={{ fontSize: '16px' }}>
                {query ? `No friends found for "${query}"` : 'No friends yet'}
              </p>
              <p className="text-on-surface-variant opacity-60 mt-1" style={{ fontSize: '14px' }}>
                {query ? 'Try a different search term' : 'Add friends from the Contacts tab'}
              </p>
            </div>
          ) : null
        ) : (
          /* Pending Requests */
          pendingRequests.length > 0 ? (
            <div className="flex flex-col gap-3">
              {pendingRequests.map((req) => {
                const user = req.from_user;
                const avatarUrl = getAvatarUrl(user);
                const isProcessing = processingRequestId === req.id;
                return (
                  <div
                    key={req.id}
                    className="bg-surface-container-lowest rounded-xl border border-outline-variant p-4 flex items-center gap-4 hover:shadow-sm transition-shadow"
                  >
                    {/* Avatar */}
                    <div className="relative flex-shrink-0">
                      {avatarUrl ? (
                        <div className="w-12 h-12 rounded-full overflow-hidden">
                          <img alt={user.display_name} className="w-full h-full object-cover" src={avatarUrl} />
                        </div>
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center" style={{ fontSize: '20px', fontWeight: 600 }}>
                          {getInitials(user)}
                        </div>
                      )}
                      {user.is_online && (
                        <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-surface-container-lowest rounded-full" />
                      )}
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <h3 className="font-label-lg text-on-surface truncate" style={{ fontSize: '14px', fontWeight: 600 }}>
                        {user.display_name}
                      </h3>
                      <p className="font-body-md text-on-surface-variant truncate" style={{ fontSize: '13px' }}>
                        {user.email}
                      </p>
                      <p className="font-label-sm text-on-surface-variant mt-0.5" style={{ fontSize: '11px', letterSpacing: '0.03em' }}>
                        Sent {formatLastSeen(req.created_at)}
                      </p>
                    </div>

                    {/* Actions */}
                    <div className="flex gap-2 flex-shrink-0">
                      <button
                        onClick={() => handleAcceptRequest(req.id)}
                        disabled={isProcessing}
                        className="flex items-center justify-center gap-1 bg-primary text-on-primary font-label-lg px-4 py-2 rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50"
                        style={{ fontSize: '13px', fontWeight: 600 }}
                      >
                        {isProcessing ? (
                          <span className="material-symbols-outlined text-[16px] animate-spin">progress_activity</span>
                        ) : (
                          <span className="material-symbols-outlined text-[16px]">check</span>
                        )}
                        Accept
                      </button>
                      <button
                        onClick={() => handleRejectRequest(req.id)}
                        disabled={isProcessing}
                        className="flex items-center justify-center gap-1 bg-surface-container text-on-surface-variant border border-outline-variant font-label-lg px-4 py-2 rounded-lg hover:bg-surface-container-high transition-colors disabled:opacity-50"
                        style={{ fontSize: '13px', fontWeight: 600 }}
                      >
                        <span className="material-symbols-outlined text-[16px]">close</span>
                        Decline
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-20">
              <span className="material-symbols-outlined text-[64px] text-on-surface-variant opacity-30">mark_email_read</span>
              <p className="text-on-surface-variant mt-3" style={{ fontSize: '16px' }}>
                No pending requests
              </p>
              <p className="text-on-surface-variant opacity-60 mt-1" style={{ fontSize: '14px' }}>
                Friend requests from others will appear here
              </p>
            </div>
          )
        )}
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
