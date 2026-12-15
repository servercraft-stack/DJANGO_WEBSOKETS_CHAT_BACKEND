import { useState } from 'react';
import { useAuthStore } from '../store/authStore';

interface LoginPageProps {
  onSwitchToRegister: () => void;
}

export default function LoginPage({ onSwitchToRegister }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { login, isLoading, error, clearError } = useAuthStore();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    try {
      await login(email, password);
    } catch {
      // error is set in store
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo / Brand */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-full bg-primary flex items-center justify-center mx-auto mb-4">
            <span className="material-symbols-outlined text-on-primary text-[32px]" style={{ fontVariationSettings: "'FILL' 1" }}>
              chat
            </span>
          </div>
          <h1 className="text-headline-lg text-on-surface font-bold" style={{ fontSize: '30px', lineHeight: '38px', letterSpacing: '-0.02em' }}>
            Welcome back
          </h1>
          <p className="text-body-lg text-on-surface-variant mt-2" style={{ fontSize: '16px', lineHeight: '24px' }}>
            Sign in to continue to Streams
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="bg-surface-container-lowest rounded-xl p-8 shadow-sm border border-surface-variant">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-error-container text-on-error-container text-sm">
              {error}
            </div>
          )}

          <div className="mb-4">
            <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', lineHeight: '20px', fontWeight: 600 }}>
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-3 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
              style={{ fontSize: '14px', lineHeight: '20px' }}
              placeholder="you@example.com"
              required
            />
          </div>

          <div className="mb-6">
            <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', lineHeight: '20px', fontWeight: 600 }}>
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-3 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
              style={{ fontSize: '14px', lineHeight: '20px' }}
              placeholder="Enter your password"
              required
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-primary text-on-primary font-label-lg py-3 rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ fontSize: '14px', lineHeight: '20px', fontWeight: 600 }}
          >
            {isLoading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="text-center mt-6 text-on-surface-variant" style={{ fontSize: '14px', lineHeight: '20px' }}>
          Don't have an account?{' '}
          <button
            onClick={onSwitchToRegister}
            className="text-primary font-semibold hover:underline"
          >
            Sign up
          </button>
        </p>
      </div>
    </div>
  );
}
