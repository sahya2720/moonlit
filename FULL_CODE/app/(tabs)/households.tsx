import {
  AreaScopeToggle,
  BackendStatusBanner,
  Card,
  Chip,
  EmptyState,
  HouseholdCard,
  PrimaryButton,
  ScreenHeader,
} from '@/components/ui';
import { CHANDRAPURI_VILLAGES } from '@/data/households';
import { t } from '@/data/i18n';
import { palette, radius, spacing } from '@/theme';
import { useAppStore } from '@/store/appStore';
import { router } from 'expo-router';
import { Home, Plus, Search, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const FILTERS = [
  'All',
  'High Risk',
  'Pregnant Women',
  'Newborns (0-2m)',
  'Children (<5y)',
  'Chronic Diseases',
  'Pending Visits',
] as const;

export default function HouseholdsScreen() {
  const { households, scopedHouseholds, areaScope, setAreaScope, activeAsha, language } = useAppStore();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const [selectedVillage, setSelectedVillage] = useState<string>('All Villages');

  const cohortStats = useMemo(() => {
    let highRisk = 0;
    let pregnant = 0;
    let under5 = 0;
    let ncd = 0;
    for (const h of scopedHouseholds) {
      if (h.highRisk) highRisk += 1;
      for (const m of h.members) {
        if (m.isPregnant) pregnant += 1;
        if (m.childAgeMonths !== undefined && m.childAgeMonths < 60) under5 += 1;
        if ((m.chronicDiseases?.length ?? 0) > 0) ncd += 1;
      }
    }
    return { highRisk, pregnant, under5, ncd };
  }, [scopedHouseholds]);

  const availableVillages = useMemo(() => {
    const known = new Set<string>(CHANDRAPURI_VILLAGES);
    for (const h of households) {
      if (h.village) known.add(h.village);
    }
    return ['All Villages', ...Array.from(known)];
  }, [households]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedHouseholds
      .filter((h) => {
        if (
          areaScope === 'all_chandrapuri' &&
          selectedVillage !== 'All Villages' &&
          h.village !== selectedVillage
        ) {
          return false;
        }
        const matchesQuery =
          !q ||
          h.familyName.toLowerCase().includes(q) ||
          (h.headName?.toLowerCase().includes(q) ?? false) ||
          h.houseNumber.toLowerCase().includes(q) ||
          h.village.toLowerCase().includes(q) ||
          h.id.toLowerCase().includes(q) ||
          h.members.some(
            (m) => m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q)
          );
        if (!matchesQuery) return false;
        switch (filter) {
          case 'High Risk':
            return h.highRisk;
          case 'Pregnant Women':
            return h.members.some((m) => m.isPregnant);
          case 'Newborns (0-2m)':
            return h.members.some((m) => m.childAgeMonths !== undefined && m.childAgeMonths <= 2);
          case 'Children (<5y)':
            return h.members.some((m) => m.childAgeMonths !== undefined && m.childAgeMonths < 60);
          case 'Chronic Diseases':
            return h.members.some((m) => (m.chronicDiseases?.length ?? 0) > 0);
          case 'Pending Visits':
            return h.pendingActivities.length > 0;
          default:
            return true;
        }
      })
      .sort((a, b) => {
        const aLocal = a.id.startsWith('HH-LOCAL-');
        const bLocal = b.id.startsWith('HH-LOCAL-');
        if (aLocal !== bLocal) return aLocal ? -1 : 1;
        if (aLocal && bLocal) return b.id.localeCompare(a.id);
        if (a.highRisk !== b.highRisk) return a.highRisk ? -1 : 1;
        const pendDiff = (b.pendingActivities.length > 0 ? 1 : 0) - (a.pendingActivities.length > 0 ? 1 : 0);
        if (pendDiff !== 0) return pendDiff;
        return a.id.localeCompare(b.id);
      });
  }, [scopedHouseholds, areaScope, selectedVillage, query, filter]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }} edges={['top']}>
      <ScreenHeader
        title={t('households', language)}
        subtitle={
          areaScope === 'my_villages'
            ? `${scopedHouseholds.length} families in ${activeAsha.villages.join(', ')} · ${households.length} total block`
            : `${households.length} mapped families across Chandrapuri`
        }
        icon={<Home size={22} color="#FFFFFF" strokeWidth={2} />}
      />
      <BackendStatusBanner />

      <View style={styles.topControls}>
        <View style={styles.scopeRow}>
          <AreaScopeToggle />
          <TouchableOpacity
            style={styles.registerBtn}
            onPress={() => router.push('/(tabs)/add-household')}
            activeOpacity={0.85}
          >
            <Plus size={15} color="#FFFFFF" strokeWidth={2.5} />
            <Text style={styles.registerBtnText}>Register</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.cohortStrip}>
          <Text style={styles.cohortText}>{cohortStats.highRisk} High-Risk</Text>
          <Text style={styles.cohortDot}>·</Text>
          <Text style={styles.cohortText}>{cohortStats.pregnant} Pregnant</Text>
          <Text style={styles.cohortDot}>·</Text>
          <Text style={styles.cohortText}>{cohortStats.under5} Under-5</Text>
          <Text style={styles.cohortDot}>·</Text>
          <Text style={styles.cohortText}>{cohortStats.ncd} NCD</Text>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <View style={styles.searchBar}>
          <Search size={18} color={palette.textTertiary} strokeWidth={2} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search family, head, member ID, village…"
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
      </View>

      <View style={styles.chipsRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {FILTERS.map((f) => (
            <Chip key={f} label={f} active={filter === f} onPress={() => setFilter(f)} />
          ))}
        </ScrollView>
      </View>

      {areaScope === 'all_chandrapuri' ? (
        <View style={styles.villageRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {availableVillages.map((v) => (
              <Chip
                key={v}
                label={v}
                active={selectedVillage === v}
                onPress={() => setSelectedVillage(v)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      <FlatList
        data={filtered}
        keyExtractor={(h) => h.id}
        initialNumToRender={20}
        maxToRenderPerBatch={25}
        windowSize={7}
        contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.xs }}
        ListHeaderComponent={
          <Text style={styles.resultCount}>
            {filtered.length} household{filtered.length === 1 ? '' : 's'} shown (high-risk &amp; due first)
          </Text>
        }
        renderItem={({ item }) => (
          <HouseholdCard
            h={item}
            onPress={() =>
              router.push({
                pathname: '/(tabs)/household-detail',
                params: { id: item.id },
              })
            }
          />
        )}
        ListEmptyComponent={
          scopedHouseholds.length === 0 && households.length > 0 && areaScope === 'my_villages' ? (
            <View style={{ alignItems: 'center', paddingBottom: spacing.md }}>
              <EmptyState
                title="No households in selected villages"
                message={`No households matched ${activeAsha.villages.join(', ')} in current data.`}
              />
              <PrimaryButton
                label="View All Chandrapuri"
                small
                onPress={() => setAreaScope('all_chandrapuri')}
              />
            </View>
          ) : (
            <EmptyState
              title="No households found"
              message="Try a different search, village, or clinical cohort filter."
            />
          )
        }
        ListFooterComponent={
          <TouchableOpacity activeOpacity={0.85} onPress={() => router.push('/(tabs)/add-household')}>
            <Card style={styles.addCard}>
              <Plus size={18} color={palette.primary} strokeWidth={2.2} />
              <Text style={styles.addText}>Register a new Chandrapuri household</Text>
            </Card>
          </TouchableOpacity>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  topControls: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  scopeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  registerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: palette.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  registerBtnText: {
    fontSize: 12,
    fontFamily: 'Inter-SemiBold',
    color: '#FFFFFF',
  },
  cohortStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F5F3FF',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  cohortText: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
    color: palette.primaryDark,
  },
  cohortDot: {
    fontSize: 11,
    color: palette.textTertiary,
  },
  searchWrap: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: palette.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.border,
    paddingHorizontal: spacing.md,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: 'Inter-Regular',
    color: palette.textPrimary,
  },
  chipsRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  villageRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xs,
  },
  resultCount: {
    fontSize: 12,
    fontFamily: 'Inter-SemiBold',
    color: palette.textTertiary,
    marginBottom: spacing.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  addCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderWidth: 1.5,
    borderColor: palette.primary,
    borderStyle: 'dashed',
  },
  addText: { fontSize: 14, fontFamily: 'Inter-SemiBold', color: palette.primary },
});
