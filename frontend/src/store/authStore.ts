import { create } from 'zustand';
import type { User, AuthTokens } from '../api/types';
import { authAPI } from '../api/client';
import { registerPushSubscription, unregisterPushSubscription } from '../utils/pushNotifications';

interface AuthState {
  user: User | null;
  tokens: AuthTokens | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;

  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    first_name: string;
    last_name: string;
    password: string;
    password_confirm: string;
  }) => Promise<void>;
  verifyOTP: (email: string, otp: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (payload: {
    first_name?: string;
    last_name?: string;
    about?: string;
    avatar?: File;
  }) => Promise<void>;
  loadFromStorage: () => void;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  tokens: null,
  isAuthenticated: false,
  isLoading: false,
  error: null,

  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      const res = await authAPI.login(email, password);
      const tokens = { access: res.data.tokens.access, refresh: res.data.tokens.refresh };
      const user = res.data.user || (await authAPI.getMe());
      localStorage.setItem('auth_tokens', JSON.stringify(tokens));
      localStorage.setItem('auth_user', JSON.stringify(user));
      set({ user, tokens, isAuthenticated: true, isLoading: false });
      // Register push subscription after successful login
      registerPushSubscription().catch(() => {});
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        'Login failed';
      set({ error: msg, isLoading: false });
      throw err;
    }
  },

  register: async (payload) => {
    set({ isLoading: true, error: null });
    try {
      await authAPI.register(payload);
      set({ isLoading: false });
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string> } })?.response?.data;
      const msg = data ? Object.values(data).flat().join(' ') : 'Registration failed';
      set({ error: msg, isLoading: false });
      throw err;
    }
  },

  verifyOTP: async (email, otp) => {
    set({ isLoading: true, error: null });
    try {
      const res = await authAPI.verifyOTP(email, otp);
      const tokens = { access: res.data.tokens.access, refresh: res.data.tokens.refresh };
      const user = res.data.user;
      localStorage.setItem('auth_tokens', JSON.stringify(tokens));
      localStorage.setItem('auth_user', JSON.stringify(user));
      set({ user, tokens, isAuthenticated: true, isLoading: false });
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string> } })?.response?.data;
      const msg = data ? Object.values(data).flat().join(' ') : 'OTP verification failed';
      set({ error: msg, isLoading: false });
      throw err;
    }
  },

  logout: async () => {
    // Unregister push subscription before logout
    unregisterPushSubscription().catch(() => {});
    const stored = localStorage.getItem('auth_tokens');
    if (stored) {
      const tokens = JSON.parse(stored);
      try {
        await authAPI.logout(tokens.refresh);
      } catch {
        // ignore logout API errors
      }
    }
    localStorage.removeItem('auth_tokens');
    localStorage.removeItem('auth_user');
    set({ user: null, tokens: null, isAuthenticated: false });
  },

  updateProfile: async (payload) => {
    set({ isLoading: true, error: null });
    try {
      const updated = await authAPI.updateProfile(payload);
      localStorage.setItem('auth_user', JSON.stringify(updated));
      set({ user: updated, isLoading: false });
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string> } })?.response?.data;
      const msg = data ? Object.values(data).flat().join(' ') : 'Profile update failed';
      set({ error: msg, isLoading: false });
      throw err;
    }
  },

  loadFromStorage: () => {
    const storedTokens = localStorage.getItem('auth_tokens');
    const storedUser = localStorage.getItem('auth_user');
    if (storedTokens && storedUser) {
      set({
        tokens: JSON.parse(storedTokens),
        user: JSON.parse(storedUser),
        isAuthenticated: true,
      });
      // Re-register push subscription on page refresh
      registerPushSubscription().catch(() => {});
    }
  },

  clearError: () => set({ error: null }),
}));
