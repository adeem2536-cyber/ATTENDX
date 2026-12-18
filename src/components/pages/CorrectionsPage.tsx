import { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { useToast } from '../ui/ToastProvider.tsx';
import { type CorrectionItem, STATUS_META, type UserRole } from '../../types/index.ts';

export function CorrectionsPage({ role }: { role: UserRole }) {
  const { showToast } = useToast();
  const canReview = role === 'super_admin' || role === 'admin' || role === 'teacher';
  const [requests, setRequests] = useState<CorrectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ requests: CorrectionItem[] }>('/api/corrections');
      setRequests(res.requests);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load correction requests.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReview = async (id: number, decision: 'APPROVED' | 'REJECTED') => {
    setBusyId(id);
    try {
      const res = await apiRequest<{ message: string }>(`/api/corrections/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      showToast(res.message, decision === 'APPROVED' ? 'success' : 'info');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Review failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-500 dark:text-slate-400">
        {canReview
          ? 'Review and approve attendance correction requests submitted by students in your classes.'
          : 'Track the approval status of attendance correction requests you have submitted from your dashboard.'}
      </p>

      <div className="rounded-2xl glass-panel overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">Loading requests...</div>
        ) : requests.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">No correction requests found.</div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {requests.map((req) => (
              <div key={req.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-slate-900 dark:text-white">{req.studentName}</span>
                    <span className="text-xs text-slate-400">· Roll {req.rollNumber}</span>
                    <span className="text-xs text-slate-400">· {req.subjectName}</span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">· {req.date}</span>
                  </div>
                  <div className="text-xs">
                    <span className={STATUS_META[req.currentStatus]?.textClass}>{STATUS_META[req.currentStatus]?.label}</span>
                    <span className="mx-2 text-slate-400">→</span>
                    <span className={`font-semibold ${STATUS_META[req.requestedStatus]?.textClass}`}>{STATUS_META[req.requestedStatus]?.label}</span>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{req.reason}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {req.status === 'PENDING' && canReview ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => handleReview(req.id, 'APPROVED')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => handleReview(req.id, 'REJECTED')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </>
                  ) : (
                    <span
                      className={`text-xs font-semibold ${
                        req.status === 'APPROVED'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : req.status === 'REJECTED'
                            ? 'text-rose-500'
                            : 'text-amber-500'
                      }`}
                    >
                      {req.status}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
