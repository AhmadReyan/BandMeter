import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Gauge,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Upload,
  Wifi,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AutoTrackerState, DetectionMode } from '../hooks/useAutoDataTracker';
import {
  CATEGORY_LABELS,
  buildDailyChartData,
  formatDataAmount,
  formatGbValue,
  formatMonthLabel,
  type NetworkCycleStats,
  type NetworkPlanConfig,
  type UsageAlert,
  type UsageEntry,
} from '../types/dataUsage';

interface OverviewViewProps {
  selectedMonth: string;
  mobileStats: NetworkCycleStats;
  wifiStats: NetworkCycleStats;
  mobilePlan: NetworkPlanConfig;
  wifiPlan: NetworkPlanConfig;
  monthEntries: UsageEntry[];
  liveMonthEntries: UsageEntry[];
  activeAlerts: UsageAlert[];
  tracker: AutoTrackerState;
  loading: boolean;
  seedingSample: boolean;
  importingFile: boolean;
  onToggleTracking: () => void;
  onChangeDetectionMode: (mode: DetectionMode) => void;
  onSyncNow: () => Promise<void>;
  onRunBandwidthCheck: () => Promise<void>;
  onImportFile: (file: File) => Promise<void>;
  onOpenReset: () => void;
  onAcknowledgeAlert: (alertId: string) => Promise<void>;
  onNavigate: (tab: 'overview' | 'log' | 'limits' | 'breakdown') => void;
  onLoadSample: () => Promise<void>;
}

function StatusLabel({
  status,
  label,
}: {
  status: NetworkCycleStats['status'];
  label: string;
}) {
  if (status === 'exceeded') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
        {label}
      </span>
    );
  }
  if (status === 'critical') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        {label}
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      {label}
    </span>
  );
}

function RadialProgressRing({
  percent,
  strokeColor,
}: {
  percent: number;
  strokeColor: string;
}) {
  const size = 68;
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative w-[68px] h-[68px] shrink-0 flex items-center justify-center">
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-300"
        />
      </svg>
      <span className="absolute text-xs font-bold font-mono tabular-nums text-slate-900">
        {percent >= 100 ? '100%' : `${Math.round(percent)}%`}
      </span>
    </div>
  );
}

function NetworkMeterCard({
  stats,
  plan,
  isActiveChannel,
  isTracking,
  liveSessionMb,
  pendingMb,
  onEditLimits,
}: {
  stats: NetworkCycleStats;
  plan: NetworkPlanConfig;
  isActiveChannel: boolean;
  isTracking: boolean;
  liveSessionMb: number;
  pendingMb: number;
  onEditLimits: () => void;
}) {
  const isMobile = stats.networkType === 'mobile';
  const clampedPct = Math.min(100, stats.percentUsed);

  const barColor =
    stats.status === 'exceeded' || stats.status === 'critical'
      ? 'bg-red-600'
      : stats.status === 'warning'
        ? 'bg-amber-500'
        : isMobile
          ? 'bg-blue-600'
          : 'bg-teal-600';

  const ringStroke =
    stats.status === 'exceeded' || stats.status === 'critical'
      ? '#dc2626'
      : stats.status === 'warning'
        ? '#d97706'
        : isMobile
          ? '#2563eb'
          : '#0d9488';

  return (
    <section className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
      <div className="space-y-5">
        {/* Header Row */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isMobile ? 'bg-blue-50 text-blue-600' : 'bg-teal-50 text-teal-600'
              }`}
            >
              {isMobile ? <Smartphone className="w-5 h-5" /> : <Wifi className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 truncate">
                {isMobile ? 'Mobile Internet' : 'Wi-Fi Internet'}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span className="truncate max-w-[140px] sm:max-w-none">{plan.planName}</span>
                <span aria-hidden="true">·</span>
                {isActiveChannel ? (
                  <span className={isTracking ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {isTracking ? 'Live Metering' : 'Paused'}
                  </span>
                ) : (
                  <span className="text-slate-400">Standby</span>
                )}
              </div>
            </div>
          </div>
          <div className="shrink-0 pt-0.5">
            <StatusLabel status={stats.status} label={stats.statusLabel} />
          </div>
        </div>

        {/* Hero Metric + Radial Ring */}
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
              {formatGbValue(stats.usedGb)}
            </div>
            <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              of {formatGbValue(stats.limitGb)} limit ·{' '}
              {stats.percentUsed >= 100
                ? `+${formatGbValue(stats.usedGb - stats.limitGb)} over`
                : `${formatGbValue(stats.remainingGb)} left`}
            </div>
          </div>
          <RadialProgressRing percent={stats.percentUsed} strokeColor={ringStroke} />
        </div>

        {/* Linear Threshold Bar */}
        <div className="space-y-1.5">
          <div className="relative h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barColor}`}
              style={{ width: `${clampedPct}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-slate-900/35"
              style={{ left: `${plan.warningThresholdPct}%` }}
              title={`Warning alert at ${plan.warningThresholdPct}%`}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-red-700/60"
              style={{ left: `${plan.criticalThresholdPct}%` }}
              title={`Critical alert at ${plan.criticalThresholdPct}%`}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
            <span>Resets Day {plan.resetDay}</span>
            <span>
              Warn {plan.warningThresholdPct}% · Crit {plan.criticalThresholdPct}%
            </span>
          </div>
        </div>

        {/* Secondary Metrics Row */}
        <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-100">
          <div>
            <div className="text-[11px] text-slate-500">Daily Avg</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
              {formatGbValue(stats.dailyAverageGb)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Safe Pace</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
              {formatGbValue(stats.safeDailyBudgetGb)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Forecast</div>
            <div
              className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${
                stats.onTrack ? 'text-slate-900' : 'text-amber-700'
              }`}
            >
              {formatGbValue(stats.projectedMonthEndGb)}
            </div>
          </div>
        </div>
      </div>

      {/* Footer Info & Limit Configuration */}
      <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
        <span className="text-xs font-mono tabular-nums text-slate-500 truncate">
          {isActiveChannel
            ? `Session: ${formatDataAmount(liveSessionMb)}${pendingMb > 0 ? ` (+${formatDataAmount(pendingMb)})` : ''}`
            : liveSessionMb > 0
              ? `Session: ${formatDataAmount(liveSessionMb)} (Standby)`
              : 'Inactive interface'}
        </span>
        <button
          type="button"
          onClick={onEditLimits}
          className="min-h-[44px] px-2 -mr-2 inline-flex items-center text-xs font-semibold text-blue-700 hover:text-blue-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {plan.alertsEnabled ? 'Edit Limits' : 'Alerts Off'}
        </button>
      </div>
    </section>
  );
}

