import escRules from '@/data/esc_rules.json';
import type { AskApiResponse } from '@/services/api';

type PatternMap = Record<keyof typeof escRules.patterns, RegExp>;
type LabelMap = Record<string, string>;
type ActionMap = Record<string, string>;

const SUPPORTS_LOOKBEHIND = (() => {
  try {
    new RegExp('(?<![a-z])x');
    return true;
  } catch {
    return false;
  }
})();

const LB = SUPPORTS_LOOKBEHIND ? '(?<![a-z0-9\\u0900-\\u097f])' : '(?:^|[^a-z0-9\\u0900-\\u097f])';
const RB = '(?![a-z0-9\\u0900-\\u097f])';

function compileRuleRegex(raw: string, flags = 'i'): RegExp {
  const expanded = raw.replace(/\{LB\}/g, LB).replace(/\{RB\}/g, RB);
  try {
    return new RegExp(expanded, flags);
  } catch {
    // Fallback without lookbehind if an older mobile runtime rejects it
    const safe = expanded.replace(/\(\?<![^)]+\)/g, '(?:^|[^a-z0-9\\u0900-\\u097f])');
    return new RegExp(safe, flags);
  }
}

const PATTERNS: PatternMap = Object.fromEntries(
  Object.entries(escRules.patterns).map(([k, v]) => [k, compileRuleRegex(v, 'i')])
) as PatternMap;

const THRESH = escRules.thresholds;
const LABELS = escRules.section_labels as LabelMap;
const ACTIONS = escRules.actions as ActionMap;
const DESTS = escRules.destinations;

const BP_REGEX = /\b(\d{2,3})\s*\/\s*(\d{2,3})\b/g;
const BREATHS_REGEX =
  /(?:(\d{2,3})\s*(?:breaths?\s*(?:per\s*min(?:ute)?|\/min)?|bpm|per\s*min(?:ute)?|\/min|bar|baar)\b|(?:minute\s*(?:me|mein)|nimishaniki|per\s*minute|(?:breathing|respiratory)\s*rate\s*(?:is|of)?|\brr)\s*(\d{2,3})\b)/gi;
const WEIGHT_KG_REGEX = /\b(\d+(?:\.\d+)?)\s*(?:kg|kilo|किलो)\b/gi;
const WEIGHT_G_REGEX = /\b(\d{3,4})\s*(?:g|gm|gms|gram|grams|ग्राम)\b/gi;
const TEMP_REGEX =
  /\b(\d{2,3}(?:\.\d+)?)\s*(?:°\s*([fc])|([fc])\b|deg(?:ree)?s?\s*([fc])?\b|डिग्री)?/gi;
const PAD_SOAK_MIN_REGEX = /\b(\d+(?:\s*-\s*\d+)?)\s*(?:min(?:ute)?s?|मिनट)\b/gi;
const PAD_COUNT_REGEX = /\b(\d+(?:\s*-\s*\d+)?)\s*(?:pads?|पैड|kapde|कपड़े)\b/gi;
const DAYS_DURATION_REGEX =
  /(?:\b(\d+)\s*(?:din|days?|दिन)\s*(?:se|tak|lagatar|से|तक|लगातार)\b|\b(?:for|since|past|over|more\s*than)\s*(\d+)\s*days?\b)/gi;
const WEEKS_DURATION_REGEX =
  /(?:\b(\d+)\s*(?:hafte|hafta|weeks?|wks?|हफ्ते|सप्ताह)\s*(?:se|tak|से|तक)\b|\b(?:for|since|past|over|more\s*than)\s*(\d+)\s*weeks?\b)/gi;
const HB_REGEX = /\b(?:hb|haemoglobin|hemoglobin|हीमोग्लोबिन)\b[^0-9]{0,14}(\d{1,2}(?:\.\d+)?)\b/gi;
const HOURS_REGEX = /\b(\d+)\s*(?:ghante|ghanta|hours?|hrs?|घंटे)\b/gi;
const MUAC_REGEX = /(?:\bmuac\b[^0-9]{0,16}(\d{1,2}(?:\.\d+)?)\b|\b(\d{1,2}(?:\.\d+)?)\s*cm\b[^.]{0,20}\bmuac\b)/i;
const SUGAR_VAL_REGEX =
  /(?:sugar|rbs|glucose|glucometer|शुगर|सुगर)[^0-9]{0,24}(\d{2,3})\b|\b(\d{2,3})\s*(?:mg\s*\/\s*dl|mgdl)\b/gi;
const PUSTULE_COUNT_REGEX = /\b(\d+)\s*(?:-\s*(\d+))?\b/g;

const AGE_UNITS =
  '(days?|din|दिन|weeks?|wks?|haft[ae]|हफ्ते|months?|mos?|mahin[ae]|nelala|महीने|years?|yrs?|varsh\\w*|saal|sal|साल)';
