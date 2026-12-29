import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError } from './firebase';
import {
  DEFAULT_PLANS,
  OperationType,
  SCHEMA_LIMITS,
  formatGbValue,
  mbToGb,
  type AlertLevel,
  type NetworkPlanConfig,
  type NetworkPlanInput,
  type NetworkType,
  type UsageAlert,
  type UsageCategory,
  type UsageEntry,
  type UsageEntryInput,
} from '../types/dataUsage';

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function sanitizeText(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

/**
 * Ensures the parent /users/{uid} document exists before creating default
 * 'mobile' and 'wifi' plan documents (satisfies Master Gate invariant).
 */
export async function ensureUserProfileAndDefaults(user: User): Promise<void> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    const displayName = sanitizeText(
      user.displayName || user.email?.split('@')[0] || 'Account Holder',
      SCHEMA_LIMITS.DISPLAY_NAME_MAX
    ) || 'Account Holder';

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.email) {
        payload.email = sanitizeText(user.email, SCHEMA_LIMITS.EMAIL_MAX);
      }
      await setDoc(userRef, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  // Ensure separate Mobile and Wi-Fi settings documents exist
  const networks: NetworkType[] = ['mobile', 'wifi'];
  for (const networkType of networks) {
    const settingPath = `users/${uid}/settings/${networkType}`;
    const settingRef = doc(db, 'users', uid, 'settings', networkType);
    try {
      const snap = await getDoc(settingRef);
      if (!snap.exists()) {
        const def = DEFAULT_PLANS[networkType];
        await setDoc(settingRef, {
          ownerId: uid,
          networkType,
          planName: def.planName,
          monthlyLimitGb: def.monthlyLimitGb,
          resetDay: def.resetDay,
          warningThresholdPct: def.warningThresholdPct,
          criticalThresholdPct: def.criticalThresholdPct,
          alertsEnabled: def.alertsEnabled,
          dailyCapReminderGb: def.dailyCapReminderGb,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, settingPath);
    }
  }
}

export async function saveNetworkPlan(uid: string, input: NetworkPlanInput): Promise<void> {
  const networkType: NetworkType = input.networkType === 'wifi' ? 'wifi' : 'mobile';
  const settingPath = `users/${uid}/settings/${networkType}`;
  const settingRef = doc(db, 'users', uid, 'settings', networkType);

  const planName =
    sanitizeText(input.planName, SCHEMA_LIMITS.PLAN_NAME_MAX) ||
    DEFAULT_PLANS[networkType].planName;
  const monthlyLimitGb = Number(
    clampNumber(
      input.monthlyLimitGb,
      SCHEMA_LIMITS.MONTHLY_LIMIT_GB_MIN,
      SCHEMA_LIMITS.MONTHLY_LIMIT_GB_MAX
    ).toFixed(2)
  );
  const resetDay = Math.round(
    clampNumber(input.resetDay, SCHEMA_LIMITS.RESET_DAY_MIN, SCHEMA_LIMITS.RESET_DAY_MAX)
  );
  const warningThresholdPct = Math.round(
    clampNumber(
      input.warningThresholdPct,
      SCHEMA_LIMITS.WARNING_PCT_MIN,
      SCHEMA_LIMITS.WARNING_PCT_MAX
    )
  );
  const criticalThresholdPct = Math.round(
    clampNumber(
      Math.max(input.criticalThresholdPct, warningThresholdPct + 1),
      Math.max(SCHEMA_LIMITS.CRITICAL_PCT_MIN, warningThresholdPct + 1),
      SCHEMA_LIMITS.CRITICAL_PCT_MAX
    )
  );
  const dailyCapReminderGb = Number(
    clampNumber(input.dailyCapReminderGb, 0, SCHEMA_LIMITS.DAILY_CAP_GB_MAX).toFixed(2)
  );

  try {
    const existingSnap = await getDoc(settingRef);
    if (existingSnap.exists()) {
      await updateDoc(settingRef, {
        planName,
        monthlyLimitGb,
        resetDay,
        warningThresholdPct,
        criticalThresholdPct,
        alertsEnabled: Boolean(input.alertsEnabled),
        dailyCapReminderGb,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(settingRef, {
        ownerId: uid,
        networkType,
        planName,
        monthlyLimitGb,
        resetDay,
        warningThresholdPct,
        criticalThresholdPct,
        alertsEnabled: Boolean(input.alertsEnabled),
        dailyCapReminderGb,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, settingPath);
  }
}

export async function createUsageEntry(uid: string, input: UsageEntryInput): Promise<string> {
  const colPath = `users/${uid}/usageEntries`;
  const entryRef = doc(collection(db, 'users', uid, 'usageEntries'));

  const amountMb = Number(
    clampNumber(input.amountMb, 0.001, SCHEMA_LIMITS.AMOUNT_MB_MAX).toFixed(4)
  );
  const date = SCHEMA_LIMITS.DATE_PATTERN.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);
  const billingMonth = date.slice(0, 7);
  const note = sanitizeText(input.note, SCHEMA_LIMITS.NOTE_MAX);

  try {
    await setDoc(entryRef, {
      ownerId: uid,
      networkType: input.networkType,
      amountMb,
      category: input.category,
      date,
      billingMonth,
      note,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return entryRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colPath}/${entryRef.id}`);
  }
}

/**
 * Accumulates automatically captured traffic into a single deterministic daily record
 * per network (auto_mobile_YYYY-MM-DD / auto_wifi_YYYY-MM-DD) so live auto-syncs
 * update cleanly without fragmenting the usage table.
 */
export async function upsertAutoTrackedDailyEntry(
  uid: string,
  input: UsageEntryInput
): Promise<string> {
  const date = SCHEMA_LIMITS.DATE_PATTERN.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);
  const billingMonth = date.slice(0, 7);
  const docId = `auto_${input.networkType}_${date}`;
  const entryPath = `users/${uid}/usageEntries/${docId}`;
  const entryRef = doc(db, 'users', uid, 'usageEntries', docId);
  const deltaMb = Number(
    clampNumber(input.amountMb, 0.001, SCHEMA_LIMITS.AMOUNT_MB_MAX).toFixed(4)
  );
  const note = sanitizeText(input.note, SCHEMA_LIMITS.NOTE_MAX);

  try {
    const snap = await getDoc(entryRef);
    if (snap.exists()) {
      await updateDoc(entryRef, {
        amountMb: increment(deltaMb),
        note,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(entryRef, {
        ownerId: uid,
        networkType: input.networkType,
        amountMb: deltaMb,
        category: input.category,
        date,
        billingMonth,
        note,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, entryPath);
  }
}

export async function importUsageEntriesBatch(
  uid: string,
  items: UsageEntryInput[],
  plans: Record<NetworkType, NetworkPlanConfig>,
  existingEntries: UsageEntry[],
  existingAlerts: UsageAlert[]
): Promise<{ importedCount: number; triggeredMessages: string[] }> {
  const bounded = items.slice(0, 100);
  if (bounded.length === 0) {
    return { importedCount: 0, triggeredMessages: [] };
  }

  const batch = writeBatch(db);
  const addedByKey = new Map<string, number>();

  for (const item of bounded) {
    const amountMb = Number(
      clampNumber(item.amountMb, 0.01, SCHEMA_LIMITS.AMOUNT_MB_MAX).toFixed(3)
    );
    const date = SCHEMA_LIMITS.DATE_PATTERN.test(item.date)
      ? item.date
      : new Date().toISOString().slice(0, 10);
    const billingMonth = date.slice(0, 7);
    const note = sanitizeText(item.note, SCHEMA_LIMITS.NOTE_MAX);

    const ref = doc(collection(db, 'users', uid, 'usageEntries'));
    batch.set(ref, {
      ownerId: uid,
      networkType: item.networkType,
      amountMb,
      category: item.category,
      date,
      billingMonth,
      note,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const key = `${item.networkType}|${billingMonth}`;
    addedByKey.set(key, (addedByKey.get(key) ?? 0) + amountMb);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/usageEntries`);
  }

  const triggeredMessages: string[] = [];
  for (const [key, addedMb] of addedByKey.entries()) {
    const [channel, month] = key.split('|') as [NetworkType, string];
    const existingMb = existingEntries
      .filter((e) => e.networkType === channel && e.billingMonth === month)
      .reduce((acc, e) => acc + e.amountMb, 0);
    const msg = await syncNetworkAlertsForMonth({
      uid,
      networkType: channel,
      billingMonth: month,
      usedGb: mbToGb(existingMb + addedMb),
      plan: plans[channel],
      existingAlerts,
    });
    if (msg) triggeredMessages.push(msg);
  }

  return { importedCount: bounded.length, triggeredMessages };
}

export async function deleteUsageEntry(uid: string, entryId: string): Promise<void> {
  const entryPath = `users/${uid}/usageEntries/${entryId}`;
  const entryRef = doc(db, 'users', uid, 'usageEntries', entryId);
  try {
    await deleteDoc(entryRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, entryPath);
  }
}

function sendBrowserNotificationIfPermitted(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, { body });
    } catch {
      // Ignore notification errors in restricted iframes
    }
  }
}

/**
 * Evaluates current Mobile or Wi-Fi monthly usage against plan thresholds
 * and writes/updates deterministic Firestore alert documents.
 * Invoked strictly from user actions (never inside onSnapshot).
 */
export async function syncNetworkAlertsForMonth(params: {
  uid: string;
  networkType: NetworkType;
  billingMonth: string;
  usedGb: number;
  plan: NetworkPlanConfig;
  existingAlerts: UsageAlert[];
}): Promise<string | null> {
  const { uid, networkType, billingMonth, usedGb, plan, existingAlerts } = params;
  if (!plan.alertsEnabled || plan.monthlyLimitGb <= 0) return null;

  const pct = (usedGb / plan.monthlyLimitGb) * 100;
  let triggeredLevel: AlertLevel | null = null;
  let thresholdPct = 0;

  if (pct >= 100) {
    triggeredLevel = 'exceeded';
    thresholdPct = 100;
  } else if (pct >= plan.criticalThresholdPct) {
    triggeredLevel = 'critical';
    thresholdPct = plan.criticalThresholdPct;
  } else if (pct >= plan.warningThresholdPct) {
    triggeredLevel = 'warning';
    thresholdPct = plan.warningThresholdPct;
  }

  if (!triggeredLevel) return null;

  const alertId = `${networkType}_${billingMonth}_${triggeredLevel}`;
  const alertPath = `users/${uid}/alerts/${alertId}`;
  const alertRef = doc(db, 'users', uid, 'alerts', alertId);

  const channelName = networkType === 'mobile' ? 'Mobile Internet' : 'Wi-Fi Internet';
  const roundedUsedGb = Number(clampNumber(usedGb, 0, 1000000).toFixed(2));
  const roundedLimitGb = Number(clampNumber(plan.monthlyLimitGb, 0.1, 100000).toFixed(2));

  const messageRaw =
    triggeredLevel === 'exceeded'
      ? `${channelName} exceeded its ${formatGbValue(roundedLimitGb)} monthly limit (${formatGbValue(roundedUsedGb)} used, ${Math.round(pct)}%).`
      : `${channelName} reached ${Math.round(pct)}% of your ${formatGbValue(roundedLimitGb)} monthly limit (${formatGbValue(roundedUsedGb)} used).`;
  const message = sanitizeText(messageRaw, SCHEMA_LIMITS.ALERT_MESSAGE_MAX);

  const existing = existingAlerts.find((a) => a.id === alertId);

  try {
    if (!existing) {
      await setDoc(alertRef, {
        ownerId: uid,
        networkType,
        billingMonth,
        level: triggeredLevel,
        thresholdPct,
        usedGb: roundedUsedGb,
        limitGb: roundedLimitGb,
        message,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      sendBrowserNotificationIfPermitted(`BandMeter · ${channelName} Alert`, message);
      return message;
    }

    if (existing.status === 'active') {
      const hasMeaningfulChange =
        Math.abs(existing.usedGb - roundedUsedGb) >= 0.05 ||
        existing.limitGb !== roundedLimitGb ||
        existing.thresholdPct !== thresholdPct;

      if (hasMeaningfulChange) {
        await updateDoc(alertRef, {
          usedGb: roundedUsedGb,
          limitGb: roundedLimitGb,
          thresholdPct,
          message,
          updatedAt: serverTimestamp(),
        });
      }
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, alertPath);
  }
}

export async function acknowledgeAlert(uid: string, alertId: string): Promise<void> {
  const alertPath = `users/${uid}/alerts/${alertId}`;
  const alertRef = doc(db, 'users', uid, 'alerts', alertId);
  try {
    await updateDoc(alertRef, {
      status: 'acknowledged',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, alertPath);
  }
}

export async function deleteAlert(uid: string, alertId: string): Promise<void> {
  const alertPath = `users/${uid}/alerts/${alertId}`;
  const alertRef = doc(db, 'users', uid, 'alerts', alertId);
  try {
    await deleteDoc(alertRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, alertPath);
  }
}

export type ResetScope = 'month_both' | 'month_mobile' | 'month_wifi' | 'all_data';

/**
 * Resets recorded usage entries and alerts for the chosen scope in chunked Firestore batches.
 * When scope === 'all_data', also restores default Mobile and Wi-Fi monthly plan limits.
 */
export async function resetUsageData(params: {
  uid: string;
  scope: ResetScope;
  billingMonth: string;
  entries: UsageEntry[];
  alerts: UsageAlert[];
}): Promise<{ deletedEntries: number; deletedAlerts: number }> {
  const { uid, scope, billingMonth, entries, alerts } = params;

  const targetEntries = entries.filter((e) => {
    if (scope === 'all_data') return true;
    if (e.billingMonth !== billingMonth) return false;
    if (scope === 'month_mobile') return e.networkType === 'mobile';
    if (scope === 'month_wifi') return e.networkType === 'wifi';
    return true;
  });

  const targetAlerts = alerts.filter((a) => {
    if (scope === 'all_data') return true;
    if (a.billingMonth !== billingMonth) return false;
    if (scope === 'month_mobile') return a.networkType === 'mobile';
    if (scope === 'month_wifi') return a.networkType === 'wifi';
    return true;
  });

  const refs = [
    ...targetEntries.map((e) => doc(db, 'users', uid, 'usageEntries', e.id)),
    ...targetAlerts.map((a) => doc(db, 'users', uid, 'alerts', a.id)),
  ];

  // Commit in chunks <= 400 to stay safely within Firestore batch limits
  const chunkSize = 400;
  for (let i = 0; i < refs.length; i += chunkSize) {
    const chunk = refs.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${uid}/usageEntries`);
    }
  }

  if (scope === 'all_data') {
    await saveNetworkPlan(uid, DEFAULT_PLANS.mobile);
    await saveNetworkPlan(uid, DEFAULT_PLANS.wifi);
  }

  return {
    deletedEntries: targetEntries.length,
    deletedAlerts: targetAlerts.length,
  };
}

/**
 * Explicit user-triggered sample data loader (<= 10 docs) so users can test
 * separate Mobile & Wi-Fi charts and threshold alerts right away.
 */
export async function loadSampleMonthData(
  uid: string,
  billingMonth: string,
  plans: Record<NetworkType, NetworkPlanConfig>,
  existingEntries: UsageEntry[],
  existingAlerts: UsageAlert[]
): Promise<void> {
  const [year, month] = billingMonth.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const todayStr = new Date().toISOString().slice(0, 10);
  const maxDay =
    billingMonth === todayStr.slice(0, 7)
      ? Math.max(1, Math.min(Number(todayStr.slice(8, 10)), daysInMonth))
      : daysInMonth;

  const dayOffset = (fraction: number) => {
    const d = Math.max(1, Math.min(maxDay, Math.round(maxDay * fraction)));
    return `${billingMonth}-${String(d).padStart(2, '0')}`;
  };

  const samples: {
    networkType: NetworkType;
    amountMb: number;
    category: UsageCategory;
    date: string;
    note: string;
  }[] = [
    {
      networkType: 'mobile',
      amountMb: 3480,
      category: 'streaming',
      date: dayOffset(0.15),
      note: 'HD podcasts & commute video',
    },
    {
      networkType: 'mobile',
      amountMb: 4608,
      category: 'hotspot',
      date: dayOffset(0.4),
      note: 'Laptop tethering during travel',
    },
    {
      networkType: 'mobile',
      amountMb: 2860,
      category: 'social',
      date: dayOffset(0.65),
      note: 'Social feeds & reels',
    },
    {
      networkType: 'mobile',
      amountMb: 5120,
      category: 'work',
      date: dayOffset(0.9),
      note: 'Client video calls on 5G',
    },
    {
      networkType: 'wifi',
      amountMb: 71680,
      category: 'streaming',
      date: dayOffset(0.2),
      note: '4K living room streaming',
    },
    {
      networkType: 'wifi',
      amountMb: 92160,
      category: 'downloads',
      date: dayOffset(0.5),
      note: 'OS updates & cloud backups',
    },
    {
      networkType: 'wifi',
      amountMb: 56320,
      category: 'work',
      date: dayOffset(0.75),
      note: 'Remote work calls & repo syncs',
    },
    {
      networkType: 'wifi',
      amountMb: 64512,
      category: 'gaming',
      date: dayOffset(1.0),
      note: 'Game patches & downloads',
    },
  ];

  const batch = writeBatch(db);
  for (const s of samples) {
    const ref = doc(collection(db, 'users', uid, 'usageEntries'));
    batch.set(ref, {
      ownerId: uid,
      networkType: s.networkType,
      amountMb: s.amountMb,
      category: s.category,
      date: s.date,
      billingMonth,
      note: s.note,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/usageEntries`);
  }

  // Evaluate monthly alerts for both channels after sample entries are added
  for (const channel of ['mobile', 'wifi'] as NetworkType[]) {
    const existingMb = existingEntries
      .filter((e) => e.networkType === channel && e.billingMonth === billingMonth)
      .reduce((acc, e) => acc + e.amountMb, 0);
    const addedMb = samples
      .filter((s) => s.networkType === channel)
      .reduce((acc, s) => acc + s.amountMb, 0);
    const totalGb = mbToGb(existingMb + addedMb);
    await syncNetworkAlertsForMonth({
      uid,
      networkType: channel,
      billingMonth,
      usedGb: totalGb,
      plan: plans[channel],
      existingAlerts,
    });
  }
}
