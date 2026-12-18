import type { Referral } from '@/types';

/**
 * Offline fallback referrals aligned to Chandrapuri Block facilities and households.
 * Replaced/merged with live backend referrals from /api/referrals whenever connected.
 */
export const initialReferrals: Referral[] = [
  {
    id: 'REF-301',
    patientName: 'Sunita Devi',
    age: 26,
    householdId: 'HH-OFF-01',
    village: 'Amrapur',
    reason: 'ESC-2.3 / ESC-2.5 · Pregnant mother (Wk 30) with Hb 6.6 g/dL and BP 146/94',
    category: 'ESC-2 · Pregnancy',
    priority: 'high',
    status: 'pending',
    destination: 'Chandrapuri CHC / FRU (102 / 108)',
    createdAt: '2026-10-24',
  },
  {
    id: 'REF-302',
    patientName: 'Aarav Yadav',
    age: 0,
    householdId: 'HH-OFF-02',
    village: 'Belwadi Tola',
    reason: 'ESC-4 · Newborn (14d) flagged for HBNC and specialist SNCU assessment if danger signs arise',
    category: 'ESC-4 · Newborn',
    priority: 'high',
    status: 'pending',
    destination: 'SNCU, Chandrapuri District Hospital',
    createdAt: '2026-10-25',
  },
  {
    id: 'REF-303',
    patientName: 'Soni Manjhi',
    age: 1,
    householdId: 'HH-OFF-03',
    village: 'Kesarganj',
    reason: 'ESC-5.5 / NUT-1.2 · MUAC 11.2 cm (< 11.5 cm SAM) requiring NRC nutrition evaluation',
    category: 'Nutrition / SAM',
    priority: 'high',
    status: 'queued',
    destination: 'Nutrition Rehabilitation Centre (NRC), Chandrapuri',
    createdAt: '2026-10-23',
  },
  {
    id: 'REF-304',
    patientName: 'Saira Khatoon',
    age: 56,
    householdId: 'HH-OFF-04',
    village: 'Dhanpura',
    reason: 'NCD-1.2 · Persistent BP 152/96 on HTN/DM follow-up; PHC Medical Officer review',
    category: 'NCD Follow-up',
    priority: 'medium',
    status: 'completed',
    destination: 'Chandrapuri Primary Health Centre (PHC)',
    createdAt: '2026-10-19',
  },
];
