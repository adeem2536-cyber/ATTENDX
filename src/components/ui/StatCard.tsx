import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string | number;
  helper?: string;
  icon: LucideIcon;
  tone?: 'blue' | 'violet' | 'emerald' | 'rose' | 'amber' | 'sky';
}

const TONE_MAP = {
  blue: 'text-blue-600 dark:text-blue-400 bg-blue-500/10',
  violet: 'text-violet-600 dark:text-violet-400 bg-violet-500/10',
  emerald: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
  rose: 'text-rose-600 dark:text-rose-400 bg-rose-500/10',
  amber: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
  sky: 'text-sky-600 dark:text-sky-400 bg-sky-500/10',
};

export function StatCard({ label, value, helper, icon: Icon, tone = 'blue' }: StatCardProps) {
  return (
    <div className="rounded-2xl glass-panel card-3d p-5 flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${TONE_MAP[tone]}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
      <div>
        <div className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
          {value}
        </div>
        {helper && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">{helper}</p>
        )}
      </div>
    </div>
  );
}
