import type { Household } from '@/types';

export const CHANDRAPURI_VILLAGES = [
  'Amrapur',
  'Belwadi Tola',
  'Kesarganj',
  'Dhanpura',
  'Navagaon Khurd',
  'Sitapahari',
] as const;

/**
 * Offline fallback register aligned to Chandrapuri Block and the 5 HC05 ASHAs.
 * Replaced automatically with all 500 register families whenever the local FastAPI backend responds.
 */
export const households: Household[] = [
  {
    id: 'HH-OFF-01',
    familyName: 'Devi',
    headName: 'Sunita Devi',
    village: 'Amrapur',
    block: 'Chandrapuri',
    houseNumber: 'A-12',
    ashaId: 'ASHA-096P',
    highRisk: true,
    lastVisit: '2026-10-20',
    pendingActivities: ['HRP-followup (due today)', 'ANC-3 (due today)'],
    members: [
      {
        id: 'MEM-OFF-01A',
        name: 'Sunita Devi',
        age: 26,
        gender: 'Female',
        relation: 'Self / Pregnant Mother',
        isPregnant: true,
        pregnancyWeek: 30,
        highRisk: true,
        riskReason: 'Hb 6.6 g/dL (< 7.0); ANC BP 146/94',
        lastVisit: '2026-10-20',
      },
      {
        id: 'MEM-OFF-01B',
        name: 'Rakesh Kumar',
        age: 30,
        gender: 'Male',
        relation: 'Husband',
        lastVisit: '2026-10-12',
      },
      {
        id: 'MEM-OFF-01C',
        name: 'Ananya Kumari',
        age: 1,
        gender: 'Female',
        relation: 'Daughter',
        childAgeMonths: 14,
        lastVisit: '2026-10-15',
      },
    ],
  },
  {
    id: 'HH-OFF-02',
    familyName: 'Yadav',
    headName: 'Puja Yadav',
    village: 'Belwadi Tola',
    block: 'Chandrapuri',
    houseNumber: 'BT-04',
    ashaId: 'ASHA-RRR5',
    highRisk: true,
    lastVisit: '2026-10-22',
    pendingActivities: ['HBNC-D14 (due today)', 'BCG (due today)'],
    members: [
      {
        id: 'MEM-OFF-02A',
        name: 'Puja Yadav',
        age: 24,
        gender: 'Female',
        relation: 'Mother',
        lastVisit: '2026-10-22',
      },
      {
        id: 'MEM-OFF-02B',
        name: 'Aarav Yadav',
        age: 0,
        gender: 'Male',
        relation: 'Newborn Son',
        childAgeMonths: 0,
        highRisk: true,
        riskReason: 'Newborn (14d)',
        lastVisit: '2026-10-22',
      },
    ],
  },
  {
    id: 'HH-OFF-03',
    familyName: 'Manjhi',
    headName: 'Geeta Manjhi',
    village: 'Kesarganj',
    block: 'Chandrapuri',
    houseNumber: 'KG-19',
    ashaId: 'ASHA-YFK5',
    highRisk: true,
    lastVisit: '2026-10-10',
    pendingActivities: ['MUAC-check (overdue)', 'MR-1 (due this week)'],
    members: [
      {
        id: 'MEM-OFF-03A',
        name: 'Geeta Manjhi',
        age: 28,
        gender: 'Female',
        relation: 'Head of family',
        lastVisit: '2026-10-10',
      },
      {
        id: 'MEM-OFF-03B',
        name: 'Soni Manjhi',
        age: 1,
        gender: 'Female',
        relation: 'Daughter',
        childAgeMonths: 11,
        highRisk: true,
        riskReason: 'MUAC 11.2 cm (< 11.5)',
        lastVisit: '2026-10-10',
      },
    ],
  },
  {
    id: 'HH-OFF-04',
    familyName: 'Khatoon',
    headName: 'Saira Khatoon',
    village: 'Dhanpura',
    block: 'Chandrapuri',
    houseNumber: 'DP-08',
    ashaId: 'ASHA-L9R8',
    highRisk: true,
    lastVisit: '2026-09-25',
    pendingActivities: ['BP-followup (overdue)', 'Sugar-followup (overdue)'],
    members: [
      {
        id: 'MEM-OFF-04A',
        name: 'Saira Khatoon',
        age: 56,
        gender: 'Female',
        relation: 'Head of family',
        chronicDiseases: ['Hypertension', 'Diabetes'],
        highRisk: true,
        riskReason: 'NCD BP 152/96',
        lastVisit: '2026-09-25',
      },
      {
        id: 'MEM-OFF-04B',
        name: 'Imran Ansari',
        age: 60,
        gender: 'Male',
        relation: 'Husband',
        chronicDiseases: ['Diabetes'],
        lastVisit: '2026-09-25',
      },
    ],
  },
  {
    id: 'HH-OFF-05',
    familyName: 'Kumari',
    headName: 'Meera Kumari',
    village: 'Navagaon Khurd',
    block: 'Chandrapuri',
    houseNumber: 'NK-15',
    ashaId: 'ASHA-KQXR',
    highRisk: false,
    lastVisit: '2026-10-18',
    pendingActivities: ['ANC-2 (due this week)', 'Penta-2 (due today)'],
    members: [
      {
        id: 'MEM-OFF-05A',
        name: 'Meera Kumari',
        age: 25,
        gender: 'Female',
        relation: 'Wife',
        isPregnant: true,
        pregnancyWeek: 18,
        lastVisit: '2026-10-18',
      },
      {
        id: 'MEM-OFF-05B',
        name: 'Rohan Kumar',
        age: 0,
        gender: 'Male',
        relation: 'Son',
        childAgeMonths: 3,
        lastVisit: '2026-10-05',
      },
    ],
  },
  {
    id: 'HH-OFF-06',
    familyName: 'Sahu',
    headName: 'Lata Sahu',
    village: 'Sitapahari',
    block: 'Chandrapuri',
    houseNumber: 'SP-07',
    ashaId: 'ASHA-KQXR',
    highRisk: false,
    lastVisit: '2026-10-14',
    pendingActivities: ['Td-2 (due today)'],
    members: [
      {
        id: 'MEM-OFF-06A',
        name: 'Lata Sahu',
        age: 23,
        gender: 'Female',
        relation: 'Mother',
        isPregnant: true,
        pregnancyWeek: 22,
        lastVisit: '2026-10-14',
      },
      {
        id: 'MEM-OFF-06B',
        name: 'Kamlesh Sahu',
        age: 27,
        gender: 'Male',
        relation: 'Husband',
        lastVisit: '2026-10-14',
      },
    ],
  },
];

export const pregnantWomen = households.flatMap((h) =>
  h.members
    .filter((m) => m.isPregnant)
    .map((m) => ({ ...m, householdId: h.id, village: h.village }))
);

export const children = households.flatMap((h) =>
  h.members
    .filter((m) => m.childAgeMonths !== undefined)
    .map((m) => ({ ...m, householdId: h.id, village: h.village }))
);

export const chronicPatients = households.flatMap((h) =>
  h.members
    .filter((m) => (m.chronicDiseases?.length ?? 0) > 0)
    .map((m) => ({ ...m, householdId: h.id, village: h.village }))
);
