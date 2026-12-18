import type {
  AreaScope,
  AshaWorker,
  ChatMessage,
  Household,
  LangCode,
  Referral,
  Visit,
  VoiceLangCode,
} from '@/types';

export interface VisitOverride {
  completed: boolean;
  notes?: string;
  customVisit?: Visit;
}

export interface PersistedStoreState {
  isOnline?: boolean;
  households?: Household[];
  visits?: Visit[];
  referrals?: Referral[];
  chatMessages?: ChatMessage[];
  language?: LangCode;
  activeAshaId?: string;
  hasConfirmedSession?: boolean;
  areaScope?: AreaScope;
  voiceInputEnabled?: boolean;
  readAloudEnabled?: boolean;
  voiceLanguage?: VoiceLangCode;
  lastSyncTime?: string | null;
  localHouseholds?: Record<string, Household>;
  pendingHouseholdIds?: string[];
  visitOverrides?: Record<string, VisitOverride>;
  pendingVisitSyncIds?: string[];
  pendingReferralIds?: string[];
  referralOverrides?: Record<string, Partial<Referral> & { customReferral?: Referral }>;
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isValidHousehold(v: unknown): v is Household {
  if (!isPlainObject(v)) return false;
  return (
    typeof v.id === 'string' &&
    v.id.trim().length > 0 &&
    typeof v.familyName === 'string' &&
    typeof v.village === 'string' &&
    Array.isArray(v.members)
  );
}

function isValidVisit(v: unknown): v is Visit {
  if (!isPlainObject(v)) return false;
  return (
    typeof v.id === 'string' &&
    v.id.trim().length > 0 &&
    typeof v.village === 'string' &&
    typeof v.completed === 'boolean'
  );
}

function isValidReferral(v: unknown): v is Referral {
  if (!isPlainObject(v)) return false;
  return (
    typeof v.id === 'string' &&
    v.id.trim().length > 0 &&
    typeof v.patientName === 'string' &&
    typeof v.status === 'string'
  );
}

function isValidChatMessage(v: unknown): v is ChatMessage {
  if (!isPlainObject(v)) return false;
  return (
    typeof v.id === 'string' &&
    (v.role === 'user' || v.role === 'assistant') &&
    typeof v.text === 'string'
  );
}

export function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
  if (!item || typeof item.id !== 'string' || !item.id.trim()) return list;
  const cleanId = item.id.trim();
  const normalized = cleanId === item.id ? item : { ...item, id: cleanId };
  return [normalized, ...list.filter((existing) => existing.id !== cleanId)];
}

export function deduplicateById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item || typeof item.id !== 'string') continue;
    const id = item.id.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

export function deduplicateStringList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of v) {
    if (typeof item === 'string' && item.trim() && !seen.has(item.trim())) {
      seen.add(item.trim());
      out.push(item.trim());
    }
  }
  return out;
}

export function resolveHouseholdById(households: Household[], id: unknown): Household | null {
  if (typeof id !== 'string' || !id.trim()) return null;
  return households.find((h) => h && h.id === id.trim()) ?? null;
}

export function scopeHouseholdsForWorker(
  households: Household[],
  activeAsha: AshaWorker,
  areaScope: AreaScope
): Household[] {
  if (areaScope === 'all_chandrapuri') return households;
  return households.filter((h) =>
    h.ashaId ? h.ashaId === activeAsha.id : activeAsha.villages.includes(h.village)
  );
}

export function scopeVisitsForWorker(
  visits: Visit[],
  activeAsha: AshaWorker,
  areaScope: AreaScope
): Visit[] {
  if (areaScope === 'all_chandrapuri') return visits;
  return visits.filter((v) => activeAsha.villages.includes(v.village));
}

export function scopeReferralsForWorker(
  referrals: Referral[],
  activeAsha: AshaWorker,
  areaScope: AreaScope
): Referral[] {
  if (areaScope === 'all_chandrapuri') return referrals;
  return referrals.filter((r) => activeAsha.villages.includes(r.village));
}

