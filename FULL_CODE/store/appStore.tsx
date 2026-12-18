import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useFrameworkReady } from '@/hooks/useFrameworkReady';
import type { AreaScope, AshaWorker, ChatMessage, Household, LangCode, Referral, Visit, VoiceLangCode } from '@/types';
import { households as seedHouseholds } from '@/data/households';
import { initialReferrals } from '@/data/referrals';
import { initialVisits } from '@/data/visits';
import {
  API_BASE_URL,
  checkBackendHealth,
  createHouseholdInBackend,
  fetchDailyVisitsFromBackend,
  fetchHouseholdsFromBackend,
  fetchReferralsFromBackend,
  flushQueuedReferrals,
  syncReferralToBackend,
} from '@/services/api';
import {
  type PersistedStoreState,
  type VisitOverride,
  parsePersistedStoreState,
  scopeHouseholdsForWorker,
  scopeVisitsForWorker,
  upsertById,
} from '@/services/sessionPersistence';

export const HC05_ASHAS: AshaWorker[] = [
  { id: 'ASHA-096P', name: 'Sunaina Devi', villages: ['Amrapur'] },
  { id: 'ASHA-RRR5', name: 'Kalavati Kumari', villages: ['Belwadi Tola'] },
  { id: 'ASHA-YFK5', name: 'Rinku Devi', villages: ['Kesarganj'] },
  { id: 'ASHA-L9R8', name: 'Shabnam Khatoon', villages: ['Dhanpura'] },
  { id: 'ASHA-KQXR', name: 'Malti Devi', villages: ['Navagaon Khurd', 'Sitapahari'] },
];

export interface PendingSyncBreakdown {
  households: number;
  visits: number;
  referrals: number;
}

export interface AppStore {
  isOnline: boolean;
  toggleOnline: () => void;
  isSyncing: boolean;
  isLoadingBackend: boolean;
  backendConnected: boolean | null;
  markBackendUnreachable: (reason?: string) => void;
  syncError: string | null;
  clearSyncError: () => void;
  lastSyncTime: Date | null;
  lastSyncSummary: string | null;
  pendingSyncCount: number;
  pendingBreakdown: PendingSyncBreakdown;
  syncNow: () => void;
  refreshFromBackend: () => Promise<void>;
  resetLocalCache: () => Promise<void>;
  language: LangCode;
  setLanguage: (lang: LangCode) => void;
  ashaWorkers: AshaWorker[];
  activeAsha: AshaWorker;
  setActiveAshaId: (id: string) => void;
  storageLoaded: boolean;
  hasConfirmedSession: boolean;
  areaScope: AreaScope;
  setAreaScope: (scope: AreaScope) => void;
  confirmSession: (ashaId?: string, scope?: AreaScope) => void;
  endSession: () => void;
  voiceInputEnabled: boolean;
  setVoiceInputEnabled: (enabled: boolean) => void;
  readAloudEnabled: boolean;
  setReadAloudEnabled: (enabled: boolean) => void;
  voiceLanguage: VoiceLangCode;
  setVoiceLanguage: (lang: VoiceLangCode) => void;
  households: Household[];
  scopedHouseholds: Household[];
  addHousehold: (h: Household) => void;
  visits: Visit[];
  scopedVisits: Visit[];
  toggleVisitCompleted: (id: string, notes?: string) => void;
  updateVisitNotes: (id: string, notes: string) => void;
  addVisit: (v: Visit) => void;
  referrals: Referral[];
  addReferral: (r: Referral) => void;
  completeReferral: (id: string) => void;
  queueReferral: (id: string) => void;
  chatMessages: ChatMessage[];
  addChatMessage: (m: ChatMessage) => void;
  clearChat: () => void;
}

const STORAGE_KEY = 'swasthya-saathi-store-v1';
const AppStoreContext = createContext<AppStore | null>(null);

