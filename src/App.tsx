import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Activity,
  BellRing,
  Calendar,
  LayoutDashboard,
  List,
  LogOut,
  Pause,
  PieChart,
  Play,
  RotateCcw,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { BreakdownView } from './components/BreakdownView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LimitsAlertsView } from './components/LimitsAlertsView';
import { OverviewView } from './components/OverviewView';
import { ResetConfirmDialog } from './components/ResetConfirmDialog';
import { UsageLogView } from './components/UsageLogView';
import { useAutoDataTracker } from './hooks/useAutoDataTracker';
import { auth, db, handleFirestoreError, signOutUser } from './lib/firebase';
import {
  acknowledgeAlert,
  deleteAlert,
  deleteUsageEntry,
  ensureUserProfileAndDefaults,
  importUsageEntriesBatch,
  loadSampleMonthData,
  resetUsageData,
  saveNetworkPlan,
  syncNetworkAlertsForMonth,
  upsertAutoTrackedDailyEntry,
  type ResetScope,
} from './lib/usageService';
import {
  DEFAULT_PLANS,
  OperationType,
  computeNetworkCycleStats,
  formatDataAmount,
  getCurrentMonthString,
  getRecentMonths,
  getTodayDateString,
  mbToGb,
  parseImportedUsageFile,
  type NetworkPlanConfig,
  type NetworkPlanInput,
  type NetworkType,
  type UsageAlert,
  type UsageCategory,
  type UsageEntry,
} from './types/dataUsage';

type NavTab = 'overview' | 'log' | 'limits' | 'breakdown';

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', shortLabel: 'Overview', icon: LayoutDashboard },
  { id: 'log', label: 'Captured History', shortLabel: 'History', icon: List },
  { id: 'limits', label: 'Limits & Alerts', shortLabel: 'Limits', icon: BellRing },
  { id: 'breakdown', label: 'Breakdown', shortLabel: 'Stats', icon: PieChart },
];

function WorkspaceApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profileReady, setProfileReady] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthString());
  const recentMonths = useMemo(() => getRecentMonths(6), []);
  const currentMonth = getCurrentMonthString();

  const [plans, setPlans] = useState<Record<NetworkType, NetworkPlanConfig>>({
    mobile: { ownerId: '', ...DEFAULT_PLANS.mobile },
    wifi: { ownerId: '', ...DEFAULT_PLANS.wifi },
  });
  const [entries, setEntries] = useState<UsageEntry[]>([]);
  const [alerts, setAlerts] = useState<UsageAlert[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [seedingSample, setSeedingSample] = useState(false);
  const [importingFile, setImportingFile] = useState(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [firestoreFatalError, setFirestoreFatalError] = useState<Error | null>(null);

  const plansRef = useRef(plans);
  const entriesRef = useRef(entries);
  const alertsRef = useRef(alerts);
  plansRef.current = plans;
  entriesRef.current = entries;
  alertsRef.current = alerts;

  if (firestoreFatalError) {
    throw firestoreFatalError;
  }

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfileReady(false);
        setEntries([]);
        setAlerts([]);
        setDataLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  // Ensure user profile & default Mobile/Wi-Fi plans on first sign-in
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    setDataLoading(true);

    ensureUserProfileAndDefaults(user)
      .then(() => {
        if (!cancelled) setProfileReady(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setFirestoreFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const uid = user?.uid;

  // Live Firestore subscriptions strictly gated on authReady, profileReady, and uid
  useEffect(() => {
    if (!authReady || !profileReady || !uid) return;

    let loadedSettings = false;
    let loadedEntries = false;
    const markDone = () => {
      if (loadedSettings && loadedEntries) setDataLoading(false);
    };

    const settingsPath = `users/${uid}/settings`;
    const settingsQuery = query(
      collection(db, 'users', uid, 'settings'),
      where('ownerId', '==', uid),
      limit(10)
    );
    const unsubSettings = onSnapshot(
      settingsQuery,
      (snap) => {
        setPlans((prev) => {
          const next = { ...prev };
          snap.forEach((d) => {
            const data = d.data() as NetworkPlanConfig;
            if (d.id === 'mobile' || d.id === 'wifi') {
              next[d.id] = data;
            }
          });
          return next;
        });
        loadedSettings = true;
        markDone();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, settingsPath);
        } catch (wrapped) {
          setFirestoreFatalError(wrapped as Error);
        }
      }
    );

    const entriesPath = `users/${uid}/usageEntries`;
    const entriesQuery = query(
      collection(db, 'users', uid, 'usageEntries'),
      where('ownerId', '==', uid),
      limit(500)
    );
    const unsubEntries = onSnapshot(
      entriesQuery,
      (snap) => {
        const list: UsageEntry[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<UsageEntry, 'id'>),
        }));
        setEntries(list);
        loadedEntries = true;
        markDone();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, entriesPath);
        } catch (wrapped) {
          setFirestoreFatalError(wrapped as Error);
        }
      }
    );

    const alertsPath = `users/${uid}/alerts`;
    const alertsQuery = query(
      collection(db, 'users', uid, 'alerts'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const unsubAlerts = onSnapshot(
      alertsQuery,
      (snap) => {
        const list: UsageAlert[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<UsageAlert, 'id'>),
        }));
        setAlerts(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, alertsPath);
        } catch (wrapped) {
          setFirestoreFatalError(wrapped as Error);
        }
      }
    );

    return () => {
      unsubSettings();
      unsubEntries();
      unsubAlerts();
    };
  }, [authReady, profileReady, uid]);

  // Automatic traffic flush handler (accumulates into daily Mobile/Wi-Fi record without table clutter)
  const handleAutoFlush = useCallback(
    async (payload: {
      networkType: NetworkType;
      amountMb: number;
      category: UsageCategory;
      note: string;
    }) => {
      if (!uid) return;
      const today = getTodayDateString();
      const targetMonth = today.slice(0, 7);

      await upsertAutoTrackedDailyEntry(uid, {
        networkType: payload.networkType,
        amountMb: payload.amountMb,
        category: payload.category,
        date: today,
        note: payload.note,
      });

      const existingMb = entriesRef.current
        .filter((e) => e.networkType === payload.networkType && e.billingMonth === targetMonth)
        .reduce((acc, e) => acc + e.amountMb, 0);

      const alertMsg = await syncNetworkAlertsForMonth({
        uid,
        networkType: payload.networkType,
        billingMonth: targetMonth,
        usedGb: mbToGb(existingMb + payload.amountMb),
        plan: plansRef.current[payload.networkType],
        existingAlerts: alertsRef.current,
      });

      if (alertMsg) {
        showToast(`Alert triggered: ${alertMsg}`);
      }
    },
    [uid, showToast]
  );

  const {
    state: trackerState,
    toggleTracking,
    changeDetectionMode,
    syncAllPending,
    runBandwidthCheck,
    resetSessionCounters,
  } = useAutoDataTracker({
    enabled: Boolean(authReady && profileReady && uid),
    onFlush: handleAutoFlush,
  });

  // Include live unsynced session bytes in the current month's gauges & chart so numbers update live
  const entriesWithLivePending = useMemo(() => {
    if (selectedMonth !== currentMonth) return entries;
    const today = getTodayDateString();
    const augmented = [...entries];
    if (trackerState.pendingBytes.mobile > 0) {
      augmented.push({
        id: '__live_mobile__',
        ownerId: uid ?? '',
        networkType: 'mobile',
        amountMb: trackerState.pendingBytes.mobile / (1024 * 1024),
        category: 'browsing',
        date: today,
        billingMonth: currentMonth,
        note: 'Live Mobile session buffer',
      });
    }
    if (trackerState.pendingBytes.wifi > 0) {
      augmented.push({
        id: '__live_wifi__',
        ownerId: uid ?? '',
        networkType: 'wifi',
        amountMb: trackerState.pendingBytes.wifi / (1024 * 1024),
        category: 'browsing',
        date: today,
        billingMonth: currentMonth,
        note: 'Live Wi-Fi session buffer',
      });
    }
    return augmented;
  }, [entries, selectedMonth, currentMonth, trackerState.pendingBytes, uid]);

  const monthEntries = useMemo(
    () => entries.filter((e) => e.billingMonth === selectedMonth),
    [entries, selectedMonth]
  );

  const liveMonthEntries = useMemo(
    () => entriesWithLivePending.filter((e) => e.billingMonth === selectedMonth),
    [entriesWithLivePending, selectedMonth]
  );

  const mobileStats = useMemo(
    () => computeNetworkCycleStats('mobile', entriesWithLivePending, plans.mobile, selectedMonth),
    [entriesWithLivePending, plans.mobile, selectedMonth]
  );

  const wifiStats = useMemo(
    () => computeNetworkCycleStats('wifi', entriesWithLivePending, plans.wifi, selectedMonth),
    [entriesWithLivePending, plans.wifi, selectedMonth]
  );

  const activeAlertsForMonth = useMemo(
    () =>
      alerts
        .filter((a) => a.status === 'active' && a.billingMonth === selectedMonth)
        .sort((a, b) => b.thresholdPct - a.thresholdPct),
    [alerts, selectedMonth]
  );

  const totalActiveAlertsCount = useMemo(
    () => alerts.filter((a) => a.status === 'active').length,
    [alerts]
  );

  const handleSyncNow = async () => {
    const didSync = await syncAllPending();
    if (didSync) {
      showToast('Synced buffered session traffic to your monthly ledger.');
    }
  };

  const handleRunBandwidthCheck = async () => {
    const result = await runBandwidthCheck();
    if (result) {
      const channelName = result.channel === 'mobile' ? 'Mobile' : 'Wi-Fi';
      showToast(
        `${channelName} speed check: ${result.mbps} Mbps (${formatDataAmount(result.bytes / (1024 * 1024))} metered)`
      );
    }
  };

  const handleConfirmReset = async (scope: ResetScope) => {
    if (!uid) return;
    const { deletedEntries, deletedAlerts } = await resetUsageData({
      uid,
      scope,
      billingMonth: selectedMonth,
      entries,
      alerts,
    });

    if (scope === 'month_mobile') {
      resetSessionCounters('mobile');
      showToast(`Reset Mobile data (${deletedEntries} records, ${deletedAlerts} alerts cleared).`);
    } else if (scope === 'month_wifi') {
      resetSessionCounters('wifi');
      showToast(`Reset Wi-Fi data (${deletedEntries} records, ${deletedAlerts} alerts cleared).`);
    } else if (scope === 'all_data') {
      resetSessionCounters();
      showToast('Full reset complete. All usage history cleared and default limits restored.');
    } else {
      resetSessionCounters();
      showToast(
        `Reset current month (${deletedEntries} records, ${deletedAlerts} alerts cleared).`
      );
    }
  };

  const handleImportFile = async (file: File) => {
    if (!uid) return;
    setImportingFile(true);
    try {
      const text = await file.text();
      const parsed = parseImportedUsageFile(text, file.name);
      if (parsed.length === 0) {
        showToast('No valid usage rows found. Use CSV (Date, Network, Amount MB/GB) or JSON.');
        return;
      }
      const { importedCount, triggeredMessages } = await importUsageEntriesBatch(
        uid,
        parsed,
        plans,
        entries,
        alerts
      );
      if (triggeredMessages.length > 0) {
        showToast(`Imported ${importedCount} records · ${triggeredMessages[0]}`);
      } else {
        showToast(`Automatically imported ${importedCount} usage records from ${file.name}.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to parse usage report file.');
    } finally {
      setImportingFile(false);
    }
  };

  const handleDeleteEntry = async (entry: UsageEntry) => {
    if (!uid) return;
    await deleteUsageEntry(uid, entry.id);
    showToast('Captured record deleted.');
  };

  const handleSavePlan = async (input: NetworkPlanInput) => {
    if (!uid) return;
    await saveNetworkPlan(uid, input);

    const currentUsedMb = entriesWithLivePending
      .filter((e) => e.networkType === input.networkType && e.billingMonth === selectedMonth)
      .reduce((acc, e) => acc + e.amountMb, 0);

    const nextPlan: NetworkPlanConfig = {
      ...plans[input.networkType],
      ...input,
      ownerId: uid,
    };

    const alertMsg = await syncNetworkAlertsForMonth({
      uid,
      networkType: input.networkType,
      billingMonth: selectedMonth,
      usedGb: mbToGb(currentUsedMb),
      plan: nextPlan,
      existingAlerts: alerts,
    });

    if (alertMsg) {
      showToast(`Alert triggered: ${alertMsg}`);
    } else {
      showToast(`${input.networkType === 'mobile' ? 'Mobile' : 'Wi-Fi'} plan saved.`);
    }
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    if (!uid) return;
    await acknowledgeAlert(uid, alertId);
    showToast('Alert acknowledged.');
  };

  const handleDeleteAlert = async (alertId: string) => {
    if (!uid) return;
    await deleteAlert(uid, alertId);
    showToast('Alert removed from history.');
  };

  const handleLoadSample = async () => {
    if (!uid) return;
    setSeedingSample(true);
    try {
      await loadSampleMonthData(uid, selectedMonth, plans, entries, alerts);
      showToast('Synced sample Mobile and Wi-Fi device data for this month.');
    } finally {
      setSeedingSample(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f4f6fa] flex items-center justify-center">
        <div className="text-sm text-slate-500">Loading BandMeter...</div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const currentTabLabel = NAV_ITEMS.find((i) => i.id === activeTab)?.label ?? 'Overview';

  return (
    <div className="min-h-screen bg-[#f4f6fa] flex">
      {/* Desktop Left Sidebar (256px on lg+) */}
      <aside className="hidden lg:flex lg:flex-col lg:justify-between w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="space-y-6">
          <div className="px-5 py-5 border-b border-slate-200">
            <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
              BandMeter
            </span>
          </div>

          <nav className="px-3 space-y-1" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.id === 'limits' && totalActiveAlertsCount > 0 && (
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold ${
                        isActive ? 'text-amber-300' : 'text-red-600'
                      }`}
                    >
                      {totalActiveAlertsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Compact Sidebar Monthly Utilization Summary */}
          <div className="px-5 pt-4 border-t border-slate-100 space-y-3">
            <div className="text-xs font-medium text-slate-500">Current Month Status</div>
            <div className="space-y-2 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Mobile</span>
                <span
                  className={
                    mobileStats.percentUsed >= 100
                      ? 'text-red-700 font-semibold'
                      : mobileStats.percentUsed >= plans.mobile.warningThresholdPct
                        ? 'text-amber-700 font-semibold'
                        : 'text-slate-900 font-medium'
                  }
                >
                  {mobileStats.percentUsed.toFixed(0)}%
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Wi-Fi</span>
                <span
                  className={
                    wifiStats.percentUsed >= 100
                      ? 'text-red-700 font-semibold'
                      : wifiStats.percentUsed >= plans.wifi.warningThresholdPct
                        ? 'text-amber-700 font-semibold'
                        : 'text-slate-900 font-medium'
                  }
                >
                  {wifiStats.percentUsed.toFixed(0)}%
                </span>
              </div>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-emerald-600" />
                  Active
                </span>
                <span className="text-slate-900 font-medium">
                  {trackerState.connection.activeChannel === 'mobile' ? 'Mobile' : 'Wi-Fi'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Desktop Account Footer */}
        <div className="p-4 border-t border-slate-200 space-y-2.5">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {user.displayName || 'Account Holder'}
            </div>
            <div className="text-xs text-slate-500 truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={() => signOutUser()}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Android-friendly Top App Bar (56px mobile, 64px desktop) */}
        <header className="bg-white/95 backdrop-blur-md border-b border-slate-200/90 px-4 sm:px-8 h-14 lg:h-16 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="font-bold tracking-tight text-slate-900 font-display lg:text-slate-400 lg:font-normal whitespace-nowrap">
              BandMeter
            </span>
            <span className="text-slate-300 hidden lg:inline" aria-hidden="true">
              /
            </span>
            <h1 className="hidden lg:block font-semibold text-slate-900 truncate">
              {currentTabLabel}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <select
                aria-label="Select billing month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="min-h-[40px] pl-8 pr-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer max-w-[140px] sm:max-w-none"
              >
                {recentMonths.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={toggleTracking}
              className={`hidden sm:inline-flex min-h-[40px] items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                trackerState.isTracking
                  ? 'text-white bg-slate-900 hover:bg-slate-800'
                  : 'text-slate-900 bg-slate-100 hover:bg-slate-200'
              }`}
            >
              {trackerState.isTracking ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  Auto-Tracking On
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Resume Tracking
                </>
              )}
            </button>

            {/* Mobile Account / Quick Actions Trigger */}
            <button
              type="button"
              onClick={() => setAccountSheetOpen(true)}
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
              aria-label="Account and options"
            >
              <UserIcon className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Scrollable Viewport (extra bottom clearance on phones for Fixed Bottom Nav) */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 pt-5 pb-24 lg:py-8">
          {activeTab === 'overview' && (
            <OverviewView
              selectedMonth={selectedMonth}
              mobileStats={mobileStats}
              wifiStats={wifiStats}
              mobilePlan={plans.mobile}
              wifiPlan={plans.wifi}
              monthEntries={monthEntries}
              liveMonthEntries={liveMonthEntries}
              activeAlerts={activeAlertsForMonth}
              tracker={trackerState}
              loading={dataLoading}
              seedingSample={seedingSample}
              importingFile={importingFile}
              onToggleTracking={toggleTracking}
              onChangeDetectionMode={changeDetectionMode}
              onSyncNow={handleSyncNow}
              onRunBandwidthCheck={handleRunBandwidthCheck}
              onImportFile={handleImportFile}
              onOpenReset={() => setResetDialogOpen(true)}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onNavigate={setActiveTab}
              onLoadSample={handleLoadSample}
            />
          )}

          {activeTab === 'log' && (
            <UsageLogView
              selectedMonth={selectedMonth}
              monthEntries={monthEntries}
              importingFile={importingFile}
              onImportFile={handleImportFile}
              onOpenReset={() => setResetDialogOpen(true)}
              onDeleteEntry={handleDeleteEntry}
            />
          )}

          {activeTab === 'limits' && (
            <LimitsAlertsView
              mobilePlan={plans.mobile}
              wifiPlan={plans.wifi}
              alerts={alerts}
              onSavePlan={handleSavePlan}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onDeleteAlert={handleDeleteAlert}
              onOpenReset={() => setResetDialogOpen(true)}
            />
          )}

          {activeTab === 'breakdown' && (
            <BreakdownView
              selectedMonth={selectedMonth}
              monthEntries={liveMonthEntries}
              mobileStats={mobileStats}
              wifiStats={wifiStats}
              mobilePlan={plans.mobile}
              wifiPlan={plans.wifi}
            />
          )}
        </main>
      </div>

      {/* Android Material 3 Fixed Bottom Navigation Bar (< lg) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-16 px-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 cursor-pointer"
              >
                <div
                  className={`relative px-4 py-1 rounded-2xl transition-colors ${
                    isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-500'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {item.id === 'limits' && totalActiveAlertsCount > 0 && (
                    <span
                      className="absolute -top-0.5 right-2 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-mono font-bold flex items-center justify-center"
                      aria-label={`${totalActiveAlertsCount} active alerts`}
                    >
                      {totalActiveAlertsCount}
                    </span>
                  )}
                </div>
                <span
                  className={`text-[11px] font-medium tracking-tight ${
                    isActive ? 'text-blue-700 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Android Bottom Sheet for Account & Reset Options */}
      {accountSheetOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-900/50 backdrop-blur-xs flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Account options"
        >
          <div
            className="fixed inset-0"
            onClick={() => setAccountSheetOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full bg-white rounded-t-3xl border-t border-slate-200 p-5 pb-safe space-y-4">
            <div className="flex justify-center -mt-2 mb-1">
              <div className="w-10 h-1.5 bg-slate-300 rounded-full" />
            </div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 truncate">
                  {user.displayName || 'Account Holder'}
                </div>
                <div className="text-xs text-slate-500 truncate">{user.email}</div>
              </div>
              <button
                type="button"
                onClick={() => setAccountSheetOpen(false)}
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl"
                aria-label="Close account sheet"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  toggleTracking();
                  setAccountSheetOpen(false);
                }}
                className="w-full min-h-[48px] flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                {trackerState.isTracking ? (
                  <>
                    <Pause className="w-4 h-4" />
                    Pause Auto-Tracking
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    Resume Auto-Tracking
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setAccountSheetOpen(false);
                  setResetDialogOpen(true);
                }}
                className="w-full min-h-[48px] flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Reset Usage Data
              </button>

              <button
                type="button"
                onClick={() => {
                  setAccountSheetOpen(false);
                  void signOutUser();
                }}
                className="w-full min-h-[48px] flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Confirmation Bottom Sheet / Dialog */}
      <ResetConfirmDialog
        open={resetDialogOpen}
        selectedMonth={selectedMonth}
        entries={entries}
        alerts={alerts}
        onClose={() => setResetDialogOpen(false)}
        onConfirmReset={handleConfirmReset}
      />

      {/* Transient Feedback Toast (positioned above Android bottom nav on mobile) */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 sm:max-w-sm bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-xl shadow-lg border border-slate-700"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
