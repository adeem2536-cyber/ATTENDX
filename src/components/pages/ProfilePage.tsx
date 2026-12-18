import { type ChangeEvent, type FormEvent, useState } from 'react';
import { Lock, Save } from 'lucide-react';
import { apiRequest, compressImageToDataUrl } from '../../lib/api.ts';
import { Avatar } from '../ui/Avatar.tsx';
import { useToast } from '../ui/ToastProvider.tsx';
import { type AuthUser, ROLE_LABELS } from '../../types/index.ts';

export function ProfilePage({
  user,
  onUserUpdated,
}: {
  user: AuthUser;
  onUserUpdated: (u: AuthUser) => void;
}) {
  const { showToast } = useToast();
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone || '');
  const [department, setDepartment] = useState(user.department || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const handleAvatar = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await compressImageToDataUrl(file);
      setAvatarUrl(url);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load image.', 'error');
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ user: AuthUser; message: string }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ fullName, phone, department, avatarUrl }),
      });
      onUserUpdated(res.user);
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPwSaving(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: currentPassword || undefined, newPassword }),
      });
      showToast(res.message, 'success');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update password.', 'error');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 max-w-4xl">
      <form onSubmit={handleSaveProfile} className="lg:col-span-7 rounded-2xl glass-panel p-6 space-y-5">
        <div className="flex items-center gap-4">
          <Avatar src={avatarUrl} name={fullName} size="xl" />
          <div>
            <div className="font-display text-lg font-bold">{user.fullName}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {ROLE_LABELS[user.role]} · {user.email}
            </div>
            <label className="inline-block mt-2 px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              Change Photo
              <input type="file" accept="image/*" onChange={handleAvatar} className="hidden" />
            </label>
          </div>
        </div>

        <div className="space-y-3.5 pt-2">
          <div>
            <label className="block text-xs font-medium mb-1">Full Name</label>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Phone</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Department</label>
            <input value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
        </div>

        <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60">
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </form>

      <form onSubmit={handlePasswordChange} className="lg:col-span-5 rounded-2xl glass-panel p-6 space-y-4 h-fit">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-violet-500" />
          <h2 className="font-display text-base font-semibold">Security & Password</h2>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Set or rotate your institutional login password (minimum 8 characters).
        </p>
        <div>
          <label className="block text-xs font-medium mb-1">Current Password (if previously set)</label>
          <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">New Password</label>
          <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
        </div>
        <button type="submit" disabled={pwSaving} className="w-full py-2.5 rounded-xl text-sm font-semibold bg-violet-600 hover:bg-violet-700 text-white disabled:opacity-60">
          {pwSaving ? 'Updating...' : 'Update Password'}
        </button>
      </form>
    </div>
  );
}
