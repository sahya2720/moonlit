import { BottomSheet, ListGroup, ListRow, SegmentedControl } from '@/components/CalmPrimitives';
import { DailyBriefingCard } from '@/components/DailyBriefingCard';
import { BackendStatusBanner, StatusPill } from '@/components/ui';
import { VisitVitalsModal } from '@/components/VisitVitalsModal';
import { t } from '@/data/i18n';
import { useAppStore } from '@/store/appStore';
import { palette, radius, spacing } from '@/theme';
import type { Visit } from '@/types';
import { router } from 'expo-router';
import {
  Activity,
  Bot,
  Calendar,
  Check,
  CloudUpload,
  Home,
  Plus,
  Undo2,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type FeedTab = 'today' | 'overdue' | 'done';

export default function TodayScreen() {
  const {
    isOnline,
    scopedVisits,
    referrals,
    pendingSyncCount,
    language,
    activeAsha,
    areaScope,
    toggleVisitCompleted,
    updateVisitNotes,
  } = useAppStore();

  const [tab, setTab] = useState<FeedTab>('today');
  const [selectedVisit, setSelectedVisit] = useState<Visit | null>(null);
  const [vitalsVisit, setVitalsVisit] = useState<Visit | null>(null);

  const overdueVisits = useMemo(
    () =>
      scopedVisits.filter(
        (v) => !v.completed && (v.status === 'overdue' || v.vis_priority === 1 || v.priority === 'high')
      ),
    [scopedVisits]
  );

  const todayVisits = useMemo(
    () => scopedVisits.filter((v) => !v.completed),
    [scopedVisits]
  );

  const doneVisits = useMemo(
    () => scopedVisits.filter((v) => v.completed),
    [scopedVisits]
  );

  const activeList = useMemo(() => {
    if (tab === 'overdue') return overdueVisits;
    if (tab === 'done') return doneVisits;
    return todayVisits;
  }, [tab, todayVisits, overdueVisits, doneVisits]);

  const openReferrals = referrals.filter((r) => r.status !== 'completed').length;
  const firstName = activeAsha.name.split(' ')[0];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Minimal Calm Header */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.displayTitle}>Good day, {firstName}</Text>
            <Text style={styles.summaryLine}>
              {overdueVisits.length} urgent · {todayVisits.length} due · {openReferrals} open cases
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/(tabs)/profile')}
            style={styles.statusBtn}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Connectivity and sync status"
          >
            <StatusPill
              online={isOnline}
              label={isOnline ? t('online', language) : t('offline', language)}
            />
            {pendingSyncCount > 0 ? (
              <View style={styles.syncChip}>
                <CloudUpload size={12} color={palette.warning} />
                <Text style={styles.syncChipText}>{pendingSyncCount}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>

        <BackendStatusBanner compact />

        {/* Compact AI Shift Briefing */}
        <DailyBriefingCard
          village={areaScope === 'my_villages' ? activeAsha?.villages?.[0] : undefined}
          language={language}
        />

        {/* Single Segmented Switcher */}
        <View style={styles.controlsRow}>
          <View style={{ flex: 1 }}>
            <SegmentedControl<FeedTab>
              value={tab}
              onChange={setTab}
              options={[
                { value: 'today', label: 'Due', count: todayVisits.length },
                { value: 'overdue', label: 'Urgent', count: overdueVisits.length },
                { value: 'done', label: 'Done', count: doneVisits.length },
              ]}
            />
          </View>
        </View>

        {/* Action link row */}
        <View style={styles.sectionBar}>
          <Text style={styles.sectionHeading}>
            {tab === 'overdue'
              ? 'Urgent & Overdue Visits'
              : tab === 'done'
                ? 'Completed Today'
                : 'Prioritised Shift Queue'}
          </Text>
          <View style={styles.sectionLinks}>
            <TouchableOpacity
              style={styles.subtleBtn}
              onPress={() => router.push({ pathname: '/(tabs)/visits', params: { openAdd: '1' } })}
              accessibilityRole="button"
              accessibilityLabel="Add visit"
            >
              <Plus size={14} color={palette.primary} strokeWidth={2.4} />
              <Text style={styles.subtleBtnText}>Add</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.subtleBtn}
              onPress={() => router.push('/(tabs)/visits')}
              accessibilityRole="button"
              accessibilityLabel="Open full visit planner"
            >
              <Calendar size={13} color={palette.textSecondary} />
              <Text style={[styles.subtleBtnText, { color: palette.textSecondary }]}>Planner</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Scannable Hairline Visit List */}
        {activeList.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>
              {tab === 'done' ? 'No completed visits yet' : 'All caught up!'}
            </Text>
            <Text style={styles.emptyText}>
              {tab === 'done'
                ? 'Tap any due visit to log vitals or mark it done.'
                : 'No pending visits in this view for your selected village scope.'}
            </Text>
          </View>
        ) : (
          <ListGroup>
            {activeList.slice(0, 30).map((v, idx) => {
              const isUrgent = v.priority === 'high' || v.vis_priority === 1;
              const isOverdue = v.status === 'overdue';
              const badge = v.completed
                ? 'Done'
                : isOverdue
                  ? 'Overdue'
                  : isUrgent
                    ? 'Urgent'
                    : 'Today';
              const badgeTone = v.completed
                ? 'success'
                : isOverdue || isUrgent
                  ? 'danger'
                  : 'brand';

              return (
                <ListRow
                  key={v.id}
                  title={`${v.patientName} · ${v.due_item || v.type}`}
                  subtitle={`${v.village} · ${v.householdId}${v.notes ? ` · ${v.notes}` : ''}`}
                  leading={
                    <View
                      style={[
                        styles.statusDot,
                        {
                          backgroundColor: v.completed
                            ? palette.success
                            : isUrgent || isOverdue
                              ? palette.error
                              : palette.primary,
                        },
                      ]}
                    />
                  }
                  badge={badge}
                  badgeTone={badgeTone}
                  isLast={idx === Math.min(activeList.length, 30) - 1}
                  onPress={() => setSelectedVisit(v)}
                />
              );
            })}
          </ListGroup>
        )}

        {activeList.length > 30 && (
          <TouchableOpacity
            style={styles.viewAllBtn}
            onPress={() => router.push('/(tabs)/visits')}
            activeOpacity={0.8}
          >
            <Text style={styles.viewAllText}>View all {activeList.length} visits in planner</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Focused Visit Action Bottom Sheet (Progressive Disclosure) */}
      <BottomSheet
        visible={selectedVisit !== null}
        title={selectedVisit ? `${selectedVisit.patientName}` : ''}
        subtitle={
          selectedVisit
            ? `${selectedVisit.due_item || selectedVisit.type} · ${selectedVisit.village} (${selectedVisit.householdId})`
            : undefined
        }
        onClose={() => setSelectedVisit(null)}
      >
        {selectedVisit && (
          <View style={styles.sheetActions}>
            {selectedVisit.notes ? (
              <View style={styles.noteBox}>
                <Text style={styles.noteLabel}>Latest Note</Text>
                <Text style={styles.noteValue}>{selectedVisit.notes}</Text>
              </View>
            ) : null}

            <TouchableOpacity
              style={styles.primaryAction}
              activeOpacity={0.85}
              onPress={() => {
                const target = selectedVisit;
                setSelectedVisit(null);
                setVitalsVisit(target);
              }}
            >
              <Activity size={18} color="#FFFFFF" strokeWidth={2.2} />
              <Text style={styles.primaryActionText}>Log Vitals &amp; Complete Visit</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryAction}
              activeOpacity={0.85}
              onPress={() => {
                toggleVisitCompleted(selectedVisit.id);
                setSelectedVisit(null);
              }}
            >
              {selectedVisit.completed ? (
                <Undo2 size={18} color={palette.warning} strokeWidth={2.2} />
              ) : (
                <Check size={18} color={palette.success} strokeWidth={2.4} />
              )}
              <Text
                style={[
                  styles.secondaryActionText,
                  { color: selectedVisit.completed ? palette.warning : palette.success },
                ]}
              >
                {selectedVisit.completed ? 'Mark as Pending' : 'Quick Mark Done'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryAction}
              activeOpacity={0.85}
              onPress={() => {
                const hhId = selectedVisit.householdId;
                setSelectedVisit(null);
                router.push({ pathname: '/(tabs)/household-detail', params: { id: hhId } });
              }}
            >
              <Home size={18} color={palette.textPrimary} strokeWidth={2} />
              <Text style={styles.secondaryActionText}>Open Family Profile</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryAction}
              activeOpacity={0.85}
              onPress={() => {
                const hhId = selectedVisit.householdId;
                const patient = selectedVisit.patientName;
                setSelectedVisit(null);
                router.push({
                  pathname: '/(tabs)/assistant',
                  params: { householdId: hhId, memberName: patient },
                });
              }}
            >
              <Bot size={18} color={palette.primary} strokeWidth={2} />
              <Text style={[styles.secondaryActionText, { color: palette.primaryDark }]}>
                Ask AI Triage Agent
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </BottomSheet>

      <VisitVitalsModal
        visit={vitalsVisit}
        visible={vitalsVisit !== null}
        onClose={() => setVitalsVisit(null)}
        onSaved={(visitId, _vitals, notesSummary) => {
          if (notesSummary) updateVisitNotes(visitId, notesSummary);
          const target = scopedVisits.find((x) => x.id === visitId);
          if (target && !target.completed) {
            toggleVisitCompleted(visitId, notesSummary || undefined);
          }
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: palette.background,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 110,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: spacing.md,
  },
  displayTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.textPrimary,
  },
  summaryLine: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: 'PlusJakartaSans-Medium',
    color: palette.textSecondary,
    marginTop: 2,
  },
  statusBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
  },
  syncChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: palette.warningSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  syncChipText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.warning,
  },
  controlsRow: {
    marginBottom: spacing.md,
  },
  sectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionHeading: {
    fontSize: 15,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.textPrimary,
  },
  sectionLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  subtleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 36,
    borderRadius: 999,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  subtleBtnText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.primary,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  emptyCard: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    padding: spacing.xl,
    alignItems: 'center',
    gap: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.textPrimary,
  },
  emptyText: {
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textSecondary,
    textAlign: 'center',
  },
  viewAllBtn: {
    marginTop: spacing.md,
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewAllText: {
    fontSize: 14,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.primary,
  },
  sheetActions: {
    gap: 10,
  },
  noteBox: {
    backgroundColor: palette.background,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 12,
    marginBottom: 4,
  },
  noteLabel: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.textTertiary,
    textTransform: 'uppercase',
  },
  noteValue: {
    fontSize: 14,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textPrimary,
    marginTop: 2,
  },
  primaryAction: {
    minHeight: 50,
    borderRadius: radius.md,
    backgroundColor: palette.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  primaryActionText: {
    fontSize: 15,
    fontFamily: 'PlusJakartaSans-Bold',
    color: '#FFFFFF',
  },
  secondaryAction: {
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: palette.background,
    borderWidth: 1,
    borderColor: palette.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  secondaryActionText: {
    fontSize: 14,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textPrimary,
  },
});
