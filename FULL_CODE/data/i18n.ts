export type LangCode = 'en' | 'te' | 'hi';

export const languageNames: Record<LangCode, string> = {
  en: 'English',
  te: 'తెలుగు',
  hi: 'हिन्दी',
};

export const strings: Record<string, Record<LangCode, string>> = {
  greeting: {
    en: 'Namaste',
    te: 'నమస్తే',
    hi: 'नमस्ते',
  },
  home: { en: 'Home', te: 'హోమ్', hi: 'होम' },
  assistant: { en: 'Assistant', te: 'సహాయకుడు', hi: 'सहायक' },
  households: { en: 'Households', te: 'కుటుంబాలు', hi: 'परिवार' },
  visits: { en: 'Visits', te: 'సందర్శనలు', hi: 'भ्रमण' },
  profile: { en: 'Profile', te: 'ప్రొఫైల్', hi: 'प्रोफ़ाइल' },
  emergencies: { en: 'Emergencies', te: 'అత్యవసరం', hi: 'आपातकाल' },
  referrals: { en: 'Referrals', te: 'రిఫరల్స్', hi: 'रेफरल' },
  syncNow: { en: 'Sync Now', te: 'ఇప్పుడే సింక్', hi: 'अब सिंक करें' },
  online: { en: 'Online', te: 'ఆన్‌లైన్', hi: 'ऑनलाइन' },
  offline: { en: 'Offline', te: 'ఆఫ్‌లైన్', hi: 'ऑफ़लाइन' },
  quickActions: {
    en: 'Quick Actions',
    te: 'త్వరిత చర్యలు',
    hi: 'त्वरित कार्य',
  },
  priorityCases: {
    en: 'Priority Cases (P1 High-Risk)',
    te: 'అత్యధిక ప్రాధాన్యత కేసులు (P1)',
    hi: 'उच्च जोखिम प्राथमिकता (P1)',
  },
  dueVisits: {
    en: 'Due & Upcoming Visits',
    te: 'రాబోయే సందర్శనలు',
    hi: 'आगामी और देय भ्रमण',
  },
  syncStatus: {
    en: 'Offline Sync Status',
    te: 'ఆఫ్‌లైన్ సింక్ స్థితి',
    hi: 'ऑफ़लाइन सिंक स्थिति',
  },
  householdsMapped: {
    en: 'Households mapped',
    te: 'నమోదైన కుటుంబాలు',
    hi: 'पंजीकृत परिवार',
  },
  visitsDoneToday: {
    en: 'Visits done today',
    te: 'నేడు పూర్తయిన సందర్శనలు',
    hi: 'आज पूरे हुए भ्रमण',
  },
  openReferrals: {
    en: 'Open referrals',
    te: 'పెండింగ్ రిఫరల్స్',
    hi: 'सक्रिय रेफरल',
  },
  highRiskCases: {
    en: 'High-risk cases',
    te: 'అధిక ప్రమాద కేసులు',
    hi: 'उच्च जोखिम मामले',
  },
  emergencyReferral: {
    en: 'Emergency Referral',
    te: 'అత్యవసర రిఫరల్',
    hi: 'आपातकालीन रेफरल',
  },
  connectivity: {
    en: 'Connectivity',
    te: 'కనెక్టివిటీ',
    hi: 'कनेक्टिविटी',
  },
  languageTitle: {
    en: 'Language',
    te: 'భాష',
    hi: 'भाषा',
  },
  voiceAssistant: {
    en: 'Voice Assistant',
    te: 'వాయిస్ సహాయకుడు',
    hi: 'वॉइस सहायक',
  },
  storageData: {
    en: 'Storage & Data',
    te: 'నిల్వ & డేటా',
    hi: 'स्टोरेज और डेटा',
  },
  switchWorker: {
    en: 'Switch ASHA Worker',
    te: 'ఆశా కార్యకర్తను మార్చండి',
    hi: 'आशा कार्यकर्ता बदलें',
  },
  openReferralsLink: {
    en: 'Open Referral Management',
    te: 'రిఫరల్ నిర్వహణ తెరవండి',
    hi: 'रेफरल प्रबंधन खोलें',
  },
  areaScopeTitle: {
    en: 'Operational Area Scope',
    te: 'కార్యాచరణ ప్రాంత పరిధి',
    hi: 'कार्य क्षेत्र सीमा',
  },
  dailyVisitPlanner: {
    en: 'Daily Visit Planner',
    te: 'రోజువారీ సందర్శన ప్రణాళిక',
    hi: 'दैनिक भ्रमण योजना',
  },
  referralManagement: {
    en: 'Referral Management',
    te: 'రిఫరల్ నిర్వహణ',
    hi: 'रेफरल प्रबंधन',
  },
  emergencyTitle: {
    en: 'Emergency Danger Signs (ESC-1–6)',
    te: 'అత్యవసర ప్రమాద సంకేతాలు (ESC-1–6)',
    hi: 'आपातकालीन खतरे के संकेत (ESC-1–6)',
  },
  protocolAssistantTitle: {
    en: 'Protocol Assistant',
    te: 'ప్రోటోకాల్ సహాయకుడు',
    hi: 'प्रोटोकॉल सहायक',
  },
};

export function t(key: string, lang: LangCode): string {
  const entry = strings[key];
  if (!entry) return key;
  return entry[lang] ?? entry.en ?? key;
}
