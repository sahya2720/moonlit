import { VisitVitalsModal } from '@/components/VisitVitalsModal';
import {
  BackendStatusBanner,
  Card,
  Chip,
  EmptyState,
  PrimaryButton,
  PriorityBadge,
  ScreenHeader,
} from '@/components/ui';
import { CHANDRAPURI_VILLAGES } from '@/data/households';
import { t } from '@/data/i18n';
import { palette, radius, spacing } from '@/theme';
import { useAppStore } from '@/store/appStore';
import type { Priority, Visit, VisitType } from '@/types';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Activity,
  Baby,
  Calendar,
  Check,
  ClipboardList,
  HeartPulse,
  Home,
  Plus,
  Scale,
  Search,
  Syringe,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const PRIORITY_FILTERS = ['All', 'P1 High', 'P2 Medium', 'P3 Low'] as const;
const STATUS_FILTERS = ['All Status', 'Overdue', 'Due Today', 'Due This Week'] as const;
const COMPLETION_FILTERS = ['Pending', 'All', 'Completed'] as const;
const VISIT_TYPES: VisitType[] = [
  'ANC Checkup',
  'Newborn Check',
  'Immunisation',
  'Growth Monitoring',
  'BP Check',
  'Diabetes Follow-up',
  'General Follow-up',
];

function visitIcon(type: string) {
  if (type.includes('ANC') || type.includes('Newborn'))
    return <Baby size={20} color={palette.primary} strokeWidth={2} />;
  if (type.includes('Immun')) return <Syringe size={20} color="#7C3AED" strokeWidth={2} />;
  if (type.includes('BP') || type.includes('Diabetes'))
    return <HeartPulse size={20} color="#DC2626" strokeWidth={2} />;
  if (type.includes('Growth')) return <Scale size={20} color="#B45309" strokeWidth={2} />;
  return <Activity size={20} color={palette.primary} strokeWidth={2} />;
}

function formatStatusLabel(status?: Visit['status']): { label: string; bg: string; fg: string } | null {
  if (status === 'overdue') return { label: 'OVERDUE', bg: '#FEE2E2', fg: '#B91C1C' };
  if (status === 'due_today') return { label: 'DUE TODAY', bg: '#FEF3C7', fg: '#B45309' };
  if (status === 'due_this_week') return { label: 'DUE THIS WEEK', bg: '#EDE9FE', fg: '#7C3AED' };
  return null;
}

