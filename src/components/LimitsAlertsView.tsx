import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  RotateCcw,
  Save,
  Smartphone,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  SCHEMA_LIMITS,
  formatGbValue,
  formatMonthLabel,
  type NetworkPlanConfig,
  type NetworkPlanInput,
  type NetworkType,
  type UsageAlert,
} from '../types/dataUsage';

interface LimitsAlertsViewProps {
  mobilePlan: NetworkPlanConfig;
  wifiPlan: NetworkPlanConfig;
  alerts: UsageAlert[];
  onSavePlan: (input: NetworkPlanInput) => Promise<void>;
  onAcknowledgeAlert: (alertId: string) => Promise<void>;
  onDeleteAlert: (alertId: string) => Promise<void>;
  onOpenReset: () => void;
}

function PlanEditorPanel({
  plan,
  onSave,
}: {
  plan: NetworkPlanConfig;
  onSave: (input: NetworkPlanInput) => Promise<void>;
}) {
  const isMobile = plan.networkType === 'mobile';
  const [planName, setPlanName] = useState(plan.planName);
  const [monthlyLimitGb, setMonthlyLimitGb] = useState(String(plan.monthlyLimitGb));
  const [resetDay, setResetDay] = useState(String(plan.resetDay));
  const [warningThresholdPct, setWarningThresholdPct] = useState(plan.warningThresholdPct);
  const [criticalThresholdPct, setCriticalThresholdPct] = useState(plan.criticalThresholdPct);
  const [dailyCapReminderGb, setDailyCapReminderGb] = useState(String(plan.dailyCapReminderGb));
  const [alertsEnabled, setAlertsEnabled] = useState(plan.alertsEnabled);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPlanName(plan.planName);
    setMonthlyLimitGb(String(plan.monthlyLimitGb));
    setResetDay(String(plan.resetDay));
    setWarningThresholdPct(plan.warningThresholdPct);
    setCriticalThresholdPct(plan.criticalThresholdPct);
    setDailyCapReminderGb(String(plan.dailyCapReminderGb));
    setAlertsEnabled(plan.alertsEnabled);
  }, [plan]);

  const isDirty =
    planName.trim() !== plan.planName ||
    Number(monthlyLimitGb) !== plan.monthlyLimitGb ||
    Number(resetDay) !== plan.resetDay ||
    warningThresholdPct !== plan.warningThresholdPct ||
    criticalThresholdPct !== plan.criticalThresholdPct ||
    Number(dailyCapReminderGb) !== plan.dailyCapReminderGb ||
    alertsEnabled !== plan.alertsEnabled;

  const handleWarningChange = (val: number) => {
    setWarningThresholdPct(val);
    if (criticalThresholdPct <= val) {
      setCriticalThresholdPct(Math.min(SCHEMA_LIMITS.CRITICAL_PCT_MAX, val + 5));
    }
  };

  const handleCriticalChange = (val: number) => {
    if (val <= warningThresholdPct) {
      setWarningThresholdPct(Math.max(SCHEMA_LIMITS.WARNING_PCT_MIN, val - 5));
    }
    setCriticalThresholdPct(val);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);

    const limitVal = Number(monthlyLimitGb);
    const resetVal = Math.round(Number(resetDay));
    const dailyVal = Number(dailyCapReminderGb);

    if (!Number.isFinite(limitVal) || limitVal < SCHEMA_LIMITS.MONTHLY_LIMIT_GB_MIN) {
      setError('Monthly limit must be greater than 0 GB.');
      return;
    }
    if (!Number.isFinite(resetVal) || resetVal < 1 || resetVal > 28) {
      setError('Billing reset day must be between 1 and 28.');
      return;
    }
    if (criticalThresholdPct <= warningThresholdPct) {
      setError('Critical threshold must be higher than the warning threshold.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        networkType: plan.networkType,
        planName: planName.trim().slice(0, SCHEMA_LIMITS.PLAN_NAME_MAX),
        monthlyLimitGb: limitVal,
        resetDay: resetVal,
        warningThresholdPct,
        criticalThresholdPct,
        alertsEnabled,
        dailyCapReminderGb: Number.isFinite(dailyVal) && dailyVal >= 0 ? dailyVal : 0,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save plan settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-5 flex flex-col justify-between"
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            {isMobile ? (
              <Smartphone className="w-4 h-4 text-blue-600 shrink-0" />
            ) : (
              <Wifi className="w-4 h-4 text-teal-600 shrink-0" />
            )}
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isMobile ? 'Mobile Internet Limits' : 'Wi-Fi Internet Limits'}
              </h2>
              <p className="text-xs text-slate-500">
                {isMobile
                  ? 'Cellular carrier allowance & alert triggers'
                  : 'Home or office broadband cap & alert triggers'}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={alertsEnabled}
            onClick={() => setAlertsEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              alertsEnabled
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {alertsEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            {alertsEnabled ? 'Alerts On' : 'Alerts Off'}
          </button>
        </div>

        {/* Plan Name */}
        <div className="space-y-1.5">
          <label
            htmlFor={`plan-name-${plan.networkType}`}
            className="block text-xs font-medium text-slate-700"
          >
            Plan Label
          </label>
          <input
            id={`plan-name-${plan.networkType}`}
            type="text"
            required
            maxLength={SCHEMA_LIMITS.PLAN_NAME_MAX}
            value={planName}
            onChange={(e) => setPlanName(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        {/* Monthly Limit & Reset Day */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor={`limit-${plan.networkType}`}
              className="block text-xs font-medium text-slate-700"
            >
              Monthly Limit (GB)
            </label>
            <input
              id={`limit-${plan.networkType}`}
              type="number"
              step="any"
              min={0.01}
              max={SCHEMA_LIMITS.MONTHLY_LIMIT_GB_MAX}
              required
              value={monthlyLimitGb}
              onChange={(e) => setMonthlyLimitGb(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={`reset-${plan.networkType}`}
              className="block text-xs font-medium text-slate-700"
            >
              Reset Day (1–28)
            </label>
            <input
              id={`reset-${plan.networkType}`}
              type="number"
              min={1}
              max={28}
              required
              value={resetDay}
              onChange={(e) => setResetDay(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={`daily-${plan.networkType}`}
              className="block text-xs font-medium text-slate-700"
            >
              Daily Target (GB)
            </label>
            <input
              id={`daily-${plan.networkType}`}
              type="number"
              step="any"
              min={0}
              max={SCHEMA_LIMITS.DAILY_CAP_GB_MAX}
              value={dailyCapReminderGb}
              onChange={(e) => setDailyCapReminderGb(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* Alert Threshold Sliders */}
        <div className="space-y-4 pt-2 border-t border-slate-100">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor={`warn-${plan.networkType}`}
                className="font-medium text-slate-700"
              >
                Warning Alert Threshold
              </label>
              <span className="font-mono tabular-nums font-semibold text-amber-700">
                {warningThresholdPct}% ({formatGbValue((Number(monthlyLimitGb) || 0) * (warningThresholdPct / 100))})
              </span>
            </div>
            <input
              id={`warn-${plan.networkType}`}
              type="range"
              min={10}
              max={94}
              value={warningThresholdPct}
              onChange={(e) => handleWarningChange(Number(e.target.value))}
              className="w-full accent-amber-600 cursor-pointer"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor={`crit-${plan.networkType}`}
                className="font-medium text-slate-700"
              >
                Critical Alert Threshold
              </label>
              <span className="font-mono tabular-nums font-semibold text-red-700">
                {criticalThresholdPct}% ({formatGbValue((Number(monthlyLimitGb) || 0) * (criticalThresholdPct / 100))})
              </span>
            </div>
            <input
              id={`crit-${plan.networkType}`}
              type="range"
              min={15}
              max={99}
              value={criticalThresholdPct}
              onChange={(e) => handleCriticalChange(Number(e.target.value))}
              className="w-full accent-red-600 cursor-pointer"
            />
          </div>

          <p className="text-xs text-slate-500">
            A 100% Cap Exceeded alert fires automatically whenever usage passes{' '}
            <span className="font-mono tabular-nums font-medium text-slate-700">
              {formatGbValue(Number(monthlyLimitGb) || 0)}
            </span>{' '}
            while alerts are enabled.
          </p>
        </div>

        {error && (
          <p className="text-xs text-red-600 font-medium" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-100">
        <span className="text-xs text-slate-500">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Settings saved &amp; alerts re-checked
            </span>
          ) : isDirty ? (
            'Unsaved changes'
          ) : (
            'Up to date'
          )}
        </span>
        <button
          type="submit"
          disabled={saving || !isDirty}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : `Save ${isMobile ? 'Mobile' : 'Wi-Fi'} Plan`}
        </button>
      </div>
    </form>
  );
}

export function LimitsAlertsView({
  mobilePlan,
  wifiPlan,
  alerts,
  onSavePlan,
  onAcknowledgeAlert,
  onDeleteAlert,
  onOpenReset,
}: LimitsAlertsViewProps) {
  const [alertFilter, setAlertFilter] = useState<'all' | NetworkType>('all');
  const [notifStatus, setNotifStatus] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredAlerts = alerts
    .filter((a) => alertFilter === 'all' || a.networkType === alertFilter)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      if (a.billingMonth !== b.billingMonth) return a.billingMonth < b.billingMonth ? 1 : -1;
      return b.thresholdPct - a.thresholdPct;
    });

  const requestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setNotifStatus(result);
    } catch {
      setNotifStatus('denied');
    }
  };

  const handleAck = async (id: string) => {
    setBusyId(id);
    try {
      await onAcknowledgeAlert(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteAlert(id);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Separate Mobile and Wi-Fi Plan Editors */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <PlanEditorPanel plan={mobilePlan} onSave={onSavePlan} />
        <PlanEditorPanel plan={wifiPlan} onSave={onSavePlan} />
      </div>

      {/* Optional Browser Notification Strip */}
      {notifStatus !== 'unsupported' && (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-slate-900">Browser Limit Notifications</h3>
            <p className="text-xs text-slate-500">
              {notifStatus === 'granted'
                ? 'Browser notifications are active when Mobile or Wi-Fi crosses a threshold.'
                : notifStatus === 'denied'
                  ? 'Browser notifications are blocked in your browser settings. In-app alerts remain active.'
                  : 'Receive desktop notifications in addition to in-app banners when a monthly limit threshold is crossed.'}
            </p>
          </div>
          {notifStatus === 'default' && (
            <button
              type="button"
              onClick={requestBrowserNotifications}
              className="px-4 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
            >
              Enable Browser Alerts
            </button>
          )}
          {notifStatus === 'granted' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
              <CheckCircle2 className="w-4 h-4" />
              Enabled
            </span>
          )}
        </div>
      )}

      {/* Alert History Log */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Triggered Alert History</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Monthly threshold notifications recorded separately for Mobile and Wi-Fi
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(['all', 'mobile', 'wifi'] as const).map((channel) => (
              <button
                key={channel}
                type="button"
                onClick={() => setAlertFilter(channel)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  alertFilter === channel
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {channel === 'all' ? 'All' : channel === 'mobile' ? 'Mobile' : 'Wi-Fi'}
              </button>
            ))}
          </div>
        </div>

        {filteredAlerts.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2">
            <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-900">No threshold alerts triggered</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              When your Mobile or Wi-Fi consumption crosses its configured warning, critical, or
              100% cap threshold, alerts will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredAlerts.map((alert) => {
              const isExceeded = alert.level === 'exceeded';
              const isCritical = alert.level === 'critical';
              return (
                <div
                  key={alert.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          alert.networkType === 'mobile' ? 'text-blue-700' : 'text-teal-700'
                        }`}
                      >
                        {alert.networkType === 'mobile' ? (
                          <Smartphone className="w-3.5 h-3.5" />
                        ) : (
                          <Wifi className="w-3.5 h-3.5" />
                        )}
                        {alert.networkType === 'mobile' ? 'Mobile' : 'Wi-Fi'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          isExceeded || isCritical ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {isExceeded ? (
                          <AlertOctagon className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {isExceeded
                          ? 'Limit Exceeded (100%)'
                          : isCritical
                            ? `Critical (${alert.thresholdPct}%)`
                            : `Warning (${alert.thresholdPct}%)`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatMonthLabel(alert.billingMonth)}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          alert.status === 'active'
                            ? 'text-slate-900 font-medium'
                            : 'text-slate-400'
                        }
                      >
                        {alert.status === 'active' ? 'Active' : 'Acknowledged'}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700">{alert.message}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                    {alert.status === 'active' && (
                      <button
                        type="button"
                        disabled={busyId === alert.id}
                        onClick={() => handleAck(alert.id)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Acknowledge
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === alert.id}
                      onClick={() => handleDelete(alert.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 disabled:opacity-50 transition-colors cursor-pointer"
                      aria-label="Remove alert from history"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Reset Usage Data Card */}
      <section className="bg-white border border-slate-200/90 rounded-2xl px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-slate-900">Reset Tracked Usage &amp; Alerts</h3>
          <p className="text-xs text-slate-500">
            Clear Mobile only, Wi-Fi only, the current month, or reset all history and limits after
            confirmation.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenReset}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-red-700 bg-red-50/80 border border-red-200 rounded-xl hover:bg-red-100/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Data
        </button>
      </section>
    </div>
  );
}
