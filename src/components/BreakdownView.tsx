import { useMemo } from 'react';
import { Smartphone, Wifi } from 'lucide-react';
import {
  CATEGORY_LABELS,
  USAGE_CATEGORIES,
  formatGbValue,
  formatMonthLabel,
  mbToGb,
  type NetworkCycleStats,
  type NetworkPlanConfig,
  type NetworkType,
  type UsageCategory,
  type UsageEntry,
} from '../types/dataUsage';

interface BreakdownViewProps {
  selectedMonth: string;
  monthEntries: UsageEntry[];
  mobileStats: NetworkCycleStats;
  wifiStats: NetworkCycleStats;
  mobilePlan: NetworkPlanConfig;
  wifiPlan: NetworkPlanConfig;
}

interface CategorySummary {
  category: UsageCategory;
  label: string;
  gb: number;
  pct: number;
  count: number;
}

function buildCategoryBreakdown(
  entries: UsageEntry[],
  networkType: NetworkType
): {
  items: CategorySummary[];
  peakDay: { date: string; gb: number } | null;
  avgEntryGb: number;
} {
  const filtered = entries.filter((e) => e.networkType === networkType);
  const totalMb = filtered.reduce((acc, e) => acc + e.amountMb, 0);

  const byCat = new Map<UsageCategory, { mb: number; count: number }>();
  const byDay = new Map<string, number>();

  for (const e of filtered) {
    const prev = byCat.get(e.category) ?? { mb: 0, count: 0 };
    byCat.set(e.category, { mb: prev.mb + e.amountMb, count: prev.count + 1 });
    byDay.set(e.date, (byDay.get(e.date) ?? 0) + e.amountMb);
  }

  const items: CategorySummary[] = USAGE_CATEGORIES.map((c) => {
    const rec = byCat.get(c.value) ?? { mb: 0, count: 0 };
    return {
      category: c.value,
      label: CATEGORY_LABELS[c.value],
      gb: mbToGb(rec.mb),
      pct: totalMb > 0 ? (rec.mb / totalMb) * 100 : 0,
      count: rec.count,
    };
  })
    .filter((item) => item.count > 0)
    .sort((a, b) => b.gb - a.gb);

  let peakDay: { date: string; gb: number } | null = null;
  for (const [date, mb] of byDay.entries()) {
    const gb = mbToGb(mb);
    if (!peakDay || gb > peakDay.gb) {
      peakDay = { date, gb };
    }
  }

  const avgEntryGb = filtered.length > 0 ? mbToGb(totalMb / filtered.length) : 0;

  return { items, peakDay, avgEntryGb };
}

