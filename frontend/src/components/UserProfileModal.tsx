import { useState, useEffect } from 'react';
import { profileAPI, friendsAPI, chatAPI } from '../api/client';
import { useChatStore } from '../store/chatStore';
import type { PublicProfile } from '../api/types';

interface UserProfileModalProps {
  userId: string | null;
  onClose: () => void;
}

export default function UserProfileModal({ userId, onClose }: UserProfileModalProps) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSendingRequest, setIsSendingRequest] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const fetchConversations = useChatStore((s) => s.fetchConversations);

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      return;
    }

    const fetchProfile = async () => {
      setIsLoading(true);
      try {
        const data = await profileAPI.getPublicProfile(userId);
        setProfile(data);
      } catch {
        setProfile(null);
      } finally {
        setIsLoading(false);
      }
    };

    fetchProfile();
  }, [userId]);

  const handleSendFriendRequest = async () => {
    if (!userId) return;
    setIsSendingRequest(true);
    try {
      await friendsAPI.sendRequest(userId);
      setRequestSent(true);
      setProfile((prev) => prev ? { ...prev, has_pending_request: true } : prev);
    } catch {
      // silent fail
    } finally {
      setIsSendingRequest(false);
    }
  };

  const handleStartChat = async () => {
    if (!userId) return;
    try {
      const conv = await chatAPI.createConversation({
        type: 'DIRECT',
        recipient_id: userId,
      });
      await fetchConversations();
      selectConversation(conv.id);
      onClose();
    } catch {
      // silent fail
    }
  };

  const getAvatarUrl = (p: PublicProfile) => {
    if (p.avatar) {
      return p.avatar.startsWith('http') ? p.avatar : `${window.location.origin}${p.avatar}`;
    }
    return null;
  };

  const getInitials = (p: PublicProfile) => {
    return (p.first_name?.[0] || '') + (p.last_name?.[0] || '');
  };

  const formatJoinDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  };

  if (!userId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 w-8 h-8 rounded-full bg-surface-container/80 flex items-center justify-center hover:bg-surface-container-high transition-colors"
        >
          <span className="material-symbols-outlined text-on-surface-variant text-[20px]">close</span>
        </button>

        {isLoading ? (
          <div className="p-12 flex items-center justify-center">
            <span className="material-symbols-outlined text-[48px] text-on-surface-variant animate-spin">
              progress_activity
            </span>
          </div>
        ) : profile ? (
          <>
            {/* Header with avatar */}
            <div className="bg-primary-container px-6 pt-8 pb-12 text-center relative">
              <div className="relative inline-block">
                {getAvatarUrl(profile) ? (
                  <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-surface-container-lowest">
                    <img alt={profile.display_name} className="w-full h-full object-cover" src={getAvatarUrl(profile)!} />
                  </div>
                ) : (
                  <div className="w-24 h-24 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center text-3xl font-semibold border-4 border-surface-container-lowest">
                    {getInitials(profile)}
                  </div>
                )}
                {profile.is_online && (
                  <div className="absolute bottom-1 right-1 w-4 h-4 bg-green-500 border-2 border-surface-container-lowest rounded-full" />
                )}
              </div>
            </div>

            {/* Profile info */}
            <div className="px-6 -mt-4 relative z-10">
              <div className="text-center mb-4">
                <h2 className="font-headline-md text-on-surface" style={{ fontSize: '22px', fontWeight: 600 }}>
                  {profile.display_name}
                </h2>
                <p className="font-body-md text-on-surface-variant mt-1" style={{ fontSize: '14px' }}>
                  {profile.email}
                </p>
                <p className="font-label-sm text-on-surface-variant mt-1" style={{ fontSize: '12px' }}>
                  {profile.is_online ? (
                    <span className="text-green-600 dark:text-green-400">Online now</span>
                  ) : profile.last_seen ? (
                    <>Last seen {formatLastSeen(profile.last_seen)}</>
                  ) : (
                    <span className="opacity-50">Offline</span>
                  )}
                </p>
              </div>

              {/* About */}
              {profile.about && profile.about !== "Hey there! I am using Streams." && (
                <div className="mb-4 p-3 bg-surface-container-low rounded-lg">
                  <p className="font-label-sm text-on-surface-variant mb-1" style={{ fontSize: '11px', letterSpacing: '0.03em' }}>
                    About
                  </p>
                  <p className="font-body-md text-on-surface" style={{ fontSize: '14px' }}>
                    {profile.about}
                  </p>
                </div>
              )}

              {/* Stats */}
              <div className="flex justify-center gap-6 mb-4 py-3 border-y border-outline-variant">
                <div className="text-center">
                  <p className="font-label-sm text-on-surface-variant" style={{ fontSize: '11px', letterSpacing: '0.03em' }}>
                    Member since
                  </p>
                  <p className="font-label-lg text-on-surface" style={{ fontSize: '13px', fontWeight: 600 }}>
                    {formatJoinDate(profile.created)}
                  </p>
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex gap-3 pb-6">
                <button
                  onClick={handleStartChat}
                  className="flex-1 flex items-center justify-center gap-2 bg-primary text-on-primary font-label-lg py-2.5 rounded-lg hover:bg-primary/90 transition-colors"
                  style={{ fontSize: '14px', fontWeight: 600 }}
                >
                  <span className="material-symbols-outlined text-[18px]">chat</span>
                  Message
                </button>
                {!profile.is_friend && !profile.has_pending_request && !requestSent && (
                  <button
                    onClick={handleSendFriendRequest}
                    disabled={isSendingRequest}
                    className="flex-1 flex items-center justify-center gap-2 bg-secondary-container text-on-secondary-container font-label-lg py-2.5 rounded-lg hover:opacity-80 transition-opacity disabled:opacity-50"
                    style={{ fontSize: '14px', fontWeight: 600 }}
                  >
                    {isSendingRequest ? (
                      <span className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
                    ) : (
                      <span className="material-symbols-outlined text-[18px]">person_add</span>
                    )}
                    Add Friend
                  </button>
                )}
                {(profile.is_friend || requestSent) && (
                  <div className="flex-1 flex items-center justify-center gap-2 bg-surface-container border border-outline-variant text-on-surface-variant font-label-lg py-2.5 rounded-lg" style={{ fontSize: '14px', fontWeight: 600 }}>
                    <span className="material-symbols-outlined text-[18px]">
                      {profile.is_friend ? 'people' : 'schedule'}
                    </span>
                    {profile.is_friend ? 'Friends' : 'Request Sent'}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="p-12 text-center">
            <span className="material-symbols-outlined text-[48px] text-on-surface-variant opacity-30">person_off</span>
            <p className="text-on-surface-variant mt-3" style={{ fontSize: '16px' }}>User not found</p>
          </div>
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
