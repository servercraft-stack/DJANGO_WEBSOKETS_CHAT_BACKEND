import { useEffect, useMemo, useState } from 'react';

interface TypingUser {
  userId: string;
  displayName: string;
  activity?: string;
}

interface TypingIndicatorProps {
  users: TypingUser[];
}

export default function TypingIndicator({ users }: TypingIndicatorProps) {
  const [visibleUsers, setVisibleUsers] = useState<TypingUser[]>(users);
  const [isLeaving, setIsLeaving] = useState(false);

  useEffect(() => {
    if (users.length) {
      setVisibleUsers(users);
      setIsLeaving(false);
      return;
    }
    if (!visibleUsers.length) return;
    setIsLeaving(true);
    const timeout = window.setTimeout(() => {
      setVisibleUsers([]);
      setIsLeaving(false);
    }, 180);
    return () => window.clearTimeout(timeout);
  }, [users, visibleUsers.length]);

  const label = useMemo(() => {
    const names = visibleUsers.map((user) => user.displayName);
    if (!names.length) return '';
    if (visibleUsers[0].activity === 'recording_audio') return `${names[0]} is recording audio`;
    if (names.length === 1) return `${names[0]} is typing`;
    if (names.length === 2) return `${names[0]} and ${names[1]} are typing`;
    return `${names[0]} and ${names.length - 1} others are typing`;
  }, [visibleUsers]);

  const isVisible = visibleUsers.length > 0;
  return (
    <div className={`typing-indicator-slot ${isVisible ? 'is-visible' : ''} ${isLeaving ? 'is-leaving' : ''}`}>
      <div className="typing-indicator" role="status" aria-live="polite" aria-label={label}>
        <div className="typing-indicator__bubble" aria-hidden="true"><span /><span /><span /></div>
        <span className="typing-indicator__label">{label}</span>
      </div>
    </div>
  );
}
