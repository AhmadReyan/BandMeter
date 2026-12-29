import type { Timestamp } from 'firebase/firestore';

export type NetworkType = 'mobile' | 'wifi';

export type UsageCategory =
  | 'streaming'
  | 'social'
  | 'work'
  | 'downloads'
  | 'gaming'
  | 'browsing'
  | 'hotspot'
  | 'other';

export type AlertLevel = 'warning' | 'critical' | 'exceeded';

export type AlertStatus = 'active' | 'acknowledged';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

/**
 * Validation constants synced verbatim with firebase-blueprint.json
 */
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX_LENGTH: 128,
  DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  MONTH_PATTERN: /^\d{4}-\d{2}$/,
  DISPLAY_NAME_MAX: 100,
  EMAIL_MAX: 254,
  PLAN_NAME_MAX: 80,
  NOTE_MAX: 140,
  ALERT_MESSAGE_MAX: 200,
  MONTHLY_LIMIT_GB_MIN: 0.01,
  MONTHLY_LIMIT_GB_MAX: 100000,
  RESET_DAY_MIN: 1,
  RESET_DAY_MAX: 28,
  WARNING_PCT_MIN: 10,
  WARNING_PCT_MAX: 98,
  CRITICAL_PCT_MIN: 15,
  CRITICAL_PCT_MAX: 99,
  DAILY_CAP_GB_MAX: 10000,
  AMOUNT_MB_MAX: 10485760,
} as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NetworkPlanConfig {
  ownerId: string;
  networkType: NetworkType;
  planName: string;
  monthlyLimitGb: number;
  resetDay: number;
  warningThresholdPct: number;
  criticalThresholdPct: number;
  alertsEnabled: boolean;
  dailyCapReminderGb: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UsageEntry {
  id: string;
  ownerId: string;
  networkType: NetworkType;
  amountMb: number;
  category: UsageCategory;
  date: string; // YYYY-MM-DD
  billingMonth: string; // YYYY-MM
  note: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UsageAlert {
  id: string;
  ownerId: string;
  networkType: NetworkType;
  billingMonth: string; // YYYY-MM
  level: AlertLevel;
  thresholdPct: number;
  usedGb: number;
  limitGb: number;
  message: string;
  status: AlertStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UsageEntryInput {
  networkType: NetworkType;
  amountMb: number;
  category: UsageCategory;
  date: string;
  note: string;
}

export interface NetworkPlanInput {
  networkType: NetworkType;
  planName: string;
  monthlyLimitGb: number;
  resetDay: number;
  warningThresholdPct: number;
  criticalThresholdPct: number;
  alertsEnabled: boolean;
  dailyCapReminderGb: number;
}

export const USAGE_CATEGORIES: { value: UsageCategory; label: string }[] = [
  { value: 'streaming', label: 'Video & Audio Streaming' },
  { value: 'work', label: 'Work & Video Calls' },
  { value: 'social', label: 'Social Media' },
  { value: 'downloads', label: 'Downloads & OS Updates' },
  { value: 'gaming', label: 'Gaming & Cloud Play' },
  { value: 'browsing', label: 'Web Browsing & Maps' },
  { value: 'hotspot', label: 'Hotspot & Tethering' },
  { value: 'other', label: 'Other Activity' },
];

export const CATEGORY_LABELS: Record<UsageCategory, string> = USAGE_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.value] = item.label;
    return acc;
  },
  {} as Record<UsageCategory, string>
);

export const DEFAULT_PLANS: Record<NetworkType, Omit<NetworkPlanConfig, 'ownerId' | 'createdAt' | 'updatedAt'>> = {
  mobile: {
    networkType: 'mobile',
    planName: 'Mobile 5G Plan',
    monthlyLimitGb: 20,
    resetDay: 1,
    warningThresholdPct: 75,
    criticalThresholdPct: 90,
    alertsEnabled: true,
    dailyCapReminderGb: 0.75,
  },
  wifi: {
    networkType: 'wifi',
    planName: 'Home Broadband Wi-Fi',
    monthlyLimitGb: 500,
    resetDay: 1,
    warningThresholdPct: 80,
    criticalThresholdPct: 95,
    alertsEnabled: true,
    dailyCapReminderGb: 18,
  },
};

