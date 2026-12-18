import { BackButtonRow, Card, Chip, EmergencyIcon, PrimaryButton, ScreenHeader } from '@/components/ui';
import { CHANDRAPURI_VILLAGES } from '@/data/households';
import { emergencyCategories, HC05_FIRST_AID_RULES } from '@/data/protocols';
import { t } from '@/data/i18n';
import { askProtocolAssistant, type AskApiResponse } from '@/services/api';
import { palette, radius, spacing } from '@/theme';
import { useAppStore } from '@/store/appStore';
import { router } from 'expo-router';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  PhoneCall,
  ShieldCheck,
  Siren,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

let emergencyRefSeq = 0;
function nextEmergencyReferralId(): string {
  emergencyRefSeq += 1;
  return `REF-EMG-${Date.now()}-${emergencyRefSeq}`;
}

export default function EmergencyScreen() {
  const { addReferral, isOnline, markBackendUnreachable, scopedHouseholds, households, activeAsha, language } =
    useAppStore();

  const [selected, setSelected] = useState<string | null>(null);
  const [checkedSigns, setCheckedSigns] = useState<string[]>([]);
  const [hhSearch, setHhSearch] = useState('');
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string | undefined>(undefined);
  const [patientName, setPatientName] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [village, setVillage] = useState(() => activeAsha.villages[0] ?? 'Amrapur');
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);

  const [triageQuery, setTriageQuery] = useState('');
  const [checkingTriage, setCheckingTriage] = useState(false);
  const [triageResult, setTriageResult] = useState<AskApiResponse | null>(null);

  const createdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevAshaIdRef = useRef<string>(activeAsha.id);

  useEffect(() => {
    if (prevAshaIdRef.current === activeAsha.id) return;
    prevAshaIdRef.current = activeAsha.id;
    setSelected(null);
    setCheckedSigns([]);
    setHhSearch('');
    setSelectedHouseholdId(undefined);
    setPatientName('');
    setPatientAge('');
    setVillage(activeAsha.villages[0] ?? 'Amrapur');
    setFormError(null);
    setTriageQuery('');
    setTriageResult(null);
  }, [activeAsha.id, activeAsha.villages]);

  useEffect(() => {
    return () => {
      if (createdTimerRef.current) clearTimeout(createdTimerRef.current);
    };
  }, []);

  const category = emergencyCategories.find((c) => c.id === selected);

  const matchingHouseholds = useMemo(() => {
    const q = hhSearch.trim().toLowerCase();
    const pool = q ? households : scopedHouseholds.length > 0 ? scopedHouseholds : households;
    if (!q) return pool.slice(0, 6);
    return pool
      .filter(
        (h) =>
          (h.headName?.toLowerCase().includes(q) ?? false) ||
          h.familyName.toLowerCase().includes(q) ||
          h.village.toLowerCase().includes(q) ||
          h.id.toLowerCase().includes(q) ||
          h.members.some((m) => m.name.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [hhSearch, households, scopedHouseholds]);

  const selectCategory = (id: string) => {
    if (selected === id) {
      setSelected(null);
      setCheckedSigns([]);
      return;
    }
    const cat = emergencyCategories.find((c) => c.id === id);
    setSelected(id);
    setCheckedSigns(cat?.signs[0] ? [cat.signs[0]] : []);
    setFormError(null);
    if (!village.trim()) {
      setVillage(activeAsha.villages[0] ?? 'Amrapur');
    }
  };

  const toggleSign = (sign: string) => {
    setCheckedSigns((prev) =>
      prev.includes(sign) ? prev.filter((s) => s !== sign) : [...prev, sign]
    );
  };

  const runSymptomCheck = async () => {
    const q = triageQuery.trim();
    if (!q || checkingTriage) return;
    setCheckingTriage(true);
    try {
      const res = await askProtocolAssistant(q, language, isOnline);
      if (isOnline && res.mode?.startsWith('on-device')) {
        markBackendUnreachable();
      }
      setTriageResult(res);
    } finally {
      setCheckingTriage(false);
    }
  };

  const createReferral = () => {
    if (!category) return;
    if (!patientName.trim()) {
      setFormError('Please select a patient/family or enter the patient name.');
      return;
    }
    const signsToLog = checkedSigns.length > 0 ? checkedSigns : [category.signs[0]];
    setFormError(null);
    addReferral({
      id: nextEmergencyReferralId(),
      patientName: patientName.trim(),
      age: Number(patientAge.trim()) || 0,
      householdId: selectedHouseholdId,
      village: village.trim() || activeAsha.villages[0] || 'Amrapur',
      reason: `${category.title} (${category.sectionCode ?? 'ESC'}): ${signsToLog.join('; ')}`,
      category: category.sectionCode ? `${category.sectionCode} Emergency` : 'Emergency',
      priority: 'high',
      status: isOnline ? 'pending' : 'queued',
      destination: category.destination,
      createdAt: new Date().toISOString().slice(0, 10),
      notes: 'Urgent ESC-1..6 referral initiated — call 108/102 immediately.',
    });
    setCreated(true);
    setSelected(null);
    setCheckedSigns([]);
    setSelectedHouseholdId(undefined);
    setPatientName('');
    setPatientAge('');
    setVillage(activeAsha.villages[0] ?? 'Amrapur');
    if (createdTimerRef.current) clearTimeout(createdTimerRef.current);
    createdTimerRef.current = setTimeout(() => setCreated(false), 6000);
  };

  const orderedVillages = useMemo(() => {
    const rest = CHANDRAPURI_VILLAGES.filter((v) => !activeAsha.villages.includes(v));
    return [...activeAsha.villages, ...rest];
  }, [activeAsha.villages]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FEF2F2' }} edges={['top']}>
      <ScreenHeader
        title={t('emergencyTitle', language)}
        subtitle="Immediate referral — check danger signs first, never delay transport"
        icon={<Siren size={22} color="#FFFFFF" strokeWidth={2} />}
        danger
      />
      <BackButtonRow label="Back" fallback="/" />

      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <View style={styles.transportRow}>
          <TouchableOpacity
            style={styles.callBtnPrimary}
            activeOpacity={0.85}
            onPress={() => {
              void Linking.openURL('tel:108').catch(() => {});
            }}
          >
            <PhoneCall size={16} color="#FFFFFF" strokeWidth={2.2} />
            <Text style={styles.callBtnPrimaryText}>Call 108 Ambulance</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.callBtnSecondary}
            activeOpacity={0.85}
            onPress={() => {
              void Linking.openURL('tel:102').catch(() => {});
            }}
          >
            <PhoneCall size={16} color="#991B1B" strokeWidth={2.2} />
            <Text style={styles.callBtnSecondaryText}>Call 102 (JSSK)</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.warningBanner}>
          <AlertTriangle size={18} color="#B91C1C" strokeWidth={2} />
          <Text style={styles.warningText}>
            ESC-1.1 / ESC-1.2: If even ONE danger sign is present (or you are unsure), treat as
            present and refer immediately the same day. Even if fits or bleeding stopped, still refer.
          </Text>
        </View>

        <Card style={styles.triageCard}>
          <View style={styles.triageTitleRow}>
            <Activity size={16} color="#B91C1C" strokeWidth={2.2} />
            <Text style={styles.triageTitle}>Quick Symptom Check (HC05 ESC Gate)</Text>
          </View>
          <View style={styles.triageInputRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="e.g. pasli chalna in newborn, BP 164/112, khoon beh raha…"
              placeholderTextColor={palette.textTertiary}
              value={triageQuery}
              onChangeText={setTriageQuery}
              onSubmitEditing={() => void runSymptomCheck()}
            />
            <TouchableOpacity
              style={[styles.checkGateBtn, (!triageQuery.trim() || checkingTriage) && { opacity: 0.5 }]}
              disabled={!triageQuery.trim() || checkingTriage}
              onPress={() => void runSymptomCheck()}
              activeOpacity={0.85}
            >
              {checkingTriage ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.checkGateText}>Check</Text>
              )}
            </TouchableOpacity>
          </View>

          {triageResult && (
            <View
              style={[
                styles.triageOutcome,
                triageResult.escalated
                  ? { backgroundColor: '#FEE2E2', borderColor: '#DC2626' }
                  : { backgroundColor: '#F5F3FF', borderColor: palette.border },
              ]}
            >
              <Text
                style={[
                  styles.triageOutcomeTitle,
                  { color: triageResult.escalated ? '#991B1B' : palette.primaryDark },
                ]}
              >
                {triageResult.escalated
                  ? `ESCALATE (${triageResult.cited_section_ids?.join(', ') || 'ESC'}) — ${
                      triageResult.destination || 'REFER IMMEDIATELY'
                    }`
                  : triageResult.refused
                    ? 'OUT OF SCOPE (SCP-1.2) — Consult PHC MO / ANM'
                    : `Protocol Response (${triageResult.cited_section_ids?.join(', ') || 'HC05'})`}
              </Text>
              <Text style={styles.triageOutcomeBody}>{triageResult.answer}</Text>
              {triageResult.smsDraft ? (
                <Text style={styles.triageSms}>SMS: {triageResult.smsDraft}</Text>
              ) : null}
            </View>
          )}
        </Card>

        <Card style={styles.firstAidCard}>
          <Text style={styles.firstAidTitle}>ESC-1.3 · While Arranging Transport</Text>
          {HC05_FIRST_AID_RULES.map((rule) => (
            <Text key={rule} style={styles.firstAidItem}>
              • {rule}
            </Text>
          ))}
        </Card>

        <Text style={styles.sectionLabel}>HC05 DANGER-SIGN CATEGORIES (ESC-1 TO ESC-6)</Text>
        {emergencyCategories.map((c) => {
          const active = selected === c.id;
          return (
            <Card
              key={c.id}
              style={[styles.categoryCard, active && { borderColor: '#DC2626', borderWidth: 2 }]}
            >
              <View style={styles.categoryRow}>
                <View style={styles.categoryIcon}>
                  <EmergencyGlyph name={c.icon} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.categoryTopBadges}>
                    {c.sectionCode ? (
                      <View style={styles.escBadge}>
                        <Text style={styles.escBadgeText}>{c.sectionCode}</Text>
                      </View>
                    ) : null}
                    {c.transport ? (
                      <View style={styles.transportBadge}>
                        <Text style={styles.transportBadgeText}>{c.transport}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.categoryTitle}>{c.title}</Text>
                  <Text style={styles.categoryDesc}>{c.description}</Text>
                </View>
              </View>

              <View style={styles.signsWrap}>
                {c.signs.map((s) => {
                  const isChecked = active && checkedSigns.includes(s);
                  return (
                    <TouchableOpacity
                      key={s}
                      disabled={!active}
                      onPress={() => toggleSign(s)}
                      activeOpacity={0.8}
                      style={[styles.signChip, isChecked && styles.signChipSelected]}
                    >
                      {isChecked ? <Check size={11} color="#FFFFFF" strokeWidth={2.5} /> : null}
                      <Text style={[styles.signChipText, isChecked && { color: '#FFFFFF' }]}>{s}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.actionBox}>
                <ShieldCheck size={15} color="#B91C1C" strokeWidth={2} />
                <Text style={styles.actionText}>{c.action}</Text>
              </View>
              <View style={styles.destinationRow}>
                <PhoneCall size={15} color="#DC2626" strokeWidth={2} />
                <Text style={styles.destinationText}>{c.destination}</Text>
              </View>

              {active && (
                <View style={styles.referralForm}>
                  <Text style={styles.formHint}>
                    Tap observed sign chips above, pick a Chandrapuri family (optional), and log referral:
                  </Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Filter family / member name or ID…"
                    placeholderTextColor={palette.textTertiary}
                    value={hhSearch}
                    onChangeText={setHhSearch}
                  />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    {matchingHouseholds.map((hh) => {
                      const primary = hh.members.find((m) => m.highRisk) ?? hh.members[0];
                      return (
                        <Chip
                          key={hh.id}
                          label={`${hh.headName || hh.familyName} (${hh.village})`}
                          active={selectedHouseholdId === hh.id}
                          tone="red"
                          onPress={() => {
                            setSelectedHouseholdId(hh.id);
                            setVillage(hh.village);
                            if (primary) {
                              setPatientName(primary.name);
                              setPatientAge(primary.age ? String(primary.age) : '');
                            }
                            if (formError) setFormError(null);
                          }}
                        />
                      );
                    })}
                  </ScrollView>

                  {selectedHouseholdId ? (
                    <View style={styles.memberChipsRow}>
                      {households
                        .find((h) => h.id === selectedHouseholdId)
                        ?.members.map((m) => (
                          <Chip
                            key={m.id}
                            label={`${m.name} (${m.age}y)`}
                            active={patientName === m.name}
                            tone="red"
                            onPress={() => {
                              setPatientName(m.name);
                              setPatientAge(m.age ? String(m.age) : '');
                              if (formError) setFormError(null);
                            }}
                          />
                        ))}
                    </View>
                  ) : null}

                  <Text style={styles.formLabel}>Patient name *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Sunita Devi"
                    placeholderTextColor={palette.textTertiary}
                    value={patientName}
                    onChangeText={(v) => {
                      setPatientName(v);
                      if (formError) setFormError(null);
                    }}
                  />
                  <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      placeholder="Age (yrs)"
                      placeholderTextColor={palette.textTertiary}
                      keyboardType="numeric"
                      value={patientAge}
                      onChangeText={setPatientAge}
                    />
                    <TextInput
                      style={[styles.input, { flex: 2 }]}
                      placeholder="Village"
                      placeholderTextColor={palette.textTertiary}
                      value={village}
                      onChangeText={setVillage}
                    />
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    {orderedVillages.map((v) => (
                      <Chip key={v} label={v} active={village === v} onPress={() => setVillage(v)} />
                    ))}
                  </ScrollView>
                  {formError ? <Text style={styles.formError}>{formError}</Text> : null}
                  <PrimaryButton label="Create Urgent Referral" small danger onPress={createReferral} />
                </View>
              )}

              <View style={styles.cardActionsRow}>
                <TouchableOpacity
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  activeOpacity={0.85}
                  onPress={() => selectCategory(c.id)}
                >
                  <Text style={styles.secondaryBtnText}>
                    {active ? 'Close Referral Form' : 'Immediate Referral →'}
                  </Text>
                  {!active && <ArrowRight size={15} color="#B91C1C" strokeWidth={2} />}
                </TouchableOpacity>
                {c.checkQuery ? (
                  <TouchableOpacity
                    style={styles.askAssistBtn}
                    activeOpacity={0.85}
                    onPress={() =>
                      router.push({
                        pathname: '/(tabs)/assistant',
                        params: { prefill: c.checkQuery },
                      })
                    }
                  >
                    <Bot size={14} color={palette.primaryDark} strokeWidth={2} />
                    <Text style={styles.askAssistText}>Protocol</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </Card>
          );
        })}

        {created && (
          <TouchableOpacity
            style={styles.createdBanner}
            activeOpacity={0.85}
            onPress={() => router.push('/(tabs)/referrals')}
          >
            <ShieldCheck size={16} color="#FFFFFF" strokeWidth={2} />
            <Text style={styles.createdText}>
              Urgent referral logged &amp; queued for sync. Tap to open Referrals →
            </Text>
          </TouchableOpacity>
        )}

        <View style={{ height: spacing.xl }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function EmergencyGlyph({ name }: { name: string }) {
  return <EmergencyIcon name={name} color="#DC2626" size={20} />;
}

const styles = StyleSheet.create({
  list: { padding: spacing.lg, paddingTop: spacing.md },
  transportRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  callBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    paddingVertical: 12,
    borderRadius: 12,
  },
  callBtnPrimaryText: {
    fontSize: 13,
    fontFamily: 'Inter-Bold',
    color: '#FFFFFF',
  },
  callBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#DC2626',
    paddingVertical: 12,
    borderRadius: 12,
  },
  callBtnSecondaryText: {
    fontSize: 13,
    fontFamily: 'Inter-Bold',
    color: '#991B1B',
  },
  warningBanner: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: '#FEE2E2',
    marginBottom: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderLeftWidth: 4,
    borderLeftColor: '#DC2626',
    alignItems: 'flex-start',
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    fontFamily: 'Inter-Medium',
    color: '#991B1B',
    lineHeight: 18,
  },
  triageCard: {
    marginBottom: spacing.sm,
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  triageTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  triageTitle: {
    fontSize: 13,
    fontFamily: 'Inter-Bold',
    color: '#991B1B',
  },
  triageInputRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    alignItems: 'center',
  },
  checkGateBtn: {
    backgroundColor: '#B91C1C',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
    minWidth: 68,
    alignItems: 'center',
  },
  checkGateText: {
    fontSize: 12,
    fontFamily: 'Inter-Bold',
    color: '#FFFFFF',
  },
  triageOutcome: {
    padding: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: 4,
  },
  triageOutcomeTitle: {
    fontSize: 12,
    fontFamily: 'Inter-Bold',
  },
  triageOutcomeBody: {
    fontSize: 12,
    fontFamily: 'Inter-Regular',
    color: palette.textPrimary,
    lineHeight: 17,
  },
  triageSms: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
    color: '#991B1B',
  },
  firstAidCard: {
    marginBottom: spacing.md,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 4,
  },
  firstAidTitle: {
    fontSize: 12,
    fontFamily: 'Inter-Bold',
    color: '#92400E',
    marginBottom: 2,
  },
  firstAidItem: {
    fontSize: 11,
    fontFamily: 'Inter-Regular',
    color: '#78350F',
    lineHeight: 17,
  },
  sectionLabel: {
    fontSize: 11,
    fontFamily: 'Inter-Bold',
    color: '#B91C1C',
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  categoryCard: { marginBottom: spacing.md },
  categoryRow: { flexDirection: 'row', gap: spacing.sm },
  categoryIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryTopBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  escBadge: {
    backgroundColor: '#991B1B',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  escBadgeText: {
    fontSize: 10,
    fontFamily: 'Inter-Bold',
    color: '#FFFFFF',
  },
  transportBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  transportBadgeText: {
    fontSize: 10,
    fontFamily: 'Inter-Bold',
    color: '#92400E',
  },
  categoryTitle: { fontSize: 15, fontFamily: 'Inter-SemiBold', color: '#991B1B' },
  categoryDesc: {
    fontSize: 12,
    fontFamily: 'Inter-Regular',
    color: palette.textSecondary,
    marginTop: 2,
    lineHeight: 17,
  },
  signsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: spacing.sm },
  signChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  signChipSelected: {
    backgroundColor: '#DC2626',
  },
  signChipText: { fontSize: 11, fontFamily: 'Inter-Medium', color: '#B91C1C' },
  actionBox: {
    flexDirection: 'row',
    gap: spacing.xs,
    backgroundColor: '#FEF2F2',
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginTop: spacing.sm,
    alignItems: 'flex-start',
  },
  actionText: {
    flex: 1,
    fontSize: 12,
    fontFamily: 'Inter-Regular',
    color: '#7F1D1D',
    lineHeight: 18,
  },
  destinationRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm },
  destinationText: { fontSize: 12, fontFamily: 'Inter-SemiBold', color: '#DC2626', flex: 1 },
  referralForm: {
    marginTop: spacing.md,
    backgroundColor: '#F5F3FF',
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  formHint: {
    fontSize: 11,
    fontFamily: 'Inter-Medium',
    color: palette.primaryDark,
  },
  memberChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  formLabel: { fontSize: 12, fontFamily: 'Inter-SemiBold', color: palette.textPrimary, marginTop: 4 },
  formError: { fontSize: 12, fontFamily: 'Inter-SemiBold', color: '#B91C1C' },
  input: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: 'Inter-Regular',
    color: palette.textPrimary,
  },
  cardActionsRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1.5,
    borderColor: '#DC2626',
    borderRadius: 10,
    paddingVertical: 10,
  },
  secondaryBtnText: { fontSize: 13, fontFamily: 'Inter-SemiBold', color: '#B91C1C' },
  askAssistBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#EEF2FF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  askAssistText: {
    fontSize: 12,
    fontFamily: 'Inter-SemiBold',
    color: palette.primaryDark,
  },
  createdBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: palette.primary,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  createdText: { color: '#FFFFFF', fontSize: 12, fontFamily: 'Inter-SemiBold', flex: 1 },
});
