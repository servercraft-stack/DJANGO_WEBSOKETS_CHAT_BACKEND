import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import SideNavBar from '../components/SideNavBar';
import ConversationList from '../components/ConversationList';
import ChatWindow from '../components/ChatWindow';
import ErrorBoundary from '../components/ErrorBoundary';
import NewConversationModal from '../components/NewConversationModal';
import SettingsPanel from '../components/SettingsPanel';
import ContactsPanel from '../components/ContactsPanel';
import FriendsPanel from '../components/FriendsPanel';
import UserProfileModal from '../components/UserProfileModal';
import { useChatStore } from '../store/chatStore';
import { useWebSocket } from '../hooks/useWebSocket';
import { friendsAPI } from '../api/client';

function useActiveTab(): [string, (tab: string) => void] {
  const location = useLocation();
  const navigate = useNavigate();

  const tabFromPath = location.pathname.startsWith('/contacts')
    ? 'contacts'
    : location.pathname.startsWith('/friends')
      ? 'friends'
      : location.pathname.startsWith('/settings')
        ? 'settings'
        : location.pathname.startsWith('/admin')
          ? 'admin'
          : 'chats';

  const setTab = useCallback(
    (tab: string) => {
      if (tab === 'admin') navigate('/admin', { replace: true });
      else if (tab === 'chats') navigate('/chat', { replace: true });
      else navigate(`/${tab}`, { replace: true });
    },
    [navigate],
  );

  return [tabFromPath, setTab];
}

export default function ChatPage() {
  const { conversationId: urlConversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useActiveTab();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [pendingRequestCount, setPendingRequestCount] = useState(0);
  const [viewingProfileUserId, setViewingProfileUserId] = useState<string | null>(null);
  const fetchConversations = useChatStore((s) => s.fetchConversations);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const { sendMessage, sendTyping, markRead } = useWebSocket();

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  // Fetch pending friend request count
  const fetchPendingCount = useCallback(async () => {
    try {
      const data = await friendsAPI.getPendingRequests();
      setPendingRequestCount(data.count || 0);
    } catch {
      // silent fail
    }
  }, []);

  useEffect(() => {
    fetchPendingCount();
    const interval = setInterval(fetchPendingCount, 30000);
    return () => clearInterval(interval);
  }, [fetchPendingCount]);

  // Listen for navigate-to-friends event from toast notifications
  useEffect(() => {
    const handleNavigate = () => setActiveTab('friends');
    window.addEventListener('navigate-to-friends', handleNavigate);
    return () => window.removeEventListener('navigate-to-friends', handleNavigate);
  }, [setActiveTab]);

  // Refresh pending count immediately when a friend request arrives via WebSocket
  useEffect(() => {
    const handleFriendRequest = () => fetchPendingCount();
    window.addEventListener('friend-request-received', handleFriendRequest);
    return () => window.removeEventListener('friend-request-received', handleFriendRequest);
  }, [fetchPendingCount]);

  // When URL has a conversationId, select it in the store
  useEffect(() => {
    if (urlConversationId) {
      selectConversation(urlConversationId);
      markRead(urlConversationId);
    }
  }, [urlConversationId, selectConversation, markRead]);

  const handleSelectConversation = (id: string) => {
    navigate(`/chat/${id}`, { replace: false });
  };

  const handleConversationCreated = (id: string) => {
    navigate(`/chat/${id}`);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex">
      <SideNavBar activeTab={activeTab} onTabChange={setActiveTab} pendingRequestCount={pendingRequestCount} />
      {activeTab === 'settings' ? (
        <SettingsPanel />
      ) : activeTab === 'contacts' ? (
        <ContactsPanel onConversationCreated={handleConversationCreated} onProfileClick={setViewingProfileUserId} />
      ) : activeTab === 'friends' ? (
        <FriendsPanel onConversationCreated={handleConversationCreated} />
      ) : (
        <>
          <ConversationList
            onSelectConversation={handleSelectConversation}
            onNewChat={() => setIsModalOpen(true)}
          />
          <ErrorBoundary fallbackLabel="Chat failed to load">
            <ChatWindow onSendMessage={sendMessage} onTyping={sendTyping} onMarkRead={markRead} />
          </ErrorBoundary>
        </>
      )}
      <UserProfileModal userId={viewingProfileUserId} onClose={() => setViewingProfileUserId(null)} />
      <NewConversationModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onConversationCreated={handleConversationCreated}
      />
    </div>
  );
}