export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthString(): string {
  return getTodayDateString().slice(0, 7);
}

export function getRecentMonths(count = 6): { value: string; label: string }[] {
  const now = new Date();
  const result: { value: string; label: string }[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    result.push({ value: val, label });
  }
  return result;
}

export function formatMonthLabel(monthStr: string): string {
  if (!SCHEMA_LIMITS.MONTH_PATTERN.test(monthStr)) return monthStr;
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function mbToGb(mb: number): number {
  return mb / 1024;
}

export function formatDataAmount(mb: number): string {
  if (!Number.isFinite(mb) || mb <= 0) return '0 KB';
  if (mb < 1) {
    const kb = mb * 1024;
    return kb < 10 ? `${kb.toFixed(1)} KB` : `${Math.round(kb)} KB`;
  }
  if (mb < 1024) {
    return mb < 100 ? `${mb.toFixed(2)} MB` : `${mb.toFixed(1)} MB`;
  }
  const gb = mb / 1024;
  if (gb >= 100) {
    return `${gb.toFixed(1)} GB`;
  }
  return `${gb.toFixed(2)} GB`;
}

export function formatGbValue(gb: number): string {
  if (!Number.isFinite(gb) || gb <= 0) return '0.00 GB';
  if (gb < 1) {
    return formatDataAmount(gb * 1024);
  }
  if (gb >= 100) return `${gb.toFixed(1)} GB`;
  if (gb < 10) return `${gb.toFixed(3)} GB`;
  return `${gb.toFixed(2)} GB`;
}

const VALID_CATEGORY_SET = new Set<UsageCategory>([
  'streaming',
  'social',
  'work',
  'downloads',
  'gaming',
  'browsing',
  'hotspot',
  'other',
]);

function normalizeImportedCategory(raw?: string): UsageCategory {
  if (!raw) return 'browsing';
  const lowered = raw.trim().toLowerCase();
  if (VALID_CATEGORY_SET.has(lowered as UsageCategory)) return lowered as UsageCategory;
  if (lowered.includes('stream') || lowered.includes('video') || lowered.includes('audio')) return 'streaming';
  if (lowered.includes('social')) return 'social';
  if (lowered.includes('work') || lowered.includes('call') || lowered.includes('meeting')) return 'work';
  if (lowered.includes('download') || lowered.includes('update')) return 'downloads';
  if (lowered.includes('game') || lowered.includes('gaming')) return 'gaming';
  if (lowered.includes('hotspot') || lowered.includes('tether')) return 'hotspot';
  if (lowered.includes('brows') || lowered.includes('web') || lowered.includes('map')) return 'browsing';
  return 'other';
}

function normalizeImportedNetwork(raw?: string): NetworkType {
  const lowered = (raw ?? '').trim().toLowerCase();
  if (
    lowered.includes('mobile') ||
    lowered.includes('cell') ||
    lowered.includes('5g') ||
    lowered.includes('4g') ||
    lowered.includes('lte')
  ) {
    return 'mobile';
  }
  return 'wifi';
}

/**
 * Parses a carrier, router, or BandMeter CSV/JSON export into validated UsageEntryInput records.
 */
export function parseImportedUsageFile(content: string, filename: string): UsageEntryInput[] {
  const trimmed = content.trim();
  if (!trimmed) return [];
  const today = getTodayDateString();

  if (filename.toLowerCase().endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as unknown;
    const rows = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { entries?: unknown[] }).entries)
        ? (parsed as { entries: unknown[] }).entries
        : [];

    const results: UsageEntryInput[] = [];
    for (const row of rows.slice(0, 100)) {
      if (typeof row !== 'object' || row === null) continue;
      const obj = row as Record<string, unknown>;
      const mbRaw =
        typeof obj.amountMb === 'number'
          ? obj.amountMb
          : typeof obj.amountGb === 'number'
            ? obj.amountGb * 1024
            : Number(obj.mb ?? obj.amount ?? 0);
      if (!Number.isFinite(mbRaw) || mbRaw <= 0) continue;
      const dateRaw = typeof obj.date === 'string' && SCHEMA_LIMITS.DATE_PATTERN.test(obj.date.slice(0, 10))
        ? obj.date.slice(0, 10)
        : today;
      results.push({
        networkType: normalizeImportedNetwork(String(obj.networkType ?? obj.network ?? 'wifi')),
        amountMb: Math.min(SCHEMA_LIMITS.AMOUNT_MB_MAX, mbRaw),
        category: normalizeImportedCategory(String(obj.category ?? 'other')),
        date: dateRaw,
        note: String(obj.note ?? 'Imported usage report').trim().slice(0, SCHEMA_LIMITS.NOTE_MAX),
      });
    }
    return results;
  }

  // CSV parsing (supports BandMeter CSV exports and generic date,network,amount_mb/gb,category,note)
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim().toLowerCase());

  const idxDate = headers.findIndex((h) => h.includes('date'));
  const idxNetwork = headers.findIndex((h) => h.includes('network') || h.includes('type') || h.includes('channel'));
  const idxMb = headers.findIndex((h) => h.includes('mb'));
  const idxGb = headers.findIndex((h) => h.includes('gb'));
  const idxCat = headers.findIndex((h) => h.includes('category'));
  const idxNote = headers.findIndex((h) => h.includes('note') || h.includes('app') || h.includes('source'));

  const results: UsageEntryInput[] = [];
  for (const line of lines.slice(1, 101)) {
    const cells = line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
    let amountMb = 0;
    if (idxMb >= 0 && cells[idxMb]) {
      amountMb = Number(cells[idxMb]);
    } else if (idxGb >= 0 && cells[idxGb]) {
      amountMb = Number(cells[idxGb]) * 1024;
    }
    if (!Number.isFinite(amountMb) || amountMb <= 0) continue;

    const rawDate = idxDate >= 0 ? cells[idxDate] : '';
    const date = SCHEMA_LIMITS.DATE_PATTERN.test(rawDate.slice(0, 10)) ? rawDate.slice(0, 10) : today;
    results.push({
      networkType: normalizeImportedNetwork(idxNetwork >= 0 ? cells[idxNetwork] : 'wifi'),
      amountMb: Math.min(SCHEMA_LIMITS.AMOUNT_MB_MAX, amountMb),
      category: normalizeImportedCategory(idxCat >= 0 ? cells[idxCat] : 'other'),
      date,
      note: (idxNote >= 0 && cells[idxNote] ? cells[idxNote] : 'Imported usage report').slice(
        0,
        SCHEMA_LIMITS.NOTE_MAX
      ),
    });
  }
  return results;
}

