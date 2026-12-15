import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { adminAPI } from '../api/client';
import type { AdminConversation, AdminMessagesResponse, AdminStats, Message, MessageStatus } from '../api/types';
import SideNavBar from '../components/SideNavBar';

type Tab = 'dashboard' | 'conversations' | 'users';

export default function AdminPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');

  // ─── Conversations state ──────────────────────────────────
  const [conversations, setConversations] = useState<AdminConversation[]>([]);
  const [convSearch, setConvSearch] = useState('');
  const [convFilter, setConvFilter] = useState('');
  const [selectedConversation, setSelectedConversation] = useState<AdminConversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [activeConversations, setActiveConversations] = useState<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const [isAutoScroll, setIsAutoScroll] = useState(true);

  // ─── Users state ──────────────────────────────────────────
  const [users, setUsers] = useState<AdminConversation['participants']>([]);
  const [userSearch, setUserSearch] = useState('');

  // ─── Stats state ──────────────────────────────────────────
  const [stats, setStats] = useState<AdminStats | null>(null);

  // ─── WebSocket ────────────────────────────────────────────
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watchedConvIdRef = useRef<string | null>(null);

  // ─── Redirect non-admin users ─────────────────────────────
  useEffect(() => {
    if (!user || (!user.is_superuser && user.user_type !== 'admin' && !user.is_staff)) {
      navigate('/login', { replace: true });
    }
  }, [user, navigate]);

  // ─── Fetch conversations ──────────────────────────────────
  const fetchConversations = useCallback(async () => {
    try {
      const res = await adminAPI.getConversations({
        search: convSearch || undefined,
        type: convFilter || undefined,
      });
      setConversations(res.results || []);
    } catch {
      // silent fail
    }
  }, [convSearch, convFilter]);

  useEffect(() => {
    fetchConversations();
    const interval = setInterval(fetchConversations, 15000);
    return () => clearInterval(interval);
  }, [fetchConversations]);

  // ─── Fetch users ──────────────────────────────────────────
  const fetchUsers = useCallback(async () => {
    try {
      const res = await adminAPI.getUsers({ search: userSearch || undefined });
      setUsers(res.results || []);
    } catch {
      // silent fail
    }
  }, [userSearch]);

  useEffect(() => {
    if (activeTab === 'users') fetchUsers();
  }, [activeTab, fetchUsers]);

  // ─── Fetch stats ──────────────────────────────────────────
  const fetchStats = useCallback(async () => {
    try {
      const res = await adminAPI.getStats();
      setStats(res.data);
    } catch {
      // silent fail
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'dashboard') fetchStats();
  }, [activeTab, fetchStats]);

  // ─── Fetch messages for selected conversation ─────────────
  const fetchMessages = useCallback(async (conversationId: string) => {
    setLoadingMessages(true);
    try {
      const res = await adminAPI.getConversationMessages(conversationId);
      const data = res as AdminMessagesResponse;
      setMessages(data.results || []);
    } catch {
      setMessages([]);
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    if (selectedConversation) {
      fetchMessages(selectedConversation.id);
    }
  }, [selectedConversation, fetchMessages]);

  // ─── Auto-scroll on new messages ──────────────────────────
  useEffect(() => {
    if (isAutoScroll && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isAutoScroll]);

  const handleScroll = useCallback(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const { scrollTop, scrollHeight, clientHeight } = container;
    setIsAutoScroll(scrollHeight - scrollTop - clientHeight < 100);
  }, []);

  // ─── WebSocket connection ─────────────────────────────────
  const connectWebSocket = useCallback(() => {
    if (!user) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token = useAuthStore.getState().tokens?.access;
    const wsUrl = `${protocol}//${window.location.host}/ws/admin/monitor/?token=${token}`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('Admin monitor WebSocket connected');
      // Re-subscribe to the currently watched conversation
      if (watchedConvIdRef.current) {
        ws.send(JSON.stringify({ action: 'watch', conversation_id: watchedConvIdRef.current }));
      }
    };

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        const { event: wsEvent, data } = payload;

        switch (wsEvent) {
          case 'message.new': {
            const msg = data as Message;
            // Append to messages if it belongs to the currently watched conversation
            if (msg.conversation_id === watchedConvIdRef.current) {
              setMessages((prev) => {
                if (prev.some((m) => m.id === msg.id)) return prev;
                return [...prev, msg];
              });
            }
            // Mark conversation as having new activity (if not currently viewing it)
            if (msg.conversation_id !== watchedConvIdRef.current) {
              setActiveConversations((prev) => {
                const next = new Set(prev);
                next.add(msg.conversation_id);
                return next;
              });
            }
            // Update conversation list preview
            setConversations((prev) => {
              const idx = prev.findIndex((c) => c.id === msg.conversation_id);
              if (idx >= 0) {
                const updated = { ...prev[idx] };
                updated.last_message = {
                  id: msg.id,
                  sender_id: msg.sender.id,
                  sender_name: msg.sender.display_name,
                  content: msg.content,
                  message_type: msg.message_type,
                  created_at: msg.created_at,
                };
                updated.last_message_at = msg.created_at;
                const newPrev = [...prev];
                newPrev[idx] = updated;
                return newPrev;
              }
              return prev;
            });
            break;
          }
          case 'message.status_update': {
            const statusData = data as {
              message_ids: string[];
              status: MessageStatus['status'];
              user_id: string;
            };
            if (statusData.message_ids?.length) {
              setMessages((prev) =>
                prev.map((msg) => {
                  if (!statusData.message_ids.includes(msg.id)) return msg;
                  return { ...msg, delivery_status: statusData.status };
                })
              );
            }
            break;
          }
          case 'typing.status': {
            // Could display typing indicators here
            break;
          }
          default:
            break;
        }
      } catch {
        // ignore malformed messages
      }
    };

    ws.onclose = () => {
      reconnectTimeoutRef.current = setTimeout(() => {
        connectWebSocket();
      }, 3000);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, [user]);

  useEffect(() => {
    connectWebSocket();
    return () => {
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [connectWebSocket]);

  // ─── Watch / unwatch conversations ────────────────────────
  const watchConversation = useCallback((conversationId: string) => {
    watchedConvIdRef.current = conversationId;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: 'watch', conversation_id: conversationId }));
    }
  }, []);

  const unwatchConversation = useCallback(() => {
    watchedConvIdRef.current = null;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: 'unwatch' }));
    }
  }, []);

  // ─── Select conversation: load history + start watching ───
  const handleSelectConversation = useCallback((conv: AdminConversation) => {
    setSelectedConversation(conv);
    setActiveConversations((prev) => {
      const next = new Set(prev);
      next.delete(conv.id);
      return next;
    });
    fetchMessages(conv.id);
    watchConversation(conv.id);
    setActiveTab('conversations');
  }, [fetchMessages, watchConversation]);

  if (!user?.is_superuser && user?.user_type !== 'admin' && !user?.is_staff) {
    return null;
  }

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-whatsapp-bg">
      <SideNavBar activeTab="admin" onTabChange={() => {}} pendingRequestCount={0} />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="bg-whatsapp-teal text-white px-6 py-4 flex items-center justify-between flex-shrink-0">
          <div>
            <h1 className="text-xl font-bold" style={{ fontSize: '22px', lineHeight: '28px' }}>Admin Monitor</h1>
            <p className="text-white/80 text-sm mt-0.5">Monitor conversations, users, and activity in real-time</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/admin/monitor')}
              className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg text-sm font-medium transition-colors"
            >
              <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>visibility</span>
              Full Monitor
            </button>
          </div>
        </header>

        {/* Tab Navigation */}
        <div className="bg-whatsapp-panel border-b border-whatsapp-border px-6 flex-shrink-0">
          <div className="flex gap-1">
            {([
              { id: 'dashboard' as Tab, label: 'Dashboard', icon: 'dashboard' },
              { id: 'conversations' as Tab, label: 'Conversations', icon: 'chat' },
              { id: 'users' as Tab, label: 'Users', icon: 'people' },
            ]).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium transition-colors border-b-2 ${
                  activeTab === tab.id
                    ? 'border-whatsapp-teal text-whatsapp-teal'
                    : 'border-transparent text-whatsapp-text-secondary hover:text-whatsapp-text'
                }`}
              >
                <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>{tab.icon}</span>
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-hidden">
          {/* ─── Dashboard Tab ──────────────────────────────── */}
          {activeTab === 'dashboard' && (
            <div className="p-6 overflow-y-auto h-full">
              {stats ? (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
                    {[
                      { label: 'Total Conversations', value: stats.total_conversations, icon: 'chat', color: 'text-blue-500', bg: 'bg-blue-50' },
                      { label: 'Total Messages', value: stats.total_messages, icon: 'message', color: 'text-green-500', bg: 'bg-green-50' },
                      { label: 'Total Users', value: stats.total_users, icon: 'people', color: 'text-purple-500', bg: 'bg-purple-50' },
                      { label: 'Active Users', value: stats.active_users, icon: 'person', color: 'text-teal-500', bg: 'bg-teal-50' },
                      { label: 'Group Chats', value: stats.group_conversations, icon: 'group', color: 'text-orange-500', bg: 'bg-orange-50' },
                      { label: 'Direct Messages', value: stats.direct_conversations, icon: 'chat_bubble', color: 'text-pink-500', bg: 'bg-pink-50' },
                    ].map((stat) => (
                      <div key={stat.label} className="bg-whatsapp-panel rounded-xl border border-whatsapp-border p-5 flex items-center gap-4 hover:shadow-sm transition-shadow">
                        <div className={`w-14 h-14 rounded-xl ${stat.bg} flex items-center justify-center`}>
                          <span className={`material-symbols-outlined ${stat.color}`} style={{ fontSize: '28px' }}>
                            {stat.icon}
                          </span>
                        </div>
                        <div>
                          <p className="text-2xl font-bold text-whatsapp-text">{stat.value.toLocaleString()}</p>
                          <p className="text-sm text-whatsapp-text-secondary">{stat.label}</p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Quick actions */}
                  <div className="bg-whatsapp-panel rounded-xl border border-whatsapp-border p-5">
                    <h3 className="text-whatsapp-text font-semibold mb-3">Quick Actions</h3>
                    <div className="flex gap-3">
                      <button
                        onClick={() => setActiveTab('conversations')}
                        className="flex items-center gap-2 px-4 py-2.5 bg-whatsapp-teal text-white rounded-lg text-sm font-medium hover:bg-whatsapp-teal-dark transition-colors"
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>visibility</span>
                        Monitor Conversations
                      </button>
                      <button
                        onClick={() => navigate('/admin/monitor')}
                        className="flex items-center gap-2 px-4 py-2.5 bg-whatsapp-panel-header border border-whatsapp-border text-whatsapp-text rounded-lg text-sm font-medium hover:bg-whatsapp-hover transition-colors"
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>open_in_new</span>
                        Full Monitor Page
                      </button>
                      <button
                        onClick={() => setActiveTab('users')}
                        className="flex items-center gap-2 px-4 py-2.5 bg-whatsapp-panel-header border border-whatsapp-border text-whatsapp-text rounded-lg text-sm font-medium hover:bg-whatsapp-hover transition-colors"
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>people</span>
                        View Users
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-center h-full">
                  <div className="flex items-center gap-3 text-whatsapp-text-secondary">
                    <span className="material-symbols-outlined animate-spin" style={{ fontSize: '20px' }}>progress_activity</span>
                    <span className="text-sm">Loading dashboard...</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ─── Conversations Tab (Two-Pane Live Monitor) ──── */}
          {activeTab === 'conversations' && (
            <div className="flex h-full">
              {/* Left: Conversation List */}
              <div className="w-[380px] bg-whatsapp-panel border-r border-whatsapp-border flex flex-col flex-shrink-0">
                {/* Search */}
                <div className="p-3 border-b border-whatsapp-border">
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-whatsapp-text-secondary" style={{ fontSize: '18px' }}>search</span>
                    <input
                      type="text"
                      placeholder="Search conversations..."
                      value={convSearch}
                      onChange={(e) => setConvSearch(e.target.value)}
                      className="w-full bg-whatsapp-search-bg border border-whatsapp-border rounded-lg pl-9 pr-3 py-2 text-sm text-whatsapp-text placeholder:text-whatsapp-text-secondary focus:outline-none focus:ring-1 focus:ring-whatsapp-teal"
                    />
                  </div>
                  <div className="flex gap-2 mt-2">
                    <select
                      value={convFilter}
                      onChange={(e) => setConvFilter(e.target.value)}
                      className="bg-whatsapp-search-bg border border-whatsapp-border rounded-lg px-2 py-1 text-xs text-whatsapp-text focus:outline-none"
                    >
                      <option value="">All Types</option>
                      <option value="DIRECT">Direct</option>
                      <option value="GROUP">Group</option>
                    </select>
                    <span className="text-[10px] text-whatsapp-text-secondary self-center ml-auto">
                      {conversations.length} conversations
                    </span>
                  </div>
                </div>

                {/* Conversation List */}
                <div className="flex-1 overflow-y-auto">
                  {conversations.map((conv) => {
                    const isSelected = selectedConversation?.id === conv.id;
                    const hasActivity = activeConversations.has(conv.id);
                    return (
                      <div
                        key={conv.id}
                        onClick={() => handleSelectConversation(conv)}
                        className={`px-3 py-3 cursor-pointer border-l-[3px] transition-colors ${
                          isSelected
                            ? 'bg-whatsapp-active border-whatsapp-teal'
                            : 'border-transparent hover:bg-whatsapp-hover'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="relative flex-shrink-0">
                            <div className="w-10 h-10 rounded-full bg-whatsapp-teal text-white flex items-center justify-center text-sm font-bold">
                              {conv.type === 'GROUP' ? (
                                <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>group</span>
                              ) : (
                                <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>person</span>
                              )}
                            </div>
                            {hasActivity && (
                              <span className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-whatsapp-green rounded-full border-2 border-whatsapp-panel" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-center">
                              <span className="text-sm font-semibold text-whatsapp-text truncate">
                                {conv.display_title || conv.title || 'Untitled'}
                              </span>
                              <span className="text-[10px] text-whatsapp-text-secondary flex-shrink-0 ml-2">
                                {conv.last_message?.created_at
                                  ? formatTimeAgo(conv.last_message.created_at)
                                  : ''}
                              </span>
                            </div>
                            <p className="text-xs text-whatsapp-text-secondary truncate mt-0.5">
                              {conv.last_message?.sender_name
                                ? `${conv.last_message.sender_name}: ${conv.last_message.content}`
                                : conv.last_message?.content || 'No messages'}
                            </p>
                            <div className="flex items-center gap-2 mt-1">
                              <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                                conv.type === 'GROUP' ? 'bg-blue-50 text-blue-600' : 'bg-green-50 text-green-600'
                              }`}>
                                {conv.type}
                              </span>
                              <span className="text-[10px] text-whatsapp-text-secondary">
                                {conv.member_count} members
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {conversations.length === 0 && (
                    <div className="p-6 text-center text-whatsapp-text-secondary text-sm">
                      No conversations found
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Messages Area */}
              <div className="flex-1 flex flex-col bg-whatsapp-bg min-w-0">
                {selectedConversation ? (
                  <>
                    {/* Conversation Header */}
                    <div className="bg-whatsapp-teal px-4 py-3 flex items-center justify-between flex-shrink-0 z-10">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-whatsapp-teal-dark text-white flex items-center justify-center text-sm font-bold flex-shrink-0">
                          {selectedConversation.type === 'GROUP' ? (
                            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>group</span>
                          ) : (
                            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>person</span>
                          )}
                        </div>
                        <div>
                          <h2 className="text-white font-semibold text-sm" style={{ fontSize: '16px', lineHeight: '22px' }}>
                            {selectedConversation.display_title || selectedConversation.title || 'Untitled'}
                          </h2>
                          <p className="text-white/70 text-xs">
                            {selectedConversation.member_count} members • {selectedConversation.type}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-white/80 bg-white/10 px-2 py-1 rounded flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 bg-whatsapp-green rounded-full animate-pulse" />
                          Watching
                        </span>
                        <button
                          onClick={unwatchConversation}
                          className="text-white/60 hover:text-white px-2 py-1 rounded hover:bg-white/10 transition-colors text-xs"
                        >
                          Stop
                        </button>
                      </div>
                    </div>

                    {/* Messages */}
                    <div
                      ref={messagesContainerRef}
                      onScroll={handleScroll}
                      className="flex-1 overflow-y-auto px-6 py-4"
                    >
                      {loadingMessages ? (
                        <div className="flex items-center justify-center h-full">
                          <div className="flex items-center gap-3 text-whatsapp-text-secondary">
                            <span className="material-symbols-outlined animate-spin" style={{ fontSize: '20px' }}>progress_activity</span>
                            <span className="text-sm">Loading messages...</span>
                          </div>
                        </div>
                      ) : messages.length === 0 ? (
                        <div className="flex items-center justify-center h-full">
                          <div className="text-center">
                            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-whatsapp-panel flex items-center justify-center">
                              <span className="material-symbols-outlined text-whatsapp-text-secondary/50" style={{ fontSize: '32px' }}>chat_bubble</span>
                            </div>
                            <p className="text-whatsapp-text-secondary font-medium">No messages yet</p>
                            <p className="text-whatsapp-text-secondary/70 text-sm mt-1">Messages will appear here in real time</p>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {messages.map((msg) => (
                            <AdminMessageBubble key={msg.id} message={msg} />
                          ))}
                          <div ref={messagesEndRef} />
                        </div>
                      )}
                    </div>

                    {/* Scroll-to-bottom button */}
                    {!isAutoScroll && (
                      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20">
                        <button
                          onClick={() => {
                            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
                            setIsAutoScroll(true);
                          }}
                          className="bg-whatsapp-panel border border-whatsapp-border shadow-lg rounded-full px-4 py-2 flex items-center gap-2 text-sm text-whatsapp-text hover:bg-whatsapp-hover transition-colors"
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>arrow_downward</span>
                          New messages
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center">
                    <div className="text-center">
                      <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-whatsapp-panel flex items-center justify-center">
                        <span className="material-symbols-outlined text-whatsapp-text-secondary/40" style={{ fontSize: '40px' }}>visibility</span>
                      </div>
                      <p className="text-whatsapp-text font-medium" style={{ fontSize: '16px' }}>Select a conversation to monitor</p>
                      <p className="text-whatsapp-text-secondary text-sm mt-2">
                        Choose a room from the list to view live messages
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ─── Users Tab ──────────────────────────────────── */}
          {activeTab === 'users' && (
            <div className="p-6 overflow-y-auto h-full">
              <div className="mb-4">
                <div className="relative max-w-md">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-whatsapp-text-secondary" style={{ fontSize: '18px' }}>search</span>
                  <input
                    type="text"
                    placeholder="Search users by name or email..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    className="w-full bg-whatsapp-panel border border-whatsapp-border rounded-lg pl-9 pr-4 py-2 text-sm text-whatsapp-text placeholder:text-whatsapp-text-secondary focus:outline-none focus:ring-1 focus:ring-whatsapp-teal"
                  />
                </div>
              </div>
              <div className="bg-whatsapp-panel rounded-xl border border-whatsapp-border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-whatsapp-panel-header">
                    <tr>
                      <th className="text-left px-4 py-3 text-whatsapp-text-secondary font-medium">User</th>
                      <th className="text-left px-4 py-3 text-whatsapp-text-secondary font-medium">Email</th>
                      <th className="text-left px-4 py-3 text-whatsapp-text-secondary font-medium">Type</th>
                      <th className="text-left px-4 py-3 text-whatsapp-text-secondary font-medium">Status</th>
                      <th className="text-left px-4 py-3 text-whatsapp-text-secondary font-medium">Online</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-whatsapp-border">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-whatsapp-hover transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-whatsapp-teal text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
                              {u.display_name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                            </div>
                            <span className="font-medium text-whatsapp-text">{u.display_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-whatsapp-text-secondary">{u.email}</td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                            u.user_type === 'admin' ? 'bg-red-50 text-red-600' :
                            u.user_type === 'staff' ? 'bg-orange-50 text-orange-600' :
                            'bg-gray-50 text-gray-600'
                          }`}>
                            {u.user_type}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                            u.is_active ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'
                          }`}>
                            {u.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {u.is_online ? (
                            <span className="flex items-center gap-1.5 text-green-600 text-xs font-medium">
                              <span className="w-2 h-2 bg-green-500 rounded-full" />
                              Online
                            </span>
                          ) : (
                            <span className="text-whatsapp-text-secondary text-xs">
                              {u.last_seen ? `Last seen ${new Date(u.last_seen).toLocaleString()}` : 'Offline'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {users.length === 0 && (
                  <div className="p-6 text-center text-whatsapp-text-secondary text-sm">
                    No users found
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Message Bubble ──────────────────────────────────────────

function AdminMessageBubble({ message }: { message: Message }) {
  const statusIcon = message.delivery_status === 'READ'
    ? { icon: 'done_all', color: 'text-blue-400' }
    : message.delivery_status === 'DELIVERED'
      ? { icon: 'done_all', color: 'text-whatsapp-text-secondary' }
      : { icon: 'done', color: 'text-whatsapp-text-secondary' };

  return (
    <div className="flex justify-start py-1">
      <div className="max-w-[75%]">
        <div className="bg-whatsapp-received text-whatsapp-text border border-whatsapp-border/20 px-3 py-1.5 rounded-2xl rounded-bl-sm">
          <p className="text-xs font-semibold text-whatsapp-teal mb-0.5">
            {message.sender.display_name}
          </p>
          <p className="text-sm" style={{ lineHeight: '20px' }}>{message.content}</p>
          <div className="flex items-center justify-end gap-1 mt-0.5">
            <span className="text-[10px] text-whatsapp-text-secondary">
              {new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
            <span className={`material-symbols-outlined ${statusIcon.color}`} style={{ fontSize: '14px' }}>
              {statusIcon.icon}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Helpers ─────────────────────────────────────────────────

function formatTimeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffSec = Math.floor((now - then) / 1000);

  if (diffSec < 60) return 'now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d`;
  return new Date(dateStr).toLocaleDateString();
}
