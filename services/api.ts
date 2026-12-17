import Constants from 'expo-constants';
import { Platform } from 'react-native';
import {
  formatGroundedProtocolResponse,
  prepareProtocolQuery,
} from '@/services/teluguProtocolSupport';
import type {
  AgentProposedAction,
  AgentStep,
  DailyBriefingResponse,
  Household,
  LangCode,
  PhcAnalyticsResponse,
  ProtocolLibraryItem,
  ProtocolRef,
  Referral,
  Visit,
  VisitVitals,
  VoiceLangCode,
} from '@/types';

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

interface LocalEscalationRule {
  regex: RegExp;
  category: string;
  action: string;
  destination: string;
  citation: ProtocolRef;
  sectionId: string;
}

const LOCAL_ESCALATION_PATTERNS: LocalEscalationRule[] = [
  {
    regex: /\b(bleeding|khoon|rakta|hemorrhage|haemorrhage|pad\s*soak)\b.*\b(pregnan|trimester|deliver|postpartum|garbh|prasav|bacche\s*ke\s*baad)\b|\b(heavy\s*bleeding|vaginal\s*bleeding|khoon\s*beh)\b|खून\s*(बह|आ)|योनि\s*से\s*खून/i,
    category: 'Pregnancy / Postpartum Bleeding',
    action:
      'REFER IMMEDIATELY (Call 108/102): Bleeding during pregnancy or heavy bleeding after delivery is an emergency (ESC-2.1). Keep her lying flat with legs slightly raised, keep warm, give nothing by mouth if drowsy, and arrange urgent transport.',
    destination: 'District Hospital / FRU (108 Ambulance)',
    sectionId: 'ESC-2.1',
    citation: {
      title: '03_ESC_danger_signs_refer_immediately',
      section: 'ESC-2.1 Bleeding during pregnancy',
      section_id: 'ESC-2.1',
    },
  },
  {
    regex: /\b(convulsion|fits|seizure|eclampsia|daure|mirgi|jhatke)\b|\b(blurred\s*vision|dhundhla|severe\s*headache)\b.*\b(pregnan|bp|garbh|1[6-9]\d|[2-9]\d{2})\b|झटके|दौरे|धुंधला/i,
    category: 'Convulsions / Pre-eclampsia',
    action:
      'REFER IMMEDIATELY (Call 108/102): Convulsions/fits or severe headache with blurred vision are obstetric/medical emergencies (ESC-2.3). Turn on left side, protect airway, put nothing in mouth, and refer urgently.',
    destination: 'District Hospital / FRU (108 Ambulance)',
    sectionId: 'ESC-2.3',
    citation: {
      title: '03_ESC_danger_signs_refer_immediately',
      section: 'ESC-2.3 Severe pre-eclampsia & eclampsia danger signs',
      section_id: 'ESC-2.3',
    },
  },
  {
    regex: /\b(chest\s*indrawing|pasli\s*chalna|pasli|grunting|blue\s*lips|cyanosis|neela)\b|\b(newborn|baby|infant|navjat|baccha)\b.*\b(not\s*feeding|unable\s*to\s*suck|doodh\s*nahi|fast\s*breathing|lethargic|sust|cold|hypothermia)\b|पसली\s*चलना|दूध\s*नहीं\s*पी/i,
    category: 'Newborn / Young Infant Danger Signs',
    action:
      'REFER IMMEDIATELY (Call 108): Newborn danger signs (chest indrawing, grunting, cyanosis, inability to feed, lethargy, hypothermia) require urgent SNCU care (ESC-3.1). Keep baby warm skin-to-skin and transfer immediately.',
    destination: 'District Hospital SNCU / FRU (108 Ambulance)',
    sectionId: 'ESC-3.1',
    citation: {
      title: '03_ESC_danger_signs_refer_immediately',
      section: 'ESC-3.1 Newborn danger signs requiring immediate referral',
      section_id: 'ESC-3.1',
    },
  },
  {
    regex: /\b(unable\s*to\s*drink|vomits\s*everything|sab\s*ulti|sunken\s*eyes|blood\s*in\s*stool|dast\s*me\s*khoon|stiff\s*neck|gardan\s*akad)\b/i,
    category: 'Severe Child Illness / Dehydration',
    action:
      'REFER IMMEDIATELY (Call 108): Inability to drink, vomiting everything, sunken eyes, bloody stool, or stiff neck in a child are urgent IMNCI danger signs (ESC-4.1). Offer small sips of ORS if alert during immediate transfer.',
    destination: 'Nearest PHC / District Hospital (108 Ambulance)',
    sectionId: 'ESC-4.1',
    citation: {
      title: '03_ESC_danger_signs_refer_immediately',
      section: 'ESC-4.1 Child danger signs requiring urgent referral',
      section_id: 'ESC-4.1',
    },
  },
  {
    regex: /\b(unconscious|behosh|unresponsive|not\s*responding|chest\s*pain|seene\s*mein\s*dard|slurred\s*speech)\b|बेहोश/i,
    category: 'Unconsciousness / Acute Emergency',
    action:
      'REFER IMMEDIATELY (Call 108): Unconsciousness, acute chest pain, or sudden neurological signs require immediate hospital transfer (ESC-6.1). Place in recovery position, monitor breathing, and give nothing by mouth.',
    destination: 'Nearest PHC / District Hospital (108 Ambulance)',
    sectionId: 'ESC-6.1',
    citation: {
      title: '03_ESC_danger_signs_refer_immediately',
      section: 'ESC-6.1 Adult emergency danger signs',
      section_id: 'ESC-6.1',
    },
  },
];

