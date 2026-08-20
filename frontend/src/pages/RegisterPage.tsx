import { useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { authAPI } from '../api/client';

interface RegisterPageProps {
  onSwitchToLogin: () => void;
}

export default function RegisterPage({ onSwitchToLogin }: RegisterPageProps) {
  const [step, setStep] = useState<'register' | 'otp'>('register');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const { register, verifyOTP, isLoading } = useAuthStore();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await register({ email, first_name: firstName, last_name: lastName, password, password_confirm: passwordConfirm });
      setSuccess('Account created! Check your email for the OTP code.');
      setStep('otp');
    } catch {
      // error is set in store
      setError(useAuthStore.getState().error || 'Registration failed');
    }
  };

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await verifyOTP(email, otp);
      // isAuthenticated flips to true → App.tsx renders ChatPage automatically
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string> } })?.response?.data;
      setError(data ? Object.values(data).flat().join(' ') : 'OTP verification failed');
    }
  };

  const handleResendOTP = async () => {
    try {
      await authAPI.resendOTP(email);
      setSuccess('OTP resent to your email.');
    } catch {
      setError('Failed to resend OTP');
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
            {step === 'register' ? 'Create an account' : 'Verify your email'}
          </h1>
          <p className="text-body-lg text-on-surface-variant mt-2" style={{ fontSize: '16px', lineHeight: '24px' }}>
            {step === 'register' ? 'Join Streams and start chatting' : `Enter the 6-digit code sent to ${email}`}
          </p>
        </div>

        {/* OTP Step */}
        {step === 'otp' && (
          <div className="bg-surface-container-lowest rounded-xl p-8 shadow-sm border border-surface-variant">
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-error-container text-on-error-container text-sm">{error}</div>
            )}
            {success && (
              <div className="mb-4 p-3 rounded-lg bg-secondary-container text-on-secondary-container text-sm">{success}</div>
            )}

            <form onSubmit={handleVerifyOTP}>
              <div className="mb-6">
                <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', lineHeight: '20px', fontWeight: 600 }}>
                  OTP Code
                </label>
                <input
                  type="text"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-3 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all text-center tracking-widest text-lg"
                  placeholder="000000"
                  maxLength={6}
                  required
                />
              </div>

              <button
                type="submit"
                className="w-full bg-primary text-on-primary font-label-lg py-3 rounded-lg hover:bg-primary/90 transition-colors"
                style={{ fontSize: '14px', lineHeight: '20px', fontWeight: 600 }}
              >
                Verify
              </button>
            </form>

            <p className="text-center mt-4 text-on-surface-variant" style={{ fontSize: '14px' }}>
              Didn't receive a code?{' '}
              <button onClick={handleResendOTP} className="text-primary font-semibold hover:underline">
                Resend
              </button>
            </p>
          </div>
        )}

        {/* Registration Form */}
        {step === 'register' && (
          <form onSubmit={handleRegister} className="bg-surface-container-lowest rounded-xl p-8 shadow-sm border border-surface-variant">
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-error-container text-on-error-container text-sm">{error}</div>
            )}
            {success && (
              <div className="mb-4 p-3 rounded-lg bg-secondary-container text-on-secondary-container text-sm">{success}</div>
            )}

            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', lineHeight: '20px', fontWeight: 600 }}>
                  First Name
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-3 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
                  style={{ fontSize: '14px', lineHeight: '20px' }}
                  placeholder="John"
                  required
                />
              </div>
              <div>
                <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', lineHeight: '20px', fontWeight: 600 }}>
                  Last Name
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-3 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
                  style={{ fontSize: '14px', lineHeight: '20px' }}
                  placeholder="Doe"
                  required
                />
              </div>
            </div>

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

            <div className="mb-4">
              <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', lineHeight: '20px', fontWeight: 600 }}>
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-3 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
                style={{ fontSize: '14px', lineHeight: '20px' }}
                placeholder="Create a password"
                required
              />
            </div>

            <div className="mb-6">
              <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', lineHeight: '20px', fontWeight: 600 }}>
                Confirm Password
              </label>
              <input
                type="password"
                value={passwordConfirm}
                onChange={(e) => setPasswordConfirm(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-3 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
                style={{ fontSize: '14px', lineHeight: '20px' }}
                placeholder="Confirm your password"
                required
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full bg-primary text-on-primary font-label-lg py-3 rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ fontSize: '14px', lineHeight: '20px', fontWeight: 600 }}
            >
              {isLoading ? 'Creating account...' : 'Create Account'}
            </button>
          </form>
        )}

        <p className="text-center mt-6 text-on-surface-variant" style={{ fontSize: '14px', lineHeight: '20px' }}>
          Already have an account?{' '}
          <button
            onClick={onSwitchToLogin}
            className="text-primary font-semibold hover:underline"
          >
            Sign in
          </button>
        </p>
      </div>
    </div>
  );
}
