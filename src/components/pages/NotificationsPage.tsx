import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Bell, CheckCheck, Info, Send } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';
import type { NotificationItem, UserRole } from '../../types/index.ts';

export function NotificationsPage({
  role,
  onReadAll,
}: {
  role: UserRole;
  onReadAll: () => void;
}) {
  const { showToast } = useToast();
  const isAdmin = role === 'super_admin' || role === 'admin';
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [composeOpen, setComposeOpen] = useState(false);

  const [targetRole, setTargetRole] = useState<'student' | 'teacher' | 'admin'>('student');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState<'INFO' | 'WARNING' | 'ALERT' | 'SUCCESS'>('INFO');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/api/notifications');
      setItems(res.notifications);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load notifications.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleMarkReadAll = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      onReadAll();
      showToast('All notifications marked read.', 'success');
    } catch {
      showToast('Unable to update notifications.', 'error');
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/notifications', {
        method: 'POST',
        body: JSON.stringify({ targetRole, title, message, type }),
      });
      showToast('Announcement broadcast sent.', 'success');
      setComposeOpen(false);
      setTitle('');
      setMessage('');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send announcement.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Attendance alerts, correction updates, and institutional announcements.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleMarkReadAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Mark All Read
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-violet-600 text-white whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              Send Announcement
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl glass-panel overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
            <Bell className="w-6 h-6 text-slate-400" />
            <span>You are all caught up.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {items.map((n) => (
              <div key={n.id} className={`p-5 flex items-start gap-3.5 ${!n.isRead ? 'bg-blue-500/5' : ''}`}>
                <div className="mt-0.5 shrink-0">
                  {n.type === 'ALERT' || n.type === 'WARNING' ? (
                    <AlertTriangle className="w-4 h-4 text-rose-500" />
                  ) : (
                    <Info className="w-4 h-4 text-blue-500" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</div>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                      {new Date(n.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{n.message}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={composeOpen} title="Broadcast Announcement" onClose={() => setComposeOpen(false)} size="sm">
        <form onSubmit={handleSend} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Audience</label>
              <select value={targetRole} onChange={(e) => setTargetRole(e.target.value as 'student' | 'teacher' | 'admin')} className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <option value="student">All Students</option>
                <option value="teacher">All Faculty</option>
                <option value="admin">Admins</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select value={type} onChange={(e) => setType(e.target.value as NotificationItem['type'])} className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <option value="INFO">Info</option>
                <option value="WARNING">Warning</option>
                <option value="ALERT">Alert</option>
                <option value="SUCCESS">Success</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Title</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Message</label>
            <textarea required rows={3} value={message} onChange={(e) => setMessage(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setComposeOpen(false)} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">Send</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