export default function VisitsScreen() {
  const params = useLocalSearchParams<{ openAdd?: string; householdId?: string }>();
  const {
    visits,
    scopedVisits,
    areaScope,
    setAreaScope,
    activeAsha,
    language,
    toggleVisitCompleted,
    updateVisitNotes,
    addVisit: addVisitToStore,
    households,
    scopedHouseholds,
  } = useAppStore();

  const [filter, setFilter] = useState<(typeof PRIORITY_FILTERS)[number]>('All');
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>('All Status');
  const [completionFilter, setCompletionFilter] = useState<(typeof COMPLETION_FILTERS)[number]>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [notesFor, setNotesFor] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [vitalsVisit, setVitalsVisit] = useState<Visit | null>(null);
  const [newPatient, setNewPatient] = useState('');
  const [newHouseholdQuery, setNewHouseholdQuery] = useState('');
  const [newVillage, setNewVillage] = useState('');
  const [newType, setNewType] = useState<VisitType>('General Follow-up');
  const [newPriority, setNewPriority] = useState<Priority>('medium');
  const [newDueItem, setNewDueItem] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const lastHandledAddKeyRef = useRef<string>('');

  useEffect(() => {
    if (params.openAdd !== '1') return;
    const key = `${params.openAdd}:${params.householdId ?? ''}`;
    if (lastHandledAddKeyRef.current === key) return;
    lastHandledAddKeyRef.current = key;
    const timer = setTimeout(() => {
      const targetHh =
        (params.householdId ? households.find((h) => h.id === params.householdId) : undefined) ??
        scopedHouseholds[0] ??
        households[0];
      setNewPatient(targetHh?.members[0]?.name ?? '');
      setNewHouseholdQuery(targetHh ? `${targetHh.familyName} (${targetHh.id})` : '');
      setNewVillage(targetHh?.village ?? activeAsha.villages[0] ?? 'Amrapur');
      setNewType('General Follow-up');
      setNewPriority('medium');
      setNewDueItem('');
      setNewNotes('');
      setAddError(null);
      setShowAdd(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [params.openAdd, params.householdId, households, scopedHouseholds, activeAsha.villages]);

  const completed = scopedVisits.filter((v) => v.completed).length;
  const progress = scopedVisits.length ? completed / scopedVisits.length : 0;

  const statusCounts = useMemo(() => {
    let overdue = 0;
    let dueToday = 0;
    let dueWeek = 0;
    for (const v of scopedVisits) {
      if (v.completed) continue;
      if (v.status === 'overdue') overdue += 1;
      else if (v.status === 'due_today') dueToday += 1;
      else dueWeek += 1;
    }
    return { overdue, dueToday, dueWeek };
  }, [scopedVisits]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const order = { high: 0, medium: 1, low: 2 } as const;
    const statusOrder = { overdue: 0, due_today: 1, due_this_week: 2 } as const;

    return scopedVisits
      .filter((v) => {
        if (completionFilter === 'Pending' && v.completed) return false;
        if (completionFilter === 'Completed' && !v.completed) return false;
        if (filter === 'P1 High' && v.priority !== 'high' && v.vis_priority !== 1) return false;
        if (filter === 'P2 Medium' && v.priority !== 'medium' && v.vis_priority !== 2) return false;
        if (filter === 'P3 Low' && v.priority !== 'low' && v.vis_priority !== 3) return false;
        if (statusFilter === 'Overdue' && v.status !== 'overdue') return false;
        if (statusFilter === 'Due Today' && v.status !== 'due_today') return false;
        if (statusFilter === 'Due This Week' && v.status !== 'due_this_week') return false;
        if (q) {
          const hay = [
            v.patientName,
            v.member_id ?? '',
            v.due_item ?? '',
            v.village,
            v.householdId,
            v.householdName,
            v.type,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const pDiff = (a.vis_priority ?? order[a.priority] + 1) - (b.vis_priority ?? order[b.priority] + 1);
        if (pDiff !== 0) return pDiff;
        const sA = a.status ? statusOrder[a.status] : 9;
        const sB = b.status ? statusOrder[b.status] : 9;
        if (sA !== sB) return sA - sB;
        return (a.due_date ?? a.time).localeCompare(b.due_date ?? b.time);
      });
  }, [scopedVisits, completionFilter, filter, statusFilter, searchQuery]);

  const modalSuggestedHouseholds = useMemo(() => {
    const base = scopedHouseholds.length > 0 ? scopedHouseholds : households;
    return base.slice(0, 6);
  }, [scopedHouseholds, households]);

  const orderedModalVillages = useMemo(() => {
    const rest = CHANDRAPURI_VILLAGES.filter((v) => !activeAsha.villages.includes(v));
    return [...activeAsha.villages, ...rest];
  }, [activeAsha.villages]);

  const openNotes = (id: string, existing?: string) => {
    setNoteText(existing ?? '');
    setNotesFor(id);
  };

  const saveNotes = () => {
    if (notesFor) {
      updateVisitNotes(notesFor, noteText);
    }
    setNotesFor(null);
  };

  const openAddModal = () => {
    const firstHh = scopedHouseholds[0] ?? households[0];
    setNewPatient('');
    setNewHouseholdQuery(firstHh ? `${firstHh.familyName} (${firstHh.id})` : '');
    setNewVillage(firstHh?.village ?? activeAsha.villages[0] ?? 'Amrapur');
    setNewType('General Follow-up');
    setNewPriority('medium');
    setNewDueItem('');
    setNewNotes('');
    setAddError(null);
    setShowAdd(true);
  };

  const submitAddVisit = () => {
    const trimmedPatient = newPatient.trim();
    if (!trimmedPatient) {
      setAddError('Please enter the patient name.');
      return;
    }

    const qLower = newHouseholdQuery.trim().toLowerCase();
    const matchedHh =
      households.find(
        (h) =>
          h.id.toLowerCase() === qLower ||
          `${h.familyName} (${h.id})`.toLowerCase() === qLower
      ) ??
      scopedHouseholds[0] ??
      households[0];

    const visPrio = newPriority === 'high' ? 1 : newPriority === 'medium' ? 2 : 3;
    const dueItemCode = newDueItem.trim() || newType;

    addVisitToStore({
      id: `V-CUSTOM-${Date.now()}`,
      householdId: matchedHh?.id ?? 'HH-LOCAL',
      householdName: matchedHh
        ? `${matchedHh.familyName} (${matchedHh.id})`
        : newHouseholdQuery.trim() || 'Local Family',
      village: newVillage.trim() || matchedHh?.village || activeAsha.villages[0] || 'Amrapur',
      patientName: trimmedPatient,
      type: newType,
      priority: newPriority,
      vis_priority: visPrio,
      due_item: dueItemCode,
      status: newPriority === 'low' ? 'due_this_week' : 'due_today',
      due_date: '2026-10-26',
      time: '05:00 PM',
      completed: false,
      notes: newNotes.trim() || undefined,
    });
    setShowAdd(false);
  };

  const renderVisitCard = ({ item: v }: { item: Visit }) => {
    const statusTag = formatStatusLabel(v.status);
    return (
      <Card style={{ marginBottom: spacing.sm }}>
        <View style={styles.visitRow}>
          <View style={[styles.visitIcon, v.completed && { backgroundColor: '#F3EEFF' }]}>
            {v.completed ? <Check size={20} color={palette.primary} strokeWidth={2.5} /> : visitIcon(v.type)}
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Text
                style={[
                  styles.visitTitle,
                  v.completed && { textDecorationLine: 'line-through', color: palette.textTertiary },
                ]}
              >
                {v.due_item ? `${v.due_item} · ${v.type}` : v.type}
              </Text>
              <PriorityBadge priority={v.priority} />
            </View>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() =>
                router.push({ pathname: '/(tabs)/household-detail', params: { id: v.householdId } })
              }
            >
              <Text style={styles.visitMeta}>
                {v.patientName}
                {v.member_id ? ` · ${v.member_id}` : ''} · {v.householdName.split(' (')[0]} · {v.village}
              </Text>
            </TouchableOpacity>
            <View style={styles.metaBadgesRow}>
              {v.vis_priority !== undefined && (
                <View style={styles.visPill}>
                  <Text style={styles.visPillText}>P{v.vis_priority}</Text>
                </View>
              )}
              {statusTag && (
                <View style={[styles.visPill, { backgroundColor: statusTag.bg }]}>
                  <Text style={[styles.visPillText, { color: statusTag.fg }]}>{statusTag.label}</Text>
                </View>
              )}
              <Text style={styles.visitTime}>
                {v.due_date ? `Due ${v.due_date} · ` : ''}
                {v.time}
              </Text>
            </View>
            {v.dangerSigns && v.dangerSigns.length > 0 && !v.completed && (
              <View style={styles.dangerRow}>
                {v.dangerSigns.map((d) => (
                  <View key={d} style={styles.dangerChip}>
                    <Text style={styles.dangerChipText}>{d}</Text>
                  </View>
                ))}
              </View>
            )}
            {v.notes ? <Text style={styles.notePreview}>&ldquo;{v.notes}&rdquo;</Text> : null}
          </View>
        </View>
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.actionBtn, v.completed && styles.undoBtn]}
            onPress={() => toggleVisitCompleted(v.id)}
            activeOpacity={0.85}
          >
            <Check size={15} color={v.completed ? '#B45309' : '#FFFFFF'} strokeWidth={2.5} />
            <Text style={[styles.actionBtnText, v.completed && { color: '#B45309' }]}>
              {v.completed ? 'Undo' : 'Mark Done'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.notesBtn]}
            onPress={() => setVitalsVisit(v)}
            activeOpacity={0.85}
          >
            <Activity size={15} color={palette.primary} strokeWidth={2} />
            <Text style={[styles.actionBtnText, { color: palette.primary }]}>Vitals</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.notesBtn]}
            onPress={() => openNotes(v.id, v.notes)}
            activeOpacity={0.85}
          >
            <ClipboardList size={15} color={palette.primary} strokeWidth={2} />
            <Text style={[styles.actionBtnText, { color: palette.primary }]}>
              {v.notes ? 'Notes' : 'Note'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.householdBtn]}
            onPress={() =>
              router.push({ pathname: '/(tabs)/household-detail', params: { id: v.householdId } })
            }
            activeOpacity={0.85}
          >
            <Home size={14} color={palette.textSecondary} strokeWidth={2} />
            <Text style={[styles.actionBtnText, { color: palette.textSecondary }]}>Family</Text>
          </TouchableOpacity>
        </View>
      </Card>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }} edges={['top']}>
      <ScreenHeader
        title={t('dailyVisitPlanner', language)}
        subtitle={
          areaScope === 'my_villages'
            ? `${scopedVisits.length} visits in ${activeAsha.villages.join(', ')} · ${statusCounts.overdue} overdue`
            : `${visits.length} Chandrapuri visits · ${statusCounts.overdue} overdue`
        }
        icon={<Calendar size={19} color="#FFFFFF" strokeWidth={2} />}
        right={
          <TouchableOpacity style={styles.addBtn} onPress={openAddModal} activeOpacity={0.85}>
            <Plus size={16} color="#FFFFFF" strokeWidth={2.5} />
          </TouchableOpacity>
        }
      />
      <BackendStatusBanner />

      <View style={[styles.progressWrap, { marginTop: spacing.md }]}>
        <View style={styles.progressHeader}>
          <Text style={styles.progressLabel}>
            {completed}/{scopedVisits.length} completed · {statusCounts.overdue} overdue · {statusCounts.dueToday} today
          </Text>
          <Text style={styles.progressValue}>{filtered.length} shown</Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </View>

      <View style={styles.searchWrap}>
        <View style={styles.searchBar}>
          <Search size={16} color={palette.textTertiary} strokeWidth={2} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search patient, member ID, due item, village…"
            placeholderTextColor={palette.textTertiary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
              <X size={15} color={palette.textTertiary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <View style={styles.chipsRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center' }}>
          {PRIORITY_FILTERS.map((f) => (
            <Chip key={f} label={f} active={filter === f} onPress={() => setFilter(f)} />
          ))}
        </ScrollView>
      </View>

      <View style={styles.statusChipsWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {COMPLETION_FILTERS.map((cf) => (
            <Chip
              key={cf}
              label={cf}
              active={completionFilter === cf}
              onPress={() => setCompletionFilter(cf)}
            />
          ))}
          {STATUS_FILTERS.map((sf) => (
            <Chip
              key={sf}
              label={sf}
              active={statusFilter === sf}
              onPress={() => setStatusFilter(sf)}
            />
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(v) => v.id}
        renderItem={renderVisitCard}
        contentContainerStyle={styles.list}
        initialNumToRender={20}
        maxToRenderPerBatch={25}
        windowSize={7}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          scopedVisits.length === 0 && visits.length > 0 && areaScope === 'my_villages' ? (
            <View style={{ alignItems: 'center', paddingBottom: spacing.md }}>
              <EmptyState
                title="No due visits in selected villages"
                message={`No VIS-1..6 visits matched ${activeAsha.villages.join(', ')}.`}
              />
              <PrimaryButton
                label="View All Chandrapuri"
                small
                onPress={() => setAreaScope('all_chandrapuri')}
              />
            </View>
          ) : (
            <EmptyState
              title="No visits match these filters"
              message="Adjust the search, priority, completion, or status filter."
            />
          )
        }
        ListFooterComponent={<View style={{ height: spacing.xl }} />}
      />

      <Modal visible={notesFor !== null} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Visit Notes</Text>
            <TextInput
              style={styles.noteInput}
              multiline
              placeholder="e.g. BP 130/84, IFA tablets given, next visit Friday…"
              placeholderTextColor={palette.textTertiary}
              value={noteText}
              onChangeText={setNoteText}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity onPress={() => setNotesFor(null)} style={styles.modalCancel}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <PrimaryButton label="Save Notes" small onPress={saveNotes} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showAdd} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={styles.modalScrollCenter} keyboardShouldPersistTaps="handled">
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Schedule Visit</Text>
              <Text style={styles.fieldLabel}>Quick Pick Household</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4 }}>
                {modalSuggestedHouseholds.map((hh) => {
                  const label = `${hh.headName || hh.familyName} (${hh.id})`;
                  return (
                    <Chip
                      key={hh.id}
                      label={label}
                      active={
                        newHouseholdQuery === `${hh.familyName} (${hh.id})` ||
                        newHouseholdQuery === hh.id
                      }
                      onPress={() => {
                        setNewHouseholdQuery(`${hh.familyName} (${hh.id})`);
                        setNewVillage(hh.village);
                        if (!newPatient.trim() && hh.members[0]) {
                          setNewPatient(hh.members[0].name);
                        }
                      }}
                    />
                  );
                })}
              </ScrollView>

              <Text style={styles.fieldLabel}>Patient name *</Text>
              <TextInput
                style={styles.modalFieldInput}
                placeholder="e.g. Sunita Devi"
                placeholderTextColor={palette.textTertiary}
                value={newPatient}
                onChangeText={(val) => {
                  setNewPatient(val);
                  if (addError) setAddError(null);
                }}
              />
              <Text style={styles.fieldLabel}>Household / ID</Text>
              <TextInput
                style={styles.modalFieldInput}
                placeholder="e.g. HH-014Q8O"
                placeholderTextColor={palette.textTertiary}
                value={newHouseholdQuery}
                onChangeText={setNewHouseholdQuery}
              />
              <Text style={styles.fieldLabel}>Village</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4, marginBottom: 6 }}>
                {orderedModalVillages.map((v) => (
                  <Chip key={v} label={v} active={newVillage === v} onPress={() => setNewVillage(v)} />
                ))}
              </ScrollView>
              <TextInput
                style={styles.modalFieldInput}
                placeholder="e.g. Amrapur"
                placeholderTextColor={palette.textTertiary}
                value={newVillage}
                onChangeText={setNewVillage}
              />
              <Text style={styles.fieldLabel}>Visit Type</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4 }}>
                {VISIT_TYPES.map((vt) => (
                  <Chip key={vt} label={vt} active={newType === vt} onPress={() => setNewType(vt)} />
                ))}
              </ScrollView>
              <Text style={styles.fieldLabel}>Priority Tier</Text>
              <View style={{ flexDirection: 'row', gap: spacing.xs, marginTop: 4 }}>
                {(['high', 'medium', 'low'] as const).map((p) => (
                  <Chip
                    key={p}
                    label={p === 'high' ? 'High (P1)' : p === 'medium' ? 'Medium (P2)' : 'Low (P3)'}
                    active={newPriority === p}
                    onPress={() => setNewPriority(p)}
                  />
                ))}
              </View>
              <Text style={styles.fieldLabel}>Due Item Code (optional)</Text>
              <TextInput
                style={styles.modalFieldInput}
                placeholder="e.g. ANC-2, Penta-2, MUAC-check"
                placeholderTextColor={palette.textTertiary}
                value={newDueItem}
                onChangeText={setNewDueItem}
              />
              <Text style={styles.fieldLabel}>Notes (optional)</Text>
              <TextInput
                style={styles.modalFieldInput}
                placeholder="Follow-up instructions"
                placeholderTextColor={palette.textTertiary}
                value={newNotes}
                onChangeText={setNewNotes}
              />
              {addError ? <Text style={styles.errorText}>{addError}</Text> : null}
              <View style={styles.modalActions}>
                <TouchableOpacity onPress={() => setShowAdd(false)} style={styles.modalCancel}>
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </TouchableOpacity>
                <PrimaryButton label="Save Visit" small onPress={submitAddVisit} />
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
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
  scopeWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  scopeTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  triageMini: {
    backgroundColor: '#F6F4FA',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  triageMiniText: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.primaryDark,
  },
  progressWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  progressLabel: { fontSize: 13, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textPrimary },
  progressValue: { fontSize: 13, fontFamily: 'PlusJakartaSans-Bold', color: palette.primary },
  progressTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: '#E5EDE8',
    overflow: 'hidden',
  },
  progressFill: { height: 10, borderRadius: 5, backgroundColor: palette.primary },
  searchWrap: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: palette.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.border,
    paddingHorizontal: spacing.md,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 9,
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textPrimary,
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  statusChipsWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
  addBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { padding: spacing.lg, paddingTop: spacing.xs },
  visitRow: { flexDirection: 'row', gap: spacing.sm },
  visitIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#F6F4FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  visitTitle: { fontSize: 15, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textPrimary, flex: 1 },
  visitMeta: { fontSize: 12, fontFamily: 'PlusJakartaSans-Regular', color: palette.primaryDark, marginTop: 2 },
  metaBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 5,
  },
  visPill: {
    backgroundColor: '#F3EEFF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  visPillText: { fontSize: 10, fontFamily: 'PlusJakartaSans-Bold', color: palette.primary },
  visitTime: { fontSize: 11, fontFamily: 'PlusJakartaSans-Medium', color: palette.textTertiary },
  dangerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6 },
  dangerChip: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  dangerChipText: { fontSize: 10, fontFamily: 'PlusJakartaSans-SemiBold', color: '#DC2626' },
  notePreview: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-Regular',
    fontStyle: 'italic',
    color: palette.textSecondary,
    marginTop: 6,
  },
  actionRow: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.sm },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: palette.primary,
    borderRadius: 10,
    paddingVertical: 9,
  },
  undoBtn: { backgroundColor: '#FEF3C7' },
  notesBtn: {
    backgroundColor: '#F3EEFF',
  },
  householdBtn: {
    flex: 0.75,
    backgroundColor: '#F1F5F3',
  },
  actionBtnText: { fontSize: 12, fontFamily: 'PlusJakartaSans-SemiBold', color: '#FFFFFF' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalScrollCenter: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  modalCard: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  modalTitle: { fontSize: 17, fontFamily: 'PlusJakartaSans-Bold', color: palette.textPrimary, marginBottom: spacing.xs },
  fieldLabel: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textSecondary,
    marginTop: spacing.sm,
  },
  modalFieldInput: {
    marginTop: 4,
    backgroundColor: palette.background,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: palette.border,
    paddingHorizontal: spacing.sm,
    paddingVertical: 9,
    fontSize: 14,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textPrimary,
  },
  noteInput: {
    minHeight: 90,
    backgroundColor: palette.background,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: palette.border,
    padding: spacing.sm,
    fontSize: 14,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textPrimary,
    textAlignVertical: 'top',
  },
  errorText: {
    marginTop: spacing.xs,
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: '#DC2626',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  modalCancel: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  modalCancelText: { fontSize: 13, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textTertiary },
});
