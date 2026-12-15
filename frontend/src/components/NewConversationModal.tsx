import { useState, useEffect, useRef, useCallback } from 'react';
import { chatAPI } from '../api/client';
import { useChatStore } from '../store/chatStore';
import { useAuthStore } from '../store/authStore';
import type { User } from '../api/types';

interface NewConversationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConversationCreated: (conversationId: string) => void;
}

export default function NewConversationModal({
  isOpen,
  onClose,
  onConversationCreated,
}: NewConversationModalProps) {
  const [mode, setMode] = useState<'direct' | 'group'>('direct');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<User[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<User[]>([]);
  const [groupName, setGroupName] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentUser = useAuthStore((s) => s.user);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const fetchConversations = useChatStore((s) => s.fetchConversations);

  // Focus input on open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen]);

  // Reset state on close
  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setResults([]);
      setSelectedUsers([]);
      setGroupName('');
      setError('');
      setMode('direct');
    }
  }, [isOpen]);

  // Debounced user search
  const searchUsers = useCallback(async (q: string) => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    setIsSearching(true);
    try {
      const data = await chatAPI.getUsers(q);
      const users = (data.results || data || []).filter(
        (u: User) => u.id !== currentUser?.id
      );
      setResults(users);
    } catch {
      setResults([]);
    } finally {
      setIsSearching(false);
    }
  }, [currentUser?.id]);

  const handleQueryChange = (value: string) => {
    setQuery(value);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => searchUsers(value), 300);
  };

  const toggleUser = (user: User) => {
    if (mode === 'direct') {
      // In direct mode, select immediately
      handleCreateDirect(user);
      return;
    }
    // In group mode, toggle selection
    setSelectedUsers((prev) =>
      prev.some((u) => u.id === user.id)
        ? prev.filter((u) => u.id !== user.id)
        : [...prev, user]
    );
    setQuery('');
    setResults([]);
  };

  const removeUser = (userId: string) => {
    setSelectedUsers((prev) => prev.filter((u) => u.id !== userId));
  };

  const handleCreateDirect = async (recipient: User) => {
    setIsCreating(true);
    setError('');
    try {
      const conv = await chatAPI.createConversation({
        type: 'DIRECT',
        recipient_id: recipient.id,
      });
      await fetchConversations();
      selectConversation(conv.id);
      onConversationCreated(conv.id);
      onClose();
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string> } })?.response?.data;
      setError(data ? Object.values(data).flat().join(' ') : 'Failed to create conversation');
    } finally {
      setIsCreating(false);
    }
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      setError('Group name is required');
      return;
    }
    if (selectedUsers.length === 0) {
      setError('Add at least one participant');
      return;
    }
    setIsCreating(true);
    setError('');
    try {
      const conv = await chatAPI.createConversation({
        type: 'GROUP',
        title: groupName.trim(),
        participant_ids: selectedUsers.map((u) => u.id),
      });
      await fetchConversations();
      selectConversation(conv.id);
      onConversationCreated(conv.id);
      onClose();
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string> } })?.response?.data;
      setError(data ? Object.values(data).flat().join(' ') : 'Failed to create group');
    } finally {
      setIsCreating(false);
    }
  };

  const getInitials = (user: User) => {
    return (user.first_name?.[0] || '') + (user.last_name?.[0] || '');
  };

  const getAvatarUrl = (user: User) => {
    if (user.avatar) {
      return user.avatar.startsWith('http') ? user.avatar : `${window.location.origin}${user.avatar}`;
    }
    return null;
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 transition-opacity"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-surface-container-lowest rounded-xl shadow-xl w-full max-w-md mx-4 overflow-hidden border border-outline-variant">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-surface-variant">
          <h2
            className="font-headline-md text-on-surface"
            style={{ fontSize: '20px', lineHeight: '28px', fontWeight: 600 }}
          >
            New conversation
          </h2>
          <button
            onClick={onClose}
            className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Mode Toggle */}
        <div className="px-6 pt-4 flex gap-2">
          <button
            onClick={() => { setMode('direct'); setSelectedUsers([]); setError(''); }}
            className={`px-4 py-1.5 rounded-full font-label-md text-label-md transition-colors ${
              mode === 'direct'
                ? 'bg-secondary-container text-on-secondary-container'
                : 'bg-surface text-on-surface-variant border border-outline-variant hover:bg-surface-container'
            }`}
          >
            Direct message
          </button>
          <button
            onClick={() => { setMode('group'); setError(''); }}
            className={`px-4 py-1.5 rounded-full font-label-md text-label-md transition-colors ${
              mode === 'group'
                ? 'bg-secondary-container text-on-secondary-container'
                : 'bg-surface text-on-surface-variant border border-outline-variant hover:bg-surface-container'
            }`}
          >
            Group chat
          </button>
        </div>

        {/* Group name input (only in group mode) */}
        {mode === 'group' && (
          <div className="px-6 pt-4">
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-2.5 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
              style={{ fontSize: '14px', lineHeight: '20px' }}
              placeholder="Group name..."
            />
          </div>
        )}

        {/* Selected users chips (group mode) */}
        {mode === 'group' && selectedUsers.length > 0 && (
          <div className="px-6 pt-3 flex flex-wrap gap-2">
            {selectedUsers.map((user) => (
              <div
                key={user.id}
                className="flex items-center gap-1.5 bg-secondary-container text-on-secondary-container rounded-full pl-3 pr-1.5 py-1"
              >
                <span className="font-label-md text-label-md">{user.display_name}</span>
                <button
                  onClick={() => removeUser(user.id)}
                  className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-on-secondary-container/20 transition-colors"
                >
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Search Input */}
        <div className="px-6 py-4">
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]">
              search
            </span>
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              className="w-full bg-surface-container-low border-none rounded-full py-2.5 pl-10 pr-4 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:outline-none transition-shadow"
              style={{ fontSize: '14px', lineHeight: '20px' }}
              placeholder={mode === 'direct' ? 'Search by name or email...' : 'Search people to add...'}
            />
            {isSearching && (
              <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px] animate-spin">
                progress_activity
              </span>
            )}
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="px-6 pb-2">
            <p className="text-error text-sm">{error}</p>
          </div>
        )}

        {/* Search Results */}
        <div className="max-h-64 overflow-y-auto">
          {results.length > 0 && (
            <div className="px-6 pb-2">
              <p className="font-label-sm text-on-surface-variant mb-2" style={{ fontSize: '11px', letterSpacing: '0.03em' }}>
                {mode === 'direct' ? 'Select a user' : 'Add participants'}
              </p>
            </div>
          )}
          {results.map((user) => {
            const isSelected = selectedUsers.some((u) => u.id === user.id);
            const avatarUrl = getAvatarUrl(user);
            return (
              <button
                key={user.id}
                onClick={() => toggleUser(user)}
                className={`w-full flex items-center gap-3 px-6 py-3 transition-colors text-left ${
                  isSelected
                    ? 'bg-secondary-container/30'
                    : 'hover:bg-surface-container-low'
                }`}
              >
                {/* Avatar */}
                {avatarUrl ? (
                  <div className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0">
                    <img alt={user.display_name} className="w-full h-full object-cover" src={avatarUrl} />
                  </div>
                ) : (
                  <div className="w-10 h-10 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center flex-shrink-0 text-sm font-semibold">
                    {getInitials(user)}
                  </div>
                )}

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p className="font-label-lg text-on-surface truncate" style={{ fontSize: '14px', fontWeight: 600 }}>
                    {user.display_name}
                  </p>
                  <p className="font-body-md text-on-surface-variant truncate" style={{ fontSize: '13px' }}>
                    {user.email}
                  </p>
                </div>

                {/* Online indicator */}
                {user.is_online && (
                  <div className="w-2.5 h-2.5 bg-green-500 rounded-full flex-shrink-0"></div>
                )}

                {/* Selected check */}
                {isSelected && mode === 'group' && (
                  <span className="material-symbols-outlined text-primary text-[20px]" style={{ fontVariationSettings: "'FILL' 1" }}>
                    check_circle
                  </span>
                )}
              </button>
            );
          })}

          {/* Empty state */}
          {query.length >= 2 && !isSearching && results.length === 0 && (
            <div className="px-6 py-8 text-center">
              <span className="material-symbols-outlined text-[36px] text-on-surface-variant opacity-40">person_search</span>
              <p className="text-on-surface-variant mt-2" style={{ fontSize: '14px' }}>
                No users found for "{query}"
              </p>
            </div>
          )}
        </div>

        {/* Footer — Group create button */}
        {mode === 'group' && (
          <div className="px-6 py-4 border-t border-surface-variant">
            <button
              onClick={handleCreateGroup}
              disabled={isCreating || !groupName.trim() || selectedUsers.length === 0}
              className="w-full bg-primary text-on-primary font-label-lg py-2.5 rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ fontSize: '14px', fontWeight: 600 }}
            >
              {isCreating ? 'Creating...' : `Create group (${selectedUsers.length} member${selectedUsers.length !== 1 ? 's' : ''})`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
