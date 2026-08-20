import { useState, useEffect } from 'react';
import SideNavBar from '../components/SideNavBar';
import ConversationList from '../components/ConversationList';
import ChatWindow from '../components/ChatWindow';
import ErrorBoundary from '../components/ErrorBoundary';
import NewConversationModal from '../components/NewConversationModal';
import SettingsPanel from '../components/SettingsPanel';
import ContactsPanel from '../components/ContactsPanel';
import { useChatStore } from '../store/chatStore';
import { useWebSocket } from '../hooks/useWebSocket';

export default function ChatPage() {
  const [activeTab, setActiveTab] = useState('chats');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const fetchConversations = useChatStore((s) => s.fetchConversations);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const { sendMessage, sendTyping, markRead } = useWebSocket();

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  // Refresh conversations periodically
  useEffect(() => {
    const interval = setInterval(() => {
      fetchConversations();
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchConversations]);

  const handleSelectConversation = (id: string) => {
    selectConversation(id);
    markRead(id);
  };

  const handleConversationCreated = (id: string) => {
    selectConversation(id);
    markRead(id);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex">
      <SideNavBar activeTab={activeTab} onTabChange={setActiveTab} />
      {activeTab === 'settings' ? (
        <SettingsPanel />
      ) : activeTab === 'contacts' ? (
        <ContactsPanel onConversationCreated={handleConversationCreated} />
      ) : (
        <>
          <ConversationList
            onSelectConversation={handleSelectConversation}
            onNewChat={() => setIsModalOpen(true)}
          />
          <ErrorBoundary fallbackLabel="Chat failed to load">
            <ChatWindow onSendMessage={sendMessage} onTyping={sendTyping} />
          </ErrorBoundary>
        </>
      )}
      <NewConversationModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onConversationCreated={handleConversationCreated}
      />
    </div>
  );
}
