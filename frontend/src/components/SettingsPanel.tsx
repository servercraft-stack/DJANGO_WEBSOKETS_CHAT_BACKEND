import { useState, useRef } from 'react';
import { useAuthStore } from '../store/authStore';
import { authAPI, profileAPI } from '../api/client';

export default function SettingsPanel() {
  const user = useAuthStore((s) => s.user);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const { error, clearError } = useAuthStore();

  const [firstName, setFirstName] = useState(user?.first_name || '');
  const [lastName, setLastName] = useState(user?.last_name || '');
  const [about, setAbout] = useState(user?.about || '');
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [success, setSuccess] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Password change state
  const [passwordMode, setPasswordMode] = useState<'current' | 'email'>('current');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // Email verification state
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtp, setEmailOtp] = useState('');
  const [isSendingOtp, setIsSendingOtp] = useState(false);

  const handleAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      return;
    }
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => setAvatarPreview(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async () => {
    clearError();
    setSuccess('');
    setIsSaving(true);
    try {
      const payload: {
        first_name?: string;
        last_name?: string;
        about?: string;
        avatar?: File;
      } = {};
      if (firstName !== user?.first_name) payload.first_name = firstName;
      if (lastName !== user?.last_name) payload.last_name = lastName;
      if (about !== user?.about) payload.about = about;
      if (selectedFile) payload.avatar = selectedFile;

      if (Object.keys(payload).length === 0) {
        setSuccess('No changes to save.');
        setIsSaving(false);
        return;
      }

      await updateProfile(payload);
      setSuccess('Profile updated successfully!');
      setSelectedFile(null);
    } catch {
      // error is set in store
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');
    setIsChangingPassword(true);
    try {
      await authAPI.changePassword({
        old_password: oldPassword,
        new_password: newPassword,
        new_password_confirm: newPasswordConfirm,
      });
      setPasswordSuccess('Password changed successfully!');
      setOldPassword('');
      setNewPassword('');
      setNewPasswordConfirm('');
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string | string[]> } })?.response?.data;
      setPasswordError(data ? Object.values(data).flat().join(' ') : 'Failed to change password');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleRequestEmailOtp = async () => {
    setIsSendingOtp(true);
    setPasswordError('');
    setPasswordSuccess('');
    try {
      await profileAPI.requestEmailVerification();
      setEmailOtpSent(true);
      setPasswordSuccess('A verification code has been sent to your email.');
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string | string[]> } })?.response?.data;
      setPasswordError(data ? Object.values(data).flat().join(' ') : 'Failed to send verification code');
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleEmailPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');
    setIsChangingPassword(true);
    try {
      await profileAPI.verifyEmailAndPasswordChange({
        otp: emailOtp,
        new_password: newPassword,
        new_password_confirm: newPasswordConfirm,
      });
      setPasswordSuccess('Password changed successfully!');
      setEmailOtp('');
      setEmailOtpSent(false);
      setNewPassword('');
      setNewPasswordConfirm('');
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, string | string[]> } })?.response?.data;
      setPasswordError(data ? Object.values(data).flat().join(' ') : 'Failed to change password');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const getAvatarUrl = () => {
    if (avatarPreview) return avatarPreview;
    if (user?.avatar) {
      return user.avatar.startsWith('http') ? user.avatar : `${window.location.origin}${user.avatar}`;
    }
    return null;
  };

  const getInitials = () => {
    if (!user) return '?';
    return (user.first_name?.[0] || '') + (user.last_name?.[0] || '');
  };

  return (
    <div className="flex-1 flex flex-col bg-surface-bright min-w-0 relative z-0 overflow-y-auto">
      {/* Header */}
      <header className="bg-surface-bright dark:bg-surface-dim border-b border-outline-variant flex items-center w-full px-6 h-16 flex-shrink-0 z-10">
        <span className="material-symbols-outlined text-on-surface mr-3 text-[24px]">settings</span>
        <h1 className="font-headline-md text-on-surface" style={{ fontSize: '24px', lineHeight: '32px', fontWeight: 600 }}>
          Settings
        </h1>
      </header>

      <div className="max-w-2xl mx-auto w-full p-6 space-y-8">
        {/* ── Profile Section ────────────────────────── */}
        <section>
          <h2 className="font-headline-sm text-on-surface mb-4" style={{ fontSize: '20px', lineHeight: '28px', fontWeight: 600 }}>
            Profile
          </h2>
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-6 space-y-6">
            {/* Avatar */}
            <div className="flex items-center gap-6">
              <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                {getAvatarUrl() ? (
                  <div className="w-20 h-20 rounded-full overflow-hidden">
                    <img alt="Avatar" className="w-full h-full object-cover" src={getAvatarUrl()!} />
                  </div>
                ) : (
                  <div className="w-20 h-20 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center text-2xl font-semibold">
                    {getInitials()}
                  </div>
                )}
                {/* Hover overlay */}
                <div className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="material-symbols-outlined text-white text-[28px]">photo_camera</span>
                </div>
              </div>
              <div>
                <p className="font-label-lg text-on-surface" style={{ fontSize: '14px', fontWeight: 600 }}>
                  Profile photo
                </p>
                <p className="font-body-md text-on-surface-variant" style={{ fontSize: '13px' }}>
                  Click the photo to upload a new one
                </p>
                {selectedFile && (
                  <button
                    onClick={() => { setSelectedFile(null); setAvatarPreview(null); }}
                    className="mt-1 text-error text-sm hover:underline"
                  >
                    Remove selected
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarSelect}
              />
            </div>

            {/* Name fields */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', fontWeight: 600 }}>
                  First name
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-2.5 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
                  style={{ fontSize: '14px', lineHeight: '20px' }}
                />
              </div>
              <div>
                <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', fontWeight: 600 }}>
                  Last name
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-2.5 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
                  style={{ fontSize: '14px', lineHeight: '20px' }}
                />
              </div>
            </div>

            {/* About */}
            <div>
              <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', fontWeight: 600 }}>
                About
              </label>
              <textarea
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-2.5 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all resize-none"
                style={{ fontSize: '14px', lineHeight: '20px' }}
                rows={3}
                maxLength={255}
                placeholder="Write something about yourself..."
              />
              <p className="text-on-surface-variant text-right mt-1" style={{ fontSize: '12px' }}>
                {about.length}/255
              </p>
            </div>

            {/* Email (read-only) */}
            <div>
              <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', fontWeight: 600 }}>
                Email
              </label>
              <input
                type="email"
                value={user?.email || ''}
                readOnly
                className="w-full bg-surface-container border border-outline-variant rounded-lg px-4 py-2.5 font-body-md text-on-surface-variant cursor-not-allowed"
                style={{ fontSize: '14px', lineHeight: '20px' }}
              />
              <p className="text-on-surface-variant mt-1" style={{ fontSize: '12px' }}>
                Email cannot be changed
              </p>
            </div>

            {/* Feedback messages */}
            {error && (
              <div className="p-3 rounded-lg bg-error-container text-on-error-container text-sm">{error}</div>
            )}
            {success && (
              <div className="p-3 rounded-lg bg-secondary-container text-on-secondary-container text-sm">{success}</div>
            )}

            {/* Save button */}
            <div className="flex justify-end">
              <button
                onClick={handleSaveProfile}
                disabled={isSaving}
                className="bg-primary text-on-primary font-label-lg px-6 py-2.5 rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ fontSize: '14px', fontWeight: 600 }}
              >
                {isSaving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </div>
        </section>

        {/* ── Change Password Section ────────────────── */}
        <section>
          <h2 className="font-headline-sm text-on-surface mb-4" style={{ fontSize: '20px', lineHeight: '28px', fontWeight: 600 }}>
            Change password
          </h2>

          {/* Mode toggle */}
          <div className="flex gap-2 mb-4">
            <button
              onClick={() => { setPasswordMode('current'); setPasswordError(''); setPasswordSuccess(''); }}
              className={`px-4 py-1.5 rounded-full font-label-md text-label-md transition-colors ${
                passwordMode === 'current'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container border border-outline-variant'
              }`}
            >
              Use current password
            </button>
            <button
              onClick={() => { setPasswordMode('email'); setPasswordError(''); setPasswordSuccess(''); }}
              className={`px-4 py-1.5 rounded-full font-label-md text-label-md transition-colors ${
                passwordMode === 'email'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container border border-outline-variant'
              }`}
            >
              Verify by email
            </button>
          </div>

          {passwordMode === 'current' ? (
            <form onSubmit={handleChangePassword} className="bg-surface-container-lowest rounded-xl border border-outline-variant p-6 space-y-4">
              <div>
                <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', fontWeight: 600 }}>
                  Current password
                </label>
                <input
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-2.5 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
                  style={{ fontSize: '14px', lineHeight: '20px' }}
                  required
                />
              </div>
              <div>
                <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', fontWeight: 600 }}>
                  New password
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-2.5 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
                  style={{ fontSize: '14px', lineHeight: '20px' }}
                  required
                />
              </div>
              <div>
                <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', fontWeight: 600 }}>
                  Confirm new password
                </label>
                <input
                  type="password"
                  value={newPasswordConfirm}
                  onChange={(e) => setNewPasswordConfirm(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-2.5 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
                  style={{ fontSize: '14px', lineHeight: '20px' }}
                  required
                />
              </div>

              {passwordError && (
                <div className="p-3 rounded-lg bg-error-container text-on-error-container text-sm">{passwordError}</div>
              )}
              {passwordSuccess && (
                <div className="p-3 rounded-lg bg-secondary-container text-on-secondary-container text-sm">{passwordSuccess}</div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isChangingPassword || !oldPassword || !newPassword || !newPasswordConfirm}
                  className="bg-primary text-on-primary font-label-lg px-6 py-2.5 rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{ fontSize: '14px', fontWeight: 600 }}
                >
                  {isChangingPassword ? 'Changing...' : 'Change password'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleEmailPasswordChange} className="bg-surface-container-lowest rounded-xl border border-outline-variant p-6 space-y-4">
              {!emailOtpSent ? (
                <>
                  <p className="text-on-surface-variant" style={{ fontSize: '14px' }}>
                    We'll send a verification code to <strong>{user?.email}</strong>. Enter the code along with your new password.
                  </p>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleRequestEmailOtp}
                      disabled={isSendingOtp}
                      className="bg-primary text-on-primary font-label-lg px-6 py-2.5 rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      style={{ fontSize: '14px', fontWeight: 600 }}
                    >
                      {isSendingOtp ? 'Sending...' : 'Send verification code'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', fontWeight: 600 }}>
                      Verification code
                    </label>
                    <input
                      type="text"
                      value={emailOtp}
                      onChange={(e) => setEmailOtp(e.target.value)}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-2.5 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
                      style={{ fontSize: '14px', lineHeight: '20px' }}
                      placeholder="Enter 6-digit code"
                      maxLength={6}
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', fontWeight: 600 }}>
                      New password
                    </label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-2.5 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
                      style={{ fontSize: '14px', lineHeight: '20px' }}
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-label-lg text-on-surface mb-1.5" style={{ fontSize: '14px', fontWeight: 600 }}>
                      Confirm new password
                    </label>
                    <input
                      type="password"
                      value={newPasswordConfirm}
                      onChange={(e) => setNewPasswordConfirm(e.target.value)}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-4 py-2.5 font-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-2 focus:ring-primary focus:border-primary focus:outline-none transition-all"
                      style={{ fontSize: '14px', lineHeight: '20px' }}
                      required
                    />
                  </div>

                  {passwordError && (
                    <div className="p-3 rounded-lg bg-error-container text-on-error-container text-sm">{passwordError}</div>
                  )}
                  {passwordSuccess && (
                    <div className="p-3 rounded-lg bg-secondary-container text-on-secondary-container text-sm">{passwordSuccess}</div>
                  )}

                  <div className="flex justify-between">
                    <button
                      type="button"
                      onClick={() => { setEmailOtpSent(false); setEmailOtp(''); setPasswordError(''); setPasswordSuccess(''); }}
                      className="text-on-surface-variant font-label-lg px-4 py-2.5 rounded-lg hover:bg-surface-container transition-colors"
                      style={{ fontSize: '14px', fontWeight: 600 }}
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={isChangingPassword || !emailOtp || !newPassword || !newPasswordConfirm}
                      className="bg-primary text-on-primary font-label-lg px-6 py-2.5 rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      style={{ fontSize: '14px', fontWeight: 600 }}
                    >
                      {isChangingPassword ? 'Changing...' : 'Change password'}
                    </button>
                  </div>
                </>
              )}
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
