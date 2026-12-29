import { useCallback, useEffect, useRef, useState } from 'react';
import type { NetworkType, UsageCategory } from '../types/dataUsage';

interface NavigatorConnection extends EventTarget {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

interface NavigatorWithConnection extends Navigator {
  connection?: NavigatorConnection;
  mozConnection?: NavigatorConnection;
  webkitConnection?: NavigatorConnection;
}

export type DetectionMode = 'auto' | 'mobile' | 'wifi';

export interface LiveConnectionInfo {
  online: boolean;
  detectedChannel: NetworkType;
  activeChannel: NetworkType;
  rawType: string | null;
  effectiveType: string | null;
  downlinkMbps: number | null;
  rttMs: number | null;
  measuredLatencyMs: number | null;
  measuredThroughputMbps: number | null;
  apiSupported: boolean;
}

export interface AutoTrackerState {
  isTracking: boolean;
  detectionMode: DetectionMode;
  connection: LiveConnectionInfo;
  pendingBytes: Record<NetworkType, number>;
  sessionTotalBytes: Record<NetworkType, number>;
  lastSyncedAt: Date | null;
  lastSampleAt: Date | null;
  syncingNow: boolean;
  testingSpeed: boolean;
  requestsObserved: number;
}

function getNetworkConnection(): NavigatorConnection | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as NavigatorWithConnection;
  return nav.connection ?? nav.mozConnection ?? nav.webkitConnection ?? null;
}

function inferChannelFromConnection(conn: NavigatorConnection | null): NetworkType {
  if (!conn) return 'wifi';
  const rawType = (conn.type ?? '').toLowerCase();
  if (rawType === 'cellular') return 'mobile';
  // Desktop and many mobile browsers omit `connection.type` and only expose
  // speed-based `effectiveType` ("4g"/"3g"), which reflects throughput rather
  // than cellular vs. Wi-Fi. Default to Wi-Fi unless cellular is explicitly reported.
  return 'wifi';
}

function readConnectionSnapshot(
  mode: DetectionMode,
  prev?: LiveConnectionInfo
): LiveConnectionInfo {
  const conn = getNetworkConnection();
  const detectedChannel = inferChannelFromConnection(conn);
  const activeChannel: NetworkType = mode === 'auto' ? detectedChannel : mode;

  return {
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    detectedChannel,
    activeChannel,
    rawType: conn?.type ?? null,
    effectiveType: conn?.effectiveType ?? null,
    downlinkMbps: typeof conn?.downlink === 'number' ? conn.downlink : null,
    rttMs: typeof conn?.rtt === 'number' ? conn.rtt : null,
    measuredLatencyMs: prev?.measuredLatencyMs ?? null,
    measuredThroughputMbps: prev?.measuredThroughputMbps ?? null,
    apiSupported: Boolean(conn),
  };
}

function classifyResourceCategory(name: string, initiatorType: string): UsageCategory {
  const lower = name.toLowerCase();
  if (
    initiatorType === 'video' ||
    initiatorType === 'audio' ||
    lower.includes('.mp4') ||
    lower.includes('.m3u8') ||
    lower.includes('.webm') ||
    lower.includes('stream')
  ) {
    return 'streaming';
  }
  if (
    lower.includes('.zip') ||
    lower.includes('.dmg') ||
    lower.includes('.exe') ||
    lower.includes('.pkg') ||
    lower.includes('download')
  ) {
    return 'downloads';
  }
  return 'browsing';
}

const LIVE_PROBE_INTERVAL_MS = 3_000; // Live connection & transfer check every 3s without refresh
const AUTO_FLUSH_INTERVAL_MS = 15_000; // Auto-sync accumulated bytes to Firestore every 15s
const AUTO_FLUSH_BYTE_THRESHOLD = 512 * 1024; // Immediate sync at 512 KB
const MIN_SYNC_BYTES = 1024; // 1 KB minimum before syncing

interface UseAutoDataTrackerOptions {
  enabled: boolean;
  onFlush: (payload: {
    networkType: NetworkType;
    amountMb: number;
    category: UsageCategory;
    note: string;
  }) => Promise<void>;
}

/**
 * Real-time automatic browser data tracker:
 * 1. Observes all browser resource & navigation transfers via PerformanceObserver.
 * 2. Actively polls network link health, RTT latency, and live transfers every 3s
 *    so usage counters update continuously without refreshing the browser.
 * 3. Automatically detects Mobile vs. Wi-Fi changes and syncs daily totals to Firestore.
 */
