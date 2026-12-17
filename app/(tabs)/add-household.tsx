import { BackButtonRow, Chip, PrimaryButton, ScreenHeader, SectionTitle } from '@/components/ui';
import { CHANDRAPURI_VILLAGES } from '@/data/households';
import { palette, radius, spacing } from '@/theme';
import { useAppStore } from '@/store/appStore';
import type { Gender, Patient } from '@/types';
import { router } from 'expo-router';
import { Check, UserPlus } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

let hhSeq = 0;
function nextHouseholdId(): string {
  hhSeq += 1;
  return `HH-LOCAL-${Date.now()}-${hhSeq}`;
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  keyboardType,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  keyboardType?: 'default' | 'numeric' | 'phone-pad';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={palette.textTertiary}
        keyboardType={keyboardType}
      />
    </View>
  );
}

export default function AddHouseholdScreen() {
  const { addHousehold, activeAsha } = useAppStore();
  const [familyName, setFamilyName] = useState('');
  const [village, setVillage] = useState(() => activeAsha.villages[0] ?? 'Amrapur');
  const [houseNumber, setHouseNumber] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberAge, setMemberAge] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState<Gender>('Female');
  const [isPregnant, setIsPregnant] = useState(false);
  const [pregnancyWeek, setPregnancyWeek] = useState('');
  const [hasHtn, setHasHtn] = useState(false);
  const [hasDm, setHasDm] = useState(false);

  const [includeChild, setIncludeChild] = useState(false);
  const [childName, setChildName] = useState('');
  const [childMonths, setChildMonths] = useState('');
  const [childGender, setChildGender] = useState<'Female' | 'Male'>('Female');

  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resetForm = () => {
    setFamilyName('');
    setVillage(activeAsha.villages[0] ?? 'Amrapur');
    setHouseNumber('');
    setMemberName('');
    setMemberAge('');
    setPhone('');
    setGender('Female');
    setIsPregnant(false);
    setPregnancyWeek('');
    setHasHtn(false);
    setHasDm(false);
    setIncludeChild(false);
    setChildName('');
    setChildMonths('');
    setChildGender('Female');
    setFormError(null);
    setSaved(false);
  };

  useEffect(() => {
    return () => {
      if (navTimerRef.current) clearTimeout(navTimerRef.current);
    };
  }, []);

  const orderedVillages = useMemo(() => {
    const rest = CHANDRAPURI_VILLAGES.filter((v) => !activeAsha.villages.includes(v));
    return [...activeAsha.villages, ...rest];
  }, [activeAsha.villages]);

  const save = () => {
    const parsedAge = Number(memberAge.trim());
    if (
      !familyName.trim() ||
      !village.trim() ||
      !memberName.trim() ||
      !memberAge.trim() ||
      Number.isNaN(parsedAge) ||
      parsedAge < 0 ||
      parsedAge > 120
    ) {
      setFormError('Please fill Family surname, Village, Member name, and a valid Age (0-120).');
      return;
    }

    const pregnantFlag = gender === 'Female' && isPregnant;
    let parsedWeek: number | undefined;
    if (pregnantFlag && pregnancyWeek.trim()) {
      const wk = Number(pregnancyWeek.trim());
      if (Number.isNaN(wk) || wk < 1 || wk > 42) {
        setFormError('Gestation week must be between 1 and 42.');
        return;
      }
      parsedWeek = Math.round(wk);
    }

    let parsedChildMonths: number | undefined;
    if (includeChild) {
      const cm = Number(childMonths.trim());
      if (!childName.trim() || !childMonths.trim() || Number.isNaN(cm) || cm < 0 || cm > 59) {
        setFormError('Enter Child name and age in months (0-59), or turn off Child Under 5.');
        return;
      }
      parsedChildMonths = Math.round(cm);
    }

    setFormError(null);
    const id = nextHouseholdId();
    const diseases: string[] = [];
    if (hasHtn) diseases.push('Hypertension');
    if (hasDm) diseases.push('Diabetes');

    const pendingActivities: string[] = [];
    if (pregnantFlag) {
      pendingActivities.push(parsedWeek ? `ANC checkup (Wk ${parsedWeek})` : 'ANC registration / checkup due');
    }
    if (diseases.length > 0) {
      pendingActivities.push(`${diseases.join(' / ')} monthly follow-up`);
    }

    const headMember: Patient = {
      id: `${id}-1`,
      name: memberName.trim(),
      age: Math.round(parsedAge),
      gender,
      relation: 'Head of family',
      phone: phone.trim() || undefined,
      isPregnant: pregnantFlag || undefined,
      pregnancyWeek: parsedWeek,
      chronicDiseases: diseases.length ? diseases : undefined,
      highRisk: pregnantFlag || undefined,
      lastVisit: '2026-10-26',
    };

    const members: Patient[] = [headMember];
    let hhHighRisk = pregnantFlag;

    if (includeChild && parsedChildMonths !== undefined) {
      const isNewborn = parsedChildMonths <= 1;
      if (isNewborn) {
        hhHighRisk = true;
        pendingActivities.push('Newborn HBNC & birth vaccine check');
      } else {
        pendingActivities.push(`Child immunisation / MUAC check (${parsedChildMonths}m)`);
      }
      members.push({
        id: `${id}-2`,
        name: childName.trim(),
        age: Math.floor(parsedChildMonths / 12),
        gender: childGender,
        relation: childGender === 'Female' ? 'Daughter' : 'Son',
        childAgeMonths: parsedChildMonths,
        highRisk: isNewborn || undefined,
        riskReason: isNewborn ? 'Newborn in HBNC follow-up window' : undefined,
        lastVisit: '2026-10-26',
      });
    }

    addHousehold({
      id,
      familyName: familyName.trim(),
      headName: memberName.trim(),
      village: village.trim(),
      block: 'Chandrapuri',
      houseNumber: houseNumber.trim() || 'New',
      ashaId: activeAsha.id,
      highRisk: hhHighRisk,
      lastVisit: '2026-10-26',
      pendingActivities,
      members,
    });

    setSaved(true);
    if (navTimerRef.current) clearTimeout(navTimerRef.current);
    navTimerRef.current = setTimeout(() => {
      resetForm();
      router.replace('/(tabs)/households');
    }, 500);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }} edges={['top']}>
      <ScreenHeader
        title="Register Household"
        subtitle={`Chandrapuri Block · ASHA ${activeAsha.name.split(' ')[0]} (${activeAsha.id})`}
        icon={<UserPlus size={22} color="#FFFFFF" strokeWidth={2} />}
      />
      <BackButtonRow label="Back" fallback="/(tabs)/households" />

      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        <View style={styles.sectionWrap}>
          <SectionTitle>Household Details</SectionTitle>
        </View>
        <Card>
          <Field label="Family surname *" value={familyName} onChange={setFamilyName} placeholder="e.g. Devi" />
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Village * (tap assigned village or type below)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4, marginBottom: 6 }}>
              {orderedVillages.map((v) => (
                <Chip key={v} label={v} active={village === v} onPress={() => setVillage(v)} />
              ))}
            </ScrollView>
            <TextInput
              style={styles.input}
              value={village}
              onChangeText={setVillage}
              placeholder="e.g. Amrapur"
              placeholderTextColor={palette.textTertiary}
            />
          </View>
          <Field label="House number" value={houseNumber} onChange={setHouseNumber} placeholder="e.g. A-18" />
        </Card>

        <View style={styles.sectionWrap}>
          <SectionTitle>Primary Adult / Head of Family</SectionTitle>
        </View>
        <Card>
          <Field label="Full name *" value={memberName} onChange={setMemberName} placeholder="e.g. Sunita Devi" />
          <Field
            label="Age (years) *"
            value={memberAge}
            onChange={setMemberAge}
            placeholder="e.g. 26"
            keyboardType="numeric"
          />
          <Field
            label="Phone number (optional)"
            value={phone}
            onChange={setPhone}
            placeholder="e.g. 98765 43210"
            keyboardType="phone-pad"
          />
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Gender</Text>
            <View style={{ flexDirection: 'row', marginTop: 4 }}>
              {(['Female', 'Male', 'Other'] as const).map((g) => (
                <Chip
                  key={g}
                  label={g}
                  active={gender === g}
                  onPress={() => {
                    setGender(g);
                    if (g !== 'Female') {
                      setIsPregnant(false);
                      setPregnancyWeek('');
                    }
                  }}
                />
              ))}
            </View>
          </View>

          {gender === 'Female' && (
            <>
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchLabel}>Currently pregnant</Text>
                  <Text style={styles.switchHint}>Flags household for ANC follow-up</Text>
                </View>
                <Switch
                  value={isPregnant}
                  onValueChange={setIsPregnant}
                  trackColor={{ false: palette.border, true: palette.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>
              {isPregnant && (
                <Field
                  label="Gestation week (optional, 1-42)"
                  value={pregnancyWeek}
                  onChange={setPregnancyWeek}
                  placeholder="e.g. 24"
                  keyboardType="numeric"
                />
              )}
            </>
          )}

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Chronic NCD Conditions (optional)</Text>
            <View style={{ flexDirection: 'row', marginTop: 4 }}>
              <Chip label="Hypertension (HTN)" active={hasHtn} onPress={() => setHasHtn((p) => !p)} />
              <Chip label="Diabetes (DM)" active={hasDm} onPress={() => setHasDm((p) => !p)} />
            </View>
          </View>
        </Card>

        <View style={styles.sectionWrap}>
          <SectionTitle>Infant / Child Under 5 (Optional)</SectionTitle>
        </View>
        <Card>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchLabel}>Include child / newborn in family</Text>
              <Text style={styles.switchHint}>Tracks HBNC, immunisation, and MUAC cohort</Text>
            </View>
            <Switch
              value={includeChild}
              onValueChange={setIncludeChild}
              trackColor={{ false: palette.border, true: palette.primary }}
              thumbColor="#FFFFFF"
            />
          </View>
          {includeChild && (
            <>
              <Field
                label="Child full name *"
                value={childName}
                onChange={setChildName}
                placeholder="e.g. Aarav Kumar"
              />
              <Field
                label="Age in months (0-59) *"
                value={childMonths}
                onChange={setChildMonths}
                placeholder="e.g. 4"
                keyboardType="numeric"
              />
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Child gender</Text>
                <View style={{ flexDirection: 'row', marginTop: 4 }}>
                  {(['Female', 'Male'] as const).map((g) => (
                    <Chip
                      key={g}
                      label={g}
                      active={childGender === g}
                      onPress={() => setChildGender(g)}
                    />
                  ))}
                </View>
              </View>
            </>
          )}
        </Card>

        {formError && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{formError}</Text>
          </View>
        )}

        {saved && (
          <View style={styles.savedBanner}>
            <Check size={16} color={palette.primary} strokeWidth={2.5} />
            <Text style={styles.savedText}>
              Household registered on device and queued for backend sync.
            </Text>
          </View>
        )}

        <PrimaryButton
          label={saved ? 'Saved!' : 'Save Household'}
          onPress={saved ? undefined : save}
          style={{ marginTop: spacing.lg }}
        />
        <Text style={styles.note}>
          Stored locally in AsyncStorage and synced to the Chandrapuri backend register when online.
        </Text>
        <View style={{ height: spacing.xl }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

const styles = StyleSheet.create({
  sectionWrap: { marginTop: -4 },
  form: { padding: spacing.lg, paddingTop: spacing.xs },
  card: {
    backgroundColor: palette.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  field: { gap: 4 },
  fieldLabel: { fontSize: 12, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textSecondary },
  input: {
    backgroundColor: palette.background,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textPrimary,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.xs,
  },
  switchLabel: { fontSize: 14, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textPrimary },
  switchHint: { fontSize: 12, fontFamily: 'PlusJakartaSans-Regular', color: palette.textTertiary, marginTop: 1 },
  savedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F3EEFF',
    padding: spacing.sm,
    borderRadius: radius.sm,
    marginTop: spacing.md,
  },
  savedText: { fontSize: 12, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.primary, flex: 1 },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    padding: spacing.sm,
    borderRadius: radius.sm,
    marginTop: spacing.md,
  },
  errorText: { fontSize: 12, fontFamily: 'PlusJakartaSans-SemiBold', color: '#B91C1C' },
  note: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textTertiary,
    lineHeight: 18,
    marginTop: spacing.md,
    textAlign: 'center',
  },
});