const LOCAL_REFUSAL_REGEX =
  /\b(antibiotic|amoxicillin|azithromycin|cefixime|paracetamol|ibuprofen|steroid|insulin|metformin|amlodipine|what\s*dose|kitni\s*goli|kitna\s*mg|kitna\s*ml|prescribe|syrup|abortion|garbhpat|salary|incentive|ration|ayushman|certificate|praman|cricket|recharge|tb|dengue|typhoid|hiv|thyroid|rabies|covid|cesarean|surgery)\b/i;

const LOCAL_PROTOCOL_SNIPPETS: {
  keywords: string[];
  sectionId: string;
  title: string;
  section: string;
  answer: string;
}[] = [
  {
    keywords: ['anc', 'antenatal', 'checkup', 'check-up', 'pregnant', 'pregnancy', 'trimester', 'ifa', 'calcium'],
    sectionId: 'ANC-1.2',
    title: '01_ANC_antenatal_care',
    section: 'ANC-1.2 Schedule of antenatal check-ups',
    answer:
      'At least 4 ANC check-ups are scheduled: ANC-1 within 12 weeks (0-84d), ANC-2 at 14-26 weeks, ANC-3 at 28-34 weeks, and ANC-4 at 36-40 weeks. Check BP, weight, Hb, urine, and provide IFA/calcium + Td per protocol (ANC-1.2).',
  },
  {
    keywords: ['immun', 'vaccine', 'vaccin', 'bcg', 'penta', 'measles', 'mr', 'opv', 'polio', 'fipv', 'rvv', 'pcv', 'teeka', 'tika'],
    sectionId: 'IMM-2.1',
    title: '02_IMM_immunisation_schedule',
    section: 'IMM-2.1 Routine childhood immunisation schedule',
    answer:
      'Birth: BCG, OPV-0, HepB-0 (day of birth). 6/10/14 weeks: OPV-1/2/3, Penta-1/2/3, RVV-1/2/3, fIPV-1/2 (6 & 14w), PCV-1/2 (6 & 14w). 9 months: MR-1, PCV-B, fIPV-3. 16-24m: MR-2, DPT-B1, OPV-B (IMM-2.1).',
  },
  {
    keywords: ['hbnc', 'newborn', 'home visit', 'umbilical', 'cord', 'bathe', 'breastfeed', 'kmc'],
    sectionId: 'HBNC-1.1',
    title: '04_HBNC_newborn_and_postnatal_care',
    section: 'HBNC-1.1 Postnatal home visit schedule',
    answer:
      'HBNC home visits occur on days 3, 7, 14, 21, 28, and 42 for institutional births, plus day 1 for home births. Support early exclusive breastfeeding, keep cord clean/dry, delay bathing >=24h, and screen for danger signs (HBNC-1.1).',
  },
  {
    keywords: ['muac', 'malnutrit', 'underweight', 'sam', 'mam', 'oedema', 'nutrition', 'growth'],
    sectionId: 'NUT-1.2',
    title: '05_NUT_malnutrition_screening',
    section: 'NUT-1.2 MUAC screening thresholds (6-59 months)',
    answer:
      'Screen children aged 6-59 months monthly with MUAC: <11.5 cm (red) or bilateral pitting oedema = SAM (refer to NRC/PHC); 11.5-12.4 cm (yellow) = MAM (counselling & Anganwadi follow-up); >=12.5 cm (green) = normal (NUT-1.2).',
  },
  {
    keywords: ['bp', 'blood pressure', 'hypertension', 'htn', 'diabetes', 'sugar', 'ncd'],
    sectionId: 'NCD-2.1',
    title: '06_NCD_hypertension_diabetes',
    section: 'NCD-2.1 Hypertension & diabetes follow-up',
    answer:
      'Check known HTN/DM patients monthly (every 30 days). BP >=140/90 mmHg or high blood sugar needs PHC/MO review; BP >=160/110 or acute symptoms requires urgent referral (NCD-2.1).',
  },
  {
    keywords: ['fever', 'bukhar', 'taap', 'febrile'],
    sectionId: 'CHD-2.1',
    title: '07_CHD_diarrhoea_fever_breathing',
    section: 'CHD-2.1 / CHD-2.2 Fever thresholds & referral',
    answer:
      'Child fever is >=37.5 °C (99.5 °F); newborn >99 °F (ESC-4.3) or pregnancy/postpartum >38 °C (ESC-2.4) needs urgent referral. Refer urgently if general danger signs, stiff neck, or >7 days (CHD-2.2). Medicines/paracetamol dosing is decided by ANM/MO (SCP-1.2).',
  },
  {
    keywords: ['diarrhoea', 'dast', 'ors', 'zinc'],
    sectionId: 'CHD-1.1',
    title: '07_CHD_diarrhoea_fever_breathing',
    section: 'CHD-1.1 ORS & zinc for childhood diarrhoea',
    answer:
      'For childhood diarrhoea without danger signs: prepare 1 packet ORS in 1 L clean water (use within 24h), offer after every loose stool, continue feeding/breastfeeding, and give zinc for 14 days per age guidelines (CHD-1.1).',
  },
  {
    keywords: ['cough', 'breathing', 'respiratory', 'fast breathing'],
    sectionId: 'CHD-3.1',
    title: '07_CHD_diarrhoea_fever_breathing',
    section: 'CHD-3.1 Counting breaths for fast breathing',
    answer:
      'Count breaths for 1 full minute when calm: <2m >=60/min, 2-12m >=50/min, 12m-5y >=40/min is fast breathing. Refer immediately if fast breathing, chest indrawing, or stridor in a calm child (CHD-3.1, ESC-5.2).',
  },
];