export function parsePersistedStoreState(
  raw: string | null | undefined,
  knownAshaIds: readonly string[]
): PersistedStoreState {
  if (!raw || typeof raw !== 'string') return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!isPlainObject(parsed)) return {};

  const out: PersistedStoreState = {};

  if (typeof parsed.isOnline === 'boolean') out.isOnline = parsed.isOnline;

  if (Array.isArray(parsed.households)) {
    const validHh = deduplicateById(parsed.households.filter(isValidHousehold));
    if (validHh.length > 0) out.households = validHh;
  }

  if (Array.isArray(parsed.visits)) {
    const validVisits = deduplicateById(parsed.visits.filter(isValidVisit));
    if (validVisits.length > 0) out.visits = validVisits;
  }

  if (Array.isArray(parsed.referrals)) {
    const validRefs = deduplicateById(parsed.referrals.filter(isValidReferral));
    if (validRefs.length > 0) out.referrals = validRefs;
  }

  if (Array.isArray(parsed.chatMessages)) {
    out.chatMessages = parsed.chatMessages.filter(isValidChatMessage);
  }

  if (isPlainObject(parsed.localHouseholds)) {
    const cleanLocal: Record<string, Household> = {};
    for (const [k, val] of Object.entries(parsed.localHouseholds)) {
      if (k.trim() && isValidHousehold(val) && val.id === k) {
        cleanLocal[k] = val;
      }
    }
    out.localHouseholds = cleanLocal;
  }

  if (isPlainObject(parsed.visitOverrides)) {
    const cleanVisOv: Record<string, VisitOverride> = {};
    for (const [k, val] of Object.entries(parsed.visitOverrides)) {
      if (k.trim() && isPlainObject(val) && typeof val.completed === 'boolean') {
        cleanVisOv[k] = {
          completed: val.completed,
          notes: typeof val.notes === 'string' ? val.notes : undefined,
          customVisit: isValidVisit(val.customVisit) ? val.customVisit : undefined,
        };
      }
    }
    out.visitOverrides = cleanVisOv;
  }

  if (isPlainObject(parsed.referralOverrides)) {
    const cleanRefOv: Record<string, Partial<Referral> & { customReferral?: Referral }> = {};
    for (const [k, val] of Object.entries(parsed.referralOverrides)) {
      if (k.trim() && isPlainObject(val)) {
        cleanRefOv[k] = {
          status:
            val.status === 'pending' || val.status === 'completed' || val.status === 'queued'
              ? val.status
              : undefined,
          summary: typeof val.summary === 'string' ? val.summary : undefined,
          customReferral: isValidReferral(val.customReferral) ? val.customReferral : undefined,
        };
      }
    }
    out.referralOverrides = cleanRefOv;
  }

  if (Array.isArray(parsed.pendingHouseholdIds)) {
    out.pendingHouseholdIds = deduplicateStringList(parsed.pendingHouseholdIds);
  }
  if (Array.isArray(parsed.pendingVisitSyncIds)) {
    out.pendingVisitSyncIds = deduplicateStringList(parsed.pendingVisitSyncIds);
  }
  if (Array.isArray(parsed.pendingReferralIds)) {
    out.pendingReferralIds = deduplicateStringList(parsed.pendingReferralIds);
  }

  if (parsed.language === 'en' || parsed.language === 'te' || parsed.language === 'hi') {
    out.language = parsed.language;
  }
  if (typeof parsed.activeAshaId === 'string' && knownAshaIds.includes(parsed.activeAshaId)) {
    out.activeAshaId = parsed.activeAshaId;
  }
  if (typeof parsed.hasConfirmedSession === 'boolean') {
    out.hasConfirmedSession = parsed.hasConfirmedSession;
  }
  if (parsed.areaScope === 'my_villages' || parsed.areaScope === 'all_chandrapuri') {
    out.areaScope = parsed.areaScope;
  }
  if (typeof parsed.voiceInputEnabled === 'boolean') {
    out.voiceInputEnabled = parsed.voiceInputEnabled;
  }
  if (typeof parsed.readAloudEnabled === 'boolean') {
    out.readAloudEnabled = parsed.readAloudEnabled;
  }
  if (
    parsed.voiceLanguage === 'auto' ||
    parsed.voiceLanguage === 'en' ||
    parsed.voiceLanguage === 'te' ||
    parsed.voiceLanguage === 'hi'
  ) {
    out.voiceLanguage = parsed.voiceLanguage;
  }
  if (typeof parsed.lastSyncTime === 'string') {
    const dt = new Date(parsed.lastSyncTime);
    if (!Number.isNaN(dt.getTime())) out.lastSyncTime = parsed.lastSyncTime;
  }

  return out;
}
