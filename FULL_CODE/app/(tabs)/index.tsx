import {
  AreaScopeToggle,
  BackendStatusBanner,
  Card,
  PriorityBadge,
  ScreenHeader,
  SectionTitle,
  StatCard,
  StatusPill,
  VisitRow,
} from '@/components/ui';
import { t } from '@/data/i18n';
import { scopeReferralsForWorker } from '@/services/sessionPersistence';
import { palette, radius, spacing } from '@/theme';
import { useAppStore } from '@/store/appStore';
import { router } from 'expo-router';
import {
  Baby,
  Bot,
  Calendar,
  Check,
  ChevronRight,
  ClipboardList,
  CloudUpload,
  HeartPulse,
  Home,
  MapPin,
  RefreshCw,
  Siren,
  Stethoscope,
} from 'lucide-react-native';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';

export default function HomeScreen() {
  const { width } = useWindowDimensions();
  const isTabletOrWide = width >= 720;

  const {
    isOnline,
    visits,
    scopedVisits,
    households,
    scopedHouseholds,
    referrals,
    pendingSyncCount,
    lastSyncTime,
    language,
    activeAsha,
    areaScope,
    toggleVisitCompleted,
  } = useAppStore();

  const completedToday = scopedVisits.filter((v) => v.completed).length;
  const openReferrals = scopeReferralsForWorker(referrals, activeAsha, areaScope).filter(
    (r) => r.status !== 'completed'
  ).length;
  const totalHouseholds = scopedHouseholds.length;
  const highRisk = scopedHouseholds.filter((h) => h.highRisk).length;

  const visSummary = useMemo(() => {
    let overdue = 0;
    let dueToday = 0;
    let dueWeek = 0;
    let p1Pending = 0;
    for (const v of scopedVisits) {
      if (v.completed) continue;
      if (v.vis_priority === 1 || v.priority === 'high') p1Pending += 1;
      if (v.status === 'overdue') overdue += 1;
      else if (v.status === 'due_today') dueToday += 1;
      else dueWeek += 1;
    }
    return { overdue, dueToday, dueWeek, p1Pending };
  }, [scopedVisits]);

  const livePriorityVisits = useMemo(
    () =>
      scopedVisits
        .filter((v) => !v.completed && (v.vis_priority === 1 || v.priority === 'high'))
        .slice(0, 4),
    [scopedVisits]
  );

  const liveUpcomingVisits = useMemo(() => {
    const shownP1 = new Set(livePriorityVisits.map((v) => v.id));
    const statusWeight: Record<string, number> = { overdue: 0, due_today: 1, due_this_week: 2 };
    return scopedVisits
      .filter((v) => !v.completed && !shownP1.has(v.id))
      .sort((a, b) => {
        const pDiff = (a.vis_priority ?? 3) - (b.vis_priority ?? 3);
        if (pDiff !== 0) return pDiff;
        return (statusWeight[a.status ?? ''] ?? 3) - (statusWeight[b.status ?? ''] ?? 3);
      })
      .slice(0, 4);
  }, [scopedVisits, livePriorityVisits]);

  const quickActions = [
    {
      label: 'AI Assistant',
      icon: <Bot size={22} color="#FFFFFF" strokeWidth={2} />,
      bg: '#4F46E5',
      href: '/(tabs)/assistant' as const,
    },
    {
      label: 'Add Household',
      icon: <Home size={22} color="#FFFFFF" strokeWidth={2} />,
      bg: '#4338CA',
      href: '/(tabs)/add-household' as const,
    },
    {
      label: 'Emergency',
      icon: <Siren size={22} color="#FFFFFF" strokeWidth={2} />,
      bg: '#DC2626',
      href: '/(tabs)/emergency' as const,
    },
    {
      label: "Today's Visits",
      icon: <ClipboardList size={22} color="#FFFFFF" strokeWidth={2} />,
      bg: '#B45309',
      href: '/(tabs)/visits' as const,
    },
  ];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: palette.background }} showsVerticalScrollIndicator={false}>
      <ScreenHeader
        title={`${t('greeting', language)}, ${activeAsha.name.split(' ')[0]}`}
        subtitle={
          areaScope === 'my_villages'
            ? `ASHA ${activeAsha.id} · My Villages (${activeAsha.villages.join(', ')})`
            : `ASHA ${activeAsha.id} · All Chandrapuri Block (${households.length} families)`
        }
        icon={<Stethoscope size={22} color="#FFFFFF" strokeWidth={2} />}
      />

      <View style={styles.connectivityRow}>
        <StatusPill online={isOnline} label={isOnline ? t('online', language) : t('offline', language)} />
        <View style={{ flex: 1 }} />
        <TouchableOpacity
          onPress={() => router.push('/(tabs)/profile')}
          style={styles.syncChip}
          activeOpacity={0.8}
        >
          <CloudUpload size={13} color={pendingSyncCount > 0 && !isOnline ? '#B45309' : palette.primary} />
          <Text
            style={[
              styles.syncChipText,
              { color: pendingSyncCount > 0 && !isOnline ? '#B45309' : palette.primary },
            ]}
          >
            {pendingSyncCount > 0 ? `${pendingSyncCount} records to sync` : 'All synced'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.scopeRow}>
        <AreaScopeToggle />
      </View>

      <BackendStatusBanner />

      <View style={styles.statsGrid}>
        <TouchableOpacity
          style={[styles.statTouch, isTabletOrWide && styles.statTouchWide]}
          activeOpacity={0.85}
          onPress={() => router.push('/(tabs)/households')}
        >
          <StatCard
            value={totalHouseholds}
            label={t('householdsMapped', language)}
            tone="green"
            icon={<Home size={18} color={palette.primary} strokeWidth={2} />}
          />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.statTouch, isTabletOrWide && styles.statTouchWide]}
          activeOpacity={0.85}
          onPress={() => router.push('/(tabs)/visits')}
        >
          <StatCard
            value={`${completedToday}/${scopedVisits.length}`}
            label={t('visitsDoneToday', language)}
            tone="teal"
            icon={<ClipboardList size={18} color="#6D28D9" strokeWidth={2} />}
          />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.statTouch, isTabletOrWide && styles.statTouchWide]}
          activeOpacity={0.85}
          onPress={() => router.push('/(tabs)/referrals')}
        >
          <StatCard
            value={openReferrals}
            label={t('openReferrals', language)}
            tone="amber"
            icon={<RefreshCw size={18} color="#B45309" strokeWidth={2} />}
          />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.statTouch, isTabletOrWide && styles.statTouchWide]}
          activeOpacity={0.85}
          onPress={() => router.push('/(tabs)/households')}
        >
          <StatCard
            value={highRisk}
            label={t('highRiskCases', language)}
            tone="red"
            icon={<HeartPulse size={18} color="#DC2626" strokeWidth={2} />}
          />
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={styles.triageStripWrap}
        activeOpacity={0.85}
        onPress={() => router.push('/(tabs)/visits')}
      >
        <Card style={styles.triageStrip}>
          <View style={styles.triageHeader}>
            <Text style={styles.triageTitle}>VIS Schedule Triage</Text>
            <View style={styles.triageLink}>
              <Text style={styles.triageLinkText}>Open planner</Text>
              <ChevronRight size={14} color={palette.primary} />
            </View>
          </View>
          <View style={styles.triagePills}>
            <View style={[styles.triagePill, { backgroundColor: visSummary.overdue > 0 ? '#FEE2E2' : '#F1F5F9' }]}>
              <Text style={[styles.triageNum, { color: visSummary.overdue > 0 ? '#B91C1C' : palette.textSecondary }]}>
                {visSummary.overdue}
              </Text>
              <Text style={styles.triageLabel}>Overdue</Text>
            </View>
            <View style={[styles.triagePill, { backgroundColor: '#FEF3C7' }]}>
              <Text style={[styles.triageNum, { color: '#B45309' }]}>{visSummary.dueToday}</Text>
              <Text style={styles.triageLabel}>Due Today</Text>
            </View>
            <View style={[styles.triagePill, { backgroundColor: '#EEF2FF' }]}>
              <Text style={[styles.triageNum, { color: '#4338CA' }]}>{visSummary.dueWeek}</Text>
              <Text style={styles.triageLabel}>This Week</Text>
            </View>
            <View style={[styles.triagePill, { backgroundColor: visSummary.p1Pending > 0 ? '#FEE2E2' : '#EEF2FF' }]}>
              <Text style={[styles.triageNum, { color: visSummary.p1Pending > 0 ? '#DC2626' : palette.primary }]}>
                {visSummary.p1Pending}
              </Text>
              <Text style={styles.triageLabel}>P1 High</Text>
            </View>
          </View>
        </Card>
      </TouchableOpacity>

      <View style={styles.sectionWrap}>
        <SectionTitle>{t('quickActions', language)}</SectionTitle>
      </View>
      <View style={styles.actionsGrid}>
        {quickActions.map((a) => (
          <TouchableOpacity
            key={a.label}
            style={[styles.actionTouch, isTabletOrWide && styles.actionTouchWide]}
            onPress={() => router.push(a.href)}
            activeOpacity={0.85}
          >
            <Card style={styles.actionCard}>
              <View style={[styles.actionIcon, { backgroundColor: a.bg }]}>{a.icon}</View>
              <Text style={styles.actionLabel}>{a.label}</Text>
            </Card>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.sectionHeaderRow}>
        <SectionTitle>{t('priorityCases', language)}</SectionTitle>
        <TouchableOpacity onPress={() => router.push('/(tabs)/visits')} activeOpacity={0.8}>
          <Text style={styles.seeAllText}>All ({visSummary.p1Pending})</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.sectionBody}>
        {livePriorityVisits.length === 0 ? (
          <Card style={{ marginBottom: spacing.sm }}>
            <Text style={styles.caseReason}>All P1 high-risk visits in the current scope are completed.</Text>
          </Card>
        ) : (
          livePriorityVisits.map((v) => (
            <Card key={v.id} style={{ marginBottom: spacing.sm }}>
              <View style={styles.caseRow}>
                <TouchableOpacity
                  style={{ flex: 1, flexDirection: 'row', gap: spacing.sm }}
                  activeOpacity={0.85}
                  onPress={() =>
                    router.push({ pathname: '/(tabs)/household-detail', params: { id: v.householdId } })
                  }
                >
                  <View style={[styles.caseIcon, { backgroundColor: '#FEE2E2' }]}>
                    <Baby size={20} color="#DC2626" strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.caseTitleRow}>
                      <Text style={styles.caseName} numberOfLines={1}>
                        {v.patientName}
                        {v.due_item ? ` · ${v.due_item}` : ''}
                      </Text>
                      <PriorityBadge priority={v.priority} />
                    </View>
                    <Text style={styles.caseReason}>
                      {v.dangerSigns?.length
                        ? v.dangerSigns.join('; ')
                        : v.notes || `${v.type} (${v.status?.replace('_', ' ') ?? 'due'})`}
                    </Text>
                    <View style={styles.caseVillageRow}>
                      <MapPin size={12} color={palette.textTertiary} />
                      <Text style={styles.caseVillage}>
                        {v.village} · {v.householdId}
                        {v.due_date ? ` · Due ${v.due_date}` : ''}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickDoneBtn}
                  onPress={() => toggleVisitCompleted(v.id)}
                  activeOpacity={0.85}
                >
                  <Check size={14} color="#FFFFFF" strokeWidth={2.5} />
                  <Text style={styles.quickDoneText}>Done</Text>
                </TouchableOpacity>
              </View>
            </Card>
          ))
        )}
      </View>

      <View style={styles.sectionHeaderRow}>
        <SectionTitle>{t('dueVisits', language)}</SectionTitle>
        <TouchableOpacity onPress={() => router.push('/(tabs)/visits')} activeOpacity={0.8}>
          <Text style={styles.seeAllText}>View all ({scopedVisits.length - completedToday})</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.sectionBody}>
        {liveUpcomingVisits.length === 0 ? (
          <Card style={{ marginBottom: spacing.sm }}>
            <Text style={styles.caseReason}>No other pending visits in this scope.</Text>
          </Card>
        ) : (
          liveUpcomingVisits.map((v) => (
            <VisitRow
              key={v.id}
              icon={<Calendar size={20} color={palette.primary} strokeWidth={2} />}
              title={v.due_item ? `${v.due_item} · ${v.type}` : v.type}
              subtitle={`${v.patientName} · ${v.village} · ${v.due_date ? `Due ${v.due_date}` : v.time}`}
              priority={v.priority}
              onPress={() =>
                router.push({ pathname: '/(tabs)/household-detail', params: { id: v.householdId } })
              }
            />
          ))
        )}
      </View>

      <View style={styles.sectionWrap}>
        <SectionTitle>{t('syncStatus', language)}</SectionTitle>
      </View>
      <View style={styles.sectionBody}>
        <Card>
          <View style={styles.syncRow}>
            <View style={styles.syncIconWrap}>
              <CloudUpload size={20} color={isOnline ? palette.primary : '#B45309'} strokeWidth={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.syncTitle}>
                {isOnline ? 'Connected — syncing automatically' : 'Offline — data saved on device'}
              </Text>
              <Text style={styles.syncSubtitle}>
                {pendingSyncCount > 0
                  ? `${pendingSyncCount} records waiting to upload`
                  : 'All local changes synced with register'}
              </Text>
              <Text style={styles.syncMeta}>
                {lastSyncTime
                  ? `Last sync: ${lastSyncTime.toLocaleTimeString()}`
                  : 'Last sync: not yet synced this session'}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.emergencyBtn}
            activeOpacity={0.85}
            onPress={() => router.push('/(tabs)/emergency')}
          >
            <Siren size={18} color="#FFFFFF" strokeWidth={2} />
            <Text style={styles.emergencyBtnText}>{t('emergencyReferral', language)}</Text>
          </TouchableOpacity>
          <Text style={styles.scopeFooter}>
            Active view: {totalHouseholds} of {households.length} Chandrapuri households · {scopedVisits.length} of{' '}
            {visits.length} VIS tasks ({areaScope === 'my_villages' ? 'My Villages' : 'All Chandrapuri'}).
          </Text>
        </Card>
      </View>

      <View style={{ height: spacing.xl }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  connectivityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    marginTop: -18,
    marginBottom: spacing.sm,
    gap: spacing.xs,
  },
  scopeRow: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  syncChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: palette.surface,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: palette.border,
  },
  syncChipText: { fontSize: 11, fontFamily: 'Inter-SemiBold' },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  statTouch: {
    flexGrow: 1,
    flexBasis: '47%',
    minWidth: 145,
  },
  statTouchWide: {
    flexBasis: '22%',
    minWidth: 140,
  },
  triageStripWrap: {
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  triageStrip: {
    gap: spacing.xs,
  },
  triageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  triageTitle: {
    fontSize: 13,
    fontFamily: 'Inter-SemiBold',
    color: palette.textPrimary,
  },
  triageLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  triageLinkText: {
    fontSize: 12,
    fontFamily: 'Inter-SemiBold',
    color: palette.primary,
  },
  triagePills: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: 4,
  },
  triagePill: {
    flex: 1,
    borderRadius: radius.sm,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  triageNum: {
    fontSize: 16,
    fontFamily: 'Inter-Bold',
  },
  triageLabel: {
    fontSize: 10,
    fontFamily: 'Inter-Medium',
    color: palette.textSecondary,
    marginTop: 1,
  },
  sectionWrap: {
    paddingHorizontal: spacing.lg,
  },
  sectionHeaderRow: {
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  seeAllText: {
    fontSize: 12,
    fontFamily: 'Inter-SemiBold',
    color: palette.primary,
    marginBottom: spacing.sm,
  },
  sectionBody: {
    paddingHorizontal: spacing.lg,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  actionTouch: {
    flexGrow: 1,
    flexBasis: '47%',
    minWidth: 145,
  },
  actionTouchWide: {
    flexBasis: '22%',
    minWidth: 140,
  },
  actionCard: {
    width: '100%',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
  },
  actionIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontSize: 13, fontFamily: 'Inter-SemiBold', color: palette.textPrimary },
  caseRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  caseIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  caseTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  caseName: { fontSize: 14, fontFamily: 'Inter-SemiBold', color: palette.textPrimary, flex: 1 },
  caseReason: {
    fontSize: 12,
    fontFamily: 'Inter-Regular',
    color: palette.textSecondary,
    lineHeight: 18,
    marginTop: 2,
  },
  caseVillageRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  caseVillage: { fontSize: 11, fontFamily: 'Inter-Medium', color: palette.textTertiary },
  quickDoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: palette.primary,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
  },
  quickDoneText: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
    color: '#FFFFFF',
  },
  syncRow: { flexDirection: 'row', gap: spacing.sm },
  syncIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncTitle: { fontSize: 14, fontFamily: 'Inter-SemiBold', color: palette.textPrimary },
  syncSubtitle: { fontSize: 12, fontFamily: 'Inter-Regular', color: palette.textSecondary, marginTop: 2 },
  syncMeta: { fontSize: 11, fontFamily: 'Inter-Medium', color: palette.textTertiary, marginTop: 2 },
  emergencyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: '#DC2626',
    borderRadius: 12,
    paddingVertical: 13,
    marginTop: spacing.md,
  },
  emergencyBtnText: { color: '#FFFFFF', fontSize: 14, fontFamily: 'Inter-SemiBold' },
  scopeFooter: {
    fontSize: 11,
    fontFamily: 'Inter-Regular',
    color: palette.textTertiary,
    marginTop: spacing.md,
    lineHeight: 17,
  },
});
