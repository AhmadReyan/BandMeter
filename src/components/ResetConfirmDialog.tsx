import { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw, Smartphone, Trash2, Wifi, X } from 'lucide-react';
import type { ResetScope } from '../lib/usageService';
import { formatMonthLabel, type UsageAlert, type UsageEntry } from '../types/dataUsage';

interface ResetConfirmDialogProps {
  open: boolean;
  selectedMonth: string;
  entries: UsageEntry[];
  alerts: UsageAlert[];
  onClose: () => void;
  onConfirmReset: (scope: ResetScope) => Promise<void>;
}

export function ResetConfirmDialog({
  open,
  selectedMonth,
  entries,
  alerts,
  onClose,
  onConfirmReset,
}: ResetConfirmDialogProps) {
  const [scope, setScope] = useState<ResetScope>('month_both');
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    if (open) {
      setScope('month_both');
      setResetting(false);
    }
  }, [open]);

  if (!open) return null;

  const monthLabel = formatMonthLabel(selectedMonth);
  const monthMobileCount = entries.filter(
    (e) => e.billingMonth === selectedMonth && e.networkType === 'mobile'
  ).length;
  const monthWifiCount = entries.filter(
    (e) => e.billingMonth === selectedMonth && e.networkType === 'wifi'
  ).length;
  const monthBothCount = monthMobileCount + monthWifiCount;

  const options: {
    id: ResetScope;
    title: string;
    subtitle: string;
    countLabel: string;
    icon: typeof RotateCcw;
    accentClass: string;
  }[] = [
    {
      id: 'month_both',
      title: `Reset ${monthLabel} (Mobile & Wi-Fi)`,
      subtitle: 'Clears this month’s recorded usage, active alerts, and live counters.',
      countLabel: `${monthBothCount} ${monthBothCount === 1 ? 'record' : 'records'}`,
      icon: RotateCcw,
      accentClass: 'text-slate-700',
    },
    {
      id: 'month_mobile',
      title: `Reset Mobile Only (${monthLabel})`,
      subtitle: 'Clears only cellular mobile usage, mobile alerts, and live mobile buffer.',
      countLabel: `${monthMobileCount} ${monthMobileCount === 1 ? 'record' : 'records'}`,
      icon: Smartphone,
      accentClass: 'text-blue-600',
    },
    {
      id: 'month_wifi',
      title: `Reset Wi-Fi Only (${monthLabel})`,
      subtitle: 'Clears only Wi-Fi usage, Wi-Fi alerts, and live Wi-Fi buffer.',
      countLabel: `${monthWifiCount} ${monthWifiCount === 1 ? 'record' : 'records'}`,
      icon: Wifi,
      accentClass: 'text-teal-600',
    },
    {
      id: 'all_data',
      title: 'Full Reset (All Months & Plans)',
      subtitle: 'Deletes all history and alerts across every month and restores default limits.',
      countLabel: `${entries.length} records · ${alerts.length} alerts`,
      icon: Trash2,
      accentClass: 'text-red-600',
    },
  ];

  const handleConfirm = async () => {
    setResetting(true);
    try {
      await onConfirmReset(scope);
      onClose();
    } finally {
      setResetting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-dialog-title"
    >
      <div
        className="fixed inset-0"
        onClick={() => !resetting && onClose()}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 overflow-hidden pb-safe">
        {/* Android bottom-sheet drag handle */}
        <div className="sm:hidden flex justify-center pt-3 pb-1">
          <div className="w-10 h-1.5 bg-slate-300 rounded-full" />
        </div>

        <div className="px-6 pt-4 sm:pt-5 pb-4 border-b border-slate-100 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-red-600" />
            </div>
            <div>
              <h2 id="reset-dialog-title" className="text-base font-semibold text-slate-900">
                Confirm Data Reset
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Choose what you want to reset. This action cannot be undone.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={resetting}
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Close reset confirmation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-2.5 max-h-[60vh] overflow-y-auto">
          {options.map((opt) => {
            const Icon = opt.icon;
            const selected = scope === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={resetting}
                onClick={() => setScope(opt.id)}
                className={`w-full text-left p-3.5 rounded-2xl border transition-colors flex items-start gap-3 min-h-[64px] cursor-pointer ${
                  selected
                    ? opt.id === 'all_data'
                      ? 'border-red-600 bg-red-50/40'
                      : 'border-slate-900 bg-slate-50'
                    : 'border-slate-200 bg-white hover:bg-slate-50/70'
                }`}
              >
                <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center shrink-0 mt-0.5">
                  <Icon className={`w-4 h-4 ${opt.accentClass}`} />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 leading-snug">
                      {opt.title}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">{opt.subtitle}</p>
                  <p className="text-xs font-mono tabular-nums text-slate-600 pt-0.5">
                    {opt.countLabel}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="px-5 py-4 border-t border-slate-100 grid grid-cols-2 gap-3 bg-white">
          <button
            type="button"
            disabled={resetting}
            onClick={onClose}
            className="min-h-[48px] px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={resetting}
            onClick={() => void handleConfirm()}
            className="min-h-[48px] px-4 py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-xl transition-colors active:scale-[0.98] cursor-pointer"
          >
            {resetting ? 'Resetting...' : 'Confirm Reset'}
          </button>
        </div>
      </div>
    </div>
  );
}
