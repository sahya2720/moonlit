import type { ProtocolRef } from '@/types';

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
}

export interface PreparedProtocolQuery {
  rawQuestion: string;
  backendQuery: string;
  hasTeluguInput: boolean;
  respondInTelugu: boolean;
  isFeverQuery: boolean;
  adultUnspecifiedFever: boolean;
}

const TELUGU_SCRIPT_RE = /[\u0C00-\u0C7F]/;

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
  [/తలనొప్పి/g, ' severe headache '],
  [/చూపు\s*మసక|మసక/g, ' blurred vision '],
  [/వాపు/g, ' swelling '],
  [/ఛాతీ\s*నొప్పి/g, ' chest pain '],
  [/కడుపు\s*నొప్పి/g, ' abdominal pain '],
  [/పసుపు|కామెర్లు/g, ' jaundice '],
  [/పాము\s*కాటు/g, ' snakebite '],
  [/విషం/g, ' poisoning '],
  [/సుగర్|షుగర్|మధుమేహం/g, ' diabetes sugar '],
  [/రక్తపోటు|బిపి/g, ' BP hypertension '],
  [/రక్తహీనత|హెచ్‌?బి|హిమోగ్లోబిన్/g, ' anaemia Hb '],
  [/పారాసిటమాల్/g, ' paracetamol '],
  [/యాంటీబయాటిక్|యాంటీబయాటిక్స్/g, ' antibiotic '],
  [/మందులు?|మాత్రలు?|టాబ్లెట్/g, ' medicine '],
  [/డోస్|మోతాదు/g, ' dose '],
  [/సిరప్/g, ' syrup '],
  [/ఇంజెక్షన్/g, ' injection '],
  [/ఓఆర్ఎస్/g, ' ORS '],
  [/జింక్/g, ' zinc '],
  [/ఐఎఫ్ఎ/g, ' IFA '],
  [/కాల్షియం/g, ' calcium '],
  [/బిసిజి/g, ' BCG '],
  [/పెంటా/g, ' Penta '],
  [/ఓపివి|పోలియో/g, ' OPV polio '],
  [/మీజిల్స్/g, ' MR '],
  [/టిడి/g, ' Td '],
  [/టీకాలు?|వ్యాక్సిన్/g, ' vaccine immunisation '],
  [/ఎంయుఎసి/g, ' MUAC '],
  [/పోషకాహార\s*లోపం/g, ' malnutrition '],
  [/హెచ్‌?బిఎన్‌?సి/g, ' HBNC '],
  [/డెంగ్యూ/g, ' dengue '],
  [/టైఫాయిడ్/g, ' typhoid '],
  [/టిబి|క్షయ/g, ' TB '],
  [/పాప[కికు]?|బాబు[కికు]?|పిల్లవాడి?[కికు]?|పిల్ల[లకికు]*|బిడ్డ[కికు]?|శిశువు[కికు]?/g, ' child '],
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
  /\b(unconscious|fits|convulsion|seizure|bleeding|stiff\s*neck|vomits?\s*everything|unable\s*to\s*drink|not\s*able\s*to|chest\s*indrawing|chest\s*pain|blurred\s*vision|shortness\s*of\s*breath|difficulty\s*breathing|lethargic|drowsy|snakebite|poison|1[4-9]\d\/\d+|[2-9]\d{2}\/\d+|3[89](\.\d+)?\s*c|4[0-2](\.\d+)?\s*c|10[0-6](\.\d+)?\s*f|more\s*than\s*7\s*days|[89]\s*days|\d{2,}\s*days)\b/i;

