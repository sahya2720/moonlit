import { palette, radius } from '@/theme';
import type { Patient } from '@/types';
import { Check, Clock } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

interface Milestone {
  label: string;
  window: string;
  state: 'done' | 'due' | 'upcoming';
}

function buildAncMilestones(week: number): Milestone[] {
  const stages = [
    { label: 'ANC-1', window: '0–12w', min: 0, max: 12 },
    { label: 'ANC-2', window: '14–26w', min: 14, max: 26 },
    { label: 'ANC-3', window: '28–34w', min: 28, max: 34 },
    { label: 'ANC-4', window: '36–40w', min: 36, max: 40 },
  ];
  return stages.map((s) => ({
    label: s.label,
    window: s.window,
    state: week > s.max ? 'done' : week >= s.min ? 'due' : 'upcoming',
  }));
}

function buildImmMilestones(ageMonths: number): Milestone[] {
  const stages = [
    { label: 'Birth', window: 'BCG/OPV-0', m: 0 },
    { label: '6 wks', window: 'Penta-1', m: 1.5 },
    { label: '10 wks', window: 'Penta-2', m: 2.5 },
    { label: '14 wks', window: 'Penta-3', m: 3.5 },
    { label: '9 mos', window: 'MR-1', m: 9 },
    { label: '16–24m', window: 'MR-2/DPT', m: 16 },
  ];
  return stages.map((s) => ({
    label: s.label,
    window: s.window,
    state:
      ageMonths >= s.m + 2 ? 'done' : ageMonths >= Math.max(0, s.m - 0.5) ? 'due' : 'upcoming',
  }));
}

export function MemberTimeline({ member }: { member: Patient }) {
  const isChild = member.childAgeMonths !== undefined || member.age <= 5;
  if (!member.isPregnant && !isChild) return null;

  const title = member.isPregnant
    ? `ANC Milestone Schedule (Week ${member.pregnancyWeek ?? '?'})`
    : `Immunisation Schedule (${member.childAgeMonths ?? member.age * 12} mos)`;
  const milestones = member.isPregnant
    ? buildAncMilestones(member.pregnancyWeek ?? 16)
    : buildImmMilestones(member.childAgeMonths ?? member.age * 12);

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {milestones.map((ms) => {
          const isDone = ms.state === 'done';
          const isDue = ms.state === 'due';
          return (
            <View
              key={ms.label}
              style={[
                styles.step,
                isDone && styles.stepDone,
                isDue && styles.stepDue,
              ]}
            >
              <View style={styles.stepTop}>
                {isDone ? (
                  <Check size={11} color="#15803D" strokeWidth={2.5} />
                ) : isDue ? (
                  <Clock size={11} color={palette.primary} strokeWidth={2.5} />
                ) : null}
                <Text
                  style={[
                    styles.stepLabel,
                    isDone && { color: '#15803D' },
                    isDue && { color: palette.primaryDark },
                  ]}
                >
                  {ms.label}
                </Text>
              </View>
              <Text style={styles.stepWindow}>{ms.window}</Text>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  title: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.textSecondary,
    marginBottom: 6,
  },
  row: { gap: 6 },
  step: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: palette.background,
    borderWidth: 1,
    borderColor: palette.border,
    minWidth: 74,
  },
  stepDone: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  stepDue: {
    backgroundColor: palette.primarySoft,
    borderColor: palette.primary,
  },
  stepTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepLabel: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.textTertiary,
  },
  stepWindow: {
    fontSize: 10,
    fontFamily: 'PlusJakartaSans-Medium',
    color: palette.textTertiary,
    marginTop: 2,
  },
});
