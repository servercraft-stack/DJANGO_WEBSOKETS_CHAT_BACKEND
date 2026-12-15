import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { adminAPI } from '../api/client';

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const res = await adminAPI.login(email, password);
      const tokens = res.data.tokens;
      const user = res.data.user;

      localStorage.setItem('auth_tokens', JSON.stringify(tokens));
      localStorage.setItem('auth_user', JSON.stringify(user));

      useAuthStore.setState({
        user,
        tokens,
        isAuthenticated: true,
      });

      navigate('/admin', { replace: true });
    } catch (err: unknown) {
      const data = (err as { response?: { data?: { message?: string } } })?.response?.data;
      setError(data?.message || 'Admin login failed. Only superusers can access this area.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-whatsapp-bg flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-full bg-whatsapp-teal flex items-center justify-center mx-auto mb-4">
            <span className="material-symbols-outlined text-white" style={{ fontSize: '32px', fontVariationSettings: "'FILL' 1" }}>admin_panel_settings</span>
          </div>
          <h1 className="text-2xl font-bold text-whatsapp-text" style={{ fontSize: '28px', lineHeight: '36px' }}>
            Admin Monitor
          </h1>
          <p className="text-whatsapp-text-secondary mt-2" style={{ fontSize: '14px' }}>
            Superuser access required
          </p>
        </div>

        <form onSubmit={handleSubmit} className="bg-whatsapp-panel rounded-xl p-8 shadow-sm border border-whatsapp-border">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          <div className="mb-4">
            <label className="block text-whatsapp-text font-medium mb-1.5" style={{ fontSize: '14px' }}>
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-whatsapp-search-bg border border-whatsapp-border rounded-lg px-4 py-3 text-whatsapp-text placeholder:text-whatsapp-text-secondary focus:ring-2 focus:ring-whatsapp-teal focus:border-whatsapp-teal focus:outline-none transition-all"
              placeholder="admin@example.com"
              required
            />
          </div>

          <div className="mb-6">
            <label className="block text-whatsapp-text font-medium mb-1.5" style={{ fontSize: '14px' }}>
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-whatsapp-search-bg border border-whatsapp-border rounded-lg px-4 py-3 text-whatsapp-text placeholder:text-whatsapp-text-secondary focus:ring-2 focus:ring-whatsapp-teal focus:border-whatsapp-teal focus:outline-none transition-all"
              placeholder="Enter your password"
              required
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-whatsapp-teal text-white font-medium py-3 rounded-lg hover:bg-whatsapp-teal-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ fontSize: '14px' }}
          >
            {isLoading ? 'Authenticating...' : 'Access Admin Monitor'}
          </button>
        </form>

        <p className="text-center mt-6 text-whatsapp-text-secondary" style={{ fontSize: '13px' }}>
          This area is restricted to superusers only.
        </p>
      </div>
    </div>
  );
}