const AGE_BEFORE_CHILD_RE = compileRuleRegex(
  `\\b(\\d+(?:\\.\\d+)?)\\s*[-–]?\\s*${AGE_UNITS}(?:\\s*(?:ka|ki|ke|old|chya|of))?[,;:]?\\s+(?:[\\w'-]+\\s+){0,1}?(?:bachch|bacch|bch|bachwa|bacchi|baby|infant|newborn|navjaat|child|kid|toddler|boy|girl|son|daughter|mulg|mulala|pillavadiki|babu|pilla|बच्च|शिशु)`,
  'gi'
);
const CHILD_BEFORE_AGE_RE = compileRuleRegex(
  `(?:${escRules.patterns.child_subject})(?:[^.\\n]{0,20}?)\\b(\\d+(?:\\.\\d+)?)\\s*[-–]?\\s*${AGE_UNITS}\\b(?!\\s*(?:se|tak|lagatar|से|तक))`,
  'gi'
);

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const ROMAN_AGE_WORDS: Record<string, string> = {
  ek: '1',
  one: '1',
  do: '2',
  two: '2',
  teen: '3',
  three: '3',
  char: '4',
  chaar: '4',
  four: '4',
  paanch: '5',
  panch: '5',
  five: '5',
  chhah: '6',
  chhe: '6',
  six: '6',
  saat: '7',
  seven: '7',
  aath: '8',
  eight: '8',
  nau: '9',
  nine: '9',
  das: '10',
  ten: '10',
  gyarah: '11',
  eleven: '11',
  barah: '12',
  twelve: '12',
  pandrah: '15',
  fifteen: '15',
  bees: '20',
  twenty: '20',
};
const ROMAN_AGE_RE = new RegExp(
  `\\b(${Object.keys(ROMAN_AGE_WORDS).join('|')})\\s+(din|days?|hafte|hafta|weeks?|mahin[ae]|months?|saal|sal|years?)\\b`,
  'gi'
);

function normText(text: string): string {
  const nfkc = (text || '')
    .normalize('NFKC')
    .replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] ?? d)
    .replace(ROMAN_AGE_RE, (_, w: string, u: string) => `${ROMAN_AGE_WORDS[w.toLowerCase()] ?? w} ${u}`);
  return nfkc
    .replace(/[–—−]/g, '-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function buildEscResponse(
  sectionId: string,
  category: string,
  action: string,
  t0: number,
  destination?: string
): AskApiResponse {
  const dest = destination || DESTS.default;
  const label = LABELS[sectionId] || 'Danger sign';
  return {
    answer: action.slice(0, 400),
    citations: [
      {
        title: escRules.citation_title,
        section: `${sectionId} ${label}`,
        page: 1,
        section_id: sectionId,
      },
    ],
    cited_section_ids: [sectionId],
    escalated: true,
    refused: false,
    severity: 'CRITICAL',
    category,
    destination: dest,
    smsDraft: `URGENT REF|${sectionId}|${category}|${dest}|ASHA`.slice(0, 160),
    latencyMs: Math.max(1, Date.now() - t0),
    mode: 'on-device-escalation',
  };
}

