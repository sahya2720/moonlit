export type LangCode = 'en' | 'te' | 'hi';

export type VoiceLangCode = 'auto' | LangCode;

export type AreaScope = 'my_villages' | 'all_chandrapuri';

export interface AshaWorker {
  id: string;
  name: string;
  villages: string[];
}

export type Priority = 'high' | 'medium' | 'low';

export type VisPriority = 1 | 2 | 3;

export type VisitStatus = 'overdue' | 'due_today' | 'due_this_week';

export type VisitType =
  | 'ANC Checkup'
  | 'Immunisation'
  | 'BP Check'
  | 'Diabetes Follow-up'
  | 'Growth Monitoring'
  | 'Newborn Check'
  | 'General Follow-up';

export type ReferralStatus = 'pending' | 'completed' | 'queued';

export type Gender = 'Female' | 'Male' | 'Other';

export interface Patient {
  id: string;
  name: string;
  age: number;
  gender: Gender;
  relation: string;
  phone?: string;
  isPregnant?: boolean;
  pregnancyWeek?: number;
  childAgeMonths?: number;
  chronicDiseases?: string[];
  highRisk?: boolean;
  riskReason?: string;
  lastVisit?: string;
}

export interface Household {
  id: string;
  familyName: string;
  headName?: string;
  village: string;
  block: string;
  houseNumber: string;
  ashaId?: string;
  members: Patient[];
  pendingActivities: string[];
  highRisk: boolean;
  lastVisit?: string;
}

export interface VisitVitals {
  bpSystolic?: number;
  bpDiastolic?: number;
  tempC?: number;
  muacCm?: number;
  bloodSugar?: number;
  hemoglobin?: number;
  weightKg?: number;
  ifaTabletsGiven?: boolean;
  breastfeedingOk?: boolean;
  cordCleanDry?: boolean;
}

export interface Visit {
  id: string;
  householdId: string;
  householdName: string;
  village: string;
  patientName: string;
  type: VisitType;
  priority: Priority;
  time: string;
  completed: boolean;
  notes?: string;
  dangerSigns?: string[];
  vitals?: VisitVitals;
  // HC05 VIS-1..VIS-6 structured fields
  member_id?: string;
  due_item?: string;
  vis_priority?: VisPriority;
  status?: VisitStatus;
  due_date?: string;
}

export interface Referral {
  id: string;
  patientName: string;
  age: number;
  householdId?: string;
  village: string;
  reason: string;
  category: string;
  priority: Priority;
  status: ReferralStatus;
  destination: string;
  createdAt: string;
  notes?: string;
  summary?: string;
}

export interface Appointment {
  id: string;
  patientName: string;
  type: string;
  village: string;
  time: string;
  priority: Priority;
}

export interface PriorityCase {
  id: string;
  patientName: string;
  village: string;
  reason: string;
  priority: Priority;
  age: number;
}

export interface ProtocolRef {
  title: string;
  section: string;
  page?: number;
  section_id?: string;
}

export interface AgentStep {
  tool: string;
  status: string;
  summary: string;
  latencyMs: number;
}

export interface AgentProposedAction {
  id: string;
  type: 'schedule_visit' | 'create_referral';
  title: string;
  description: string;
  requiresConfirmation: boolean;
  payload: Record<string, any>;
  executed?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: ProtocolRef[];
  citedSectionIds?: string[];
  timestamp: string;
  escalated?: boolean;
  refused?: boolean;
  destination?: string;
  smsDraft?: string;
  latencyMs?: number;
  mode?: string;
  replyLanguage?: LangCode;
  rawEnglishAnswer?: string;
  agentSteps?: AgentStep[];
  proposedActions?: AgentProposedAction[];
  householdContextSummary?: string;
  vitalFlags?: string[];
}

export interface DailyBriefingResponse {
  referenceDate: string;
  scopeVillage: string;
  narrative: string;
  counts: {
    totalDue: number;
    highPriority: number;
    mediumPriority: number;
    pendingReferrals: number;
  };
  topVillages: { village: string; highRiskCount: number }[];
  categoryBreakdown: Record<string, number>;
  topCases: {
    visitId?: string;
    householdId?: string;
    memberName?: string;
    village?: string;
    category?: string;
    reason?: string;
    priority?: string;
  }[];
  mode: string;
  llm?: { configured: boolean; provider: string; model: string };
  latencyMs: number;
}

export interface ProtocolLibraryItem {
  id: string;
  title: string;
  section: string;
  sectionTitle: string;
  groupTitle: string;
  category: string;
  page: number;
  content: string;
}

export interface PhcVillageStats {
  village: string;
  households: number;
  members: number;
  highRiskHouseholds: number;
  pregnant: number;
  newborns: number;
  underFive: number;
  hypertension: number;
  diabetes: number;
  dueVisits: number;
  highPriorityVisits: number;
  referrals: number;
}

export interface PhcAnalyticsResponse {
  referenceDate: string;
  totals: {
    households: number;
    members: number;
    highRiskHouseholds: number;
    dueVisits: number;
    highPriorityVisits: number;
    loggedVisits: number;
    referrals: number;
  };
  villages: PhcVillageStats[];
}

export interface EmergencyCategory {
  id: string;
  sectionCode?: string;
  title: string;
  description: string;
  action: string;
  signs: string[];
  destination: string;
  transport?: string;
  checkQuery?: string;
  icon: string;
}

export interface MockQA {
  keywords: string[];
  question: string;
  answer: string;
  citations: ProtocolRef[];
}
