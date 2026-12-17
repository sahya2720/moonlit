import { ListGroup, ListRow, SegmentedControl } from '@/components/CalmPrimitives';
import { MemberTimeline } from '@/components/MemberTimeline';
import { BackButtonRow, EmptyState } from '@/components/ui';
import { useAppStore } from '@/store/appStore';
import { palette, radius, spacing } from '@/theme';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertCircle,
  Bot,
  Calendar,
  Check,
  Plus,
  Siren,
  User,
} from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type DetailTab = 'members' | 'visits' | 'ai';

export default function HouseholdDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { households, visits, toggleVisitCompleted } = useAppStore();
  const [activeTab, setActiveTab] = useState<DetailTab>('members');

  const household = households.find((h) => h.id === id);

  if (!household) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <BackButtonRow label="Families" fallback="/(tabs)/households" />
        <EmptyState title="Family not found" message="This household is not in the loaded register." />
      </SafeAreaView>
    );
  }

  const relatedVisits = visits.filter((v) => v.householdId === household.id);
  const memberRisks = household.members.flatMap((m) =>
    m.riskReason ? [`${m.name}: ${m.riskReason}`] : []
  );

  const launchAgent = (memberName?: string, prefill?: string) => {
    router.push({
      pathname: '/(tabs)/assistant',
      params: {
        householdId: household.id,
        memberName: memberName || household.members[0]?.name || household.headName || household.familyName,
        ...(prefill ? { prefill } : {}),
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <BackButtonRow label="Families" fallback="/(tabs)/households" />

        <View style={styles.headerBlock}>
          <Text style={styles.displayTitle}>{household.headName || household.familyName} Family</Text>
          <Text style={styles.subtitle}>
            {household.houseNumber} · {household.village}, {household.block} · {household.id}
          </Text>
        </View>

        {household.highRisk && (
          <View style={styles.riskBanner}>
            <AlertCircle size={18} color={palette.error} strokeWidth={2.2} />
            <View style={{ flex: 1 }}>
              <Text style={styles.riskTitle}>High-Risk Priority Family (VIS P1)</Text>
              <Text style={styles.riskText}>
                {memberRisks.length > 0
                  ? memberRisks.join(' · ')
                  : 'Members in this household require priority clinical follow-up.'}
              </Text>
            </View>
          </View>
        )}

        {/* 3-Tab Progressive Disclosure */}
        <View style={{ marginBottom: spacing.md }}>
          <SegmentedControl<DetailTab>
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'members', label: 'Members', count: household.members.length },
              { value: 'visits', label: 'Visits', count: relatedVisits.length },
              { value: 'ai', label: 'Ask AI' },
            ]}
          />
        </View>

        {activeTab === 'members' && (
          <View style={{ gap: 12 }}>
            {household.members.map((m) => {
              const tags = [
                m.isPregnant ? `Pregnant (Wk ${m.pregnancyWeek ?? '?'})` : null,
                m.childAgeMonths !== undefined ? `Child (${m.childAgeMonths}m)` : null,
                ...(m.chronicDiseases || []),
              ].filter(Boolean) as string[];

              return (
                <View key={m.id} style={styles.memberCard}>
                  <View style={styles.memberTop}>
                    <View style={styles.memberAvatar}>
                      <User size={16} color={palette.primaryDark} strokeWidth={2.2} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.memberName}>{m.name}</Text>
                      <Text style={styles.memberMeta}>
                        {m.age}y · {m.gender} · {m.relation}
                      </Text>
                    </View>
                    {m.highRisk ? (
                      <View style={styles.riskPill}>
                        <Text style={styles.riskPillText}>High-Risk</Text>
                      </View>
                    ) : null}
                  </View>

                  {tags.length > 0 && (
                    <View style={styles.tagRow}>
                      {tags.map((tag) => (
                        <View key={tag} style={styles.tagChip}>
                          <Text style={styles.tagChipText}>{tag}</Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {m.riskReason ? (
                    <Text style={styles.memberAlert}>Alert: {m.riskReason}</Text>
                  ) : null}

                  <MemberTimeline member={m} />

                  <TouchableOpacity
                    style={styles.memberAiBtn}
                    onPress={() => launchAgent(m.name)}
                    activeOpacity={0.8}
                  >
                    <Bot size={14} color={palette.primary} strokeWidth={2.2} />
                    <Text style={styles.memberAiBtnText}>Ask AI Agent about {m.name.split(' ')[0]}</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        )}

        {activeTab === 'visits' && (
          <View style={{ gap: 12 }}>
            <TouchableOpacity
              style={styles.primaryCta}
              onPress={() =>
                router.push({
                  pathname: '/(tabs)/visits',
                  params: { openAdd: '1', householdId: household.id },
                })
              }
              activeOpacity={0.85}
            >
              <Plus size={18} color="#FFFFFF" strokeWidth={2.4} />
              <Text style={styles.primaryCtaText}>Schedule New Visit</Text>
            </TouchableOpacity>

            {relatedVisits.length === 0 ? (
              <View style={styles.emptyBox}>
                <Calendar size={22} color={palette.textTertiary} />
                <Text style={styles.emptyTitle}>No visits scheduled</Text>
                <Text style={styles.emptyText}>Schedule a visit above to track vitals and follow-ups.</Text>
              </View>
            ) : (
              <ListGroup>
                {relatedVisits.map((v, idx) => (
                  <ListRow
                    key={v.id}
                    title={`${v.patientName} · ${v.due_item || v.type}`}
                    subtitle={`${v.due_date ? `Due ${v.due_date} · ` : ''}${v.notes || v.time}`}
                    leading={
                      <View
                        style={[
                          styles.checkCircle,
                          v.completed && { backgroundColor: palette.successSoft, borderColor: palette.success },
                        ]}
                      >
                        {v.completed ? <Check size={13} color={palette.success} strokeWidth={2.5} /> : null}
                      </View>
                    }
                    badge={v.completed ? 'Done' : v.priority === 'high' ? 'Urgent' : 'Due'}
                    badgeTone={v.completed ? 'success' : v.priority === 'high' ? 'danger' : 'brand'}
                    showChevron={false}
                    isLast={idx === relatedVisits.length - 1}
                    onPress={() => toggleVisitCompleted(v.id)}
                  />
                ))}
              </ListGroup>
            )}
          </View>
        )}

        {activeTab === 'ai' && (
          <View style={{ gap: 12 }}>
            <View style={styles.aiCard}>
              <Text style={styles.aiCardTitle}>Household-Aware Clinical Triage Agent</Text>
              <Text style={styles.aiCardText}>
                Launch the AI Agent with {household.headName || household.familyName}&apos;s cohort
                profile pre-attached for grounded NHM/WHO protocol checks and action proposals.
              </Text>
              <TouchableOpacity
                style={styles.primaryCta}
                onPress={() => launchAgent()}
                activeOpacity={0.85}
              >
                <Bot size={18} color="#FFFFFF" strokeWidth={2.2} />
                <Text style={styles.primaryCtaText}>Open Agentic AI for This Family</Text>
              </TouchableOpacity>
            </View>

            <ListGroup>
              {[
                'Check danger signs and referral criteria for this family',
                'What follow-up visits or vaccines are due next?',
                'What counselling and nutrition advice applies to this household?',
              ].map((prompt, idx, arr) => (
                <ListRow
                  key={prompt}
                  title={prompt}
                  isLast={idx === arr.length - 1}
                  onPress={() => launchAgent(undefined, prompt)}
                />
              ))}
            </ListGroup>

            <TouchableOpacity
              style={styles.dangerCta}
              onPress={() => router.push('/(tabs)/emergency')}
              activeOpacity={0.85}
            >
              <Siren size={17} color={palette.error} strokeWidth={2.2} />
              <Text style={styles.dangerCtaText}>Open Emergency Danger-Sign Guide (ESC-1–6)</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  content: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 110,
  },
  headerBlock: {
    marginTop: 4,
    marginBottom: spacing.md,
  },
  displayTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: 'PlusJakartaSans-Medium',
    color: palette.textSecondary,
    marginTop: 2,
  },
  riskBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: palette.errorSoft,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radius.md,
    padding: 12,
    marginBottom: spacing.md,
  },
  riskTitle: { fontSize: 13, fontFamily: 'PlusJakartaSans-Bold', color: palette.error },
  riskText: { fontSize: 12, fontFamily: 'PlusJakartaSans-Regular', color: '#7F1D1D', marginTop: 2, lineHeight: 18 },
  memberCard: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    padding: spacing.md,
  },
  memberTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  memberAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberName: { fontSize: 15, fontFamily: 'PlusJakartaSans-Bold', color: palette.textPrimary },
  memberMeta: { fontSize: 13, fontFamily: 'PlusJakartaSans-Regular', color: palette.textSecondary },
  riskPill: {
    backgroundColor: palette.errorSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  riskPillText: { fontSize: 11, fontFamily: 'PlusJakartaSans-Bold', color: palette.error },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  tagChip: {
    backgroundColor: palette.surfaceMuted,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagChipText: { fontSize: 12, fontFamily: 'PlusJakartaSans-Medium', color: palette.textSecondary },
  memberAlert: {
    marginTop: 8,
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.error,
  },
  memberAiBtn: {
    marginTop: 12,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.sm,
    backgroundColor: palette.primarySoft,
  },
  memberAiBtnText: { fontSize: 13, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.primaryDark },
  primaryCta: {
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: palette.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryCtaText: { fontSize: 14, fontFamily: 'PlusJakartaSans-Bold', color: '#FFFFFF' },
  dangerCta: {
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: palette.errorSoft,
    borderWidth: 1,
    borderColor: '#FECACA',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dangerCtaText: { fontSize: 13, fontFamily: 'PlusJakartaSans-Bold', color: palette.error },
  emptyBox: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    padding: spacing.xl,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 15, fontFamily: 'PlusJakartaSans-Bold', color: palette.textPrimary },
  emptyText: { fontSize: 13, fontFamily: 'PlusJakartaSans-Regular', color: palette.textSecondary, textAlign: 'center' },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: palette.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiCard: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    padding: spacing.md,
    gap: 10,
  },
  aiCardTitle: { fontSize: 16, fontFamily: 'PlusJakartaSans-Bold', color: palette.textPrimary },
  aiCardText: { fontSize: 13, lineHeight: 20, fontFamily: 'PlusJakartaSans-Regular', color: palette.textSecondary },
});