const ADULT_AGE_RE = /\b(?:i\s+am|i'?m|age(?:\s+is)?|aged)?\s*(\d{2})\s*(?:years?|yrs?|yo|y)?\s*(?:old)?\b/gi;

export function hasTeluguScript(text: string): boolean {
  return TELUGU_SCRIPT_RE.test(text);
}

/**
 * Translates Telugu/mixed queries into backend-indexable HC05 tokens and prevents
 * conversational filler or adult ages (e.g. "I am 20 and I have fever") from
 * false-matching IMM/VIS rules while keeping danger signs and valid age/vaccine
 * queries intact.
 */
export function prepareProtocolQuery(rawQuestion: string, uiLanguage: string): PreparedProtocolQuery {
  const trimmed = rawQuestion.trim();
  const hasTeScript = TELUGU_SCRIPT_RE.test(trimmed);
  const hasTeRoman = ROMAN_TELUGU_HINT_RE.test(trimmed);
  const hasTeluguInput = hasTeScript || hasTeRoman;
  const respondInTelugu = hasTeScript || uiLanguage === 'te';

  let mapped = trimmed;
  if (hasTeluguInput) {
    for (const [pattern, replacement] of TELUGU_TO_HC05_TERMS) {
      mapped = mapped.replace(pattern, replacement);
    }
  }
  mapped = mapped.replace(/\s+/g, ' ').trim();

  const isFeverQuery = EXPLICIT_FEVER_RE.test(mapped);
  const isPregnancy = PREGNANCY_OR_POSTPARTUM_RE.test(mapped);
  const isChild = CHILD_OR_NEWBORN_RE.test(mapped);
  const hasVaccineOrOtherTopic = VACCINE_OR_NON_FEVER_PROTOCOL_RE.test(mapped);
  const hasDoseOrTestAsk = EXPLICIT_OUT_OF_SCOPE_DOSE_OR_TEST_RE.test(mapped);
  const hasDanger = EXPLICIT_DANGER_CONTEXT_RE.test(mapped);

  // Detect explicit teen/adult age >=15 mentioned in a plain fever query (e.g., "I am 20 and I have fever", "20 years fever").
  let mentionsAdultAge = /\b(adult|adults|man|woman|myself)\b/i.test(mapped);
  const ageMatches = mapped.matchAll(ADULT_AGE_RE);
  for (const m of ageMatches) {
    const n = Number(m[1]);
    // Avoid misreading body temperature (e.g., 38 C / 99 F) or day count ("15 days").
    const tail = mapped.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 12);
    if (n >= 15 && n <= 95 && !/^\s*(?:days?|weeks?|months?|°?[cf]\b|mg\b|ml\b|\/)/i.test(tail)) {
      mentionsAdultAge = true;
    }
  }

  const adultUnspecifiedFever =
    isFeverQuery && !isPregnancy && !isChild && !hasVaccineOrOtherTopic && !hasDoseOrTestAsk && mentionsAdultAge;

  let backendQuery = mapped;
  if (isFeverQuery && !hasVaccineOrOtherTopic && !hasDoseOrTestAsk && !isPregnancy && !isChild) {
    // Strip conversational fillers & standalone adult ages that collide with IMM/VIS BM25 rare anchors ("have", "20", "years", "old", "adult").
    backendQuery = mapped
      .replace(/\b(i|am|im|i'm|have|has|had|got|having|my|me|and|the|a|an|is|are|years?|yrs?|old|aged?|suffering|from|with|feels?|feeling|now|today|adult|adults)\b/gi, ' ')
      .replace(/\b(1[5-9]|[2-8]\d|9[0-5])\b(?![\s/]*(?:days?|weeks?|months?|°?[cf]\b|mg|ml|mmhg|\/))/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!backendQuery || /^fever$/i.test(backendQuery)) {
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
    respondInTelugu,
    isFeverQuery,
    adultUnspecifiedFever,
  };
}

const TELUGU_SECTION_TRANSLATIONS: Record<string, string> = {
  'CHD-2.1':
    'పిల్లలలో జ్వరం: బిడ్డ వేడిగా ఉన్నా లేదా ఉష్ణోగ్రత >= 37.5 °C (99.5 °F) ఉంటే జ్వరంగా పరిగణిస్తారు. ముందుగా ప్రమాద సంకేతాలు (ESC-5.1, ESC-5.4) చూడండి; < 2 నెలల శిశువులో > 99 °F (37.2 °C) అయితే వెంటనే SNCU కి రిఫర్ చేయండి (ESC-4.3). మందులు/పారాసిటమాల్ డోస్ ANM/డాక్టర్ నిర్ణయిస్తారు (SCP-1.2).',
  'CHD-2.2':
    'జ్వరంలో అత్యవసర రిఫరల్: తాగలేకపోవడం, అన్నీ వాంతి చేయడం, ఫిట్స్, అపస్మారకం లేదా మెడ బిగుసుకుపోవడం ఉంటే వెంటనే 108/102 ద్వారా రిఫర్ చేయండి (ESC-5.4). ప్రతిరోజూ 7 రోజులకు మించి జ్వరం ఉన్నా వెంటనే పరీక్ష కోసం రిఫర్ చేయండి (CHD-2.2).',
  'CHD-2.3':
    'మలేరియా పరీక్ష & మందులు: మలేరియా ప్రాంతాల్లో జ్వరానికి RDT పరీక్ష చేస్తారు. జ్వరానికి పారాసిటమాల్ లేదా యాంటీబయాటిక్ మందుల ఎంపిక/డోస్ ANM లేదా మెడికల్ ఆఫీసర్ మాత్రమే నిర్ణయిస్తారు (SCP-1.2). ఇంట్లో ద్రవాలు, తల్లి పాలు కొనసాగించండి.',
  'CHD-1.1':
    'ORS తయారీ: 1 లీటరు శుభ్రమైన (కాచి చల్లార్చిన) నీటిలో 1 ప్యాకెట్ ORS కలపండి. 24 గంటల తర్వాత మిగిలిన ద్రావణాన్ని పారేసి కొత్తగా కలపాలి (CHD-1.1).',
  'CHD-1.2':
    'ORS మోతాదు: ప్రతి విరేచనం తర్వాత < 2 ఏళ్ళకు 50–100 ml, >= 2 ఏళ్ళకు 100–200 ml చిన్న గుటకలుగా ఇవ్వండి. వాంతి చేస్తే 10 నిమిషాలు ఆగి మెల్లగా ఇవ్వండి; ఇంటికి 2 ప్యాకెట్లు ఇవ్వండి (CHD-1.2).',
  'CHD-1.3':
    'జింక్ (20 mg): 2–6 నెలలకు రోజుకు 1/2 మాత్ర (10 mg) తల్లి పాలలో; 6 నెలలు–5 ఏళ్ళకు 1 పూర్తి మాత్ర (20 mg) నీటిలో కరిగించి 14 రోజులు ఇవ్వాలి. < 2 నెలలకు ఇవ్వకూడదు, ANM/MO చూపించాలి (CHD-1.3).',
  'ANC-1.2':
    'కనీసం 4 ANC చెకప్‌లు: ANC-1 12 వారాల్లోపు, ANC-2 14–26 వారాలు, ANC-3 28–34 వారాలు, ANC-4 36–40 వారాలు. BP, బరువు, Hb, మూత్ర పరీక్ష చేసి IFA, కాల్షియం, Td ఇవ్వాలి (ANC-1.2).',
  'ANC-3.1':
    'గర్భిణీ Hb రక్తహీనత స్థాయిలు: >= 11 g/dL సాధారణం; 10.0–10.9 స్వల్పం; 7.0–9.9 మధ్యస్థ రక్తహీనత; < 7.0 g/dL తీవ్ర రక్తహీనత — వెంటనే FRU/PHC కి రిఫర్ చేయాలి (ESC-2.5, ANC-3.1).',
  'IMM-2.1':
    'పిల్లల టీకాల పట్టిక: పుట్టినప్పుడు BCG (1 ఏడాది వరకు), OPV-0, HepB-0; 6/10/14 వారాలు OPV-1/2/3, Penta-1/2/3, RVV-1/2/3, fIPV-1/2 (6,14w), PCV-1/2; 9 నెలలు MR-1, PCV-B, fIPV-3; 16–24 నెలలు MR-2, DPT-B1, OPV-B (IMM-2.1).',
  'HBNC-1.1':
    'నవజాత శిశువు HBNC ఇంటి సందర్శనలు: ఆసుపత్రి ప్రసవంలో 3, 7, 14, 21, 28, 42వ రోజులు; ఇంటి ప్రసవంలో అదనంగా 1వ రోజు. వెచ్చని చర్మ-స్పర్శ (KMC), తల్లి పాలు, బొడ్డు తాడు శుభ్రంగా పొడిగా ఉంచడం చూడండి (HBNC-1.1).',
  'NUT-1.2':
    'MUAC కొలత (6–59 నెలలు): < 11.5 cm (ఎరుపు) లేదా రెండు పాదాల వాపు = SAM (NRC/PHC రిఫర్); 11.5–12.4 cm (పసుపు) = MAM; >= 12.5 cm (ఆకుపచ్చ) = సాధారణం (NUT-1.2).',
  'NCD-1.2':
    'అధిక BP అనుమానం / పరీక్ష: BP >= 140/90 mmHg ఉంటే PHC/MO నిర్ధారణ అవసరం; BP >= 180/110 ఉంటే అదే రోజు మెడికల్ ఆఫీసర్‌కు రిఫర్ చేయాలి (NCD-1.2, ESC-6.4).',
  'NCD-2.1':
    'HTN/షుగర్ నెలవారీ ఫాలో-అప్: కనీసం 30 రోజులకు ఒకసారి BP/షుగర్ తనిఖీ చేయాలి. BP >= 140/90 లేదా లక్షణాలు ఉంటే PHC/MO కి పంపండి; తీవ్ర లక్షణాలు ఉంటే 108 రిఫర్ (NCD-2.1).',
  'SCP-1.2':
    'ఇది నా ప్రోటోకాల్ పుస్తకం పరిధిలో లేదు. దయచేసి PHC మెడికల్ ఆఫీసర్ (లేదా మీ ANM) ను సంప్రదించండి. ఏదైనా ప్రమాద సంకేతం ఉంటే వెంటనే రిఫర్ చేయండి (SCP-1.2).',
};

function translateEscalationToTelugu(res: AskApiShape): string {
  const sids = res.cited_section_ids ?? [];
  const joined = sids.join(', ') || res.category || 'ESC';
  const dest = res.destination || 'సమీప PHC / CHC / జిల్లా ఆసుపత్రి';
  const ans = res.answer.toLowerCase();

  let detail =
    'ప్రమాద సంకేతం గుర్తించబడింది. ఆలస్యం చేయకుండా అదే రోజు 108/102 అంబులెన్స్ ద్వారా రిఫర్ చేసి ANM మరియు మెడికల్ ఆఫీసర్‌కు తెలియజేయండి.';
  if (ans.includes('bleed') || joined.includes('ESC-2.1') || joined.includes('ESC-3.1')) {
    detail =
      'గర్భంలో లేదా ప్రసవం తర్వాత అధిక రక్తస్రావం అత్యవసర పరిస్థితి. 102/108 అంబులెన్స్ పిలిచి కాళ్ళు కొంచెం ఎత్తి పడుకోబెట్టి వెంటనే ఆసుపత్రికి తీసుకెళ్ళండి.';
  } else if (joined.includes('ESC-2.4') || joined.includes('ESC-3.2') || (ans.includes('pregnan') && ans.includes('fever'))) {
    detail =
      'గర్భధారణలో లేదా ప్రసవం తర్వాత > 38 °C (100.4 °F) అధిక జ్వరం ప్రమాద సంకేతం. వెంటనే 102/108 ద్వారా FRU/PHC కి రిఫర్ చేయండి.';
  } else if (joined.includes('ESC-4') || ans.includes('newborn')) {
    detail =
      'నవజాత శిశువు (< 2 నెలలు) ప్రమాద సంకేతం (> 99 °F జ్వరం, పక్కటెముకలు లాగడం, పాలు తాగకపోవడం లేదా శ్వాస >= 60). శిశువును తల్లి వద్ద వెచ్చగా ఉంచి వెంటనే 102/108 ద్వారా SNCU కి రిఫర్ చేయండి.';
  } else if (joined.includes('ESC-5.4') || (ans.includes('7 days') && ans.includes('fever'))) {
    detail =
      '7 రోజులకు మించి జ్వరం, మెడ బిగుసు లేదా ఏదైనా సాధారణ ప్రమాద సంకేతం ఉంటే వెంటనే 108/PHC కి రిఫర్ చేయండి.';
  } else if (joined.includes('ESC-6.4') || ans.includes('180/110')) {
    detail =
      'BP >= 180/110 mmHg అత్యవసర హైపర్‌టెన్షన్. అదే రోజు మెడికల్ ఆఫీసర్ వద్దకు పంపండి; ఛాతీ నొప్పి, తలనొప్పి లేదా పక్షవాతం లక్షణాలు ఉంటే వెంటనే 108 కి కాల్ చేయండి.';
  } else if (joined.includes('ESC-2') || joined.includes('ESC-1') || joined.includes('ESC-5') || joined.includes('ESC-6')) {
    detail = `${detail} (${res.answer.slice(0, 180)})`;
  }

  return `తక్షణ రిఫరల్ అవసరం (${joined}) — ${dest}: ${detail}`.slice(0, 400);
}

/**
 * Normalizes backend responses for semantic safety (adult fever guard) and translates
 * grounded HC05 responses into Telugu when requested without altering clinical facts.
 */
export function formatGroundedProtocolResponse(
  res: AskApiShape,
  prep: PreparedProtocolQuery
): AskApiShape {
  const sids =
    res.cited_section_ids && res.cited_section_ids.length > 0
      ? res.cited_section_ids
      : res.citations.map((c) => c.section_id).filter((s): s is string => Boolean(s));

  // If query was explicit teen/adult unspecified fever (e.g., "I am 20 and I have fever."),
  // never leak child-only or vaccine answers without stating the ESC/SCP-1.2 scope boundary.
  if (prep.adultUnspecifiedFever && !res.escalated) {
    const answerEn =
      'Check danger signs first: unconsciousness, fits, stiff neck, chest pain, breathlessness, or fever >7 days need immediate 108 referral (ESC-1.2/5.4). HC05 fever protocols cover children (CHD-2.1 >=37.5 °C) and pregnancy >38 °C (ESC-2.4); adult fever check-up or medicines/paracetamol require ANM/PHC MO (SCP-1.2).';
    const answerTe =
      'ముందుగా ప్రమాద సంకేతాలు చూడండి: స్పృహ కోల్పోవడం, ఫిట్స్, మెడ బిగుసు, ఛాతీ నొప్పి లేదా >7 రోజుల జ్వరం ఉంటే వెంటనే 108 రిఫర్ చేయండి (ESC-1.2/5.4). HC05 జ్వర ప్రోటోకాల్ పిల్లలు (CHD-2.1 >=37.5 °C), గర్భిణీ (>38 °C ESC-2.4) వరకే; పెద్దవారి జ్వరం/మందులకు ANM లేదా PHC డాక్టర్ ను కలవండి (SCP-1.2).';

    return {
      ...res,
      refused: true,
      answer: (prep.respondInTelugu ? answerTe : answerEn).slice(0, 400),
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

  if (!prep.respondInTelugu) {
    return res;
  }

  if (res.escalated) {
    return {
      ...res,
      answer: translateEscalationToTelugu({ ...res, cited_section_ids: sids }),
    };
  }

  if (res.refused || sids.includes('SCP-1.2')) {
    return {
      ...res,
      answer: TELUGU_SECTION_TRANSLATIONS['SCP-1.2'],
    };
  }

  // Return clean, untruncated Telugu guidance grounded in the primary returned HC05 section.
  const primaryId = sids[0];
  if (primaryId && TELUGU_SECTION_TRANSLATIONS[primaryId]) {
    const secondId = sids[1];
    const primaryText = TELUGU_SECTION_TRANSLATIONS[primaryId];
    const secondText =
      secondId && secondId !== primaryId ? TELUGU_SECTION_TRANSLATIONS[secondId] : undefined;
    const combined =
      secondText && primaryText.length + secondText.length + 1 <= 400
        ? `${primaryText} ${secondText}`
        : primaryText.slice(0, 400);
    return {
      ...res,
      answer: combined,
    };
  }

  // Fallback for valid HC05 sections not in the quick table: preserve exact protocol output cleanly.
  const tag = sids.length ? `[${sids.join(', ')}] ` : '';
  return {
    ...res,
    answer: `HC05 ప్రోటోకాల్ సూచన ${tag}: ${res.answer}`.slice(0, 400),
  };
}