export interface NetworkCycleStats {
  networkType: NetworkType;
  usedMb: number;
  usedGb: number;
  limitGb: number;
  remainingGb: number;
  percentUsed: number;
  status: 'nominal' | 'warning' | 'critical' | 'exceeded';
  statusLabel: string;
  daysElapsed: number;
  daysInMonth: number;
  daysRemaining: number;
  dailyAverageGb: number;
  projectedMonthEndGb: number;
  safeDailyBudgetGb: number;
  onTrack: boolean;
  entryCount: number;
}

export function computeNetworkCycleStats(
  networkType: NetworkType,
  entries: UsageEntry[],
  plan: NetworkPlanConfig,
  billingMonth: string
): NetworkCycleStats {
  const filtered = entries.filter(
    (e) => e.networkType === networkType && e.billingMonth === billingMonth
  );
  const usedMb = filtered.reduce((sum, e) => sum + e.amountMb, 0);
  const usedGb = mbToGb(usedMb);
  const limitGb = plan.monthlyLimitGb > 0 ? plan.monthlyLimitGb : 1;
  const remainingGb = Math.max(0, limitGb - usedGb);
  const percentUsed = (usedGb / limitGb) * 100;

  let status: NetworkCycleStats['status'] = 'nominal';
  let statusLabel = 'Within Limit';
  if (percentUsed >= 100) {
    status = 'exceeded';
    statusLabel = 'Limit Exceeded';
  } else if (percentUsed >= plan.criticalThresholdPct) {
    status = 'critical';
    statusLabel = `Critical (${plan.criticalThresholdPct}%+)`;
  } else if (percentUsed >= plan.warningThresholdPct) {
    status = 'warning';
    statusLabel = `Warning (${plan.warningThresholdPct}%+)`;
  }

  const [year, month] = billingMonth.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const todayStr = getTodayDateString();
  const currentMonthStr = todayStr.slice(0, 7);

  let daysElapsed = daysInMonth;
  if (billingMonth === currentMonthStr) {
    const todayDay = Number(todayStr.slice(8, 10));
    daysElapsed = Math.max(1, Math.min(todayDay, daysInMonth));
  } else if (billingMonth > currentMonthStr) {
    daysElapsed = 1;
  }

  const daysRemaining = Math.max(0, daysInMonth - daysElapsed);
  const dailyAverageGb = usedGb / Math.max(1, daysElapsed);
  const projectedMonthEndGb =
    billingMonth === currentMonthStr ? dailyAverageGb * daysInMonth : usedGb;
  const safeDailyBudgetGb =
    daysRemaining > 0 ? remainingGb / daysRemaining : remainingGb;
  const onTrack = projectedMonthEndGb <= limitGb;

  return {
    networkType,
    usedMb,
    usedGb,
    limitGb,
    remainingGb,
    percentUsed,
    status,
    statusLabel,
    daysElapsed,
    daysInMonth,
    daysRemaining,
    dailyAverageGb,
    projectedMonthEndGb,
    safeDailyBudgetGb,
    onTrack,
    entryCount: filtered.length,
  };
}