function ChannelBreakdownCard({
  networkType,
  stats,
  plan,
  breakdown,
}: {
  networkType: NetworkType;
  stats: NetworkCycleStats;
  plan: NetworkPlanConfig;
  breakdown: ReturnType<typeof buildCategoryBreakdown>;
}) {
  const isMobile = networkType === 'mobile';
  const barColor = isMobile ? 'bg-blue-600' : 'bg-teal-600';
  const dailyTargetMet =
    plan.dailyCapReminderGb <= 0 || stats.dailyAverageGb <= plan.dailyCapReminderGb;

  return (
    <section className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-6">
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-2">
          {isMobile ? (
            <Smartphone className="w-4 h-4 text-blue-600" />
          ) : (
            <Wifi className="w-4 h-4 text-teal-600" />
          )}
          <h2 className="text-base font-semibold text-slate-900">
            {isMobile ? 'Mobile Internet Breakdown' : 'Wi-Fi Internet Breakdown'}
          </h2>
        </div>
        <span className="text-sm font-semibold font-mono tabular-nums text-slate-900">
          {formatGbValue(stats.usedGb)}
        </span>
      </div>

      {/* Key Diagnostics */}
      <div className="grid grid-cols-3 gap-4">
        <div>
          <div className="text-xs text-slate-500">Peak Day</div>
          <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
            {breakdown.peakDay ? formatGbValue(breakdown.peakDay.gb) : '—'}
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-400">
            {breakdown.peakDay ? breakdown.peakDay.date : 'No logs'}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Avg Session</div>
          <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
            {formatGbValue(breakdown.avgEntryGb)}
          </div>
          <div className="text-xs text-slate-400">{stats.entryCount} entries</div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Daily Target</div>
          <div
            className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${
              dailyTargetMet ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {plan.dailyCapReminderGb > 0 ? formatGbValue(plan.dailyCapReminderGb) : 'Off'}
          </div>
          <div className="text-xs text-slate-400">
            {plan.dailyCapReminderGb > 0
              ? dailyTargetMet
                ? 'On pace'
                : 'Above target'
              : 'No target set'}
          </div>
        </div>
      </div>

      {/* Category Progress Rows */}
      <div className="space-y-3.5 pt-4 border-t border-slate-100">
        <h3 className="text-xs font-semibold text-slate-700">Consumption by Category</h3>
        {breakdown.items.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No {isMobile ? 'Mobile' : 'Wi-Fi'} usage recorded for this month yet.
          </p>
        ) : (
          <div className="space-y-3.5">
            {breakdown.items.map((item) => (
              <div key={item.category} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 truncate">{item.label}</span>
                  <span className="font-mono tabular-nums text-slate-600 shrink-0">
                    {formatGbValue(item.gb)}{' '}
                    <span className="text-slate-400">({item.pct.toFixed(0)}%)</span>
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${Math.max(3, item.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function BreakdownView({
  selectedMonth,
  monthEntries,
  mobileStats,
  wifiStats,
  mobilePlan,
  wifiPlan,
}: BreakdownViewProps) {
  const mobileBreakdown = useMemo(
    () => buildCategoryBreakdown(monthEntries, 'mobile'),
    [monthEntries]
  );
  const wifiBreakdown = useMemo(
    () => buildCategoryBreakdown(monthEntries, 'wifi'),
    [monthEntries]
  );

  const combinedGb = mobileStats.usedGb + wifiStats.usedGb;
  const mobileSharePct = combinedGb > 0 ? (mobileStats.usedGb / combinedGb) * 100 : 0;
  const wifiSharePct = combinedGb > 0 ? (wifiStats.usedGb / combinedGb) * 100 : 0;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Combined Mobile vs Wi-Fi Share Overview */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Channel Mix · {formatMonthLabel(selectedMonth)}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Proportion of total monthly data carried over Mobile vs. Wi-Fi networks
            </p>
          </div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
            {formatGbValue(combinedGb)}{' '}
            <span className="text-xs font-normal text-slate-500">combined</span>
          </div>
        </div>

        <div className="h-3.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
          {combinedGb > 0 ? (
            <>
              <div
                className="h-full bg-blue-600 transition-all duration-300"
                style={{ width: `${mobileSharePct}%` }}
                title={`Mobile: ${mobileSharePct.toFixed(1)}%`}
              />
              <div
                className="h-full bg-teal-600 transition-all duration-300"
                style={{ width: `${wifiSharePct}%` }}
                title={`Wi-Fi: ${wifiSharePct.toFixed(1)}%`}
              />
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 text-xs font-mono tabular-nums">
          <div className="flex items-center gap-2 text-slate-700">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
            <span>
              Mobile: {formatGbValue(mobileStats.usedGb)} ({mobileSharePct.toFixed(1)}%)
            </span>
          </div>
          <div className="flex items-center gap-2 text-slate-700">
            <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 inline-block" />
            <span>
              Wi-Fi: {formatGbValue(wifiStats.usedGb)} ({wifiSharePct.toFixed(1)}%)
            </span>
          </div>
        </div>
      </section>

      {/* Independent Mobile & Wi-Fi Category Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <ChannelBreakdownCard
          networkType="mobile"
          stats={mobileStats}
          plan={mobilePlan}
          breakdown={mobileBreakdown}
        />
        <ChannelBreakdownCard
          networkType="wifi"
          stats={wifiStats}
          plan={wifiPlan}
          breakdown={wifiBreakdown}
        />
      </div>
    </div>
  );
}
