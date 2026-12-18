import { BackButtonRow, Card, EmptyState, PriorityBadge, ScreenHeader, SectionTitle } from '@/components/ui';
import { resolveHouseholdById } from '@/services/sessionPersistence';
import { palette, radius, spacing } from '@/theme';
import { useAppStore } from '@/store/appStore';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertCircle,
  Bot,
  Calendar,
  Check,
  Droplet,
  HeartPulse,
  Phone,
  Plus,
  Siren,
  Stethoscope,
  Syringe,
  User,
  Users,
} from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface MemberRowProps {
  label: string;
  value: string;
  icon: React.ReactNode;
}

function MemberRecordRow({ label, value, icon }: MemberRowProps) {
  return (
    <View style={styles.recordRow}>
      <View style={styles.recordIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.recordLabel}>{label}</Text>
        <Text style={styles.recordValue}>{value}</Text>
      </View>
    </View>
  );
}

export default function HouseholdDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { households, visits, toggleVisitCompleted } = useAppStore();
  const household = resolveHouseholdById(households, Array.isArray(id) ? id[0] : id);

  if (!household) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }} edges={['top']}>
        <ScreenHeader title="Household" icon={<Users size={22} color="#FFFFFF" strokeWidth={2} />} />
        <BackButtonRow label="All households" fallback="/(tabs)/households" />
        <EmptyState title="Not found" message="This household is not in the loaded register." />
      </SafeAreaView>
    );
  }

  const relatedVisits = visits.filter((v) => v.householdId === household.id);
  const memberRisks = household.members.flatMap((m) =>
    m.riskReason ? [`${m.name}: ${m.riskReason}`] : []
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <ScreenHeader
          title={`${household.headName || household.familyName} Family`}
          subtitle={`${household.houseNumber} · ${household.village}, ${household.block} · ${household.id}${
            household.ashaId ? ` · ${household.ashaId}` : ''
          }`}
          icon={<Users size={22} color="#FFFFFF" strokeWidth={2} />}
        />
        <BackButtonRow label="All households" fallback="/(tabs)/households" />

        <View style={styles.quickBar}>
          <TouchableOpacity
            style={styles.quickActionBtn}
            activeOpacity={0.85}
            onPress={() =>
              router.push({
                pathname: '/(tabs)/visits',
                params: { openAdd: '1', householdId: household.id },
              })
            }
          >
            <Plus size={14} color="#FFFFFF" strokeWidth={2.3} />
            <Text style={styles.quickActionText}>Schedule Visit</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.quickActionBtn, styles.quickActionSecondary]}
            activeOpacity={0.85}
            onPress={() => router.push('/(tabs)/assistant')}
          >
            <Bot size={14} color={palette.primaryDark} strokeWidth={2} />
            <Text style={styles.quickActionSecondaryText}>Protocol Help</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.quickActionBtn, styles.quickActionDanger]}
            activeOpacity={0.85}
            onPress={() => router.push('/(tabs)/emergency')}
          >
            <Siren size={14} color="#DC2626" strokeWidth={2} />
            <Text style={styles.quickActionDangerText}>Emergency</Text>
          </TouchableOpacity>
        </View>

        {household.highRisk && (
          <View style={styles.riskBanner}>
            <AlertCircle size={18} color="#DC2626" strokeWidth={2} />
            <View style={{ flex: 1 }}>
              <Text style={styles.riskBannerTitle}>High-risk household (VIS P1 priority)</Text>
              <Text style={styles.riskBannerText}>
                {memberRisks.length > 0
                  ? memberRisks.join(' · ')
                  : 'This family has members flagged for priority follow-up.'}
              </Text>
            </View>
          </View>
        )}

        {household.pendingActivities.length > 0 && (
          <View style={styles.pendingBanner}>
            <Calendar size={18} color="#B45309" strokeWidth={2} />
            <View style={{ flex: 1 }}>
              <Text style={styles.pendingBannerTitle}>
                Pending VIS items ({household.pendingActivities.length})
              </Text>
              {household.pendingActivities.map((p, idx) => (
                <Text key={`${p}-${idx}`} style={styles.pendingBannerText}>
                  • {p}
                </Text>
              ))}
            </View>
          </View>
        )}

        <View style={styles.sectionWrap}>
          <SectionTitle>Family Members ({household.members.length})</SectionTitle>
        </View>
        {household.members.map((m) => {
          const memberVisits = relatedVisits.filter(
            (v) => v.member_id === m.id || (!v.member_id && v.patientName === m.name)
          );
          const isNewborn = m.childAgeMonths !== undefined && m.childAgeMonths <= 1;
          return (
            <Card key={m.id} style={{ marginHorizontal: spacing.lg, marginBottom: spacing.sm }}>
              <View style={styles.memberHeader}>
                <View style={styles.memberAvatar}>
                  <User size={20} color="#FFFFFF" strokeWidth={2} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.memberTitleRow}>
                    <Text style={styles.memberName}>{m.name}</Text>
                    {m.highRisk && <PriorityBadge priority="high" />}
                  </View>
                  <Text style={styles.memberMeta}>
                    {m.age === 0 && m.childAgeMonths !== undefined ? `${m.childAgeMonths}m` : `${m.age}y`} ·{' '}
                    {m.gender}
                    {m.relation ? ` · ${m.relation}` : ''} · {m.id}
                  </Text>
                  <View style={styles.tagRow}>
                    {m.isPregnant ? (
                      <View style={[styles.roleTag, { backgroundColor: '#FCE7F3' }]}>
                        <Text style={[styles.roleTagText, { color: '#9D174D' }]}>
                          Pregnant{m.pregnancyWeek ? ` · Wk ${m.pregnancyWeek}` : ''}
                        </Text>
                      </View>
                    ) : null}
                    {m.childAgeMonths !== undefined ? (
                      <View style={[styles.roleTag, { backgroundColor: '#EEF2FF' }]}>
                        <Text style={[styles.roleTagText, { color: '#4338CA' }]}>
                          {isNewborn ? 'Newborn (HBNC)' : `Child ${m.childAgeMonths}m`}
                        </Text>
                      </View>
                    ) : null}
                    {(m.chronicDiseases?.length ?? 0) > 0 ? (
                      <View style={[styles.roleTag, { backgroundColor: '#FEF3C7' }]}>
                        <Text style={[styles.roleTagText, { color: '#92400E' }]}>
                          {m.chronicDiseases!.join(' / ')}
                        </Text>
                      </View>
                    ) : null}
                    {m.lastVisit ? (
                      <View style={styles.roleTag}>
                        <Text style={styles.roleTagText}>Last {m.lastVisit}</Text>
                      </View>
                    ) : null}
                  </View>
                  {m.phone && (
                    <View style={styles.phoneRow}>
                      <Phone size={12} color={palette.primary} strokeWidth={2} />
                      <Text style={styles.phoneText}>{m.phone}</Text>
                    </View>
                  )}
                </View>
              </View>

              {m.isPregnant && (
                <View style={styles.recordGroup}>
                  <Text style={styles.recordGroupTitle}>MATERNAL RECORD</Text>
                  <MemberRecordRow
                    label="Antenatal status"
                    value={
                      m.pregnancyWeek
                        ? `Gestation: Week ${m.pregnancyWeek}`
                        : 'Pregnant · antenatal follow-up active'
                    }
                    icon={<Droplet size={16} color={palette.primary} strokeWidth={2} />}
                  />
                  {m.riskReason && (
                    <MemberRecordRow
                      label="High-risk criteria"
                      value={m.riskReason}
                      icon={<AlertCircle size={16} color="#DC2626" strokeWidth={2} />}
                    />
                  )}
                </View>
              )}

              {m.childAgeMonths !== undefined && (
                <View style={styles.recordGroup}>
                  <Text style={styles.recordGroupTitle}>CHILD &amp; NEWBORN RECORD</Text>
                  <MemberRecordRow
                    label="Age cohort"
                    value={
                      isNewborn
                        ? `${m.childAgeMonths} month(s) · HBNC & birth vaccine window`
                        : `${m.childAgeMonths} months`
                    }
                    icon={<Syringe size={16} color="#4338CA" strokeWidth={2} />}
                  />
                  {m.riskReason && (
                    <MemberRecordRow
                      label="Risk / growth alert"
                      value={m.riskReason}
                      icon={<AlertCircle size={16} color="#B45309" strokeWidth={2} />}
                    />
                  )}
                </View>
              )}

              {(m.chronicDiseases?.length ?? 0) > 0 && (
                <View style={styles.recordGroup}>
                  <Text style={styles.recordGroupTitle}>NCD FOLLOW-UP</Text>
                  <MemberRecordRow
                    label="Diagnosed conditions"
                    value={m.chronicDiseases!.join(', ')}
                    icon={<HeartPulse size={16} color="#DC2626" strokeWidth={2} />}
                  />
                  {m.riskReason && !m.isPregnant && m.childAgeMonths === undefined && (
                    <MemberRecordRow
                      label="Alert"
                      value={m.riskReason}
                      icon={<AlertCircle size={16} color="#DC2626" strokeWidth={2} />}
                    />
                  )}
                </View>
              )}

              {memberVisits.length > 0 && (
                <View style={styles.memberVisitsWrap}>
                  <Text style={styles.memberVisitsTitle}>DUE ITEMS FOR {m.name.split(' ')[0].toUpperCase()}</Text>
                  {memberVisits.map((v) => (
                    <View key={v.id} style={styles.memberVisitRow}>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.memberVisitText,
                            v.completed && { textDecorationLine: 'line-through', color: palette.textTertiary },
                          ]}
                        >
                          {v.due_item ?? v.type} · {v.status?.replace('_', ' ') ?? 'due'}
                          {v.due_date ? ` (${v.due_date})` : ''}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[styles.inlineCheckBtn, v.completed && styles.inlineCheckUndo]}
                        onPress={() => toggleVisitCompleted(v.id)}
                        activeOpacity={0.8}
                      >
                        <Check size={12} color={v.completed ? '#B45309' : '#FFFFFF'} strokeWidth={2.5} />
                        <Text style={[styles.inlineCheckText, v.completed && { color: '#B45309' }]}>
                          {v.completed ? 'Undo' : 'Done'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            </Card>
          );
        })}

        <View style={styles.sectionWrap}>
          <SectionTitle>Household Visits Schedule ({relatedVisits.length})</SectionTitle>
        </View>
        {relatedVisits.length === 0 ? (
          <Card style={{ marginHorizontal: spacing.lg }}>
            <Text style={styles.noVisits}>No VIS or scheduled visits currently due for this household.</Text>
          </Card>
        ) : (
          relatedVisits.map((v) => (
            <Card key={v.id} style={{ marginHorizontal: spacing.lg, marginBottom: spacing.sm }}>
              <View style={styles.historyRow}>
                <TouchableOpacity
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
                  activeOpacity={0.85}
                  onPress={() => router.push('/(tabs)/visits')}
                >
                  <Stethoscope size={18} color={palette.primary} strokeWidth={2} />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.historyTitle,
                        v.completed && { textDecorationLine: 'line-through', color: palette.textTertiary },
                      ]}
                    >
                      {v.due_item ? `${v.due_item} · ${v.type}` : v.type} · {v.patientName}
                    </Text>
                    <Text style={styles.historyMeta}>
                      {v.completed ? 'Completed' : v.status ? v.status.replace('_', ' ') : 'Scheduled'}
                      {v.due_date ? ` · Due ${v.due_date}` : ''} · {v.time}
                    </Text>
                    {v.notes ? <Text style={styles.historyMeta}>{v.notes}</Text> : null}
                  </View>
                </TouchableOpacity>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <PriorityBadge priority={v.priority} />
                  <TouchableOpacity
                    style={[styles.inlineCheckBtn, v.completed && styles.inlineCheckUndo]}
                    onPress={() => toggleVisitCompleted(v.id)}
                    activeOpacity={0.8}
                  >
                    <Check size={12} color={v.completed ? '#B45309' : '#FFFFFF'} strokeWidth={2.5} />
                    <Text style={[styles.inlineCheckText, v.completed && { color: '#B45309' }]}>
                      {v.completed ? 'Undo' : 'Done'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </Card>
          ))
        )}

        <View style={{ height: spacing.xl }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  sectionWrap: {
    paddingHorizontal: spacing.lg,
  },
  quickBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  quickActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: palette.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  quickActionText: {
    fontSize: 12,
    fontFamily: 'Inter-SemiBold',
    color: '#FFFFFF',
  },
  quickActionSecondary: {
    backgroundColor: '#EEF2FF',
  },
  quickActionSecondaryText: {
    fontSize: 12,
    fontFamily: 'Inter-SemiBold',
    color: palette.primaryDark,
  },
  quickActionDanger: {
    backgroundColor: '#FEE2E2',
  },
  quickActionDangerText: {
    fontSize: 12,
    fontFamily: 'Inter-SemiBold',
    color: '#DC2626',
  },
  riskBanner: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: '#FEE2E2',
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderLeftWidth: 4,
    borderLeftColor: '#DC2626',
  },
  riskBannerTitle: { fontSize: 14, fontFamily: 'Inter-SemiBold', color: '#991B1B' },
  riskBannerText: { fontSize: 12, fontFamily: 'Inter-Regular', color: '#B91C1C', marginTop: 2 },
  pendingBanner: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: '#FEF3C7',
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderLeftWidth: 4,
    borderLeftColor: '#B45309',
  },
  pendingBannerTitle: { fontSize: 14, fontFamily: 'Inter-SemiBold', color: '#92400E' },
  pendingBannerText: { fontSize: 12, fontFamily: 'Inter-Regular', color: '#B45309', marginTop: 2 },
  memberHeader: { flexDirection: 'row', gap: spacing.sm },
  memberAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  memberName: { fontSize: 15, fontFamily: 'Inter-SemiBold', color: palette.textPrimary },
  memberMeta: { fontSize: 12, fontFamily: 'Inter-Regular', color: palette.textTertiary, marginTop: 1 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  roleTag: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  roleTagText: { fontSize: 10, fontFamily: 'Inter-SemiBold', color: palette.textSecondary },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  phoneText: { fontSize: 12, fontFamily: 'Inter-Medium', color: palette.primary },
  recordGroup: {
    marginTop: spacing.md,
    backgroundColor: '#F5F3FF',
    borderRadius: radius.sm,
    padding: spacing.sm,
  },
  recordGroupTitle: {
    fontSize: 10,
    fontFamily: 'Inter-Bold',
    color: palette.primary,
    letterSpacing: 0.8,
    marginBottom: spacing.xs,
  },
  recordRow: { flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-start', marginTop: 4 },
  recordIcon: { width: 24, alignItems: 'center', paddingTop: 1 },
  recordLabel: { fontSize: 11, fontFamily: 'Inter-Medium', color: palette.textTertiary },
  recordValue: { fontSize: 13, fontFamily: 'Inter-Regular', color: palette.textPrimary, lineHeight: 18 },
  memberVisitsWrap: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: palette.border,
    gap: 6,
  },
  memberVisitsTitle: {
    fontSize: 10,
    fontFamily: 'Inter-Bold',
    color: palette.textTertiary,
    letterSpacing: 0.6,
  },
  memberVisitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: 8,
  },
  memberVisitText: {
    fontSize: 12,
    fontFamily: 'Inter-SemiBold',
    color: palette.textPrimary,
  },
  inlineCheckBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: palette.primary,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  inlineCheckUndo: {
    backgroundColor: '#FEF3C7',
  },
  inlineCheckText: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
    color: '#FFFFFF',
  },
  noVisits: { fontSize: 13, fontFamily: 'Inter-Regular', color: palette.textTertiary },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  historyTitle: { fontSize: 13, fontFamily: 'Inter-SemiBold', color: palette.textPrimary },
  historyMeta: { fontSize: 12, fontFamily: 'Inter-Regular', color: palette.textTertiary, marginTop: 1 },
});
