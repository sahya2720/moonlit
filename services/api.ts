import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { checkOfflineEscalation } from '@/services/offlineEscalation';
import {
  buildGenericOfflineRedirect,
  checkOfflineGuardrails,
} from '@/services/offlineGuardrails';
import { offlineProtocolAnswer } from '@/services/offlineRag';
import {
  formatGroundedProtocolResponse,
  prepareProtocolQuery,
} from '@/services/teluguProtocolSupport';
import type { Household, LangCode, ProtocolRef, Referral, Visit, VoiceLangCode } from '@/types';

function resolveDefaultBaseUrl(): string {
  if (Platform.OS !== 'web') {
    const host = Constants.expoConfig?.hostUri?.split(':')[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `http://${host}:8000`;
    }
    if (Platform.OS === 'android') {
      return 'http://10.0.2.2:8000';
    }
  }
  return 'http://localhost:8000';
}

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || resolveDefaultBaseUrl();

export interface AskApiResponse {
  answer: string;
  citations: ProtocolRef[];
  cited_section_ids?: string[];
  escalated: boolean;
  refused: boolean;
  severity?: string | null;
  category?: string | null;
  destination?: string | null;
  smsDraft?: string | null;
  latencyMs: number;
  mode: string;
  replyLanguage?: LangCode;
  rawEnglishAnswer?: string;
}

export function localOfflineAsk(question: string): AskApiResponse {
  const t0 = Date.now();
  const q = (question || '').trim();
  if (!q) {
    return buildGenericOfflineRedirect(t0, 'on-device-guardrail');
  }

  // 1. Deterministic shared ESC-1..ESC-6 escalation check (runs strictly before refusal/RAG)
  const offlineEsc = checkOfflineEscalation(q);
  if (offlineEsc) {
    return offlineEsc;
  }

  // 2. Shared SCP-1.2 out-of-scope & prescription guardrails
  const offlineRefusal = checkOfflineGuardrails(q);
  if (offlineRefusal) {
    return offlineRefusal;
  }

  // 3. Complete 9-document / 107-section local CPU BM25 protocol retrieval
  return offlineProtocolAnswer(q);
}

async function fetchWithTimeout<T>(url: string, options: RequestInit = {}, timeoutMs = 2500): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function isValidAskApiResponse(raw: unknown): raw is AskApiResponse {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  if (typeof r.answer !== 'string' || !r.answer.trim()) return false;
  if (typeof r.escalated !== 'boolean' || typeof r.refused !== 'boolean') return false;
  if (!Array.isArray(r.citations)) return false;
  return true;
}

export async function askProtocolAssistant(
  question: string,
  language: string,
  online = true,
  voiceLanguage: VoiceLangCode = 'auto'
): Promise<AskApiResponse> {
  const prep = prepareProtocolQuery(question, language, voiceLanguage);
  const backendLang = prep.hasTeluguInput ? 'te' : prep.hasHindiInput ? 'hi' : language;

  if (!online) {
    return formatGroundedProtocolResponse(localOfflineAsk(prep.backendQuery), prep);
  }
  try {
    const raw = await fetchWithTimeout<unknown>(`${API_BASE_URL}/api/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: prep.backendQuery, language: backendLang }),
    });
    if (!isValidAskApiResponse(raw)) {
      throw new Error('MALFORMED_API_RESPONSE');
    }
    return formatGroundedProtocolResponse(raw, prep);
  } catch {
    const offlineRes = localOfflineAsk(prep.backendQuery);
    return formatGroundedProtocolResponse(
      {
        ...offlineRes,
        mode: offlineRes.mode.startsWith('on-device-') ? offlineRes.mode : 'on-device-fallback',
      },
      prep
    );
  }
}

export async function fetchDailyVisitsFromBackend(limit?: number): Promise<Visit[] | null> {
  try {
    const qs = limit !== undefined ? `?limit=${limit}` : '';
    const data = await fetchWithTimeout<{ visits?: unknown }>(`${API_BASE_URL}/api/visits/daily${qs}`);
    return data && Array.isArray(data.visits) ? (data.visits as Visit[]) : null;
  } catch {
    return null;
  }
}

export async function fetchHouseholdsFromBackend(
  limit = 500,
  q = '',
  highRiskOnly = false
): Promise<Household[] | null> {
  try {
    const params = new URLSearchParams({ limit: String(limit) });
    if (q.trim()) params.set('q', q.trim());
    if (highRiskOnly) params.set('high_risk_only', 'true');
    const data = await fetchWithTimeout<{ households?: unknown }>(
      `${API_BASE_URL}/api/households?${params.toString()}`
    );
    return data && Array.isArray(data.households) ? (data.households as Household[]) : null;
  } catch {
    return null;
  }
}

export async function createHouseholdInBackend(
  household: Household
): Promise<{ status: string; id?: string } | null> {
  try {
    const data = await fetchWithTimeout<{ status?: unknown; id?: unknown }>(`${API_BASE_URL}/api/households`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(household),
    });
    if (!data || typeof data.status !== 'string') return null;
    return { status: data.status, id: typeof data.id === 'string' ? data.id : undefined };
  } catch {
    return null;
  }
}

export async function fetchReferralsFromBackend(): Promise<Referral[] | null> {
  try {
    const data = await fetchWithTimeout<{ referrals?: unknown }>(`${API_BASE_URL}/api/referrals`);
    return data && Array.isArray(data.referrals) ? (data.referrals as Referral[]) : null;
  } catch {
    return null;
  }
}

export async function syncReferralToBackend(
  referral: Referral
): Promise<{ referral?: Referral; smsSummary?: string } | null> {
  try {
    const data = await fetchWithTimeout<{ referral?: unknown; smsSummary?: unknown }>(
      `${API_BASE_URL}/api/referrals`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(referral),
      }
    );
    if (!data || typeof data !== 'object' || (!data.referral && typeof data.smsSummary !== 'string')) {
      return null;
    }
    return data as { referral?: Referral; smsSummary?: string };
  } catch {
    return null;
  }
}

export async function flushQueuedReferrals(): Promise<{ flushedCount: number; total?: number } | null> {
  try {
    const data = await fetchWithTimeout<{ flushedCount?: unknown; total?: unknown }>(
      `${API_BASE_URL}/api/referrals/sync`,
      { method: 'POST' }
    );
    if (!data || typeof data.flushedCount !== 'number') return null;
    return data as { flushedCount: number; total?: number };
  } catch {
    return null;
  }
}

export async function checkBackendHealth(): Promise<boolean> {
  try {
    const data = await fetchWithTimeout<{ status?: string }>(`${API_BASE_URL}/health`, {}, 1500);
    return data.status === 'ok';
  } catch {
    return false;
  }
}
