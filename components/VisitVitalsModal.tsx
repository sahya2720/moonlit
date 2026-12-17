import { saveVisitLogToBackend } from '@/services/api';
import { palette, radius, spacing } from '@/theme';
import type { Visit, VisitVitals } from '@/types';
import { router } from 'expo-router';
import { Activity, AlertTriangle, Check, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

function evaluateLocalVitals(v: VisitVitals): string[] {
  const flags: string[] = [];
  if ((v.bpSystolic && v.bpSystolic >= 140) || (v.bpDiastolic && v.bpDiastolic >= 90)) {
    flags.push(`Elevated BP (${v.bpSystolic ?? '-'}/${v.bpDiastolic ?? '-'} mmHg) — check pre-eclampsia/HTN protocol`);
  }
  if (v.tempC !== undefined) {
    if (v.tempC >= 38) flags.push(`High fever (${v.tempC}°C) — assess danger signs / refer to PHC`);
    else if (v.tempC < 36.5) flags.push(`Hypothermia (${v.tempC}°C) — immediate warming & urgent referral`);
  }
  if (v.muacCm !== undefined) {
    if (v.muacCm < 11.5) flags.push(`SAM alert (MUAC ${v.muacCm} cm < 11.5 cm) — refer to NRC/PHC`);
    else if (v.muacCm < 12.5) flags.push(`MAM alert (MUAC ${v.muacCm} cm) — nutrition counselling`);
  }
  if (v.bloodSugar !== undefined && v.bloodSugar >= 200) {
    flags.push(`High blood sugar (${v.bloodSugar} mg/dL) — PHC MO review needed`);
  }
  if (v.hemoglobin !== undefined && v.hemoglobin < 7) {
    flags.push(`Severe anaemia (Hb ${v.hemoglobin} g/dL) — urgent PHC/FRU referral`);
  }
  return flags;
}

export function VisitVitalsModal({
  visit,
  visible,
  onClose,
  onSaved,
}: {
  visit: Visit | null;
  visible: boolean;
  onClose: () => void;
  onSaved: (visitId: string, vitals: VisitVitals, notes: string, dangerFlags: string[]) => void;
}) {
  const [bpSys, setBpSys] = useState('');
  const [bpDia, setBpDia] = useState('');
  const [tempC, setTempC] = useState('');
  const [muacCm, setMuacCm] = useState('');
  const [sugar, setSugar] = useState('');
  const [hb, setHb] = useState('');
  const [weight, setWeight] = useState('');
  const [ifaGiven, setIfaGiven] = useState(false);
  const [breastfeedingOk, setBreastfeedingOk] = useState(false);
  const [cordClean, setCordClean] = useState(false);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [showAllVitals, setShowAllVitals] = useState(false);

  const cohortType = (visit?.type || '').toLowerCase();
  const isAnc = cohortType.includes('anc');
  const isNewborn = cohortType.includes('newborn') || cohortType.includes('hbnc');
  const isGrowth = cohortType.includes('growth') || cohortType.includes('muac') || cohortType.includes('immun');
  const isNcd = cohortType.includes('bp') || cohortType.includes('diabetes');
  const isGeneral = !isAnc && !isNewborn && !isGrowth && !isNcd;

  const showBp = showAllVitals || isAnc || isNcd || isGeneral;
  const showTemp = showAllVitals || isNewborn || isGeneral;
  const showMuac = showAllVitals || isGrowth;
  const showSugar = showAllVitals || isNcd;
  const showHb = showAllVitals || isAnc;
  const showWeight = showAllVitals || isAnc || isGrowth;

  const parsedVitals = useMemo<VisitVitals>(() => {
    const num = (s: string) => {
      const n = parseFloat(s);
      return Number.isFinite(n) ? n : undefined;
    };
    return {
      bpSystolic: num(bpSys),
      bpDiastolic: num(bpDia),
      tempC: num(tempC),
      muacCm: num(muacCm),
      bloodSugar: num(sugar),
      hemoglobin: num(hb),
      weightKg: num(weight),
      ifaTabletsGiven: ifaGiven || undefined,
      breastfeedingOk: breastfeedingOk || undefined,
      cordCleanDry: cordClean || undefined,
    };
  }, [bpSys, bpDia, tempC, muacCm, sugar, hb, weight, ifaGiven, breastfeedingOk, cordClean]);

  const liveFlags = useMemo(() => evaluateLocalVitals(parsedVitals), [parsedVitals]);

  if (!visit) return null;

  const handleSave = async () => {
    setSaving(true);
    const res = await saveVisitLogToBackend({
      id: `VLOG-${visit.id}-${Date.now()}`,
      householdId: visit.householdId,
      memberName: visit.patientName,
      category: visit.type,
      vitals: parsedVitals,
      notes: notes.trim(),
    });
    const flags = res?.dangerFlags ?? liveFlags;
    const vitalsSummary = [
      parsedVitals.bpSystolic ? `BP ${parsedVitals.bpSystolic}/${parsedVitals.bpDiastolic ?? '-'}` : '',
      parsedVitals.tempC ? `Temp ${parsedVitals.tempC}°C` : '',
      parsedVitals.muacCm ? `MUAC ${parsedVitals.muacCm}cm` : '',
      parsedVitals.bloodSugar ? `RBS ${parsedVitals.bloodSugar}` : '',
      parsedVitals.hemoglobin ? `Hb ${parsedVitals.hemoglobin}` : '',
      notes.trim(),
    ]
      .filter(Boolean)
      .join(' · ');

    onSaved(visit.id, parsedVitals, vitalsSummary, flags);
    setSaving(false);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.iconBox}>
                <Activity size={16} color={palette.primary} strokeWidth={2.2} />
              </View>
              <View>
                <Text style={styles.title}>Log Visit Vitals & Checklist</Text>
                <Text style={styles.subtitle}>
                  {visit.patientName} · {visit.type} ({visit.village})
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={18} color={palette.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
            <View style={styles.grid}>
              {showBp && (
                <>
                  <View style={styles.field}>
                    <Text style={styles.label}>BP Systolic (mmHg)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      placeholder="120"
                      placeholderTextColor={palette.textTertiary}
                      value={bpSys}
                      onChangeText={setBpSys}
                    />
                  </View>
                  <View style={styles.field}>
                    <Text style={styles.label}>BP Diastolic (mmHg)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      placeholder="80"
                      placeholderTextColor={palette.textTertiary}
                      value={bpDia}
                      onChangeText={setBpDia}
                    />
                  </View>
                </>
              )}
              {showTemp && (
                <View style={styles.field}>
                  <Text style={styles.label}>Temp (°C)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    placeholder="37.0"
                    placeholderTextColor={palette.textTertiary}
                    value={tempC}
                    onChangeText={setTempC}
                  />
                </View>
              )}
              {showMuac && (
                <View style={styles.field}>
                  <Text style={styles.label}>MUAC (cm)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    placeholder="13.0"
                    placeholderTextColor={palette.textTertiary}
                    value={muacCm}
                    onChangeText={setMuacCm}
                  />
                </View>
              )}
              {showSugar && (
                <View style={styles.field}>
                  <Text style={styles.label}>Blood Sugar (mg/dL)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    placeholder="110"
                    placeholderTextColor={palette.textTertiary}
                    value={sugar}
                    onChangeText={setSugar}
                  />
                </View>
              )}
              {showHb && (
                <View style={styles.field}>
                  <Text style={styles.label}>Hb (g/dL)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    placeholder="11.5"
                    placeholderTextColor={palette.textTertiary}
                    value={hb}
                    onChangeText={setHb}
                  />
                </View>
              )}
              {showWeight && (
                <View style={styles.field}>
                  <Text style={styles.label}>Weight (kg)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    placeholder="Optional"
                    placeholderTextColor={palette.textTertiary}
                    value={weight}
                    onChangeText={setWeight}
                  />
                </View>
              )}
            </View>

            <TouchableOpacity
              style={{ alignSelf: 'flex-start', paddingVertical: 8 }}
              onPress={() => setShowAllVitals((v) => !v)}
              accessibilityRole="button"
            >
              <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans-Bold', color: palette.primary }}>
                {showAllVitals ? 'Show cohort vitals only' : '+ Add more vitals (BP, Temp, MUAC, Sugar, Hb)'}
              </Text>
            </TouchableOpacity>

            <Text style={[styles.label, { marginTop: 10, marginBottom: 6 }]}>Field Checklist</Text>
            <View style={styles.checkRow}>
              {[
                { label: 'IFA Tablets Given', val: ifaGiven, set: setIfaGiven },
                { label: 'Breastfeeding OK', val: breastfeedingOk, set: setBreastfeedingOk },
                { label: 'Cord Clean & Dry', val: cordClean, set: setCordClean },
              ].map((c) => (
                <TouchableOpacity
                  key={c.label}
                  style={[styles.checkPill, c.val && styles.checkPillActive]}
                  onPress={() => c.set(!c.val)}
                >
                  {c.val ? <Check size={12} color="#FFFFFF" /> : null}
                  <Text style={[styles.checkText, c.val && { color: '#FFFFFF' }]}>{c.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {liveFlags.length > 0 && (
              <View style={styles.alertBox}>
                <View style={styles.alertHeader}>
                  <AlertTriangle size={14} color="#DC2626" />
                  <Text style={styles.alertTitle}>Automatic Clinical Danger Alert</Text>
                </View>
                {liveFlags.map((f, i) => (
                  <Text key={i} style={styles.alertText}>
                    • {f}
                  </Text>
                ))}
                <TouchableOpacity
                  style={styles.escalateBtn}
                  onPress={() => {
                    onClose();
                    router.push({
                      pathname: '/(tabs)/assistant',
                      params: {
                        householdId: visit.householdId,
                        memberName: visit.patientName,
                        prefill: liveFlags[0],
                      },
                    });
                  }}
                >
                  <Text style={styles.escalateBtnText}>Review with AI Triage Agent</Text>
                </TouchableOpacity>
              </View>
            )}

            <View style={[styles.fieldFull, { marginTop: 10 }]}>
              <Text style={styles.label}>Visit Notes</Text>
              <TextInput
                style={[styles.input, { minHeight: 60, textAlignVertical: 'top' }]}
                multiline
                placeholder="Counselling given, follow-up observations..."
                placeholderTextColor={palette.textTertiary}
                value={notes}
                onChangeText={setNotes}
              />
            </View>
          </ScrollView>

          <TouchableOpacity
            style={[styles.saveBtn, saving && { opacity: 0.6 }]}
            disabled={saving}
            onPress={() => void handleSave()}
          >
            <Text style={styles.saveBtnText}>
              {saving ? 'Saving to SQLite...' : 'Save Vitals & Complete Visit'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: palette.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: spacing.lg,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 15, fontFamily: 'PlusJakartaSans-Bold', color: palette.textPrimary },
  subtitle: { fontSize: 11, fontFamily: 'PlusJakartaSans-Medium', color: palette.textTertiary },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  field: { width: '48%' },
  fieldFull: { width: '100%', marginTop: 8 },
  label: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textSecondary,
    marginBottom: 4,
  },
  input: {
    backgroundColor: palette.background,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textPrimary,
  },
  checkRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  checkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: palette.surfaceMuted,
    borderWidth: 1,
    borderColor: palette.border,
  },
  checkPillActive: {
    backgroundColor: palette.primary,
    borderColor: palette.primary,
  },
  checkText: { fontSize: 11, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textSecondary },
  alertBox: {
    marginTop: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radius.md,
    padding: 10,
    gap: 4,
  },
  alertHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  alertTitle: { fontSize: 12, fontFamily: 'PlusJakartaSans-Bold', color: '#991B1B' },
  alertText: { fontSize: 11, fontFamily: 'PlusJakartaSans-Medium', color: '#7F1D1D' },
  escalateBtn: {
    marginTop: 6,
    alignSelf: 'flex-start',
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  escalateBtnText: { fontSize: 11, fontFamily: 'PlusJakartaSans-Bold', color: '#FFFFFF' },
  saveBtn: {
    marginTop: spacing.md,
    backgroundColor: palette.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveBtnText: { fontSize: 14, fontFamily: 'PlusJakartaSans-Bold', color: '#FFFFFF' },
});
