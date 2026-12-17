import { BottomSheet, ListGroup, ListRow } from '@/components/CalmPrimitives';
import { BackendStatusBanner } from '@/components/ui';
import { useAppStore } from '@/store/appStore';
import { palette, radius, spacing } from '@/theme';
import { router } from 'expo-router';
import { Check, Plus, Search, SlidersHorizontal, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type CohortFilter = 'all' | 'high_risk' | 'pregnant' | 'children' | 'ncd';

const FILTER_OPTIONS: { value: CohortFilter; label: string; hint: string }[] = [
  { value: 'all', label: 'All Families', hint: 'Show every household in your current village scope' },
  { value: 'high_risk', label: 'High-Risk Only', hint: 'Flagged VIS P1 priority households' },
  { value: 'pregnant', label: 'Pregnant (ANC)', hint: 'Households with expectant mothers' },
  { value: 'children', label: 'Children & Newborns', hint: 'Under-5 immunisation, HBNC & MUAC cohort' },
  { value: 'ncd', label: 'NCD (Hypertension / Diabetes)', hint: 'Monthly BP & blood sugar follow-ups' },
];

export default function FamiliesScreen() {
  const { scopedHouseholds, areaScope, activeAsha } = useAppStore();
  const [query, setQuery] = useState('');
  const [cohort, setCohort] = useState<CohortFilter>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(40);

  const highRiskCount = useMemo(
    () => scopedHouseholds.filter((h) => h.highRisk).length,
    [scopedHouseholds]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedHouseholds.filter((h) => {
      if (cohort === 'high_risk' && !h.highRisk) return false;
      if (cohort === 'pregnant' && !h.members.some((m) => m.isPregnant)) return false;
      if (
        cohort === 'children' &&
        !h.members.some((m) => m.childAgeMonths !== undefined || m.age <= 5)
      ) {
        return false;
      }
      if (
        cohort === 'ncd' &&
        !h.members.some((m) => (m.chronicDiseases?.length ?? 0) > 0)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        h.familyName.toLowerCase().includes(q) ||
        (h.headName && h.headName.toLowerCase().includes(q)) ||
        h.village.toLowerCase().includes(q) ||
        h.id.toLowerCase().includes(q) ||
        h.members.some((m) => m.name.toLowerCase().includes(q))
      );
    });
  }, [scopedHouseholds, query, cohort]);

  const activeFilterLabel =
    cohort === 'all' ? null : FILTER_OPTIONS.find((f) => f.value === cohort)?.label;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.displayTitle}>Families</Text>
            <Text style={styles.subtitle}>
              {scopedHouseholds.length} registered · {highRiskCount} high-risk ·{' '}
              {areaScope === 'my_villages' ? activeAsha.villages.join(', ') : 'All Chandrapuri'}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => router.push('/(tabs)/add-household')}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Register new family"
          >
            <Plus size={16} color="#FFFFFF" strokeWidth={2.4} />
            <Text style={styles.addBtnText}>Add</Text>
          </TouchableOpacity>
        </View>

        <BackendStatusBanner compact />

        {/* Search + Single Filter Sheet Trigger */}
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Search size={16} color={palette.textTertiary} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search name, village, or HH ID"
              placeholderTextColor={palette.textTertiary}
              value={query}
              onChangeText={setQuery}
            />
            {query ? (
              <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
                <X size={16} color={palette.textTertiary} />
              </TouchableOpacity>
            ) : null}
          </View>
          <TouchableOpacity
            style={[styles.filterBtn, cohort !== 'all' && styles.filterBtnActive]}
            onPress={() => setShowFilters(true)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Filter families"
          >
            <SlidersHorizontal
              size={16}
              color={cohort !== 'all' ? '#FFFFFF' : palette.textPrimary}
              strokeWidth={2}
            />
            <Text style={[styles.filterBtnText, cohort !== 'all' && { color: '#FFFFFF' }]}>
              {cohort !== 'all' ? 'Filter (1)' : 'Filter'}
            </Text>
          </TouchableOpacity>
        </View>

        {activeFilterLabel && (
          <View style={styles.activeFilterBar}>
            <Text style={styles.activeFilterText}>Filtered by: {activeFilterLabel}</Text>
            <TouchableOpacity onPress={() => setCohort('all')}>
              <Text style={styles.clearFilterText}>Clear</Text>
            </TouchableOpacity>
          </View>
        )}

        {filtered.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No matching families</Text>
            <Text style={styles.emptyText}>Try clearing the search query or cohort filter.</Text>
          </View>
        ) : (
          <ListGroup>
            {filtered.slice(0, visibleCount).map((hh, idx) => {
              const dueCount = hh.pendingActivities.length;
              return (
                <ListRow
                  key={hh.id}
                  title={hh.headName || hh.familyName}
                  subtitle={`${hh.village} · ${hh.members.length} members${
                    dueCount > 0 ? ` · ${dueCount} due` : ''
                  }`}
                  leading={
                    <View
                      style={[
                        styles.dot,
                        { backgroundColor: hh.highRisk ? palette.error : palette.borderStrong },
                      ]}
                    />
                  }
                  badge={hh.highRisk ? 'High-Risk' : dueCount > 0 ? `${dueCount} due` : undefined}
                  badgeTone={hh.highRisk ? 'danger' : 'brand'}
                  isLast={idx === Math.min(filtered.length, visibleCount) - 1}
                  onPress={() =>
                    router.push({ pathname: '/(tabs)/household-detail', params: { id: hh.id } })
                  }
                />
              );
            })}
          </ListGroup>
        )}

        {filtered.length > visibleCount && (
          <TouchableOpacity
            style={styles.loadMoreBtn}
            onPress={() => setVisibleCount((c) => c + 40)}
            activeOpacity={0.8}
          >
            <Text style={styles.loadMoreText}>
              Show more ({filtered.length - visibleCount} remaining)
            </Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <BottomSheet
        visible={showFilters}
        title="Filter Families"
        subtitle="Select a clinical cohort to focus your register"
        onClose={() => setShowFilters(false)}
      >
        <View style={{ gap: 8 }}>
          {FILTER_OPTIONS.map((opt) => {
            const active = cohort === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                style={[styles.filterOption, active && styles.filterOptionActive]}
                onPress={() => {
                  setCohort(opt.value);
                  setShowFilters(false);
                }}
                activeOpacity={0.8}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.filterOptLabel, active && { color: palette.primaryDark }]}>
                    {opt.label}
                  </Text>
                  <Text style={styles.filterOptHint}>{opt.hint}</Text>
                </View>
                {active ? <Check size={18} color={palette.primary} strokeWidth={2.5} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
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
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: 'PlusJakartaSans-Medium',
    color: palette.textSecondary,
    marginTop: 2,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: palette.primary,
  },
  addBtnText: {
    fontSize: 14,
    fontFamily: 'PlusJakartaSans-Bold',
    color: '#FFFFFF',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: spacing.md,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textPrimary,
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  filterBtnActive: {
    backgroundColor: palette.primary,
    borderColor: palette.primary,
  },
  filterBtnText: {
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textPrimary,
  },
  activeFilterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: palette.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.sm,
    marginBottom: spacing.sm,
  },
  activeFilterText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.primaryDark,
  },
  clearFilterText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.primary,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  emptyCard: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    padding: spacing.xl,
    alignItems: 'center',
    gap: 4,
  },
  emptyTitle: { fontSize: 16, fontFamily: 'PlusJakartaSans-Bold', color: palette.textPrimary },
  emptyText: { fontSize: 13, fontFamily: 'PlusJakartaSans-Regular', color: palette.textSecondary },
  loadMoreBtn: {
    marginTop: spacing.md,
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreText: { fontSize: 14, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.primary },
  filterOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 58,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: palette.background,
    borderWidth: 1,
    borderColor: palette.border,
  },
  filterOptionActive: {
    backgroundColor: palette.primarySoft,
    borderColor: palette.primary,
  },
  filterOptLabel: { fontSize: 14, fontFamily: 'PlusJakartaSans-Bold', color: palette.textPrimary },
  filterOptHint: { fontSize: 12, fontFamily: 'PlusJakartaSans-Regular', color: palette.textSecondary, marginTop: 2 },
});
