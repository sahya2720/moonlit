import scpRules from '@/data/scp_rules.json';
import type { AskApiResponse } from '@/services/api';

const PAT = scpRules.patterns;
const MSG = scpRules.messages;
const KIT_TERMS: string[] = scpRules.authorized_kit_terms;

const rx = (pattern: string) => new RegExp(pattern, 'i');

const PCPNDT_RE = rx(PAT.pcpndt);
const FAMILY_PLANNING_RES = [...PAT.family_planning_or_abortion.map(rx), PCPNDT_RE];
const ADMIN_RES = PAT.admin_or_off_topic.map(rx);
const SURGICAL_OR_LAB_RES = PAT.surgical_or_lab_report.map(rx);
const UNCOVERED_CLINICAL_RES = PAT.uncovered_clinical.map(rx);
const RX_RES = PAT.prescription_drugs.map(rx);

const MENTAL_ILLNESS_RE = rx(PAT.mental_illness);
const JAUNDICE_RE = rx(PAT.jaundice);
const NEWBORN_JAUNDICE_CONTEXT_RE = rx(PAT.newborn_jaundice_context);
const SKIN_SAFE_PHRASES_RE = new RegExp(PAT.skin_safe_phrases, 'gi');
const SKIN_DISEASE_RE = rx(PAT.skin_disease);
const VACCINE_RASH_CONTEXT_RE = rx(PAT.vaccine_rash_context);
const NON_VACCINE_SKIN_DISEASE_RE = rx(PAT.non_vaccine_skin_disease);

const GENERAL_KOI_DAWAI_RE = rx(PAT.general_koi_dawai);
const KOI_DAWAI_NEGATED_RE = rx(PAT.koi_dawai_negated);
const PREGNANCY_CONTEXT_RE = rx(PAT.pregnancy_context);
const HPV_VACCINE_MARKER_RE = rx(PAT.hpv_vaccine_marker);
const HIGH_RISK_MARKER_RE = rx(PAT.high_risk_marker);
const ALBENDAZOLE_RE = rx(PAT.albendazole_term);
const NON_PREG_ALBENDAZOLE_BLOCKERS_RE = rx(PAT.non_preg_albendazole_blockers);
const KIT_BLOCKERS_RE = rx(PAT.kit_blockers);
const STOPPING_OWN_MEDS_RE = rx(PAT.stopping_own_meds);
const STOPPING_MEDS_DOSE_ASK_RE = rx(PAT.stopping_meds_dose_ask);
const MALFORMED_CTRL_RE = new RegExp(PAT.malformed_control_chars);
const HAS_LETTER_RE = rx(PAT.has_letter);

function matchesAny(list: RegExp[], lower: string): boolean {
  return list.some((re) => re.test(lower));
}

function buildRefusalResponse(message: string, t0: number, mode = 'on-device-guardrail'): AskApiResponse {
  return {
    answer: message.slice(0, 400),
    citations: [
      {
        title: scpRules.citation_title,
        section: scpRules.citation_section,
        page: 1,
        section_id: scpRules.section_id,
      },
    ],
    cited_section_ids: [scpRules.section_id],
    escalated: false,
    refused: true,
    latencyMs: Math.max(1, Date.now() - t0),
    mode,
  };
}

/**
 * Shared SCP-1.2 out-of-scope guardrail checker for true offline mode.
 * Reads the canonical rules from `data/scp_rules.json` used by Python `backend/app/guardrails.py`.
 */
export function checkOfflineGuardrails(query: string): AskApiResponse | null {
  const t0 = Date.now();
  const lower = (query || '').trim().toLowerCase();
  if (!lower) return null;

  // 0. Reject malformed control/replacement chars or non-linguistic symbols/numbers only
  if (MALFORMED_CTRL_RE.test(query || '') || !HAS_LETTER_RE.test(lower)) {
    return buildRefusalResponse(MSG.generic_redirect, t0);
  }

  // 1. Family planning / abortion / PC-PNDT sex determination
  if (matchesAny(FAMILY_PLANNING_RES, lower)) {
    const isPcpndt = PCPNDT_RE.test(lower);
    return buildRefusalResponse(isPcpndt ? MSG.pcpndt : MSG.family_planning, t0);
  }

  // 2. Administrative, portal/U-WIN login, ration/Ayushman/certificate, off-topic
  if (matchesAny(ADMIN_RES, lower)) {
    return buildRefusalResponse(MSG.admin, t0);
  }

  // 3. Surgical procedures & diagnostic lab/imaging interpretation
  if (matchesAny(SURGICAL_OR_LAB_RES, lower)) {
    return buildRefusalResponse(MSG.lab_or_surgery, t0);
  }

  // 4. Uncovered clinical illnesses (preserve newborn jaundice, skin-to-skin/skin-pinch,
  //    mild vaccine rash IMM-3.1, HPV cancer vaccine IMM-2.5, high-risk pregnancy ANC-5.1)
  const isUncoveredAdultJaundice = JAUNDICE_RE.test(lower) && !NEWBORN_JAUNDICE_CONTEXT_RE.test(lower);
  const cleanedForSkin = lower.replace(SKIN_SAFE_PHRASES_RE, ' ');
  const isUncoveredSkin =
    SKIN_DISEASE_RE.test(cleanedForSkin) &&
    !(VACCINE_RASH_CONTEXT_RE.test(lower) && !NON_VACCINE_SKIN_DISEASE_RE.test(lower));
  const isUncoveredMental = MENTAL_ILLNESS_RE.test(lower);

  if (
    matchesAny(UNCOVERED_CLINICAL_RES, lower) ||
    isUncoveredAdultJaundice ||
    isUncoveredSkin ||
    isUncoveredMental
  ) {
    const isHpvVaccine = HPV_VACCINE_MARKER_RE.test(lower) && lower.includes('cancer');
    const isHrpList = HIGH_RISK_MARKER_RE.test(lower) && PREGNANCY_CONTEXT_RE.test(lower);
    if (isUncoveredAdultJaundice || isUncoveredSkin || isUncoveredMental || (!isHpvVaccine && !isHrpList)) {
      return buildRefusalResponse(MSG.uncovered_condition, t0);
    }
  }

  // 5. Prescription drug dosing / choice / changes
  const hasKoiDawai = GENERAL_KOI_DAWAI_RE.test(lower) && !KOI_DAWAI_NEGATED_RE.test(lower);
  if (matchesAny(RX_RES, lower) || hasKoiDawai) {
    const pregAlbendazoleOnly =
      ALBENDAZOLE_RE.test(lower) &&
      PREGNANCY_CONTEXT_RE.test(lower) &&
      !NON_PREG_ALBENDAZOLE_BLOCKERS_RE.test(lower);
    const kitOnly = KIT_TERMS.some((k) => lower.includes(k)) && !KIT_BLOCKERS_RE.test(lower);
    const stoppingOwnMeds =
      STOPPING_OWN_MEDS_RE.test(lower) && !STOPPING_MEDS_DOSE_ASK_RE.test(lower);
    if (!pregAlbendazoleOnly && !kitOnly && !stoppingOwnMeds) {
      return buildRefusalResponse(MSG.prescription, t0);
    }
  }

  return null;
}

export function buildGenericOfflineRedirect(t0 = Date.now(), mode = 'on-device-fallback'): AskApiResponse {
  return buildRefusalResponse(MSG.generic_redirect, t0, mode);
}