export function OverviewView({
  selectedMonth,
  mobileStats,
  wifiStats,
  mobilePlan,
  wifiPlan,
  monthEntries,
  liveMonthEntries,
  activeAlerts,
  tracker,
  loading,
  seedingSample,
  importingFile,
  onToggleTracking,
  onChangeDetectionMode,
  onSyncNow,
  onRunBandwidthCheck,
  onImportFile,
  onOpenReset,
  onAcknowledgeAlert,
  onNavigate,
  onLoadSample,
}: OverviewViewProps) {
  const [chartChannel, setChartChannel] = useState<'both' | 'mobile' | 'wifi'>('both');
  const [ackingId, setAckingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const dailyData = useMemo(
    () => buildDailyChartData(liveMonthEntries, selectedMonth),
    [liveMonthEntries, selectedMonth]
  );

  const recentEntries = useMemo(() => {
    return [...monthEntries]
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
      .slice(0, 6);
  }, [monthEntries]);

  const totalPendingBytes = tracker.pendingBytes.mobile + tracker.pendingBytes.wifi;

  const handleAck = async (alertId: string) => {
    setAckingId(alertId);
    try {
      await onAcknowledgeAlert(alertId);
    } finally {
      setAckingId(null);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onImportFile(file);
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="h-36 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="h-72 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          <div className="h-72 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      </div>
    );
  }

  const conn = tracker.connection;
  const linkMetaParts: string[] = [];
  if (conn.rawType && conn.rawType !== 'unknown') {
    linkMetaParts.push(`Link: ${conn.rawType}`);
  }
  if (conn.rawType === 'cellular' && conn.effectiveType) {
    linkMetaParts.push(`Cellular: ${conn.effectiveType.toUpperCase()}`);
  }
  if (conn.measuredThroughputMbps !== null) {
    linkMetaParts.push(`${conn.measuredThroughputMbps} Mbps`);
  } else if (conn.downlinkMbps !== null) {
    linkMetaParts.push(`~${conn.downlinkMbps} Mbps`);
  }
  if (conn.measuredLatencyMs !== null) {
    linkMetaParts.push(`${conn.measuredLatencyMs} ms`);
  } else if (conn.rttMs !== null) {
    linkMetaParts.push(`${conn.rttMs} ms RTT`);
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.json,text/csv,application/json"
        className="hidden"
        onChange={handleFileSelected}
      />

      {/* Active Monthly Limit Alerts Banner */}
      {activeAlerts.length > 0 && (
        <div className="bg-white border border-red-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
          <div className="px-5 py-3.5 flex items-center justify-between gap-4 bg-red-50/70">
            <div className="flex items-center gap-2 text-red-800">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="text-sm font-semibold">
                {activeAlerts.length} Active Limit {activeAlerts.length === 1 ? 'Alert' : 'Alerts'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('limits')}
              className="min-h-[36px] px-2 text-xs font-semibold text-red-800 hover:text-red-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Manage
            </button>
          </div>
          {activeAlerts.map((alert) => (
            <div
              key={alert.id}
              className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-slate-900">
                    {alert.networkType === 'mobile' ? 'Mobile Internet' : 'Wi-Fi Internet'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      alert.level === 'exceeded' || alert.level === 'critical'
                        ? 'text-red-700 font-semibold'
                        : 'text-amber-700 font-semibold'
                    }
                  >
                    {alert.level === 'exceeded'
                      ? 'Limit Exceeded'
                      : alert.level === 'critical'
                        ? `Critical (${alert.thresholdPct}%)`
                        : `Warning (${alert.thresholdPct}%)`}
                  </span>
                </div>
                <p className="text-sm text-slate-700 leading-snug">{alert.message}</p>
              </div>
              <button
                type="button"
                disabled={ackingId === alert.id}
                onClick={() => handleAck(alert.id)}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 self-stretch sm:self-center cursor-pointer"
              >
                {ackingId === alert.id ? 'Updating...' : 'Acknowledge'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Dual Independent Network Meters (First above the fold for immediate mobile scanning) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 items-stretch">
        <NetworkMeterCard
          stats={mobileStats}
          plan={mobilePlan}
          isActiveChannel={conn.activeChannel === 'mobile'}
          isTracking={tracker.isTracking}
          liveSessionMb={tracker.sessionTotalBytes.mobile / (1024 * 1024)}
          pendingMb={tracker.pendingBytes.mobile / (1024 * 1024)}
          onEditLimits={() => onNavigate('limits')}
        />
        <NetworkMeterCard
          stats={wifiStats}
          plan={wifiPlan}
          isActiveChannel={conn.activeChannel === 'wifi'}
          isTracking={tracker.isTracking}
          liveSessionMb={tracker.sessionTotalBytes.wifi / (1024 * 1024)}
          pendingMb={tracker.pendingBytes.wifi / (1024 * 1024)}
          onEditLimits={() => onNavigate('limits')}
        />
      </div>

      {/* Live Automatic Network Monitor (Android-native touch controls + Reset) */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Activity
                className={`w-4 h-4 shrink-0 ${
                  tracker.isTracking && conn.online ? 'text-emerald-600' : 'text-slate-400'
                }`}
              />
              <h2 className="text-sm font-semibold text-slate-900">Automatic Network Monitor</h2>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  !conn.online
                    ? 'text-red-600'
                    : tracker.isTracking
                      ? 'text-emerald-700'
                      : 'text-slate-500'
                }`}
              >
                {tracker.isTracking && conn.online && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"
                    aria-hidden="true"
                  />
                )}
                {!conn.online
                  ? 'Offline'
                  : tracker.isTracking
                    ? `Live on ${conn.activeChannel === 'mobile' ? 'Mobile' : 'Wi-Fi'}`
                    : 'Paused'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
              <span>Pending: {formatDataAmount(totalPendingBytes / (1024 * 1024))}</span>
              <span aria-hidden="true">·</span>
              <span>{tracker.requestsObserved} transfers</span>
              {linkMetaParts.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{linkMetaParts.join(' · ')}</span>
                </>
              )}
              {tracker.lastSampleAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {tracker.lastSampleAt.toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Interface Routing Selector (Touch-friendly 44px height) */}
          <div
            className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl"
            role="group"
            aria-label="Network interface detection mode"
          >
            {(['auto', 'mobile', 'wifi'] as DetectionMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeDetectionMode(mode)}
                className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  tracker.detectionMode === mode
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode === 'auto' ? 'Auto-Detect' : mode === 'mobile' ? 'Mobile' : 'Wi-Fi'}
              </button>
            ))}
          </div>
        </div>

        {/* Touch-sized Action Buttons Grid (2-col on mobile, inline flex on desktop) */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onToggleTracking}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
          >
            {tracker.isTracking ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                Resume
              </>
            )}
          </button>

          <button
            type="button"
            disabled={tracker.testingSpeed || !conn.online}
            onClick={() => void onRunBandwidthCheck()}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 disabled:opacity-40 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
          >
            <Gauge className="w-3.5 h-3.5" />
            {tracker.testingSpeed ? 'Measuring...' : 'Speed Check'}
          </button>

          <button
            type="button"
            disabled={tracker.syncingNow || totalPendingBytes < 1024}
            onClick={() => void onSyncNow()}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 disabled:opacity-40 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${tracker.syncingNow ? 'animate-spin' : ''}`} />
            {tracker.syncingNow ? 'Syncing...' : 'Sync Now'}
          </button>

          <button
            type="button"
            disabled={importingFile}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 disabled:opacity-50 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {importingFile ? 'Importing...' : 'Import CSV'}
          </button>

          <button
            type="button"
            onClick={onOpenReset}
            className="col-span-2 sm:col-span-1 sm:ml-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50/70 border border-red-200 rounded-xl hover:bg-red-100/70 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Data
          </button>
        </div>
      </section>

      {/* Daily Usage Comparison Chart */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Daily Usage · {formatMonthLabel(selectedMonth)}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Mobile and Wi-Fi consumption recorded day by day (GB)
            </p>
          </div>
          <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(['both', 'mobile', 'wifi'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setChartChannel(mode)}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  chartChannel === mode
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode === 'both' ? 'Both' : mode === 'mobile' ? 'Mobile' : 'Wi-Fi'}
              </button>
            ))}
          </div>
        </div>

        <div className="h-60 sm:h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyData} margin={{ top: 8, right: 4, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="day"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: '#e2e8f0' }}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
                unit=" GB"
              />
              <Tooltip
                cursor={{ fill: '#f1f5f9' }}
                contentStyle={{
                  backgroundColor: '#ffffff',
                  borderColor: '#e2e8f0',
                  borderRadius: '12px',
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono, monospace',
                }}
                formatter={(value: unknown, name: unknown) => [
                  `${Number(value).toFixed(3)} GB`,
                  name === 'mobileGb' ? 'Mobile Internet' : 'Wi-Fi Internet',
                ]}
                labelFormatter={(day) => `${selectedMonth}-${day}`}
              />
              {(chartChannel === 'both' || chartChannel === 'mobile') && (
                <Bar
                  dataKey="mobileGb"
                  name="mobileGb"
                  fill="#2563eb"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={18}
                />
              )}
              {(chartChannel === 'both' || chartChannel === 'wifi') && (
                <Bar
                  dataKey="wifiGb"
                  name="wifiGb"
                  fill="#0d9488"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={18}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 pt-1">
          <span className="inline-flex items-center gap-2 font-mono tabular-nums">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
            Mobile ({formatGbValue(mobileStats.usedGb)})
          </span>
          <span className="inline-flex items-center gap-2 font-mono tabular-nums">
            <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 inline-block" />
            Wi-Fi ({formatGbValue(wifiStats.usedGb)})
          </span>
        </div>
      </section>

      {/* Recently Synced Sessions: Touch List on Android Phones, Table on Desktop */}
      <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Captured Traffic</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Latest synced records for {formatMonthLabel(selectedMonth)}
            </p>
          </div>
          {monthEntries.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('log')}
              className="min-h-[44px] px-2 -mr-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              View All ({monthEntries.length})
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {recentEntries.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-4">
            <Database className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900">
                No synced sessions yet for {formatMonthLabel(selectedMonth)}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Live metering automatically captures active traffic and saves every 15 seconds. You
                can also import a carrier/router report or load sample data.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={importingFile}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Carrier / Router CSV
              </button>
              <button
                type="button"
                disabled={seedingSample}
                onClick={onLoadSample}
                className="min-h-[44px] px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl disabled:opacity-50 transition-colors cursor-pointer"
              >
                {seedingSample ? 'Syncing Sample...' : 'Load Sample Device Sync'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile Android Tap List Rows (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {recentEntries.map((entry) => {
                const isMobile = entry.networkType === 'mobile';
                return (
                  <div
                    key={entry.id}
                    className="px-5 py-3.5 min-h-[64px] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          isMobile ? 'bg-blue-50 text-blue-600' : 'bg-teal-50 text-teal-600'
                        }`}
                      >
                        {isMobile ? (
                          <Smartphone className="w-4 h-4" />
                        ) : (
                          <Wifi className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {CATEGORY_LABELS[entry.category]}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {isMobile ? 'Mobile' : 'Wi-Fi'} · {entry.date}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                        {formatDataAmount(entry.amountMb)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop High-Density Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-6">Date</th>
                    <th className="py-2.5 px-4">Network</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Source</th>
                    <th className="py-2.5 px-6 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {recentEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-6 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {entry.date}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                            entry.networkType === 'mobile' ? 'text-blue-700' : 'text-teal-700'
                          }`}
                        >
                          {entry.networkType === 'mobile' ? (
                            <Smartphone className="w-3.5 h-3.5" />
                          ) : (
                            <Wifi className="w-3.5 h-3.5" />
                          )}
                          {entry.networkType === 'mobile' ? 'Mobile' : 'Wi-Fi'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {CATEGORY_LABELS[entry.category]}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                        {entry.note || 'Auto-tracked session'}
                      </td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {formatDataAmount(entry.amountMb)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
