import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { useThemeStore } from './store/themeStore';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ChatPage from './pages/ChatPage';
import AdminPage from './pages/AdminPage';
import AdminMonitorPage from './pages/AdminMonitorPage';
import AdminLoginPage from './pages/AdminLoginPage';
import ToastContainer from './components/ToastContainer';

function AuthenticatedRoutes() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = user && (user.is_superuser || user.user_type === 'admin' || user.is_staff);

  return (
    <Routes>
      {isAdmin && <Route path="/admin" element={<AdminPage />} />}
      {isAdmin && <Route path="/admin/monitor" element={<AdminMonitorPage />} />}
      <Route path="/chat/:conversationId" element={<ChatPage />} />
      <Route path="/chat" element={<ChatPage />} />
      <Route path="/contacts" element={<ChatPage />} />
      <Route path="/friends" element={<ChatPage />} />
      <Route path="/settings" element={<ChatPage />} />
      <Route path="/" element={<Navigate to={isAdmin ? "/admin" : "/chat"} replace />} />
      <Route path="*" element={<Navigate to={isAdmin ? "/admin" : "/chat"} replace />} />
    </Routes>
  );
}

function UnauthenticatedRoutes() {
  return (
    <Routes>
      <Route path="/admin" element={<AdminLoginPage />} />
      <Route path="/login" element={<LoginPage onSwitchToRegister={() => window.location.href = '/register'} />} />
      <Route path="/register" element={<RegisterPage onSwitchToLogin={() => window.location.href = '/login'} />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

function App() {
  const { isAuthenticated, loadFromStorage } = useAuthStore();
  const loadTheme = useThemeStore((s) => s.loadFromStorage);

  useEffect(() => {
    loadFromStorage();
    loadTheme();
  }, [loadFromStorage, loadTheme]);

  if (isAuthenticated) {
    return (
      <BrowserRouter>
        <AuthenticatedRoutes />
        <ToastContainer />
      </BrowserRouter>
    );
  }

  return (
    <BrowserRouter>
      <UnauthenticatedRoutes />
    </BrowserRouter>
  );
}

export default App;