export function buildDailyChartData(
  entries: UsageEntry[],
  billingMonth: string
): { day: string; date: string; mobileGb: number; wifiGb: number }[] {
  const [year, month] = billingMonth.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const map = new Map<string, { mobileMb: number; wifiMb: number }>();

  for (let d = 1; d <= daysInMonth; d++) {
    const dateKey = `${billingMonth}-${String(d).padStart(2, '0')}`;
    map.set(dateKey, { mobileMb: 0, wifiMb: 0 });
  }

  for (const entry of entries) {
    if (entry.billingMonth !== billingMonth) continue;
    const bucket = map.get(entry.date);
    if (!bucket) continue;
    if (entry.networkType === 'mobile') {
      bucket.mobileMb += entry.amountMb;
    } else {
      bucket.wifiMb += entry.amountMb;
    }
  }

  return Array.from(map.entries()).map(([date, totals]) => ({
    day: date.slice(8, 10),
    date,
    mobileGb: Number(mbToGb(totals.mobileMb).toFixed(3)),
    wifiGb: Number(mbToGb(totals.wifiMb).toFixed(3)),
  }));
}

export function exportEntriesToCsv(entries: UsageEntry[], filename: string): void {
  const headers = ['Date', 'Network', 'Amount (MB)', 'Amount (GB)', 'Category', 'Note'];
  const escapeCell = (val: string | number) => {
    const s = String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const rows = entries.map((e) => [
    e.date,
    e.networkType === 'mobile' ? 'Mobile' : 'Wi-Fi',
    Math.round(e.amountMb),
    mbToGb(e.amountMb).toFixed(3),
    CATEGORY_LABELS[e.category] ?? e.category,
    e.note,
  ]);
  const csv = [headers.join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
