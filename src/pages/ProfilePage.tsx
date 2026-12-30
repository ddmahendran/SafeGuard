import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { UserProfile } from '../types';
import { formatDateTime } from '../components/RiskBadge';

interface ProfilePageProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
}

export function ProfilePage({ user, onUserUpdated }: ProfilePageProps) {
  const [name, setName] = useState(user.name);
  const [bio, setBio] = useState(user.bio ?? '');
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingPw, setSavingPw] = useState(false);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      const res = await api.updateProfile({ name: name.trim(), bio: bio.trim() });
      onUserUpdated(res.user);
      setProfileMsg({ type: 'ok', text: res.message });
    } catch (err) {
      setProfileMsg({ type: 'err', text: err instanceof ApiError ? err.message : 'Could not update profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (newPassword !== confirmPassword) {
      setPwMsg({ type: 'err', text: 'New passwords do not match.' });
      return;
    }
    setSavingPw(true);
    try {
      const res = await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwMsg({ type: 'ok', text: res.message });
    } catch (err) {
      setPwMsg({ type: 'err', text: err instanceof ApiError ? err.message : 'Could not update password.' });
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <form
        onSubmit={handleSaveProfile}
        className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-5"
      >
        <div className="space-y-1 border-b border-[#182644] pb-4">
          <h2 className="font-display text-base font-semibold text-white">Account details</h2>
          <p className="text-xs text-slate-400">Member since {formatDateTime(user.created_at)}</p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="profile-email" className="block text-xs font-medium text-slate-400">
            Email address (read-only)
          </label>
          <input
            id="profile-email"
            type="email"
            value={user.email}
            readOnly
            className="w-full rounded-lg border border-[#1A2947] bg-[#080E1C]/60 px-3.5 py-2.5 text-sm text-slate-400 cursor-not-allowed"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="profile-name" className="block text-xs font-medium text-slate-300">
            Display name
          </label>
          <input
            id="profile-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-[#22355A] bg-[#080E1C] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="profile-bio" className="block text-xs font-medium text-slate-300">
            Short bio (optional)
          </label>
          <textarea
            id="profile-bio"
            rows={3}
            maxLength={300}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Student, researcher, or team member note"
            className="w-full rounded-lg border border-[#22355A] bg-[#080E1C] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none resize-none"
          />
        </div>

        {profileMsg && (
          <p
            role="status"
            className={`text-xs rounded-lg px-3.5 py-2.5 border ${
              profileMsg.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-red-500/30 bg-red-500/10 text-red-200'
            }`}
          >
            {profileMsg.text}
          </p>
        )}

        <button
          type="submit"
          disabled={savingProfile}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-sm font-medium text-white transition-colors cursor-pointer"
        >
          {savingProfile && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <span>Save profile</span>
        </button>
      </form>

      <form
        onSubmit={handleChangePassword}
        className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-5"
      >
        <div className="space-y-1 border-b border-[#182644] pb-4">
          <h2 className="font-display text-base font-semibold text-white">Change password</h2>
          <p className="text-xs text-slate-400">
            Updating your password automatically signs out all other active sessions.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="pw-current" className="block text-xs font-medium text-slate-300">
            Current password
          </label>
          <input
            id="pw-current"
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full rounded-lg border border-[#22355A] bg-[#080E1C] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="pw-new" className="block text-xs font-medium text-slate-300">
            New password
          </label>
          <input
            id="pw-new"
            type="password"
            autoComplete="new-password"
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Minimum 8 chars with letters & numbers"
            className="w-full rounded-lg border border-[#22355A] bg-[#080E1C] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="pw-confirm" className="block text-xs font-medium text-slate-300">
            Confirm new password
          </label>
          <input
            id="pw-confirm"
            type="password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full rounded-lg border border-[#22355A] bg-[#080E1C] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        {pwMsg && (
          <p
            role="status"
            className={`text-xs rounded-lg px-3.5 py-2.5 border ${
              pwMsg.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-red-500/30 bg-red-500/10 text-red-200'
            }`}
          >
            {pwMsg.text}
          </p>
        )}

        <button
          type="submit"
          disabled={savingPw}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#162442] hover:bg-[#1F3258] border border-[#2A3F68] disabled:opacity-60 text-sm font-medium text-white transition-colors cursor-pointer"
        >
          {savingPw && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <span>Update password</span>
        </button>
      </form>
    </div>
  );
}
