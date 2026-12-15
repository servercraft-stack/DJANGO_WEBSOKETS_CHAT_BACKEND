import axios from 'axios';

const API_BASE = '/api';

const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
});

// Request interceptor: attach access token
api.interceptors.request.use((config) => {
  const stored = localStorage.getItem('auth_tokens');
  if (stored) {
    const tokens = JSON.parse(stored);
    config.headers.Authorization = `Bearer ${tokens.access}`;
  }
  return config;
});

// Response interceptor: handle 401 and attempt token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      const stored = localStorage.getItem('auth_tokens');
      if (stored) {
        const tokens = JSON.parse(stored);
        try {
          const { data } = await axios.post(`${API_BASE}/auth/token/refresh/`, {
            refresh: tokens.refresh,
          });
          const newTokens = { access: data.access, refresh: data.refresh || tokens.refresh };
          localStorage.setItem('auth_tokens', JSON.stringify(newTokens));
          originalRequest.headers.Authorization = `Bearer ${newTokens.access}`;
          return api(originalRequest);
        } catch {
          localStorage.removeItem('auth_tokens');
          localStorage.removeItem('auth_user');
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

// ─── Auth API ───────────────────────────────────────────

export const authAPI = {
  login: async (email: string, password: string) => {
    const { data } = await api.post('/auth/login/', { email, password });
    return data;
  },
  register: async (payload: {
    email: string;
    first_name: string;
    last_name: string;
    password: string;
    password_confirm: string;
  }) => {
    const { data } = await api.post('/auth/register/', payload);
    return data;
  },
  verifyOTP: async (email: string, otp: string) => {
    const { data } = await api.post('/auth/verify-otp/', { email, otp });
    return data;
  },
  resendOTP: async (email: string) => {
    const { data } = await api.post('/auth/resend-otp/', { email });
    return data;
  },
  logout: async (refresh: string) => {
    const { data } = await api.post('/auth/logout/', { refresh });
    return data;
  },
  getMe: async () => {
    const { data } = await api.get('/auth/me/');
    return data;
  },
  updateProfile: async (payload: {
    first_name?: string;
    last_name?: string;
    about?: string;
    avatar?: File;
  }) => {
    const formData = new FormData();
    if (payload.first_name !== undefined) formData.append('first_name', payload.first_name);
    if (payload.last_name !== undefined) formData.append('last_name', payload.last_name);
    if (payload.about !== undefined) formData.append('about', payload.about);
    if (payload.avatar) formData.append('avatar', payload.avatar);
    const { data } = await api.patch('/auth/me/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },
  changePassword: async (payload: {
    old_password: string;
    new_password: string;
    new_password_confirm: string;
  }) => {
    const { data } = await api.post('/auth/password/change/', payload);
    return data;
  },
};

// ─── Chat API ───────────────────────────────────────────

export const chatAPI = {
  getConversations: async (page?: number) => {
    const params = page ? `?page=${page}` : '';
    const { data } = await api.get(`/v1/chat/conversations/${params}`);
    return data;
  },
  createConversation: async (payload: { type?: string; recipient_id?: string; title?: string; participant_ids?: string[] }) => {
    const { data } = await api.post('/v1/chat/conversations/', payload);
    return data;
  },
  getConversationDetail: async (id: string) => {
    const { data } = await api.get(`/v1/chat/conversations/${id}/`);
    return data;
  },
  getMessages: async (conversationId: string, cursor?: string) => {
    const params = cursor ? `?cursor=${cursor}` : '';
    const { data } = await api.get(`/v1/chat/conversations/${conversationId}/messages/${params}`);
    return data;
  },
  sendMessage: async (conversationId: string, content: string, clientId?: string) => {
    const payload: Record<string, string> = { content };
    if (clientId) payload.client_id = clientId;
    const { data } = await api.post(`/v1/chat/conversations/${conversationId}/messages/send/`, payload);
    return data;
  },
  sendVoiceMessage: async (conversationId: string, audioBlob: Blob, durationSeconds: number, clientId?: string) => {
    const formData = new FormData();
    formData.append('audio', audioBlob, `voice_${Date.now()}.webm`);
    formData.append('message_type', 'AUDIO');
    formData.append('duration_seconds', String(Math.round(durationSeconds)));
    if (clientId) formData.append('client_id', clientId);

    const { data } = await api.post(`/v1/chat/conversations/${conversationId}/messages/send/`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },
  markRead: async (conversationId: string, upToMessageId?: string) => {
    const payload: Record<string, string> = {};
    if (upToMessageId) payload.up_to_message_id = upToMessageId;
    const { data } = await api.post(`/v1/chat/conversations/${conversationId}/read/`, payload);
    return data;
  },
  deleteMessage: async (messageId: string) => {
    const { data } = await api.delete(`/v1/chat/messages/${messageId}/`);
    return data;
  },
  getUsers: async (search?: string) => {
    const params = search ? `?search=${encodeURIComponent(search)}` : '';
    const { data } = await api.get(`/auth/users/${params}`);
    return data;
  },
  addReaction: async (messageId: string, emoji: string) => {
    const { data } = await api.post(`/v1/chat/messages/${messageId}/reactions/`, { emoji });
    return data;
  },
  removeReaction: async (messageId: string, emoji: string) => {
    const { data } = await api.delete(`/v1/chat/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/`);
    return data;
  },
};

// ─── Friends API ─────────────────────────────────────────

export const friendsAPI = {
  getFriends: async (search?: string) => {
    const params = search ? `?search=${encodeURIComponent(search)}` : '';
    const { data } = await api.get(`/v1/friends/${params}`);
    return data;
  },
  sendRequest: async (userId: string) => {
    const { data } = await api.post('/v1/friends/send/', { user_id: userId });
    return data;
  },
  acceptRequest: async (requestId: string) => {
    const { data } = await api.post(`/v1/friends/accept/${requestId}/`);
    return data;
  },
  rejectRequest: async (requestId: string) => {
    const { data } = await api.post(`/v1/friends/reject/${requestId}/`);
    return data;
  },
  removeFriend: async (friendshipId: string) => {
    const { data } = await api.delete(`/v1/friends/remove/${friendshipId}/`);
    return data;
  },
  getPendingRequests: async () => {
    const { data } = await api.get('/v1/friends/pending/');
    return data;
  },
  getFriendshipStatus: async (userIds: string[]) => {
    const { data } = await api.post('/v1/friends/status/', { user_ids: userIds });
    return data;
  },
};

// ─── Profile API ────────────────────────────────────────

export const profileAPI = {
  getPublicProfile: async (userId: string) => {
    const { data } = await api.get(`/auth/users/${userId}/profile/`);
    return data;
  },
  requestEmailVerification: async () => {
    const { data } = await api.post('/auth/password/change/verify-email/');
    return data;
  },
  verifyEmailAndPasswordChange: async (payload: { otp: string; new_password: string; new_password_confirm: string }) => {
    const { data } = await api.post('/auth/password/change/confirm-email/', payload);
    return data;
  },
};

// ─── Admin Monitor API ───────────────────────────────────

export const adminAPI = {
  login: async (email: string, password: string) => {
    const { data } = await api.post('/admin/monitor/login/', { email, password });
    return data;
  },
  getConversations: async (params?: { search?: string; type?: string }) => {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.type) query.set('type', params.type);
    const { data } = await api.get(`/admin/monitor/conversations/${query.toString() ? `?${query.toString()}` : ''}`);
    return data;
  },
  getConversationMessages: async (conversationId: string) => {
    const { data } = await api.get(`/admin/monitor/conversations/${conversationId}/messages/`);
    return data;
  },
  getUsers: async (params?: { search?: string }) => {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    const { data } = await api.get(`/admin/monitor/users/${query.toString() ? `?${query.toString()}` : ''}`);
    return data;
  },
  getStats: async () => {
    const { data } = await api.get('/admin/monitor/stats/');
    return data;
  },
};

export default api;
