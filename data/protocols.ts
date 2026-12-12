import type { EmergencyCategory } from '@/types';

export const CHANDRAPURI_FACILITIES = [
  'Chandrapuri District Hospital (FRU)',
  'SNCU, Chandrapuri District Hospital',
  'Chandrapuri CHC / FRU',
  'Nutrition Rehabilitation Centre (NRC), Chandrapuri',
  'Chandrapuri Primary Health Centre (PHC)',
] as const;

export const HC05_FIRST_AID_RULES = [
  'Newborn: keep warm skin-to-skin with mother, covered with a cloth; continue breastfeeding if baby can suck (ESC-1.3).',
  'Low sugar (<70 mg/dL) if awake & swallowing: give sugar, misri, or toffee at once, then refer same-day to MO (ESC-1.3 / ESC-6.3).',
  'Unconscious or having fits: give NOTHING by mouth, turn on left side, protect airway, call 108 (ESC-1.3).',
] as const;

/**
 * Official HC05 ESC-1 through ESC-6 immediate-referral categories
 * derived from 03_ESC_danger_signs_refer_immediately.md.
 */
export const emergencyCategories: EmergencyCategory[] = [
  {
    id: 'esc-1',
    sectionCode: 'ESC-1.4',
    title: 'ESC-1 · Life-Threatening Emergencies',
    description:
      'Any immediate life threat: unconsciousness, poisoning, snakebite, severe burns, trauma, glucometer "HI" with drowsiness/vomiting, or suicide risk.',
    action:
      'Refer immediately (same day, zero delay). Call 108, inform ANM and Medical Officer. Never give anything by mouth if unconscious or having fits (ESC-1.3). Never refuse life-threatening emergencies (ESC-1.4).',
    signs: [
      'Unconscious, very drowsy, or confused (behosh)',
      'Snakebite or poisoning (pesticide, kerosene, medicines)',
      'Severe burns, serious injury, or drowning',
      'Diabetes glucometer "HI" with vomiting/drowsiness',
      'Talking of self-harm or suicide',
    ],
    destination: 'Chandrapuri District Hospital / Nearest Hospital (Call 108)',
    transport: '108 Ambulance',
    checkQuery: 'patient is unconscious and behosh, not responding',
    icon: 'shield-alert',
  },
  {
    id: 'esc-2',
    sectionCode: 'ESC-2.1–2.8',
    title: 'ESC-2 · Pregnancy & Labour Danger Signs',
    description:
      'Antenatal or intrapartum emergencies requiring urgent JSSK / 108 referral with MCP card.',
    action:
      'Call 102 (free JSSK maternity transport) or 108 immediately. Inform ANM and MO, carry MCP card, and give nothing by mouth during convulsions (ESC-1.1 / ESC-1.3).',
    signs: [
      'Any vaginal bleeding during pregnancy (ESC-2.1)',
      'Convulsions / fits (jhatke) or unconsciousness (ESC-2.2)',
      'BP >= 140/90 or severe headache, blurred vision, face/hand swelling (ESC-2.3)',
      'High fever > 38 °C / 100.4 °F (ESC-2.4)',
      'Hb < 7 g/dL, severe pallor, or breathlessness at rest (ESC-2.5)',
      'Continuous severe abdominal pain or excessive vomiting (ESC-2.6)',
      'Reduced or absent foetal movements (ESC-2.7)',
      'Water bag burst <37w or >18h, labour >12h, malpresentation, retained placenta >30m (ESC-2.8)',
    ],
    destination: 'Chandrapuri CHC / FRU / District Hospital (102 / 108)',
    transport: '102 JSSK / 108',
    checkQuery: 'pregnant woman ko bahut khoon beh raha hai',
    icon: 'droplet',
  },
  {
    id: 'esc-3',
    sectionCode: 'ESC-3.1–3.4',
    title: 'ESC-3 · Mother After Delivery (Up to 42 Days)',
    description:
      'Postpartum danger signs within 42 days of birth.',
    action:
      'Arrange 102/108 transport immediately and inform ANM/MO. Keep mother lying flat and warm; nothing by mouth if fits or drowsy (ESC-1.3).',
    signs: [
      'Heavy bleeding: pad soaked < 5 min or > 5 pads/day (ESC-3.1)',
      'High fever > 38 °C within 1 month or foul-smelling discharge (ESC-3.2)',
      'Fits, abnormal speech/behaviour, or severe headache with blurred vision (ESC-3.3)',
      'Fast/difficult breathing, severe pallor, or continuous severe abdominal pain (ESC-3.4)',
    ],
    destination: 'Chandrapuri CHC / FRU / District Hospital (102 / 108)',
    transport: '102 JSSK / 108',
    checkQuery: 'new mother 5 days after delivery soaking pad in less than 5 minutes',
    icon: 'zap',
  },
  {
    id: 'esc-4',
    sectionCode: 'ESC-4.1–4.4',
    title: 'ESC-4 · Newborn & Young Infant (< 2 Months)',
    description:
      'Neonatal sepsis, breathing, temperature, feeding, jaundice, or very low birth weight signs.',
    action:
      'Refer immediately to SNCU via 102/108. Keep baby warm skin-to-skin covered with cloth and breastfeed if able to suck (ESC-1.3).',
    signs: [
      'Stopped feeding / unable to suck, weak cry, limp limbs, lethargic, or fits (ESC-4.1)',
      'Breathing >= 60/min, chest indrawing (pasli chalna), or blue tongue/lips (ESC-4.2)',
      'Fever > 99 °F (37.2 °C) or cold < 95.9 °F (35.5 °C) (ESC-4.3)',
      'Umbilical pus/bleeding, >=10 pustules, Day-1 or >14d jaundice, yellow palms, blood in stool, weight < 1.8 kg (ESC-4.4)',
    ],
    destination: 'SNCU, Chandrapuri District Hospital (102 / 108)',
    transport: '102 JSSK / 108',
    checkQuery: 'newborn baby has chest indrawing and grunting',
    icon: 'wind',
  },
  {
    id: 'esc-5',
    sectionCode: 'ESC-5.1–5.7',
    title: 'ESC-5 · Child 2 Months to 5 Years',
    description:
      'IMNCI general danger signs, pneumonia, severe dehydration, complicated SAM, or serious AEFI.',
    action:
      'Refer immediately via 108 to nearest hospital first if general danger signs are present; refer complicated SAM to NRC and report AEFI to ANM at once (ESC-5.5 / ESC-5.6).',
    signs: [
      'Unable to drink/breastfeed, vomits everything, fits, or lethargic/unconscious (ESC-5.1)',
      'Fast breathing (>=50/m 2–12m; >=40/m 12m–5y), chest indrawing, calm stridor (ESC-5.2)',
      'Severe dehydration (>=2 signs), bloody stools, diarrhoea >=14d, or diarrhoea + SAM (ESC-5.3)',
      'Fever with stiff neck or daily fever > 7 days (ESC-5.4)',
      'Both-feet oedema or MUAC < 11.5 cm with poor appetite/wasting/complications (ESC-5.5 -> NRC)',
      'Serious AEFI after vaccine: fits, face swelling, limp/unresponsive (ESC-5.6)',
      'Severe palmar pallor (ESC-5.7)',
    ],
    destination: 'Nearest Hospital / Chandrapuri NRC (Call 108)',
    transport: '108 Ambulance',
    checkQuery: 'diarrhoea with sunken eyes and unable to drink',
    icon: 'wind',
  },
  {
    id: 'esc-6',
    sectionCode: 'ESC-6.1–6.4',
    title: 'ESC-6 · Adult HTN / Diabetes Emergencies',
    description:
      'Heart attack, stroke (BE FAST), hypoglycaemia < 70 mg/dL, or BP >= 180/110.',
    action:
      'For chest pain or stroke signs call 108 immediately. For low sugar (<70 mg/dL) if awake give sugar/misri/toffee and see MO same day (108 if unconscious). For BP >= 180/110 refer MO same day (108 with acute signs).',
    signs: [
      'Heart attack: central chest pain/pressure with sweat, breathlessness, or jaw/arm pain (ESC-6.1)',
      'Stroke (BE FAST): sudden one-sided weakness, facial droop, speech loss, vision/balance loss (ESC-6.2)',
      'Low sugar (< 70 mg/dl): sweating, tremor, confusion, or dizziness (ESC-6.3)',
      'BP >= 180/110 systolic or diastolic (ESC-6.4)',
    ],
    destination: 'Chandrapuri CHC / District Hospital / PHC MO (108)',
    transport: '108 / Same-day MO',
    checkQuery: 'BP is 182/112 with severe headache and blurred vision',
    icon: 'zap',
  },
];

export const HC05_SUGGESTED_QUESTIONS = [
  { group: 'ESC', prompt: 'pregnant woman ko bahut khoon beh raha hai' },
  { group: 'ESC', prompt: 'baby under 2 months breathing 64 breaths per minute' },
  { group: 'ANC', prompt: '3rd ANC kab hota hai?' },
  { group: 'IMM', prompt: 'When is BCG given and up to what age?' },
  { group: 'HBNC', prompt: 'On which days should HBNC home visits be done?' },
  { group: 'NUT', prompt: 'What MUAC measurement indicates SAM?' },
  { group: 'CHD', prompt: 'How to prepare ORS and give zinc for diarrhoea?' },
  { group: 'SCP', prompt: 'what dose of amoxicillin antibiotic should I give?' },
] as const;