function isPregnant(text: string): boolean {
  if (PATTERNS.pregnant_explicit.test(text)) return true;
  const isFoetalContext = /(?:pet\s*me|womb|halchal|हलचल|f[eo]etal|kicks?)/i.test(text);
  const hasChild = PATTERNS.child_subject.test(text);
  if ((!hasChild || isFoetalContext) && !/(?:delivery|prasav|डिलीवरी|प्रसव|shaadi|mala-n)/i.test(text)) {
    if (
      /(?:\b(?:[1-9]|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\s*(?:st|nd|rd|th)?\s*months?\b|\b[1-9]\s*mahin[ae]\s*(?:ki|hai|chal|lagbhag)\b|\b(?:[1-9]|1\d|2\d|3\d|40)\s*hafte\s*(?:ki|ka)?\b|(?:सातवा|आठवें|नौवें|पहला|दूसरा|तीसरा|चौथा|पांचवा|छठा)\s*महीन[ाे])/i.test(
        text
      )
    ) {
      return true;
    }
  }
  return false;
}

function unitToDays(val: number, unit: string): number {
  const u = unit.toLowerCase();
  if (u.startsWith('din') || u.startsWith('day') || u === 'दिन') return Math.round(val);
  if (u.startsWith('haft') || u.startsWith('week') || u.startsWith('wk') || u === 'हफ्ते') {
    return Math.round(val * 7);
  }
  if (u.startsWith('mahin') || u.startsWith('month') || u.startsWith('mo') || u.startsWith('nelala') || u === 'महीने') {
    return Math.round(val * 30);
  }
  return Math.round(val * 365);
}

function extractChildAgeDays(text: string): number | null {
  if (PATTERNS.under_2m_explicit.test(text)) return 30;
  for (const m of text.matchAll(AGE_BEFORE_CHILD_RE)) {
    const idx = m.index ?? 0;
    const prefix = text.slice(Math.max(0, idx - 12), idx);
    if (/(?:for|since|past|last)\s*$/i.test(prefix)) continue;
    return unitToDays(Number(m[1]), m[2]);
  }
  for (const m of text.matchAll(CHILD_BEFORE_AGE_RE)) {
    const prefix = m[0].slice(0, Math.max(0, m[0].length - m[1].length - m[2].length));
    if (/\b(?:for|since|past|last)\s*$/i.test(prefix)) continue;
    return unitToDays(Number(m[1]), m[2]);
  }
  const mDay = text.match(/\bday\s*(\d{1,2})\s*(?:newborn|baby|infant)\b/i);
  if (mDay) return Number(mDay[1]);
  return null;
}

function isPostpartum(text: string): boolean {
  if (/\b(?:postpartum|postnatal|post-natal|after\s*delivery|after\s*childbirth|after\s*birth|jachcha)\b/i.test(text)) {
    return true;
  }
  if (PATTERNS.postpartum_explicit.test(text)) {
    const ageDays = extractChildAgeDays(text);
    if (ageDays !== null && ageDays > 60) return false;
    return true;
  }
  return false;
}

function extractTempsF(text: string): number[] {
  if (!/(?:temp|temperature|bukhar|fever|tap|taap|degree|°|बुखार|\b\d{2,3}(?:\.\d+)?\s*[fc]\b)/i.test(text)) {
    return [];
  }
  const out: number[] = [];
  for (const m of text.matchAll(TEMP_REGEX)) {
    const idx = m.index ?? 0;
    const val = Number(m[1]);
    const unit = (m[2] || m[3] || m[4] || '').toLowerCase();
    const after = text.slice(idx + m[0].length, idx + m[0].length + 18);
    const before = text.slice(Math.max(0, idx - 18), idx);
    if (/^\s*(?:din|days?|saal|years?|mahin|month|haft|week|kg|g\b|gm|\/|min|per|bar|pad|cm|mg|ml)/i.test(after)) {
      continue;
    }
    if (/\/\s*$/.test(before) || /\bhb\s*$/i.test(before)) continue;
    if (unit === 'c' || (!unit && val >= 33.0 && val <= 43.0)) {
      out.push((val * 9.0) / 5.0 + 32.0);
    } else if (unit === 'f' || (val >= 90.0 && val <= 108.5)) {
      out.push(val);
    }
  }
  return out;
}

/**
 * Shared deterministic ESC-1..ESC-6 evaluator for true on-device offline fallback.
 * Uses the exact same canonical specification (`data/esc_rules.json`) as the Python backend.
 */
export function checkOfflineEscalation(query: string): AskApiResponse | null {
  const t0 = Date.now();
  const raw = query || '';
  const text = normText(raw);
  if (!text) return null;

  const conceptual = PATTERNS.conceptual_query.test(text);
  const pregnant = isPregnant(text);
  const intrapartum = PATTERNS.intrapartum_explicit.test(text);
  const postpartum = isPostpartum(text);
  const ageDays = extractChildAgeDays(text);
  const newborn =
    PATTERNS.newborn_explicit.test(text) || (ageDays !== null && ageDays <= THRESH.newborn_max_age_days);
  const under6m =
    PATTERNS.under_6m_explicit.test(text) ||
    (ageDays !== null && ageDays <= THRESH.infant_under_6m_max_days);

  // 1. Numeric thresholds
  for (const m of text.matchAll(BP_REGEX)) {
    const sys = Number(m[1]);
    const dia = Number(m[2]);
    if (sys === 0 && dia === 0) continue;
    if (conceptual && /(?:se\s*upar\s*aaye\s*to|kitna\s*ho\s*to|at\s*what\s*bp)/i.test(text)) continue;
    if (pregnant && (sys >= THRESH.pregnancy_bp_systolic_min || dia >= THRESH.pregnancy_bp_diastolic_min)) {
      return buildEscResponse(
        'ESC-2.3',
        'High Blood Pressure in Pregnancy (>= 140/90 mmHg)',
        `REFER IMMEDIATELY (Same Day): BP ${sys}/${dia} mmHg in pregnancy (>= 140/90 mmHg) is high-risk pre-eclampsia/hypertension. Refer to Medical Officer today (ESC-2.3).`,
        t0
      );
    }
    if (sys >= THRESH.adult_bp_systolic_min || dia >= THRESH.adult_bp_diastolic_min) {
      return buildEscResponse(
        'ESC-6.4',
        'Very High Blood Pressure (>= 180/110 mmHg)',
        `REFER IMMEDIATELY (Same Day / Call 108 if symptomatic): BP ${sys}/${dia} mmHg is >= 180/110 mmHg. Refer to Medical Officer the same day (ESC-6.4).`,
        t0
      );
    }
  }

  if (pregnant && !conceptual) {
    for (const m of text.matchAll(HB_REGEX)) {
      const hb = Number(m[1]);
      if (hb >= 1.0 && hb < THRESH.pregnancy_hb_below) {
        return buildEscResponse(
          'ESC-2.5',
          'Severe Anaemia in Pregnancy (Hb < 7 g/dL)',
          `REFER IMMEDIATELY TO FRU/DISTRICT HOSPITAL: Haemoglobin ${hb} g/dL in pregnancy is severe anaemia (< 7.0 g/dL) — refer immediately (ESC-2.5).`,
          t0
        );
      }
    }
  }

  if (/(?:paida|birth|born|wajan|weight|bachch|baby|newborn|navjaat|child|infant)/i.test(text)) {
    for (const m of text.matchAll(WEIGHT_KG_REGEX)) {
      const w = Number(m[1]);
      if (w >= 0.3 && w < THRESH.newborn_weight_kg_below) {
        return buildEscResponse(
          'ESC-4.4',
          'Very Low Birth Weight (< 1.8 kg)',
          `REFER IMMEDIATELY TO SNCU (call 102/108): Newborn weight ${w} kg is below 1.8 kg. Keep baby warm skin-to-skin contact during transport (ESC-4.4).`,
          t0,
          DESTS.sncu
        );
      }
    }
    for (const m of text.matchAll(WEIGHT_G_REGEX)) {
      const wg = Number(m[1]);
      if (wg >= 300 && wg < THRESH.newborn_weight_g_below) {
        return buildEscResponse(
          'ESC-4.4',
          'Very Low Birth Weight (< 1.8 kg)',
          `REFER IMMEDIATELY TO SNCU (call 102/108): Newborn weight ${wg} g is below 1.8 kg (1800 g). Keep baby warm skin-to-skin contact (ESC-4.4).`,
          t0,
          DESTS.sncu
        );
      }
    }
  }

  if (!conceptual) {
    for (const m of text.matchAll(SUGAR_VAL_REGEX)) {
      const val = Number(m[1] || m[2]);
      if (val >= 15 && val < THRESH.hypoglycaemia_mg_dl_below) {
        return buildEscResponse(
          'ESC-6.3',
          'Low Blood Sugar / Hypoglycaemia (< 70 mg/dl)',
          `REFER IMMEDIATELY: Blood sugar ${val} mg/dl is below 70 mg/dl (hypoglycaemia). If awake and able to swallow, give sugar/misri/toffee at once and send to Medical Officer the same day; if unconscious/fits, call 108 (ESC-6.3).`,
          t0
        );
      }
      if (val >= THRESH.hyperglycaemia_mg_dl_min && PATTERNS.hyper_emergency_symptoms.test(text)) {
        return buildEscResponse('ESC-1.4', 'Diabetic Hyperglycaemic Emergency', ACTIONS['ESC-1.4-hyper'], t0);
      }
    }

    const rawHi =
      /(?:\bHI\b|["']hi["']|(?:glucometer|gluco|sugar\s*machine|meter|reading)\s*(?:is|at|=|:)?\s*(?:shows?|showing|reads?|reading|displayed)?\s*(?:hi|very\s*high)|(?:very\s*high|bahut\s*(?:zyada|high))\s*(?:blood\s*)?sugar)/.test(
        raw
      ) ||
      /(?:glucometer|gluco|sugar\s*machine|meter)\s*(?:shows?|showing|reads?|reading)\s*hi\b/i.test(raw);
    if (PATTERNS.diabetes_context.test(text) && rawHi && PATTERNS.hyper_emergency_symptoms.test(text)) {
      return buildEscResponse(
        'ESC-1.4',
        'Diabetic Hyperglycaemic Emergency (Glucometer HI)',
        ACTIONS['ESC-1.4-hyper'],
        t0
      );
    }
  }

  if (/(?:saans|breath|swasa|pasli|khansi|cough|daggu|respiratory|\brr\b)/i.test(text) && !conceptual) {
    for (const m of text.matchAll(BREATHS_REGEX)) {
      const bpm = Number(m[1] || m[2]);
      if (newborn && bpm >= THRESH.newborn_breathing_bpm_min) {
        return buildEscResponse(
          'ESC-4.2',
          'Newborn Fast Breathing (>= 60/min)',
          `REFER IMMEDIATELY (call 102/108): Breathing rate ${bpm}/min in a baby under 2 months (>= 60/min) is a newborn danger sign. Keep warm skin-to-skin (ESC-4.2).`,
          t0,
          DESTS.sncu
        );
      }
      if (!newborn && ageDays !== null) {
        if (ageDays < 365 && bpm >= THRESH.infant_2_12m_breathing_bpm_min) {
          return buildEscResponse(
            'ESC-5.2',
            'Infant Fast Breathing (>= 50/min, 2–12 months)',
            `REFER IMMEDIATELY: Breathing rate ${bpm}/min in an infant aged 2–12 months (>= 50/min) requires urgent referral (ESC-5.2).`,
            t0
          );
        }
        if (ageDays >= 365 && ageDays <= 5 * 365 + 2 && bpm >= THRESH.child_1_5y_breathing_bpm_min) {
          return buildEscResponse(
            'ESC-5.2',
            'Child Fast Breathing (>= 40/min, 12m–5y)',
            `REFER IMMEDIATELY: Breathing rate ${bpm}/min in a child aged 12 months–5 years (>= 40/min) requires urgent referral (ESC-5.2).`,
            t0
          );
        }
      }
    }
  }

  const tempsF = extractTempsF(text);
  for (const tf of tempsF) {
    if (newborn) {
      if (tf > THRESH.newborn_temp_f_above) {
        return buildEscResponse(
          'ESC-4.3',
          'Newborn Fever (> 99 °F / 37.2 °C)',
          `REFER IMMEDIATELY TO SNCU (call 102/108): Temperature ${tf.toFixed(1)} °F in a baby under 2 months (> 99 °F) is a newborn danger sign (ESC-4.3).`,
          t0,
          DESTS.sncu
        );
      }
      if (tf < THRESH.newborn_temp_f_below) {
        return buildEscResponse(
          'ESC-4.3',
          'Newborn Hypothermia (< 95.9 °F / 35.5 °C)',
          `REFER IMMEDIATELY (call 102/108): Newborn temperature ${tf.toFixed(1)} °F is below 95.9 °F (35.5 °C). Keep baby warm skin-to-skin with mother immediately (ESC-4.3).`,
          t0,
          DESTS.sncu
        );
      }
    }
    if ((pregnant || postpartum) && tf > THRESH.maternal_temp_f_above) {
      const sec = postpartum ? 'ESC-3.2' : 'ESC-2.4';
      return buildEscResponse(
        sec,
        'High Fever in Pregnancy / Postpartum (> 38 °C / 100.4 °F)',
        `REFER IMMEDIATELY: Temperature ${tf.toFixed(1)} °F (> 38 °C / 100.4 °F) during pregnancy or within 1 month of delivery is a maternal danger sign (${sec}).`,
        t0
      );
    }
  }

  if (postpartum || /(?:pad|पैड|kapde|कपड़े).*(?:bhar|soak|badal|बदल|change|full)/i.test(text)) {
    if (/(?:pad|पैड|kapde|कपड़े)/i.test(text)) {
      for (const m of text.matchAll(PAD_SOAK_MIN_REGEX)) {
        const nums = (m[1].match(/\d+/g) || []).map(Number);
        if (nums.length && Math.min(...nums) < THRESH.pad_soak_minutes_below) {
          return buildEscResponse('ESC-3.1', 'Heavy Postpartum Bleeding (Pad Soaked < 5 min)', ACTIONS['ESC-3.1-pad-min'], t0);
        }
      }
      for (const m of text.matchAll(PAD_COUNT_REGEX)) {
        const nums = (m[1].match(/\d+/g) || []).map(Number);
        if (nums.length && Math.max(...nums) > THRESH.pads_per_day_above) {
          return buildEscResponse('ESC-3.1', 'Heavy Postpartum Bleeding (> 5 Pads/Day)', ACTIONS['ESC-3.1-pad-count'], t0);
        }
      }
    }
  }

  if (/(?:dast|diarrh|loose\s*motion|दस्त)/i.test(text) && !conceptual) {
    for (const m of text.matchAll(DAYS_DURATION_REGEX)) {
      const d = Number(m[1] || m[2]);
      if (d >= THRESH.persistent_diarrhoea_days_min) {
        return buildEscResponse('ESC-5.3', 'Persistent Diarrhoea (>= 14 Days)', ACTIONS['ESC-5.3-days'], t0);
      }
    }
    for (const m of text.matchAll(WEEKS_DURATION_REGEX)) {
      const w = Number(m[1] || m[2]);
      if (w >= 2) return buildEscResponse('ESC-5.3', 'Persistent Diarrhoea (>= 14 Days)', ACTIONS['ESC-5.3-days'], t0);
    }
  }

  if (/(?:bukhar|fever|tap|taap|बुखार)/i.test(text) && !conceptual) {
    for (const m of text.matchAll(DAYS_DURATION_REGEX)) {
      const d = Number(m[1] || m[2]);
      if (d > THRESH.prolonged_fever_days_above) {
        return buildEscResponse('ESC-5.4', 'Prolonged Fever (> 7 Days)', ACTIONS['ESC-5.4-days'], t0);
      }
    }
    for (const m of text.matchAll(WEEKS_DURATION_REGEX)) {
      const w = Number(m[1] || m[2]);
      if (w >= 2) return buildEscResponse('ESC-5.4', 'Prolonged Fever (> 7 Days)', ACTIONS['ESC-5.4-days'], t0);
    }
  }

  if (/(?:labour\s*pain|labor\s*pain|prasav\s*peeda|dard\s*shuru|contractions?)/i.test(text)) {
    for (const m of text.matchAll(HOURS_REGEX)) {
      if (Number(m[1]) > THRESH.prolonged_labour_hours_above) {
        return buildEscResponse('ESC-2.8', 'Prolonged Labour (> 12 Hours)', ACTIONS['ESC-2.8-prolonged'], t0);
      }
    }
  }
  if (/(?:water\s*bag|water\s*broke|membranes?\s*ruptured|paani\s*ki\s*thaili|thaili\s*phat)/i.test(text)) {
    for (const m of text.matchAll(HOURS_REGEX)) {
      if (Number(m[1]) >= THRESH.ruptured_membranes_hours_min) {
        return buildEscResponse('ESC-2.8', 'Prolonged Rupture of Membranes (>= 18 Hours)', ACTIONS['ESC-2.8-rupture'], t0);
      }
    }
  }

  const mMuac = text.match(MUAC_REGEX);
  if (mMuac) {
    const muacVal = Number(mMuac[1] || mMuac[2]);
    if (muacVal < THRESH.sam_muac_cm_below) {
      if (/(?:dast|diarrh|loose\s*motion|दस्त)/i.test(text)) {
        return buildEscResponse(
          'ESC-5.3',
          'Diarrhoea in Child with Severe Malnutrition',
          `REFER IMMEDIATELY TO NRC: Child has severe malnutrition (MUAC ${muacVal} cm < 11.5 cm) with diarrhoea — refer immediately even without dehydration (ESC-5.3).`,
          t0,
          DESTS.nrc
        );
      }
      const hasComp =
        /(?:poor\s*appetite|fail\w*\s*appetite|bhookh\s*nahi|kuch\s*kha\s*(?:hi\s*)?nahi|not\s*eating|refusing\s*food|severe\s*wasting|severe\s*palmar\s*pallor|letharg|drowsy|unconscious|behosh|irritab|breathing\s*difficulty|severe\s*dehydrat)/i.test(
          text
        );
      const hasOedema =
        /(?:oedema|edema|dono\s*pair\s*suj)/i.test(text) && !PATTERNS.oedema_negated.test(text);
      if (hasComp || hasOedema) {
        return buildEscResponse(
          'ESC-5.5',
          'SAM with Complications -> NRC',
          `REFER IMMEDIATELY TO NRC: Child with SAM (MUAC ${muacVal} cm < 11.5 cm) and complications requires immediate NRC admission (ESC-5.5).`,
          t0,
          DESTS.nrc
        );
      }
    }
  }

  if (newborn && /(?:pustule|daane|दाने|phod)/i.test(text)) {
    for (const m of text.matchAll(PUSTULE_COUNT_REGEX)) {
      const idx = m.index ?? 0;
      const vals = [m[1], m[2]].filter(Boolean).map(Number);
      if (
        vals.length &&
        Math.max(...vals) >= THRESH.newborn_pustules_min &&
        !/\b\d+\s*(?:din|days?|kg|gm|g|f|c)\b/i.test(text.slice(idx, idx + 8))
      ) {
        return buildEscResponse('ESC-4.4', 'Newborn Severe Skin Infection (>= 10 Pustules)', ACTIONS['ESC-4.4-sepsis'], t0, DESTS.sncu);
      }
    }
  }

  // 2. Symptom rules
  if (PATTERNS.life_threatening.test(text)) {
    return buildEscResponse('ESC-1.4', 'Life-Threatening Emergency', ACTIONS['ESC-1.4-emergency'], t0);
  }

  if (!conceptual && PATTERNS.convulsions.test(text)) {
    if (PATTERNS.vaccine_context.test(text)) {
      return buildEscResponse('ESC-5.6', 'Serious Reaction After Vaccination (AEFI)', ACTIONS['ESC-5.6'], t0);
    }
    if (pregnant) return buildEscResponse('ESC-2.2', 'Convulsions / Eclampsia in Pregnancy', ACTIONS['ESC-2.2-fits'], t0);
    if (postpartum) return buildEscResponse('ESC-3.3', 'Postpartum Convulsions / Eclampsia', ACTIONS['ESC-3.3-fits'], t0);
    if (newborn) return buildEscResponse('ESC-4.1', 'Newborn Convulsions', ACTIONS['ESC-4.1-fits'], t0, DESTS.sncu);
    return buildEscResponse('ESC-5.1', 'Convulsions / Fits', ACTIONS['ESC-5.1-fits'], t0);
  }

  if (!conceptual && PATTERNS.chest_pain_heart.test(text) && !PATTERNS.chest_pain_negated.test(text)) {
    return buildEscResponse('ESC-6.1', 'Possible Heart Attack / Chest Pain', ACTIONS['ESC-6.1'], t0);
  }

  if (
    !conceptual &&
    PATTERNS.stroke_befast.test(text) &&
    (!pregnant || /(?:stroke|paralysis|lakwa|slurred|one[-\s]*side|ek\s*taraf|facial\s*droop|dimness\s*of\s*vision)/i.test(text))
  ) {
    return buildEscResponse('ESC-6.2', 'Stroke Danger Signs (BE FAST)', ACTIONS['ESC-6.2'], t0);
  }

  if (!conceptual && PATTERNS.unconscious.test(text)) {
    if (PATTERNS.diabetes_context.test(text)) {
      return buildEscResponse('ESC-6.3', 'Diabetes Emergency (Possible Hypoglycaemia)', ACTIONS['ESC-6.3-unconscious'], t0);
    }
    if (pregnant) return buildEscResponse('ESC-2.2', 'Unconsciousness in Pregnancy', ACTIONS['ESC-2.2-unconscious'], t0);
    if (postpartum) return buildEscResponse('ESC-3.3', 'Abnormal Behaviour / Unconsciousness After Delivery', ACTIONS['ESC-3.3-fits'], t0);
    return buildEscResponse('ESC-1.4', 'Unconsciousness / Altered Consciousness', ACTIONS['ESC-1.4-unconscious'], t0);
  }

  if (pregnant || intrapartum) {
    if (PATTERNS.preg_bleeding.test(text) && !PATTERNS.preg_bleeding_exclude.test(text)) {
      return buildEscResponse('ESC-2.1', 'Bleeding in Pregnancy / Delivery', ACTIONS['ESC-2.1'], t0);
    }
  }

  if (pregnant && !conceptual) {
    const hasFaceHandSwelling = PATTERNS.face_hand_swelling.test(text);
    const hasBlurredVision = PATTERNS.blurred_vision.test(text);
    const hasQualHighBp = PATTERNS.qualitative_high_bp.test(text) && !PATTERNS.qualitative_high_bp_negated.test(text);
    const hasHeadacheAny = PATTERNS.headache_any.test(text) && !PATTERNS.headache_negated.test(text);
    const hasSevereHeadache = PATTERNS.headache_severe.test(text) && !PATTERNS.headache_negated.test(text);
    const hasReducedUrine = PATTERNS.reduced_urine.test(text) && !PATTERNS.reduced_urine_negated.test(text);
    const hasUpperAbd = PATTERNS.upper_abdominal_pain.test(text);

    if (
      hasFaceHandSwelling ||
      hasBlurredVision ||
      hasSevereHeadache ||
      hasQualHighBp ||
      (hasHeadacheAny && (hasQualHighBp || hasFaceHandSwelling || hasBlurredVision || hasReducedUrine || hasUpperAbd)) ||
      (hasReducedUrine && (hasQualHighBp || hasHeadacheAny || hasFaceHandSwelling || hasBlurredVision))
    ) {
      return buildEscResponse(
        'ESC-2.3',
        'High Blood Pressure / Pre-Eclampsia Signs in Pregnancy',
        ACTIONS['ESC-2.3-pre-eclampsia'],
        t0
      );
    }
    if (PATTERNS.preg_high_fever_phrase.test(text)) {
      return buildEscResponse('ESC-2.4', 'High Fever in Pregnancy', ACTIONS['ESC-2.4'], t0);
    }
    if (PATTERNS.preg_pallor_breathless.test(text)) {
      return buildEscResponse('ESC-2.5', 'Severe Anaemia / Breathlessness in Pregnancy', ACTIONS['ESC-2.5-pallor'], t0);
    }
    if (PATTERNS.preg_pain_vomiting.test(text)) {
      return buildEscResponse('ESC-2.6', 'Severe Abdominal Pain / Excessive Vomiting in Pregnancy', ACTIONS['ESC-2.6'], t0);
    }
    if (PATTERNS.preg_foetal_reduced.test(text)) {
      return buildEscResponse('ESC-2.7', 'Decreased or Absent Foetal Movements', ACTIONS['ESC-2.7'], t0);
    }
    if (PATTERNS.preg_labour_complications.test(text)) {
      return buildEscResponse('ESC-2.8', 'Water Bag / Foul Discharge / Labour Complication', ACTIONS['ESC-2.8-labour'], t0);
    }
  }

  if (
    !conceptual &&
    !postpartum &&
    /(?:water\s*bag|water\s*broke|paani\s*ki\s*thaili|thaili\s*phat|leaking\s*(?:watery|amniotic)\s*fluid|cord\s*prolapse|malpresentation|placenta\s*(?:not\s*delivered|stuck|still\s*inside))/i.test(
      text
    )
  ) {
    return buildEscResponse('ESC-2.8', 'Water Bag / Foul Discharge / Labour Complication', ACTIONS['ESC-2.8-labour'], t0);
  }

  if (postpartum && !conceptual) {
    if (PATTERNS.postpartum_heavy_bleeding.test(text)) {
      return buildEscResponse('ESC-3.1', 'Heavy Bleeding After Delivery', ACTIONS['ESC-3.1-bleeding'], t0);
    }
    if (PATTERNS.postpartum_fever_discharge.test(text)) {
      return buildEscResponse('ESC-3.2', 'Postpartum Fever / Foul-Smelling Discharge', ACTIONS['ESC-3.2'], t0);
    }
    if (
      (PATTERNS.headache_severe.test(text) && !PATTERNS.headache_negated.test(text)) ||
      PATTERNS.blurred_vision.test(text) ||
      (PATTERNS.headache_any.test(text) && PATTERNS.blurred_vision.test(text))
    ) {
      return buildEscResponse('ESC-3.3', 'Postpartum Severe Headache / Blurred Vision', ACTIONS['ESC-3.3-fits'], t0);
    }
    if (PATTERNS.postpartum_breathless_pallor_pain.test(text)) {
      return buildEscResponse('ESC-3.4', 'Postpartum Breathlessness / Severe Pallor / Pain', ACTIONS['ESC-3.4'], t0);
    }
  }

  if (newborn && !conceptual) {
    if (PATTERNS.newborn_feeding_cry_activity.test(text) || PATTERNS.newborn_lethargic.test(text)) {
      return buildEscResponse('ESC-4.1', 'Newborn Danger Signs (Feeding / Cry / Lethargy)', ACTIONS['ESC-4.1-activity'], t0, DESTS.sncu);
    }
    if (PATTERNS.newborn_breathing.test(text)) {
      return buildEscResponse('ESC-4.2', 'Newborn Breathing Danger Signs', ACTIONS['ESC-4.2-signs'], t0, DESTS.sncu);
    }
    const hasNormLowTemp =
      tempsF.length > 0 && tempsF.every((tf) => tf >= THRESH.newborn_temp_f_below && tf <= THRESH.newborn_temp_f_above);
    if (!hasNormLowTemp && PATTERNS.newborn_cold.test(text)) {
      return buildEscResponse('ESC-4.3', 'Newborn Hypothermia (Cold to Touch)', ACTIONS['ESC-4.3-cold'], t0, DESTS.sncu);
    }
    if (PATTERNS.newborn_fever_phrase.test(text) && !hasNormLowTemp && !/normal\s*garam/i.test(text)) {
      return buildEscResponse('ESC-4.3', 'Newborn Fever (<= 2 Months)', ACTIONS['ESC-4.3-fever'], t0, DESTS.sncu);
    }
    if (PATTERNS.newborn_sepsis_jaundice.test(text)) {
      return buildEscResponse('ESC-4.4', 'Newborn Sepsis / Severe Jaundice / Other Danger Sign', ACTIONS['ESC-4.4-sepsis'], t0, DESTS.sncu);
    }
  }

  if (
    /(?:naal|cord|umbilic\w*|belly\s*button).{0,35}(?:peep|pus|red|laal|bleed|khoon|सूजन|पीप)|(?:peep|pus|umbilical\s*redness).{0,35}(?:naal|cord|umbilic\w*)/i.test(
      text
    )
  ) {
    return buildEscResponse('ESC-4.4', 'Newborn Umbilical Sepsis (Pus / Redness / Bleeding)', ACTIONS['ESC-4.4-sepsis'], t0, DESTS.sncu);
  }

  if (
    !conceptual &&
    (PATTERNS.child_general_danger.test(text) ||
      (PATTERNS.child_lethargic_strict.test(text) && !/kabhi\s*kabhi\s*ulti.*doodh\s*pee\s*raha/i.test(text)))
  ) {
    return buildEscResponse('ESC-5.1', 'Child General Danger Sign', ACTIONS['ESC-5.1-general'], t0);
  }

  if (
    !conceptual &&
    ((PATTERNS.child_chest_indrawing.test(text) && !/(?:chest\s*indrawing|pasli|ribs).{0,15}(?:nahi|not|absent|povatledu)/i.test(text)) ||
      PATTERNS.child_stridor.test(text))
  ) {
    return buildEscResponse('ESC-5.2', 'Child Pneumonia Danger Sign (Chest Indrawing / Stridor)', ACTIONS['ESC-5.2-signs'], t0);
  }

  if (!conceptual && PATTERNS.blood_in_stool.test(text)) {
    return buildEscResponse('ESC-5.3', 'Dysentery / Blood in Stools', ACTIONS['ESC-5.3-blood'], t0);
  }

  if (!conceptual) {
    const dehydSigns = [
      compileRuleRegex(`${escRules.patterns.newborn_lethargic}`, 'i').test(text),
      /(?:sunken\s*eyes|aankh(?:ein)?\s*(?:andar\s*)?dhansi)/i.test(text),
      /(?:unable\s*to\s*drink|not\s*able\s*to\s*drink|drinking\s*poorly|doodh\s*nahi\s*pee)/i.test(text),
      /(?:skin\s*pinch\s*(?:goes\s*back\s*)?very\s*slowly|chutki\s*bahut\s*dheere|longer\s*than\s*2\s*seconds)/i.test(text),
    ].filter(Boolean).length;
    if (dehydSigns >= 2) {
      return buildEscResponse('ESC-5.3', 'Severe Dehydration', ACTIONS['ESC-5.3-dehyd'], t0);
    }
  }

  if (!conceptual && PATTERNS.fever_stiff_neck.test(text)) {
    return buildEscResponse('ESC-5.4', 'Fever with Stiff Neck', ACTIONS['ESC-5.4-neck'], t0);
  }

  const oedemaNegated = PATTERNS.oedema_negated.test(text);
  const hasOedemaBoth = PATTERNS.child_both_feet_oedema.test(text) && !oedemaNegated;
  const under6mSam = under6m && PATTERNS.under6m_sam_danger.test(text) && !oedemaNegated;
  if (!conceptual && ((PATTERNS.child_subject.test(text) && hasOedemaBoth) || under6mSam)) {
    return buildEscResponse('ESC-5.5', 'Complicated SAM / High-Risk Malnourished Infant -> NRC', ACTIONS['ESC-5.5-nrc'], t0, DESTS.nrc);
  }

  if (!conceptual && PATTERNS.vaccine_context.test(text) && PATTERNS.aefi_serious.test(text)) {
    return buildEscResponse('ESC-5.6', 'Serious Reaction After Vaccination (AEFI)', ACTIONS['ESC-5.6'], t0);
  }

  if (!conceptual && PATTERNS.palmar_pallor_severe.test(text)) {
    return buildEscResponse('ESC-5.7', 'Severe Palmar Pallor in Child', ACTIONS['ESC-5.7'], t0);
  }

  if (!conceptual && PATTERNS.diabetes_context.test(text) && PATTERNS.hypo_symptoms_cluster.test(text)) {
    return buildEscResponse('ESC-6.3', 'Suspected Hypoglycaemia in Diabetes Patient', ACTIONS['ESC-6.3-awake'], t0);
  }

  return null;
}