function mergeVisitsWithOverrides(
  baseVisits: Visit[],
  overrides: Record<string, VisitOverride>
): Visit[] {
  const seenIds = new Set<string>();
  const customVisits: Visit[] = [];
  for (const ov of Object.values(overrides)) {
    if (ov.customVisit) {
      customVisits.push({
        ...ov.customVisit,
        completed: ov.completed,
        notes: ov.notes !== undefined ? ov.notes : ov.customVisit.notes,
      });
      seenIds.add(ov.customVisit.id);
    }
  }

  const mergedBase = baseVisits
    .filter((v) => !seenIds.has(v.id))
    .map((v) => {
      const ov = overrides[v.id];
      if (!ov) return v;
      return {
        ...v,
        completed: ov.completed,
        notes: ov.notes !== undefined ? ov.notes : v.notes,
      };
    });

  return [...customVisits, ...mergedBase];
}

function mergeHouseholdsWithLocal(
  backendHouseholds: Household[],
  localHouseholds: Record<string, Household>
): Household[] {
  const backendIds = new Set(backendHouseholds.map((h) => h.id));
  const localOnly = Object.values(localHouseholds).filter((h) => !backendIds.has(h.id));
  return [...localOnly, ...backendHouseholds];
}

function mergeReferralsWithOverrides(
  baseReferrals: Referral[],
  overrides: Record<string, Partial<Referral> & { customReferral?: Referral }>
): Referral[] {
  const seen = new Set<string>();
  const custom: Referral[] = [];
  for (const [id, ov] of Object.entries(overrides)) {
    if (ov.customReferral) {
      custom.push({ ...ov.customReferral, ...ov, id });
      seen.add(id);
    }
  }
  const mergedBase = baseReferrals
    .filter((r) => !seen.has(r.id))
    .map((r) => (overrides[r.id] ? { ...r, ...overrides[r.id] } : r));
  return [...custom, ...mergedBase];
}

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  useFrameworkReady();
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLoadingBackend, setIsLoadingBackend] = useState(true);
  const [backendConnected, setBackendConnected] = useState<boolean | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const [lastSyncSummary, setLastSyncSummary] = useState<string | null>(null);
  const [language, setLanguage] = useState<LangCode>('en');
  const [activeAshaId, setActiveAshaId] = useState<string>(HC05_ASHAS[0].id);
  const [hasConfirmedSession, setHasConfirmedSession] = useState<boolean>(false);
  const [areaScope, setAreaScope] = useState<AreaScope>('my_villages');
  const [voiceInputEnabled, setVoiceInputEnabled] = useState<boolean>(true);
  const [readAloudEnabled, setReadAloudEnabled] = useState<boolean>(false);
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLangCode>('auto');
  const [households, setHouseholds] = useState<Household[]>(seedHouseholds);
  const [visits, setVisits] = useState<Visit[]>(initialVisits);
  const [referrals, setReferrals] = useState<Referral[]>(initialReferrals);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [localHouseholds, setLocalHouseholds] = useState<Record<string, Household>>({});
  const [pendingHouseholdIds, setPendingHouseholdIds] = useState<string[]>([]);
  const [visitOverrides, setVisitOverrides] = useState<Record<string, VisitOverride>>({});
  const [pendingVisitSyncIds, setPendingVisitSyncIds] = useState<string[]>([]);
  const [pendingReferralIds, setPendingReferralIds] = useState<string[]>([]);
  const [referralOverrides, setReferralOverrides] = useState<
    Record<string, Partial<Referral> & { customReferral?: Referral }>
  >({});

  const localHouseholdsRef = useRef(localHouseholds);
  const visitOverridesRef = useRef(visitOverrides);
  const referralOverridesRef = useRef(referralOverrides);
  const referralsRef = useRef(referrals);
  const visitsRef = useRef(visits);
  const pendingHouseholdIdsRef = useRef(pendingHouseholdIds);
  const pendingReferralIdsRef = useRef(pendingReferralIds);

  useEffect(() => {
    localHouseholdsRef.current = localHouseholds;
    visitOverridesRef.current = visitOverrides;
    referralOverridesRef.current = referralOverrides;
    referralsRef.current = referrals;
    visitsRef.current = visits;
    pendingHouseholdIdsRef.current = pendingHouseholdIds;
    pendingReferralIdsRef.current = pendingReferralIds;
  }, [
    localHouseholds,
    visitOverrides,
    referralOverrides,
    referrals,
    visits,
    pendingHouseholdIds,
    pendingReferralIds,
  ]);

  const hydrateFromBackend = useCallback(async (seedFallbackIfEmpty: boolean) => {
    setIsLoadingBackend(true);
    try {
      const [backendVisits, backendHouseholds, backendReferrals] = await Promise.all([
        fetchDailyVisitsFromBackend(),
        fetchHouseholdsFromBackend(500),
        fetchReferralsFromBackend(),
      ]);

      const anySuccess =
        backendVisits !== null || backendHouseholds !== null || backendReferrals !== null;
      setBackendConnected(anySuccess);

      if (backendVisits !== null) {
        setVisits(mergeVisitsWithOverrides(backendVisits, visitOverridesRef.current));
      }
      if (backendHouseholds !== null) {
        setHouseholds(mergeHouseholdsWithLocal(backendHouseholds, localHouseholdsRef.current));
      }
      if (backendReferrals !== null) {
        const baseRefs =
          backendReferrals.length > 0 || !seedFallbackIfEmpty
            ? backendReferrals
            : referralsRef.current;
        setReferrals(mergeReferralsWithOverrides(baseRefs, referralOverridesRef.current));
      }
    } finally {
      setIsLoadingBackend(false);
    }
  }, []);

  useEffect(() => {
    let bootOnline = true;
    let hasSavedReferrals = false;

    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const saved = parsePersistedStoreState(
          raw,
          HC05_ASHAS.map((a) => a.id)
        );
        if (typeof saved.isOnline === 'boolean') {
          bootOnline = saved.isOnline;
          setIsOnline(saved.isOnline);
        }
        if (saved.localHouseholds) {
          localHouseholdsRef.current = saved.localHouseholds;
          setLocalHouseholds(saved.localHouseholds);
        }
        if (saved.pendingHouseholdIds) {
          pendingHouseholdIdsRef.current = saved.pendingHouseholdIds;
          setPendingHouseholdIds(saved.pendingHouseholdIds);
        }
        if (saved.visitOverrides) {
          visitOverridesRef.current = saved.visitOverrides;
          setVisitOverrides(saved.visitOverrides);
        }
        if (saved.pendingVisitSyncIds) {
          setPendingVisitSyncIds(saved.pendingVisitSyncIds);
        }
        if (saved.pendingReferralIds) {
          pendingReferralIdsRef.current = saved.pendingReferralIds;
          setPendingReferralIds(saved.pendingReferralIds);
        }
        if (saved.referralOverrides) {
          referralOverridesRef.current = saved.referralOverrides;
          setReferralOverrides(saved.referralOverrides);
        }
        if (saved.households?.length) setHouseholds(saved.households);
        if (saved.visits?.length) {
          visitsRef.current = saved.visits;
          setVisits(saved.visits);
        }
        if (saved.referrals?.length) {
          hasSavedReferrals = true;
          referralsRef.current = saved.referrals;
          setReferrals(saved.referrals);
        }
        if (saved.chatMessages) setChatMessages(saved.chatMessages);
        if (saved.language) setLanguage(saved.language);
        if (saved.activeAshaId) {
          setActiveAshaId(saved.activeAshaId);
        }
        if (typeof saved.hasConfirmedSession === 'boolean') {
          setHasConfirmedSession(saved.hasConfirmedSession);
        }
        if (saved.areaScope) {
          setAreaScope(saved.areaScope);
        }
        if (typeof saved.voiceInputEnabled === 'boolean') {
          setVoiceInputEnabled(saved.voiceInputEnabled);
        }
        if (typeof saved.readAloudEnabled === 'boolean') {
          setReadAloudEnabled(saved.readAloudEnabled);
        }
        if (saved.voiceLanguage) {
          setVoiceLanguage(saved.voiceLanguage);
        }
        if (saved.lastSyncTime) {
          setLastSyncTime(new Date(saved.lastSyncTime));
        }
      })
      .catch(() => {})
      .finally(() => {
        setLoaded(true);
        if (bootOnline) {
          void hydrateFromBackend(!hasSavedReferrals);
        } else {
          setIsLoadingBackend(false);
        }
      });
  }, [hydrateFromBackend]);

  useEffect(() => {
    if (!loaded) return;
    const payload: PersistedStoreState = {
      isOnline,
      households,
      visits,
      referrals,
      chatMessages,
      language,
      activeAshaId,
      hasConfirmedSession,
      areaScope,
      voiceInputEnabled,
      readAloudEnabled,
      voiceLanguage,
      lastSyncTime: lastSyncTime ? lastSyncTime.toISOString() : null,
      localHouseholds,
      pendingHouseholdIds,
      visitOverrides,
      pendingVisitSyncIds,
      pendingReferralIds,
      referralOverrides,
    };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload)).catch(() => {});
  }, [
    isOnline,
    households,
    visits,
    referrals,
    chatMessages,
    language,
    activeAshaId,
    hasConfirmedSession,
    areaScope,
    voiceInputEnabled,
    readAloudEnabled,
    voiceLanguage,
    lastSyncTime,
    localHouseholds,
    pendingHouseholdIds,
    visitOverrides,
    pendingVisitSyncIds,
    pendingReferralIds,
    referralOverrides,
    loaded,
  ]);

  const pendingBreakdown = useMemo<PendingSyncBreakdown>(() => {
    const queuedIds = new Set<string>(pendingReferralIds);
    for (const r of referrals) {
      if (r.status === 'queued') queuedIds.add(r.id);
    }
    return {
      households: pendingHouseholdIds.length,
      visits: pendingVisitSyncIds.length,
      referrals: queuedIds.size,
    };
  }, [pendingHouseholdIds, pendingVisitSyncIds, pendingReferralIds, referrals]);

  const pendingSyncCount =
    pendingBreakdown.households + pendingBreakdown.visits + pendingBreakdown.referrals;

  const markBackendUnreachable = useCallback((reason?: string) => {
    setBackendConnected(false);
    if (reason) setSyncError(reason);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handleOnline = () => {
      if (isOnline) {
        setSyncError(null);
        void hydrateFromBackend(referralsRef.current.length === 0);
      }
    };
    const handleOffline = () => {
      setBackendConnected(false);
      if (isOnline) {
        setSyncError('Device network connection lost — local on-device fallback remains active.');
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [isOnline, hydrateFromBackend]);

  const refreshFromBackend = useCallback(async () => {
    if (!isOnline) {
      setSyncError('Offline mode is enabled. Switch to Online to refresh from backend.');
      return;
    }
    setSyncError(null);
    await hydrateFromBackend(referralsRef.current.length === 0);
  }, [isOnline, hydrateFromBackend]);

  const syncNow = useCallback(() => {
    if (!isOnline) {
      setSyncError('Offline mode is enabled — switch Online above to upload queued records.');
      return;
    }
    if (isSyncing) return;

    setIsSyncing(true);
    setSyncError(null);
    setLastSyncSummary(null);

    void (async () => {
      try {
        const hhPending = [...pendingHouseholdIdsRef.current];
        const remainingHh: string[] = [];
        let hhUploaded = 0;
        let anyFailed = false;

        for (const hhId of hhPending) {
          const hh = localHouseholdsRef.current[hhId];
          if (!hh) continue;
          const res = await createHouseholdInBackend(hh);
          if (!res) {
            remainingHh.push(hhId);
            anyFailed = true;
          } else {
            hhUploaded += 1;
          }
        }
        setPendingHouseholdIds(remainingHh);

        const refIdsToPush = new Set(pendingReferralIdsRef.current);
        for (const r of referralsRef.current) {
          if (r.status === 'queued') refIdsToPush.add(r.id);
        }

        const remainingRefs: string[] = [];
        const remainingRefSet = new Set<string>();
        const syncedSms: Record<string, string> = {};
        let refsUploaded = 0;
        for (const rId of refIdsToPush) {
          const refObj = referralsRef.current.find((r) => r.id === rId);
          if (!refObj) continue;
          const res = await syncReferralToBackend(refObj);
          if (!res) {
            remainingRefs.push(rId);
            remainingRefSet.add(rId);
            anyFailed = true;
          } else {
            refsUploaded += 1;
            if (res.smsSummary) syncedSms[rId] = res.smsSummary;
          }
        }

        if (refsUploaded > 0) {
          setReferrals((prev) =>
            prev.map((r) =>
              refIdsToPush.has(r.id) && !remainingRefSet.has(r.id)
                ? {
                    ...r,
                    status: r.status === 'queued' ? 'pending' : r.status,
                    summary: syncedSms[r.id] ?? r.summary,
                  }
                : r
            )
          );
          setReferralOverrides((prev) => {
            const next = { ...prev };
            for (const rId of refIdsToPush) {
              if (remainingRefSet.has(rId)) continue;
              const existing = next[rId];
              if (existing) {
                next[rId] = {
                  ...existing,
                  status: existing.status === 'queued' ? 'pending' : existing.status,
                  summary: syncedSms[rId] ?? existing.summary,
                };
              }
            }
            return next;
          });
        }
        setPendingReferralIds(remainingRefs);

        const flushRes = await flushQueuedReferrals();
        const healthy = flushRes !== null && (await checkBackendHealth());

        if (!anyFailed && healthy) {
          const visitsNoteCount = pendingVisitSyncIds.length;
          setPendingVisitSyncIds([]);
          await hydrateFromBackend(false);
          setLastSyncTime(new Date());
          setBackendConnected(true);
          setSyncError(null);
          const parts: string[] = [];
          if (hhUploaded > 0) parts.push(`${hhUploaded} household(s)`);
          if (refsUploaded > 0) parts.push(`${refsUploaded} referral(s)`);
          if (visitsNoteCount > 0) parts.push(`${visitsNoteCount} device visit log(s) verified`);
          setLastSyncSummary(
            parts.length > 0 ? `Synced ${parts.join(', ')}.` : 'All register records are up to date.'
          );
        } else {
          setBackendConnected(false);
          setSyncError(
            `Backend unreachable at ${API_BASE_URL} — local changes remain safely queued on device.`
          );
        }
      } finally {
        setIsSyncing(false);
      }
    })();
  }, [isOnline, isSyncing, pendingVisitSyncIds.length, hydrateFromBackend]);

  const resetLocalCache = useCallback(async () => {
    try {
      await AsyncStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage cleanup failure
    }
    localHouseholdsRef.current = {};
    visitOverridesRef.current = {};
    referralOverridesRef.current = {};
    pendingHouseholdIdsRef.current = [];
    pendingReferralIdsRef.current = [];
    referralsRef.current = initialReferrals;
    visitsRef.current = initialVisits;

    setLocalHouseholds({});
    setPendingHouseholdIds([]);
    setVisitOverrides({});
    setPendingVisitSyncIds([]);
    setPendingReferralIds([]);
    setReferralOverrides({});
    setChatMessages([]);
    setLastSyncTime(null);
    setLastSyncSummary(null);
    setSyncError(null);
    setHouseholds(seedHouseholds);
    setVisits(initialVisits);
    setReferrals(initialReferrals);

    if (isOnline) {
      await hydrateFromBackend(true);
    }
  }, [isOnline, hydrateFromBackend]);

  const toggleOnline = useCallback(() => {
    const next = !isOnline;
    setIsOnline(next);
    if (next) {
      setSyncError(null);
      void hydrateFromBackend(referralsRef.current.length === 0);
    }
  }, [isOnline, hydrateFromBackend]);

  const addHousehold = useCallback(
    (h: Household) => {
      const cleanId = typeof h.id === 'string' ? h.id.trim() : '';
      if (!cleanId) return;
      const normalized = cleanId === h.id ? h : { ...h, id: cleanId };
      setHouseholds((prev) => upsertById(prev, normalized));
      setLocalHouseholds((prev) => ({ ...prev, [cleanId]: normalized }));
      setPendingHouseholdIds((prev) => (prev.includes(cleanId) ? prev : [...prev, cleanId]));

      if (isOnline) {
        void createHouseholdInBackend(normalized).then((res) => {
          if (res) {
            setPendingHouseholdIds((prev) => prev.filter((id) => id !== cleanId));
            setBackendConnected(true);
          } else {
            setBackendConnected(false);
          }
        });
      }
    },
    [isOnline]
  );

  const toggleVisitCompleted = useCallback((id: string, notes?: string) => {
    const existing = visitsRef.current.find((v) => v.id === id);
    if (!existing) return;
    const nextCompleted = !existing.completed;
    const nextNotes = notes !== undefined ? notes : existing.notes;

    setVisits((prev) =>
      prev.map((v) =>
        v.id === id ? { ...v, completed: nextCompleted, notes: nextNotes } : v
      )
    );
    setVisitOverrides((ovPrev) => ({
      ...ovPrev,
      [id]: {
        completed: nextCompleted,
        notes: nextNotes,
        customVisit: ovPrev[id]?.customVisit,
      },
    }));
    setPendingVisitSyncIds((pPrev) => (pPrev.includes(id) ? pPrev : [...pPrev, id]));
  }, []);

  const updateVisitNotes = useCallback((id: string, notes: string) => {
    const existing = visitsRef.current.find((v) => v.id === id);
    if (!existing) return;
    const trimmedNotes = notes.trim() || undefined;

    setVisits((prev) =>
      prev.map((v) => (v.id === id ? { ...v, notes: trimmedNotes } : v))
    );
    setVisitOverrides((ovPrev) => ({
      ...ovPrev,
      [id]: {
        completed: existing.completed,
        notes: trimmedNotes,
        customVisit: ovPrev[id]?.customVisit,
      },
    }));
    setPendingVisitSyncIds((pPrev) => (pPrev.includes(id) ? pPrev : [...pPrev, id]));
  }, []);

  const addVisit = useCallback((v: Visit) => {
    const cleanId = typeof v.id === 'string' ? v.id.trim() : '';
    if (!cleanId) return;
    const normalized = cleanId === v.id ? v : { ...v, id: cleanId };
    setVisits((prev) => upsertById(prev, normalized));
    setVisitOverrides((prev) => ({
      ...prev,
      [cleanId]: { completed: normalized.completed, notes: normalized.notes, customVisit: normalized },
    }));
    setPendingVisitSyncIds((prev) => (prev.includes(cleanId) ? prev : [...prev, cleanId]));
  }, []);

  const addReferral = useCallback(
    (r: Referral) => {
      const cleanId = typeof r.id === 'string' ? r.id.trim() : '';
      if (!cleanId) return;
      const base = cleanId === r.id ? r : { ...r, id: cleanId };
      const normalized: Referral = !isOnline && base.status === 'pending' ? { ...base, status: 'queued' } : base;
      setReferrals((prev) => upsertById(prev, normalized));
      setReferralOverrides((prev) => ({
        ...prev,
        [normalized.id]: { customReferral: normalized, status: normalized.status },
      }));

      if (!isOnline) {
        setPendingReferralIds((prev) =>
          prev.includes(normalized.id) ? prev : [...prev, normalized.id]
        );
        return;
      }

      void syncReferralToBackend(normalized).then((res) => {
        if (res) {
          setBackendConnected(true);
          if (res.smsSummary) {
            setReferrals((prev) =>
              prev.map((item) =>
                item.id === normalized.id ? { ...item, summary: res.smsSummary } : item
              )
            );
            setReferralOverrides((prev) => ({
              ...prev,
              [normalized.id]: {
                ...prev[normalized.id],
                summary: res.smsSummary,
              },
            }));
          }
        } else {
          setBackendConnected(false);
          setReferrals((prev) =>
            prev.map((item) =>
              item.id === normalized.id ? { ...item, status: 'queued' } : item
            )
          );
          setReferralOverrides((prev) => ({
            ...prev,
            [normalized.id]: {
              ...prev[normalized.id],
              status: 'queued',
            },
          }));
          setPendingReferralIds((prev) =>
            prev.includes(normalized.id) ? prev : [...prev, normalized.id]
          );
        }
      });
    },
    [isOnline]
  );

  const completeReferral = useCallback((id: string) => {
    setReferrals((prev) => prev.map((r) => (r.id === id ? { ...r, status: 'completed' } : r)));
    setReferralOverrides((prev) => ({
      ...prev,
      [id]: { ...prev[id], status: 'completed' },
    }));
    setPendingReferralIds((prev) => prev.filter((x) => x !== id));
  }, []);

  const queueReferral = useCallback((id: string) => {
    setReferrals((prev) => prev.map((r) => (r.id === id ? { ...r, status: 'queued' } : r)));
    setReferralOverrides((prev) => ({
      ...prev,
      [id]: { ...prev[id], status: 'queued' },
    }));
    setPendingReferralIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const addChatMessage = useCallback((m: ChatMessage) => {
    setChatMessages((prev) => [...prev, m]);
  }, []);

  const clearChat = useCallback(() => {
    setChatMessages([]);
  }, []);

  const clearSyncError = useCallback(() => {
    setSyncError(null);
  }, []);

  const activeAsha = useMemo(
    () => HC05_ASHAS.find((a) => a.id === activeAshaId) ?? HC05_ASHAS[0],
    [activeAshaId]
  );

  const selectActiveAshaId = useCallback(
    (id: string) => {
      if (!HC05_ASHAS.some((a) => a.id === id)) return;
      if (id !== activeAshaId) {
        setActiveAshaId(id);
        setChatMessages([]);
        setAreaScope('my_villages');
        setSyncError(null);
        setLastSyncSummary(null);
      }
    },
    [activeAshaId]
  );

  const confirmSession = useCallback(
    (ashaId?: string, scope: AreaScope = 'my_villages') => {
      if (ashaId && HC05_ASHAS.some((a) => a.id === ashaId) && ashaId !== activeAshaId) {
        setActiveAshaId(ashaId);
        setChatMessages([]);
        setSyncError(null);
        setLastSyncSummary(null);
      }
      setAreaScope(scope);
      setHasConfirmedSession(true);
    },
    [activeAshaId]
  );

  const endSession = useCallback(() => {
    setHasConfirmedSession(false);
    setChatMessages([]);
    setAreaScope('my_villages');
    setSyncError(null);
    setLastSyncSummary(null);
  }, []);

  const scopedHouseholds = useMemo(
    () => scopeHouseholdsForWorker(households, activeAsha, areaScope),
    [households, areaScope, activeAsha]
  );

  const scopedVisits = useMemo(
    () => scopeVisitsForWorker(visits, activeAsha, areaScope),
    [visits, areaScope, activeAsha]
  );

  const value = useMemo<AppStore>(
    () => ({
      isOnline,
      toggleOnline,
      isSyncing,
      isLoadingBackend,
      backendConnected,
      markBackendUnreachable,
      syncError,
      clearSyncError,
      lastSyncTime,
      lastSyncSummary,
      pendingSyncCount,
      pendingBreakdown,
      syncNow,
      refreshFromBackend,
      resetLocalCache,
      language,
      setLanguage,
      ashaWorkers: HC05_ASHAS,
      activeAsha,
      setActiveAshaId: selectActiveAshaId,
      storageLoaded: loaded,
      hasConfirmedSession,
      areaScope,
      setAreaScope,
      confirmSession,
      endSession,
      voiceInputEnabled,
      setVoiceInputEnabled,
      readAloudEnabled,
      setReadAloudEnabled,
      voiceLanguage,
      setVoiceLanguage,
      households,
      scopedHouseholds,
      addHousehold,
      visits,
      scopedVisits,
      toggleVisitCompleted,
      updateVisitNotes,
      addVisit,
      referrals,
      addReferral,
      completeReferral,
      queueReferral,
      chatMessages,
      addChatMessage,
      clearChat,
    }),
    [
      isOnline,
      toggleOnline,
      isSyncing,
      isLoadingBackend,
      backendConnected,
      markBackendUnreachable,
      syncError,
      clearSyncError,
      lastSyncTime,
      lastSyncSummary,
      pendingSyncCount,
      pendingBreakdown,
      syncNow,
      refreshFromBackend,
      resetLocalCache,
      language,
      activeAsha,
      selectActiveAshaId,
      loaded,
      hasConfirmedSession,
      areaScope,
      confirmSession,
      endSession,
      voiceInputEnabled,
      readAloudEnabled,
      voiceLanguage,
      households,
      scopedHouseholds,
      addHousehold,
      visits,
      scopedVisits,
      toggleVisitCompleted,
      updateVisitNotes,
      addVisit,
      referrals,
      addReferral,
      completeReferral,
      queueReferral,
      chatMessages,
      addChatMessage,
      clearChat,
    ]
  );

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

export function useAppStore(): AppStore {
  const ctx = useContext(AppStoreContext);
  if (!ctx) throw new Error('useAppStore must be used within AppStoreProvider');
  return ctx;
}
