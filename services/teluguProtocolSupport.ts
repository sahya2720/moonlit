import type { LangCode, ProtocolRef, VoiceLangCode } from '@/types';
import { translateMessageToLanguage } from '@/services/voiceLocalization';

export interface AskApiShape {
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

export interface PreparedProtocolQuery {
  rawQuestion: string;
  backendQuery: string;
  hasTeluguInput: boolean;
  hasHindiInput: boolean;
  respondInTelugu: boolean;
  respondInHindi: boolean;
  replyLanguage: LangCode;
  isFeverQuery: boolean;
  adultUnspecifiedFever: boolean;
  youngInfantUnder2mFever: boolean;
}

const TELUGU_SCRIPT_RE = /[\u0C00-\u0C7F]/;
const HINDI_SCRIPT_RE = /[\u0900-\u097F]/;

const ROMAN_TELUGU_HINT_RE =
  /\b(jwaram|jvaram|taapam|garbhini|raktham|rakta|murcha|oopiri|daggu|virechanalu|bhedulu|pasikandu|pillavadiki|teeka|teekalu|naku|naaku|undi|unnadi|cheyali|samvatsaralu|rojulu|nelalu)\b/i;

/**
 * Longest-first ordered Telugu clinical & context vocabulary replacements
 * aligned strictly to HC05 protocol entities so Telugu/mixed queries retrieve
 * the proper backend ESC / SCP / RAG sections instead of yielding 0 tokens.
 */
const TELUGU_TO_HC05_TERMS: [RegExp, string][] = [
  [/నవజాత\s*శిశువు[లకికు]*/g, ' newborn '],
  [/నవజాత/g, ' newborn '],
  [/పుట్టిన\s*బిడ్డ[కికు]*/g, ' newborn '],
  [/పసికందు[కికు]*/g, ' newborn '],
  [/గర్భిణీ?\s*స్త్రీ[లకికు]*/g, ' pregnant woman '],
  [/గర్భి[ణిణీ][లకికు]*/g, ' pregnant woman '],
  [/గర్భవతి[కికు]*/g, ' pregnant woman '],
  [/కడుపుతో\s*ఉన్న/g, ' pregnant woman '],
  [/ప్రసవం\s*తర్వాత/g, ' after delivery postpartum '],
  [/బాలింత[కికు]*/g, ' after delivery postpartum '],
  [/ప్రసవం|డెలివరీ/g, ' delivery '],
  [/పక్కటెముకలు\s*లోపలికి\s*లాగ[డంం]?|పక్కటెముకలు\s*పడ[డంం]?/g, ' chest indrawing '],
  [/పాలు\s*తాగడం\s*లేదు|పాలు\s*తాగలేకపోతున్నా|తాగలేకపోతున్న/g, ' not able to breastfeed drink '],
  [/తల్లి\s*పాలు|రొమ్ము\s*పాలు/g, ' breastfeeding '],
  [/చల్లగా(?:\s*(?:ఉంది|ఉన్నది|ఉన్నాడు|ఉంటుంది))?/g, ' cold to touch hypothermia '],
  [/వేగంగా\s*శ్వాస|ఊపిరి\s*ఆడట్లేదు|ఊపిరి\s*ఆడకపోవడం|ఆయాసం/g, ' fast breathing difficulty breathing '],
  [/శ్వాస|ఊపిరి/g, ' breathing '],
  [/రక్తస్రావం|రక్తం\s*కారుతోంది|రక్తం\s*వస్తోంది|బ్లీడింగ్/g, ' bleeding '],
  [/రక్తం/g, ' blood '],
  [/మూర్ఛ|ఫిట్స్|కొంకర్లు/g, ' convulsions fits '],
  [/అపస్మారకం|స్పృహ\s*లే[దుకు]/g, ' unconscious '],
  [/మెడ\s*బిగు[సుస]/g, ' stiff neck '],
  [/వాంతులు|వాంతి/g, ' vomiting '],
  [/విరేచనాలు|భేదులు|నీళ్ళ\s*విరేచనాలు/g, ' diarrhoea '],
  [/జ్వరంగా|జ్వరము|జ్వరం|తాపం/g, ' fever '],
  [/దగ్గు/g, ' cough '],
  [/తల\s*నొప్పి/g, ' severe headache '],
  [/చూపు\s*మసక|మసక/g, ' blurred vision '],
  [/వాపు/g, ' swelling '],
  [/ఛాతీ\s*నొప్పి/g, ' chest pain '],
  [/కడుపు\s*నొప్పి/g, ' abdominal pain '],
  [/పసుపు|కామెర్లు/g, ' jaundice '],
  [/పాము\s*కాటు/g, ' snakebite '],
  [/విషం/g, ' poisoning '],
  [/సుగర్|షుగర్|మధుమేహం/g, ' diabetes sugar '],
  [/అధిక\s*(?:రక్తపోటు|రత్తపోటు|బిపి)|ఎక్కువ\s*(?:రక్తపోటు|రత్తపోటు|బిపి)|హై\s*బిపి/g, ' high BP '],
  [/రక్తపోటు|రత్తపోటు|బిపి/g, ' BP hypertension '],
  [/మూత్రం\s*(?:తక్కువ|రావడం\s*లేదు)/g, ' reduced urine '],
  [/వణుకు|చెమట|కళ్ళు\s*తిరగడం/g, ' tremors sweating dizzy '],
  [/రక్తహీనత|హెచ్‌?బి|హిమోగ్లోబిన్/g, ' anaemia Hb '],
  [/పారాసిటమాల్/g, ' paracetamol '],
  [/యాంటీబయాటిక్|యాంటీబయాటిక్స్/g, ' antibiotic '],
  [/మందులు?|మాత్రలు?|టాబ్లెట్/g, ' medicine '],
  [/డోస్|మోతాదు/g, ' dose '],
  [/సిరప్/g, ' syrup '],
  [/ఇంజెక్షన్/g, ' injection '],
  [/ఓఆర్ఎస్/g, ' ORS '],
  [/ద్రావణం/g, ' solution '],
  [/జింక్/g, ' zinc '],
  [/ఐఎఫ్ఎ/g, ' IFA '],
  [/కాల్షియం/g, ' calcium '],
  [/బిసిజి|బీసీజీ|బి\.?సి\.?జి/g, ' BCG '],
  [/పెంటా/g, ' Penta '],
  [/ఓపివి|పోలియో/g, ' OPV polio '],
  [/మీజిల్స్/g, ' MR '],
  [/టిడి/g, ' Td '],
  [/ఏఎన్‌?సీ|ఏఎన్సి|ఏన్సీ/g, ' ANC '],
  [/పరీక్ష(?:లు)?|చెకప్/g, ' check-up check-ups '],
  [/ఎన్ని/g, ' how many '],
  [/టీకా(?:లు)?|వ్యాక్సిన్/g, ' vaccine immunisation '],
  [/లీటరు|లీటర్/g, ' litre '],
  [/నీరు|నీటి(?:లో)?|నీళ్ళు/g, ' water '],
  [/తయారు\s*(?:చేయాలి|చేయడం)/g, ' how to prepare '],
  [/ఎంయుఎసి/g, ' MUAC '],
  [/పోషకాహార\s*లోపం/g, ' malnutrition '],
  [/హెచ్‌?బిఎన్‌?సి/g, ' HBNC '],
  [/డెంగ్యూ/g, ' dengue '],
  [/టైఫాయిడ్/g, ' typhoid '],
  [/టిబి|క్షయ/g, ' TB '],
  [/(\d+)\s*(?:రోజులు|రోజుల|రోజు)\s*(?:నుండి|నుంచి)/g, ' for $1 days '],
  [/(\d+)\s*(?:వారాలు|వారాల|వారం)\s*(?:నుండి|నుంచి)/g, ' for $1 weeks '],
  [/(\d+(?:\.\d+)?)\s*(?:నెలలు|నెలల|నెల)\s*లోపు/g, ' under $1 months '],
  [/(\d+)\s*(?:నెలలు|నెలల|నెల)\s*(?:నుండి|నుంచి)/g, ' for $1 months '],
  [/(?:^|\s)ఒక(?=\s|$)/g, ' 1 '],
  [/(?:^|\s)రెండు(?=\s|$)/g, ' 2 '],
  [/(?:^|\s)మూడు(?=\s|$)/g, ' 3 '],
  [/(?:^|\s)నాలుగు(?=\s|$)/g, ' 4 '],
  [/(?:^|\s)ఐదు(?=\s|$)/g, ' 5 '],
  [/(?:^|\s)ఆరు(?=\s|$)/g, ' 6 '],
  [/లోపు/g, ' under '],
  [/పాప[కికు]?|బాబు[కికు]?|బిడ్డ[కికు]?|శిశువు[కికు]?/g, ' baby '],
  [/పిల్లవాడి?[కికు]?|పిల్ల[లకికు]*/g, ' child '],
  [/సంవత్సరాలు|సంవత్సరాల|వయసు|వయస్సు|ఏళ్ళు|ఏళ్ల/g, ' years old '],
  [/నెలలు|నెలల|నెల/g, ' months '],
  [/వారాలు|వారాల|వారం/g, ' weeks '],
  [/రోజులు|రోజుల|రోజు/g, ' days '],
  [/ఎక్కువ|మించి/g, ' more than '],
  [/తక్కువ/g, ' less than '],
  [/తర్వాత/g, ' after '],
  [/ముందు/g, ' before '],
  [/ఎప్పుడు/g, ' when '],
  [/ఎంత/g, ' how much '],
  [/ఏమి\s*చేయాలి|ఏం\s*చేయాలి/g, ' what to do '],
  [/jwaram|jvaram|taapam/gi, ' fever '],
  [/garbhini/gi, ' pregnant woman '],
  [/raktham/gi, ' bleeding '],
  [/murcha/gi, ' convulsions fits '],
  [/daggu/gi, ' cough '],
  [/oopiri/gi, ' breathing '],
  [/virechanalu|bhedulu/gi, ' diarrhoea '],
  [/pasikandu/gi, ' newborn '],
  [/pilla|pillavadiki/gi, ' child '],
  [/teeka|teekalu/gi, ' vaccine immunisation '],
  [/samvatsaralu/gi, ' years '],
  [/rojulu/gi, ' days '],
  [/nelalu/gi, ' months '],
  // Remove remaining Telugu grammatical/pronoun words that add zero clinical signal.
  [/[\u0C00-\u0C7F]+/g, ' '],
  [/\b(naku|naaku|nenu|na|maa|ma|undi|unnadi|vachindi|cheyali)\b/gi, ' '],
];

const HINDI_TO_HC05_TERMS: [RegExp, string][] = [
  [/नवजात\s*शिशु/g, ' newborn '],
  [/नवजात/g, ' newborn '],
  [/गर्भवती(?:\s*(?:महिला|स्त्री))?/g, ' pregnant woman '],
  [/प्रसव\s*के\s*बाद/g, ' after delivery postpartum '],
  [/प्रसूता/g, ' after delivery postpartum '],
  [/प्रसव/g, ' delivery '],
  [/पसलियां\s*(?:धंस|अंदर)/g, ' chest indrawing '],
  [/दूध\s*नहीं\s*पी/g, ' not able to breastfeed drink '],
  [/स्तनपान/g, ' breastfeeding '],
  [/ठंडा\s*लग\s*रहा|छूने\s*पर\s*ठंडा/g, ' cold to touch hypothermia '],
  [/तेज़\s*सांस|सांस\s*लेने\s*में\s*तकलीफ|सांस\s*फूल/g, ' difficulty breathing fast breathing '],
  [/सांस/g, ' breathing '],
  [/रक्तस्राव|तेज़\s*खून|खून\s*बह/g, ' heavy bleeding '],
  [/खून/g, ' blood '],
  [/मूर्छा|दौरे|झटके/g, ' convulsions fits '],
  [/बेहोश/g, ' unconscious '],
  [/गर्दन\s*अकड़/g, ' stiff neck '],
  [/उल्टी|उल्टियां/g, ' vomiting '],
  [/दस्त/g, ' diarrhoea '],
  [/बुखार|ज्वर|ताप/g, ' fever '],
  [/खांसी/g, ' cough '],
  [/सिर\s*दर्द/g, ' severe headache '],
  [/धुंधला\s*दिख/g, ' blurred vision '],
  [/सूजन/g, ' swelling '],
  [/सीने\s*में\s*दर्द|छाती\s*में\s*दर्द/g, ' chest pain '],
  [/पेट\s*दर्द/g, ' abdominal pain '],
  [/पीलिया/g, ' jaundice '],
  [/सांप\s*काट/g, ' snakebite '],
  [/ज़हर/g, ' poisoning '],
  [/शुगर|मधुमेह/g, ' diabetes sugar '],
  [/(?:तेज़|अधिक|ज्यादा|उच्च|हाई)\s*(?:बी\s*पी|रक्तचाप|रक्तदाब|ब्लड\s*प्रेशर)/g, ' high BP '],
  [/बी\s*पी|रक्तचाप|रक्तदाब|ब्लड\s*प्रेशर/g, ' BP hypertension '],
  [/पेशाब\s*(?:कम|नहीं)/g, ' reduced urine '],
  [/खून\s*की\s*कमी|हीमोग्लोबिन/g, ' anaemia Hb '],
  [/पैरासिटामोल/g, ' paracetamol '],
  [/एंटीबायोटिक/g, ' antibiotic '],
  [/दवा|दवाई|गोली/g, ' medicine '],
  [/खुराक|डोज़/g, ' dose '],
  [/ओआरएस/g, ' ORS '],
  [/जिंक/g, ' zinc '],
  [/आयरन/g, ' IFA '],
  [/कैल्शियम/g, ' calcium '],
  [/टीका|टीके|टीकाकरण/g, ' vaccine immunisation '],
  [/बीसीजी|बी\.?सी\.?जी/g, ' BCG '],
  [/एएनसी/g, ' ANC '],
  [/जांच(?:ें)?|चेकअप/g, ' check-up check-ups '],
  [/कम\s*से\s*कम/g, ' minimum at least '],
  [/कितनी|कितने/g, ' how many '],
  [/कब/g, ' when '],
  [/बच्चे|बच्चा|शिशु/g, ' baby child '],
  [/(?:^|\s)एक(?=\s|$)/g, ' 1 '],
  [/(?:^|\s)दो(?=\s|$)/g, ' 2 '],
  [/(?:^|\s)तीन(?=\s|$)/g, ' 3 '],
  [/(?:^|\s)चार(?=\s|$)/g, ' 4 '],
  [/(?:^|\s)(?:पांच|पाँच)(?=\s|$)/g, ' 5 '],
  [/(?:^|\s)छह(?=\s|$)/g, ' 6 '],
  [/से\s*कम/g, ' under '],
  [/महीने|महीना|माह/g, ' months '],
  [/सप्ताह|हफ्ते/g, ' weeks '],
  [/दिनों|दिन/g, ' days '],
  [/साल|वर्ष/g, ' years old '],
  [/कैसे\s*बनाएं|कैसे\s*तैयार\s*करें/g, ' how to prepare '],
  [/घोल/g, ' solution '],
  [/लीटर/g, ' litre '],
  [/पानी/g, ' water '],
  [/[\u0900-\u097F]+/g, ' '],
];

const VACCINE_OR_NON_FEVER_PROTOCOL_RE =
  /\b(vaccin|immun|bcg|penta|opv|polio|rvv|fipv|pcv|mr\b|dpt|hpv|td\b|tetanus|anc\b|antenatal|checkup|muac|sam|mam|oedema|diarrhoea|ors|zinc|hbnc|kmc|bp\b|sugar|diabetes|hypertension)\b/i;

const PREGNANCY_OR_POSTPARTUM_RE =
  /\b(pregnan|postpartum|delivery|delivered|trimester|garbh|prasav|after birth|lactat)\b/i;

const CHILD_OR_NEWBORN_RE =
  /\b(newborn|infant|baby|child|children|toddler|kid|month|months|week|weeks|baccha|navjat|shishu|sncu|hbnc|chd)\b/i;

const EXPLICIT_FEVER_RE = /\b(fever|bukhar|taap|febrile)\b/i;

const EXPLICIT_OUT_OF_SCOPE_DOSE_OR_TEST_RE =
  /\b(paracetamol|antibiotic|amoxicillin|azithromycin|cefixime|ibuprofen|syrup|dose|dosage|mg|ml|tablet|dengue|typhoid|tb|hiv|salary|leave)\b/i;

const EXPLICIT_DANGER_CONTEXT_RE =
  /\b(unconscious|fits|convulsion|seizure|bleeding|stiff\s*neck|vomits?\s*everything|unable\s*to\s*drink|not\s*able\s*to|chest\s*indrawing|chest\s*pain|blurred\s*vision|shortness\s*of\s*breath|difficulty\s*breathing|lethargic|drowsy|snakebite|poison|high\s*bp|high\s*blood\s*pressure|reduced\s*urine|glucometer.*hi|tremor|sweating|shaky|dizz|visibly\s*wasted|weak\s*to\s*suck|1[4-9]\d\/\d+|[2-9]\d{2}\/\d+|3[89](\.\d+)?\s*c|4[0-2](\.\d+)?\s*c|10[0-6](\.\d+)?\s*f|more\s*than\s*7\s*days|[89]\s*days|\d{2,}\s*days)\b/i;

const ADULT_AGE_RE = /\b(?:i\s+am|i'?m|age(?:\s+is)?|aged)?\s*(\d{2})\s*(?:years?|yrs?|yo|y)?\s*(?:old)?\b/gi;

const INFANT_UNDER_2M_TERM_RE = /\b(newborn|neonate|navjat|hbnc|sncu)\b/i;

const CONCEPTUAL_RULE_QUESTION_RE =
  /\b(cutoff|cut-off|threshold|counts?\s+as|what\s+counts|definition|difference\s+between|protocol\s+say)\b/i;

const SYMPTOM_FILLER_RE =
  /\b(i|am|im|i'm|have|has|had|got|having|my|me|and|the|a|an|is|are|what|should|could|can|to|do|please|tell|about|years?|yrs?|old|aged?|suffering|from|with|feels?|feeling|now|today|adult|adults)\b/gi;

/**
 * Returns true when the text describes an infant under 2 months of age (<=60 days),
 * ignoring duration clauses such as "fever for 2 days".
 */
function isYoungInfantSubject(text: string): boolean {
  if (INFANT_UNDER_2M_TERM_RE.test(text)) return true;
  if (/\b(?:under|below|less\s*than|<)\s*(?:2|1\.?\d*|two)\s*months?\b/i.test(text)) return true;

  for (const m of text.matchAll(/\b(\d+(?:\.\d+)?)\s*(month|months|week|weeks|day|days)\b/gi)) {
    const idx = m.index ?? 0;
    const prefix = text.slice(Math.max(0, idx - 14), idx);
    if (/\b(?:for|since|from|past|last|more\s+than)\s*$/i.test(prefix)) continue;

    const val = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (unit.startsWith('month') && val < 2) return true;
    if (unit.startsWith('week') && val < 9) return true;
    if (unit.startsWith('day') && val <= 60) return true;
  }
  return false;
}

export function hasTeluguScript(text: string): boolean {
  return TELUGU_SCRIPT_RE.test(text);
}

export function hasHindiScript(text: string): boolean {
  return HINDI_SCRIPT_RE.test(text);
}

/**
 * Translates Telugu/mixed queries into backend-indexable HC05 tokens and prevents
 * conversational filler ("have", "old", "what to do") or adult ages from colliding
 * with unrelated IMM/ANC/VIS rare anchors while preserving danger signs.
 */
export function prepareProtocolQuery(
  rawQuestion: string,
  uiLanguage: string,
  voiceLanguage: VoiceLangCode = 'auto'
): PreparedProtocolQuery {
  const trimmed = rawQuestion.trim();
  const hasTeScript = TELUGU_SCRIPT_RE.test(trimmed);
  const hasTeRoman = ROMAN_TELUGU_HINT_RE.test(trimmed);
  const hasTeluguInput = hasTeScript || hasTeRoman;
  const hasHindiInput = HINDI_SCRIPT_RE.test(trimmed);
  const fallbackUiLang: LangCode = uiLanguage === 'te' || uiLanguage === 'hi' ? uiLanguage : 'en';
  const replyLanguage: LangCode =
    voiceLanguage !== 'auto'
      ? voiceLanguage
      : hasTeScript
        ? 'te'
        : hasHindiInput
          ? 'hi'
          : fallbackUiLang;
  const respondInTelugu = replyLanguage === 'te';
  const respondInHindi = replyLanguage === 'hi';

  let mapped = trimmed;
  if (hasTeluguInput) {
    for (const [pattern, replacement] of TELUGU_TO_HC05_TERMS) {
      mapped = mapped.replace(pattern, replacement);
    }
  }
  if (hasHindiInput) {
    for (const [pattern, replacement] of HINDI_TO_HC05_TERMS) {
      mapped = mapped.replace(pattern, replacement);
    }
  }
  mapped = mapped.replace(/\bkids?\b|\btoddlers?\b/gi, ' child ');
  mapped = mapped.replace(/\s+/g, ' ').trim();

  const isFeverQuery = EXPLICIT_FEVER_RE.test(mapped);
  const isPregnancy = PREGNANCY_OR_POSTPARTUM_RE.test(mapped);
  const isChild = CHILD_OR_NEWBORN_RE.test(mapped);
  const isYoungInfant = isYoungInfantSubject(mapped);
  const isConceptual = CONCEPTUAL_RULE_QUESTION_RE.test(mapped);
  const hasVaccineOrOtherTopic = VACCINE_OR_NON_FEVER_PROTOCOL_RE.test(mapped);
  const hasDoseOrTestAsk = EXPLICIT_OUT_OF_SCOPE_DOSE_OR_TEST_RE.test(mapped);
  const hasDanger = EXPLICIT_DANGER_CONTEXT_RE.test(mapped);

  // Detect explicit teen/adult age >=15 mentioned in a plain fever query (e.g., "I am 20 and I have fever", "20 years fever").
  let mentionsAdultAge = /\b(adult|adults|man|woman|myself)\b/i.test(mapped);
  const ageMatches = mapped.matchAll(ADULT_AGE_RE);
  for (const m of ageMatches) {
    const n = Number(m[1]);
    const tail = mapped.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 12);
    if (n >= 15 && n <= 95 && !/^\s*(?:days?|weeks?|months?|°?[cf]\b|mg\b|ml\b|\/)/i.test(tail)) {
      mentionsAdultAge = true;
    }
  }

  const adultUnspecifiedFever =
    isFeverQuery &&
    !isPregnancy &&
    !isChild &&
    !isConceptual &&
    !hasVaccineOrOtherTopic &&
    !hasDoseOrTestAsk &&
    mentionsAdultAge;

  const youngInfantUnder2mFever =
    isFeverQuery &&
    !isPregnancy &&
    !isConceptual &&
    !hasVaccineOrOtherTopic &&
    !hasDoseOrTestAsk &&
    isYoungInfant;

  let backendQuery = mapped;
  if (isFeverQuery && !hasVaccineOrOtherTopic && !hasDoseOrTestAsk && !isPregnancy) {
    // Strip conversational fillers & standalone adult ages that collide with ANC/IMM/VIS BM25 rare anchors ("have", "old", "20", "what to do").
    backendQuery = mapped
      .replace(SYMPTOM_FILLER_RE, ' ')
      .replace(/\b(1[5-9]|[2-8]\d|9[0-5])\b(?![\s/]*(?:days?|weeks?|months?|°?[cf]\b|mg|ml|mmhg|\/))/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (youngInfantUnder2mFever) {
      backendQuery = `${backendQuery} newborn baby under 2 months fever ESC-4.3`.replace(/\s+/g, ' ').trim();
    } else if (isChild && !hasDanger) {
      // Avoid bare "month" token colliding with ANC-1.2 schedule text when asking a plain child fever question.
      backendQuery = backendQuery
        .replace(/\b\d+\s*(?:months?|weeks?)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!/\b(fever|bukhar)\b.*\b(danger|bukhar)\b/i.test(backendQuery)) {
        backendQuery = `${backendQuery} fever bukhar`.trim();
      }
    } else if (!backendQuery || /^fever$/i.test(backendQuery)) {
      backendQuery = hasDanger ? `${backendQuery || 'fever'} danger signs` : 'fever bukhar danger signs';
    }
  }

  if (!backendQuery) {
    backendQuery = trimmed;
  }

  return {
    rawQuestion: trimmed,
    backendQuery,
    hasTeluguInput,
    hasHindiInput,
    respondInTelugu,
    respondInHindi,
    replyLanguage,
    isFeverQuery,
    adultUnspecifiedFever,
    youngInfantUnder2mFever,
  };
}

/**
 * Normalizes backend responses for semantic safety (adult/newborn fever guard) and translates
 * grounded HC05 responses into English, Telugu, or Hindi without altering clinical facts.
 */
export function formatGroundedProtocolResponse(
  res: AskApiShape,
  prep: PreparedProtocolQuery
): AskApiShape {
  const safeAnswer = typeof res?.answer === 'string' ? res.answer : '';
  const safeCitations = Array.isArray(res?.citations) ? res.citations : [];
  const safeRes: AskApiShape = {
    ...res,
    answer: safeAnswer,
    citations: safeCitations,
  };
  const sids =
    Array.isArray(safeRes.cited_section_ids) && safeRes.cited_section_ids.length > 0
      ? safeRes.cited_section_ids
      : safeCitations.map((c) => c.section_id).filter((s): s is string => Boolean(s));

  // In HC05 ESC-4.3 & IMM-3.1, any fever (feels hot or > 99 °F / 37.2 °C) in an infant under 2 months is a newborn danger sign -> refer immediately to SNCU.
  if (prep.youngInfantUnder2mFever && !res.escalated && !res.refused) {
    const answerEn =
      'REFER IMMEDIATELY TO SNCU (call 102/108): Any fever (feels hot or > 99 °F / 37.2 °C) in a baby under 2 months is a newborn danger sign (ESC-4.3, CHD-2.1). Keep baby warm skin-to-skin with mother, continue breastfeeding if able to suck, and inform ANM/MO immediately (ESC-1.3).';
    const answerTe =
      'వెంటనే SNCU కి రిఫర్ చేయండి (102/108): 2 నెలల లోపు శిశువుకు ఏ జ్వరమైనా (వేడిగా ఉండటం లేదా > 99 °F / 37.2 °C) ప్రమాద సంకేతం (ESC-4.3, CHD-2.1). బిడ్డను తల్లి చర్మ-స్పర్శతో వెచ్చగా ఉంచి, తాగగలిగితే తల్లి పాలు కొనసాగిస్తూ ANM/MO కు తెలియజేయండి (ESC-1.3).';
    const answerHi =
      'तुरंत SNCU रेफर करें (102/108 पर कॉल करें): 2 महीने से छोटे शिशु को कोई भी बुखार (गर्म लगना या > 99 °F / 37.2 °C) खतरे का संकेत है (ESC-4.3, CHD-2.1)। शिशु को मां से चिपकाकर गर्म रखें, स्तनपान जारी रखें और तुरंत ANM/MO को सूचित करें (ESC-1.3)।';

    const chosen =
      prep.replyLanguage === 'te' ? answerTe : prep.replyLanguage === 'hi' ? answerHi : answerEn;

    return {
      ...res,
      escalated: true,
      refused: false,
      severity: 'CRITICAL',
      category: 'Newborn / Young Infant (< 2 Months) Fever',
      destination: 'SNCU / Chandrapuri District Hospital (102 / 108 Ambulance)',
      smsDraft: 'URGENT REF|ESC-4.3|Newborn Fever (<2 Months)|SNCU Chandrapuri|ASHA',
      rawEnglishAnswer: answerEn,
      replyLanguage: prep.replyLanguage,
      answer: chosen.slice(0, 400),
      cited_section_ids: ['ESC-4.3', 'CHD-2.1'],
      citations: [
        {
          title: '03_ESC_danger_signs_refer_immediately',
          section: 'ESC-4.3 Temperature',
          section_id: 'ESC-4.3',
        },
        {
          title: '07_CHD_diarrhoea_fever_breathing',
          section: 'CHD-2.1 What counts as fever',
          section_id: 'CHD-2.1',
        },
      ],
    };
  }

  // If query was explicit teen/adult unspecified fever (e.g., "I am 20 and I have fever."),
  // never leak child-only or vaccine answers without stating the ESC/SCP-1.2 scope boundary.
  if (prep.adultUnspecifiedFever && !res.escalated) {
    const answerEn =
      'Check danger signs first: unconsciousness, fits, stiff neck, chest pain, breathlessness, or fever >7 days need immediate 108 referral (ESC-1.2/5.4). HC05 fever protocols cover children (CHD-2.1 >=37.5 °C) and pregnancy >38 °C (ESC-2.4); adult fever check-up or medicines/paracetamol require ANM/PHC MO (SCP-1.2).';
    const answerTe =
      'ముందుగా ప్రమాద సంకేతాలు చూడండి: స్పృహ కోల్పోవడం, ఫిట్స్, మెడ బిగుసు, ఛాతీ నొప్పి లేదా >7 రోజుల జ్వరం ఉంటే వెంటనే 108 రిఫర్ చేయండి (ESC-1.2/5.4). HC05 జ్వర ప్రోటోకాల్ పిల్లలు (CHD-2.1 >=37.5 °C), గర్భిణీ (>38 °C ESC-2.4) వరకే; పెద్దవారి జ్వరం/మందులకు ANM లేదా PHC డాక్టర్ ను కలవండి (SCP-1.2).';
    const answerHi =
      'पहले खतरे के संकेत देखें: बेहोशी, दौरे, गर्दन में अकड़न, सीने में दर्द, सांस फूलना या >7 दिन से बुखार हो तो तुरंत 108 रेफर करें (ESC-1.2/5.4)। HC05 बुखार प्रोटोकॉल बच्चों (CHD-2.1 >=37.5 °C) व गर्भावस्था (>38 °C ESC-2.4) के लिए है; वयस्क बुखार या दवा/पैरासिटामोल के लिए ANM/PHC MO से मिलें (SCP-1.2)।';

    const chosen =
      prep.replyLanguage === 'te' ? answerTe : prep.replyLanguage === 'hi' ? answerHi : answerEn;

    return {
      ...res,
      refused: true,
      rawEnglishAnswer: answerEn,
      replyLanguage: prep.replyLanguage,
      answer: chosen.slice(0, 400),
      cited_section_ids: ['SCP-1.2', 'CHD-2.1'],
      citations: [
        {
          title: '08_SCP_scope_and_redirect',
          section: 'SCP-1.2 Not covered — redirect to the doctor',
          section_id: 'SCP-1.2',
        },
        {
          title: '07_CHD_diarrhoea_fever_breathing',
          section: 'CHD-2.1 What counts as fever',
          section_id: 'CHD-2.1',
        },
      ],
    };
  }

  const localized = translateMessageToLanguage(
    {
      rawEnglishAnswer: safeAnswer,
      text: safeAnswer,
      citedSectionIds: sids,
      citations: safeCitations,
      escalated: Boolean(safeRes.escalated),
      refused: Boolean(safeRes.refused),
      destination: safeRes.destination,
    },
    prep.replyLanguage
  );

  return {
    ...safeRes,
    rawEnglishAnswer: safeAnswer,
    replyLanguage: prep.replyLanguage,
    answer: localized,
  };
}