export function useAutoDataTracker({ enabled, onFlush }: UseAutoDataTrackerOptions) {
  const [isTracking, setIsTracking] = useState(true);
  const [detectionMode, setDetectionMode] = useState<DetectionMode>('auto');
  const [connection, setConnection] = useState<LiveConnectionInfo>(() =>
    readConnectionSnapshot('auto')
  );
  const [pendingBytes, setPendingBytes] = useState<Record<NetworkType, number>>({
    mobile: 0,
    wifi: 0,
  });
  const [sessionTotalBytes, setSessionTotalBytes] = useState<Record<NetworkType, number>>({
    mobile: 0,
    wifi: 0,
  });
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [lastSampleAt, setLastSampleAt] = useState<Date | null>(null);
  const [syncingNow, setSyncingNow] = useState(false);
  const [testingSpeed, setTestingSpeed] = useState(false);
  const [requestsObserved, setRequestsObserved] = useState(0);

  const pendingRef = useRef<Record<NetworkType, number>>({ mobile: 0, wifi: 0 });
  const dominantCategoryRef = useRef<Record<NetworkType, UsageCategory>>({
    mobile: 'browsing',
    wifi: 'browsing',
  });
  const activeChannelRef = useRef<NetworkType>(connection.activeChannel);
  const isTrackingRef = useRef(isTracking);
  const onFlushRef = useRef(onFlush);
  const flushingRef = useRef(false);
  const seenPerfKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeChannelRef.current = connection.activeChannel;
  }, [connection.activeChannel]);

  useEffect(() => {
    isTrackingRef.current = isTracking;
  }, [isTracking]);

  useEffect(() => {
    onFlushRef.current = onFlush;
  }, [onFlush]);

  const flushChannel = useCallback(
    async (channel: NetworkType, forceMinBytes = MIN_SYNC_BYTES) => {
      if (!enabled || flushingRef.current) return false;
      const bytes = pendingRef.current[channel];
      if (bytes < forceMinBytes) return false;

      flushingRef.current = true;
      setSyncingNow(true);
      pendingRef.current = { ...pendingRef.current, [channel]: 0 };
      setPendingBytes({ ...pendingRef.current });

      const amountMb = Number((bytes / (1024 * 1024)).toFixed(4));
      const category = dominantCategoryRef.current[channel];
      const channelLabel = channel === 'mobile' ? 'Mobile' : 'Wi-Fi';

      try {
        await onFlushRef.current({
          networkType: channel,
          amountMb: Math.max(0.001, amountMb),
          category,
          note: `Auto-tracked ${channelLabel} live browser traffic`,
        });
        setLastSyncedAt(new Date());
        return true;
      } catch (err) {
        pendingRef.current = {
          ...pendingRef.current,
          [channel]: pendingRef.current[channel] + bytes,
        };
        setPendingBytes({ ...pendingRef.current });
        throw err;
      } finally {
        flushingRef.current = false;
        setSyncingNow(false);
      }
    },
    [enabled]
  );

  const recordBytes = useCallback(
    (bytes: number, category: UsageCategory = 'browsing', countRequest = true) => {
      if (!isTrackingRef.current || !Number.isFinite(bytes) || bytes <= 0) return;
      const channel = activeChannelRef.current;
      if (category !== 'browsing') {
        dominantCategoryRef.current[channel] = category;
      }
      pendingRef.current = {
        ...pendingRef.current,
        [channel]: pendingRef.current[channel] + bytes,
      };
      setPendingBytes({ ...pendingRef.current });
      setSessionTotalBytes((prev) => ({
        ...prev,
        [channel]: prev[channel] + bytes,
      }));
      if (countRequest) {
        setRequestsObserved((c) => c + 1);
      }
      setLastSampleAt(new Date());

      if (pendingRef.current[channel] >= AUTO_FLUSH_BYTE_THRESHOLD) {
        void flushChannel(channel, AUTO_FLUSH_BYTE_THRESHOLD);
      }
    },
    [flushChannel]
  );

  const syncAllPending = useCallback(async () => {
    if (!enabled) return false;
    let synced = false;
    if (pendingRef.current.mobile >= MIN_SYNC_BYTES) {
      const ok = await flushChannel('mobile', MIN_SYNC_BYTES);
      if (ok) synced = true;
    }
    if (pendingRef.current.wifi >= MIN_SYNC_BYTES) {
      const ok = await flushChannel('wifi', MIN_SYNC_BYTES);
      if (ok) synced = true;
    }
    return synced;
  }, [enabled, flushChannel]);

  // Listen to browser network interface changes (Wi-Fi <-> Mobile) & online/offline
  useEffect(() => {
    const updateConn = () => {
      const prevChannel = activeChannelRef.current;
      setConnection((prev) => {
        const next = readConnectionSnapshot(detectionMode, prev);
        activeChannelRef.current = next.activeChannel;
        return next;
      });

      const nextChannel = readConnectionSnapshot(detectionMode).activeChannel;
      if (enabled && prevChannel !== nextChannel && pendingRef.current[prevChannel] >= MIN_SYNC_BYTES) {
        void flushChannel(prevChannel, MIN_SYNC_BYTES);
      }
    };

    updateConn();
    const conn = getNetworkConnection();
    window.addEventListener('online', updateConn);
    window.addEventListener('offline', updateConn);
    conn?.addEventListener?.('change', updateConn);

    return () => {
      window.removeEventListener('online', updateConn);
      window.removeEventListener('offline', updateConn);
      conn?.removeEventListener?.('change', updateConn);
    };
  }, [detectionMode, enabled, flushChannel]);

  // Observe all browser network transfer sizes via PerformanceObserver
  useEffect(() => {
    if (!enabled || typeof PerformanceObserver === 'undefined') return;

    const ingestEntry = (res: PerformanceResourceTiming) => {
      const key = `${res.name}|${res.startTime.toFixed(2)}|${res.responseEnd.toFixed(2)}`;
      if (seenPerfKeysRef.current.has(key)) return;
      seenPerfKeysRef.current.add(key);

      // Avoid double counting our own probe requests (counted directly from blob.size)
      if (res.name.includes('__bm_probe=')) return;

      const bytes =
        typeof res.transferSize === 'number' && res.transferSize > 0
          ? res.transferSize
          : typeof res.encodedBodySize === 'number' && res.encodedBodySize > 0
            ? res.encodedBodySize
            : 0;
      if (bytes > 0) {
        const cat = classifyResourceCategory(res.name || '', res.initiatorType || '');
        recordBytes(bytes, cat, true);
      }
    };

    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        ingestEntry(entry as PerformanceResourceTiming);
      }
    });

    try {
      observer.observe({ type: 'resource', buffered: true });
    } catch {
      // Older browser fallback
    }
    try {
      observer.observe({ type: 'navigation', buffered: true });
    } catch {
      // Ignore if unsupported
    }

    return () => {
      observer.disconnect();
    };
  }, [enabled, recordBytes]);

  // Active live network monitor probe every 3 seconds (updates live counters & RTT without page refresh)
  useEffect(() => {
    if (!enabled || !isTracking) return;
    let cancelled = false;

    const runLiveProbe = async () => {
      if (cancelled || !isTrackingRef.current || !navigator.onLine) return;

      // Re-sample navigator.connection in case browser didn't emit a change event
      const prevChannel = activeChannelRef.current;
      const freshSnap = readConnectionSnapshot(detectionMode);
      if (prevChannel !== freshSnap.activeChannel && pendingRef.current[prevChannel] >= MIN_SYNC_BYTES) {
        void flushChannel(prevChannel, MIN_SYNC_BYTES);
      }
      activeChannelRef.current = freshSnap.activeChannel;

      // Also sweep any PerformanceResourceTiming entries that arrived silently
      if (typeof performance !== 'undefined' && performance.getEntriesByType) {
        const perfEntries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
        for (const res of perfEntries) {
          if (res.name.includes('__bm_probe=')) continue;
          const key = `${res.name}|${res.startTime.toFixed(2)}|${res.responseEnd.toFixed(2)}`;
          if (seenPerfKeysRef.current.has(key)) continue;
          seenPerfKeysRef.current.add(key);
          const bytes =
            res.transferSize > 0
              ? res.transferSize
              : res.encodedBodySize > 0
                ? res.encodedBodySize
                : 0;
          if (bytes > 0) {
            recordBytes(bytes, classifyResourceCategory(res.name, res.initiatorType), true);
          }
        }
      }

      // Lightweight real same-origin probe to keep RTT latency & live transfer meter active
      const start = performance.now();
      try {
        const resp = await fetch(`/?__bm_probe=${Date.now()}`, {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (!resp.ok || cancelled) return;
        const blob = await resp.blob();
        const elapsedMs = Math.max(1, Math.round(performance.now() - start));
        // Include approximate HTTP response header framing (~350 bytes) + actual payload bytes
        const measuredBytes = blob.size + 350;

        setConnection((prev) => ({
          ...readConnectionSnapshot(detectionMode, prev),
          measuredLatencyMs: elapsedMs,
        }));
        recordBytes(measuredBytes, 'browsing', true);
      } catch {
        setConnection((prev) => ({
          ...readConnectionSnapshot(detectionMode, prev),
          online: navigator.onLine,
        }));
      }
    };

    // Run once quickly after mount, then every 3s
    const initialTimer = window.setTimeout(() => void runLiveProbe(), 1200);
    const interval = window.setInterval(() => void runLiveProbe(), LIVE_PROBE_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [enabled, isTracking, detectionMode, flushChannel, recordBytes]);

  // Auto-sync buffered traffic to Firestore every 15s + when tab hides
  useEffect(() => {
    if (!enabled || !isTracking) return;

    const flushAny = () => {
      if (pendingRef.current.mobile >= MIN_SYNC_BYTES) {
        void flushChannel('mobile', MIN_SYNC_BYTES);
      } else if (pendingRef.current.wifi >= MIN_SYNC_BYTES) {
        void flushChannel('wifi', MIN_SYNC_BYTES);
      }
    };

    const timer = window.setInterval(flushAny, AUTO_FLUSH_INTERVAL_MS);
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushAny();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, isTracking, flushChannel]);

  // Real same-origin bandwidth check that measures live download Mbps and meters exact bytes transferred
  const runBandwidthCheck = useCallback(async () => {
    if (!enabled || testingSpeed || !navigator.onLine) return null;
    setTestingSpeed(true);
    try {
      // Find the largest loaded same-origin script/stylesheet asset to measure real transfer speed
      const resources = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
        .filter((r) => {
          try {
            return new URL(r.name).origin === window.location.origin && !r.name.includes('__bm_probe=');
          } catch {
            return false;
          }
        })
        .sort((a, b) => (b.encodedBodySize || b.transferSize || 0) - (a.encodedBodySize || a.transferSize || 0));

      const targetUrl = resources[0]?.name
        ? `${resources[0].name.split('?')[0]}?__bm_probe=speed_${Date.now()}`
        : `/?__bm_probe=speed_${Date.now()}`;

      const start = performance.now();
      let totalBytes = 0;
      const iterations = 3;
      for (let i = 0; i < iterations; i++) {
        const res = await fetch(`${targetUrl}_${i}`, { cache: 'no-store' });
        const buf = await res.arrayBuffer();
        totalBytes += buf.byteLength;
      }
      const elapsedSec = Math.max(0.01, (performance.now() - start) / 1000);
      const mbps = Number(((totalBytes * 8) / (elapsedSec * 1_000_000)).toFixed(1));
      const latencyMs = Math.max(1, Math.round((elapsedSec * 1000) / iterations));

      setConnection((prev) => ({
        ...prev,
        measuredLatencyMs: latencyMs,
        measuredThroughputMbps: mbps,
      }));

      // Record exact transferred bytes and flush immediately to Firestore
      recordBytes(totalBytes, 'browsing', true);
      await flushChannel(activeChannelRef.current, 1);

      return {
        bytes: totalBytes,
        mbps,
        channel: activeChannelRef.current,
      };
    } finally {
      setTestingSpeed(false);
    }
  }, [enabled, testingSpeed, recordBytes, flushChannel]);

  const toggleTracking = useCallback(() => {
    setIsTracking((prev) => !prev);
  }, []);

  const changeDetectionMode = useCallback(
    (nextMode: DetectionMode) => {
      const prevChannel = activeChannelRef.current;
      setDetectionMode(nextMode);
      setConnection((prev) => {
        const next = readConnectionSnapshot(nextMode, prev);
        activeChannelRef.current = next.activeChannel;
        return next;
      });
      const nextChannel = readConnectionSnapshot(nextMode).activeChannel;
      if (enabled && prevChannel !== nextChannel && pendingRef.current[prevChannel] >= MIN_SYNC_BYTES) {
        void flushChannel(prevChannel, MIN_SYNC_BYTES);
      }
    },
    [enabled, flushChannel]
  );

  const resetSessionCounters = useCallback((channel?: NetworkType) => {
    if (channel) {
      pendingRef.current = { ...pendingRef.current, [channel]: 0 };
      setPendingBytes({ ...pendingRef.current });
      setSessionTotalBytes((prev) => ({ ...prev, [channel]: 0 }));
    } else {
      pendingRef.current = { mobile: 0, wifi: 0 };
      setPendingBytes({ mobile: 0, wifi: 0 });
      setSessionTotalBytes({ mobile: 0, wifi: 0 });
      setRequestsObserved(0);
    }
  }, []);

  return {
    state: {
      isTracking,
      detectionMode,
      connection,
      pendingBytes,
      sessionTotalBytes,
      lastSyncedAt,
      lastSampleAt,
      syncingNow,
      testingSpeed,
      requestsObserved,
    } satisfies AutoTrackerState,
    toggleTracking,
    changeDetectionMode,
    syncAllPending,
    runBandwidthCheck,
    resetSessionCounters,
  };
}