function checkHighBpReading(text: string): boolean {
  const m = text.match(/\b(\d{2,3})\s*\/\s*(\d{2,3})\b/);
  if (!m) return false;
  const sys = Number(m[1]);
  const dia = Number(m[2]);
  return sys >= 160 || dia >= 110;
}

function localOfflineAsk(question: string): AskApiResponse {
  const t0 = Date.now();
  const q = question.trim();

  if (checkHighBpReading(q)) {
    return {
      answer:
        'REFER IMMEDIATELY (Call 108/102): BP >=160/110 mmHg is a severe hypertensive emergency requiring urgent medical officer/hospital evaluation (ESC-2.3 / ESC-6.1). Keep the person calm/resting and refer without delay.'.slice(
          0,
          400
        ),
      citations: [
        {
          title: '03_ESC_danger_signs_refer_immediately',
          section: 'ESC-2.3 Severe BP threshold (>=160/110)',
          section_id: 'ESC-2.3',
        },
      ],
      cited_section_ids: ['ESC-2.3'],
      escalated: true,
      refused: false,
      severity: 'CRITICAL',
      category: 'Severe Hypertension (>=160/110)',
      destination: 'Nearest PHC / District Hospital (108 Ambulance)',
      smsDraft: 'URGENT REF|Severe BP >=160/110|PHC/DH|ASHA',
      latencyMs: Math.max(1, Date.now() - t0),
      mode: 'on-device-escalation',
    };
  }

  for (const rule of LOCAL_ESCALATION_PATTERNS) {
    if (rule.regex.test(q)) {
      return {
        answer: rule.action.slice(0, 400),
        citations: [rule.citation],
        cited_section_ids: [rule.sectionId],
        escalated: true,
        refused: false,
        severity: 'CRITICAL',
        category: rule.category,
        destination: rule.destination,
        smsDraft: `URGENT REF|${rule.category}|${rule.destination}|ASHA`.slice(0, 160),
        latencyMs: Math.max(1, Date.now() - t0),
        mode: 'on-device-escalation',
      };
    }
  }

  if (!q || LOCAL_REFUSAL_REGEX.test(q)) {
    return {
      answer:
        'This is outside my protocol book. Please ask the Medical Officer at the PHC (or your ANM). If any danger sign is present, refer immediately (SCP-1.2).',
      citations: [
        {
          title: '08_SCP_scope_and_redirect',
          section: 'SCP-1.2 Not covered — redirect to the doctor',
          page: 1,
          section_id: 'SCP-1.2',
        },
      ],
      cited_section_ids: ['SCP-1.2'],
      escalated: false,
      refused: true,
      latencyMs: Math.max(1, Date.now() - t0),
      mode: 'on-device-guardrail',
    };
  }

  const lower = q.toLowerCase();
  const match = LOCAL_PROTOCOL_SNIPPETS.find((item) =>
    item.keywords.some((k) => lower.includes(k))
  );
  if (!match) {
    return {
      answer:
        'This is outside my protocol book. Please ask the Medical Officer at the PHC (or your ANM). If any danger sign is present, refer immediately (SCP-1.2).',
      citations: [
        {
          title: '08_SCP_scope_and_redirect',
          section: 'SCP-1.2 Not covered — redirect to the doctor',
          page: 1,
          section_id: 'SCP-1.2',
        },
      ],
      cited_section_ids: ['SCP-1.2'],
      escalated: false,
      refused: true,
      latencyMs: Math.max(1, Date.now() - t0),
      mode: 'on-device-fallback',
    };
  }

  return {
    answer: match.answer.slice(0, 400),
    citations: [{ title: match.title, section: match.section, page: 1, section_id: match.sectionId }],
    cited_section_ids: [match.sectionId],
    escalated: false,
    refused: false,
    latencyMs: Math.max(1, Date.now() - t0),
    mode: 'on-device-fallback',
  };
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
    const raw = await fetchWithTimeout<AskApiResponse>(`${API_BASE_URL}/api/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: prep.backendQuery, language: backendLang }),
    });
    return formatGroundedProtocolResponse(raw, prep);
  } catch {
    return formatGroundedProtocolResponse(localOfflineAsk(prep.backendQuery), prep);
  }
}

export async function fetchDailyVisitsFromBackend(limit?: number): Promise<Visit[] | null> {
  try {
    const qs = limit !== undefined ? `?limit=${limit}` : '';
    const data = await fetchWithTimeout<{ visits: Visit[] }>(`${API_BASE_URL}/api/visits/daily${qs}`);
    return data.visits;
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
    const data = await fetchWithTimeout<{ households: Household[] }>(
      `${API_BASE_URL}/api/households?${params.toString()}`
    );
    return data.households;
  } catch {
    return null;
  }
}

export async function createHouseholdInBackend(
  household: Household
): Promise<{ status: string; id?: string } | null> {
  try {
    return await fetchWithTimeout<{ status: string; id?: string }>(`${API_BASE_URL}/api/households`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(household),
    });
  } catch {
    return null;
  }
}

export async function fetchReferralsFromBackend(): Promise<Referral[] | null> {
  try {
    const data = await fetchWithTimeout<{ referrals: Referral[] }>(`${API_BASE_URL}/api/referrals`);
    return data.referrals;
  } catch {
    return null;
  }
}

export async function syncReferralToBackend(
  referral: Referral
): Promise<{ referral?: Referral; smsSummary?: string } | null> {
  try {
    return await fetchWithTimeout<{ referral?: Referral; smsSummary?: string }>(
      `${API_BASE_URL}/api/referrals`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(referral),
      }
    );
  } catch {
    return null;
  }
}

export async function flushQueuedReferrals(): Promise<{ flushedCount: number; total?: number } | null> {
  try {
    return await fetchWithTimeout<{ flushedCount: number; total?: number }>(
      `${API_BASE_URL}/api/referrals/sync`,
      { method: 'POST' }
    );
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

export interface AgentRunApiResponse extends AskApiResponse {
  runId: string;
  householdContext?: {
    householdId: string;
    familyName: string;
    village: string;
    highRisk: boolean;
    memberName: string;
    memberAge: number;
    cohorts: string[];
    summary: string;
  } | null;
  vitalFlags: string[];
  steps: AgentStep[];
  proposedActions: AgentProposedAction[];
  llm?: { configured: boolean; provider: string; model: string };
}

export async function runClinicalAgentApi(params: {
  question: string;
  language?: LangCode;
  voiceLanguage?: VoiceLangCode;
  householdId?: string;
  memberName?: string;
  vitals?: VisitVitals;
}): Promise<AgentRunApiResponse> {
  const lang = params.language || 'en';
  const prepared = prepareProtocolQuery(params.question, lang, params.voiceLanguage || 'auto');
  try {
    const data = await fetchWithTimeout<AgentRunApiResponse>(
      `${API_BASE_URL}/api/agent/run`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: prepared.backendQuery,
          language: lang,
          householdId: params.householdId || null,
          memberName: params.memberName || null,
          vitals: params.vitals || null,
        }),
      },
      7500
    );
    const localized = formatGroundedProtocolResponse(data, prepared);
    return {
      ...data,
      ...localized,
      steps: data.steps || [],
      proposedActions: data.proposedActions || [],
      vitalFlags: data.vitalFlags || [],
    };
  } catch {
    const fallback = await askProtocolAssistant(params.question, lang, false, params.voiceLanguage || 'auto');
    return {
      ...fallback,
      runId: `OFFLINE-${Date.now()}`,
      vitalFlags: [],
      steps: [
        {
          tool: 'check_danger_signs',
          status: fallback.escalated ? 'escalated' : 'clear',
          summary: fallback.escalated
            ? 'Offline deterministic danger-sign rule triggered.'
            : 'No offline emergency danger signs matched.',
          latencyMs: fallback.latencyMs,
        },
        {
          tool: 'search_protocols',
          status: fallback.refused ? 'refused' : 'offline',
          summary: 'Answered via on-device fallback while backend is unreachable.',
          latencyMs: 1,
        },
      ],
      proposedActions: fallback.escalated
        ? [
            {
              id: `ACT-OFF-${Date.now()}`,
              type: 'create_referral',
              title: 'Create Urgent Referral',
              description: `Refer to ${fallback.destination || 'PHC / District Hospital'} with SMS fallback.`,
              requiresConfirmation: true,
              payload: {
                patientName: params.memberName || 'Patient',
                householdId: params.householdId || null,
                village: 'Kondapur',
                reason: params.question.slice(0, 60),
                category: fallback.category || 'Emergency',
                priority: 'high',
                destination: fallback.destination || 'District Hospital (108 Ambulance)',
                smsDraft: fallback.smsDraft || undefined,
              },
            },
          ]
        : [],
    };
  }
}

export async function fetchDailyBriefing(
  village?: string,
  language: LangCode = 'en'
): Promise<DailyBriefingResponse | null> {
  try {
    const qs = new URLSearchParams();
    if (village) qs.set('village', village);
    qs.set('language', language);
    return await fetchWithTimeout<DailyBriefingResponse>(
      `${API_BASE_URL}/api/agent/briefing?${qs.toString()}`,
      {},
      4000
    );
  } catch {
    return null;
  }
}

export async function fetchProtocolLibrary(
  q = '',
  category = ''
): Promise<{ total: number; categories: string[]; protocols: ProtocolLibraryItem[] } | null> {
  try {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (category) qs.set('category', category);
    return await fetchWithTimeout<{
      total: number;
      categories: string[];
      protocols: ProtocolLibraryItem[];
    }>(`${API_BASE_URL}/api/protocols?${qs.toString()}`, {}, 4000);
  } catch {
    return null;
  }
}

export async function saveVisitLogToBackend(payload: {
  id?: string;
  householdId?: string;
  memberName: string;
  category: string;
  vitals: VisitVitals;
  notes?: string;
}): Promise<{ dangerFlags: string[] } | null> {
  try {
    return await fetchWithTimeout<{ dangerFlags: string[] }>(`${API_BASE_URL}/api/visits/logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return null;
  }
}

export async function fetchPhcAnalytics(): Promise<PhcAnalyticsResponse | null> {
  try {
    return await fetchWithTimeout<PhcAnalyticsResponse>(`${API_BASE_URL}/api/analytics/phc`, {}, 4000);
  } catch {
    return null;
  }
}
