import { BackendStatusBanner, PrimaryButton } from '@/components/ui';
import { scopeHouseholdsForWorker, scopeVisitsForWorker } from '@/services/sessionPersistence';
import { useAppStore } from '@/store/appStore';
import { palette, radius, shadow, spacing } from '@/theme';
import { Check, MapPin, ShieldCheck, Users } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export function WorkerSessionScreen() {
  const {
    ashaWorkers,
    activeAsha,
    households,
    visits,
    isLoadingBackend,
    backendConnected,
    confirmSession,
  } = useAppStore();

  const [selectedId, setSelectedId] = useState<string>(activeAsha.id);
  const selectedWorker = ashaWorkers.find((w) => w.id === selectedId) ?? ashaWorkers[0];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          <View style={styles.brandCard}>
            <View style={styles.brandIcon}>
              <ShieldCheck size={24} color="#FFFFFF" strokeWidth={2.2} />
            </View>
            <Text style={styles.brandTitle}>Swasthya Saathi</Text>
            <Text style={styles.brandSubtitle}>
              Chandrapuri Block · Offline-First ASHA Companion
            </Text>
            <Text style={styles.brandMeta}>
              Identify your active ASHA shift to focus daily visits and households on your assigned
              villages. You can switch workers or open All Chandrapuri anytime.
            </Text>
          </View>

          <View style={{ marginTop: spacing.md }}>
            <BackendStatusBanner compact />
          </View>

          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Select Active ASHA Worker</Text>
            {isLoadingBackend ? (
              <View style={styles.loadingPill}>
                <ActivityIndicator size="small" color={palette.primary} />
                <Text style={styles.loadingText}>Loading register…</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.workerList}>
            {ashaWorkers.map((w) => {
              const active = w.id === selectedId;
              const areaHhCount = scopeHouseholdsForWorker(households, w, 'my_villages').length;
              const areaVisCount = scopeVisitsForWorker(visits, w, 'my_villages').length;

              return (
                <TouchableOpacity
                  key={w.id}
                  style={[styles.workerCard, active && styles.workerCardActive]}
                  onPress={() => setSelectedId(w.id)}
                  activeOpacity={0.85}
                >
                  <View style={[styles.workerAvatar, active && styles.workerAvatarActive]}>
                    <Users size={18} color={active ? '#FFFFFF' : palette.primary} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.workerTitleRow}>
                      <Text style={styles.workerName}>{w.name}</Text>
                      <Text style={styles.workerId}>{w.id}</Text>
                    </View>
                    <View style={styles.villageRow}>
                      <MapPin size={12} color={palette.textSecondary} strokeWidth={2} />
                      <Text style={styles.villageText}>
                        {w.villages.join(' · ')}
                      </Text>
                    </View>
                    {backendConnected !== false && areaHhCount > 0 ? (
                      <Text style={styles.countsText}>
                        {areaHhCount} households · {areaVisCount} due VIS visits
                      </Text>
                    ) : null}
                  </View>
                  <View style={[styles.radioCircle, active && styles.radioCircleActive]}>
                    {active ? <Check size={14} color="#FFFFFF" strokeWidth={2.8} /> : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>

          <PrimaryButton
            label={`Start Shift · ${selectedWorker.name} (My Villages)`}
            onPress={() => confirmSession(selectedId, 'my_villages')}
            style={{ marginTop: spacing.lg }}
          />

          <TouchableOpacity
            style={styles.blockBtn}
            onPress={() => confirmSession(selectedId, 'all_chandrapuri')}
            activeOpacity={0.85}
          >
            <Text style={styles.blockBtnText}>
              Enter with Full Block View (All Chandrapuri · {households.length} households)
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: palette.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  container: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
  },
  brandCard: {
    backgroundColor: palette.primaryDark,
    borderRadius: radius.lg,
    padding: spacing.lg,
    ...shadow.card,
  },
  brandIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  brandTitle: {
    fontSize: 22,
    fontFamily: 'Inter-Bold',
    color: '#FFFFFF',
  },
  brandSubtitle: {
    fontSize: 13,
    fontFamily: 'Inter-SemiBold',
    color: 'rgba(255,255,255,0.88)',
    marginTop: 2,
  },
  brandMeta: {
    fontSize: 12,
    fontFamily: 'Inter-Regular',
    color: 'rgba(255,255,255,0.8)',
    lineHeight: 18,
    marginTop: spacing.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: 'Inter-SemiBold',
    color: palette.textPrimary,
  },
  loadingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  loadingText: {
    fontSize: 11,
    fontFamily: 'Inter-Medium',
    color: palette.primary,
  },
  workerList: {
    gap: spacing.sm,
  },
  workerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: palette.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1.5,
    borderColor: palette.border,
    ...shadow.card,
  },
  workerCardActive: {
    borderColor: palette.primary,
    backgroundColor: '#EEF2FF',
  },
  workerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  workerAvatarActive: {
    backgroundColor: palette.primary,
  },
  workerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  workerName: {
    fontSize: 15,
    fontFamily: 'Inter-SemiBold',
    color: palette.textPrimary,
  },
  workerId: {
    fontSize: 11,
    fontFamily: 'Inter-Bold',
    color: palette.primary,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  villageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  villageText: {
    fontSize: 12,
    fontFamily: 'Inter-Medium',
    color: palette.textSecondary,
  },
  countsText: {
    fontSize: 11,
    fontFamily: 'Inter-Regular',
    color: palette.textTertiary,
    marginTop: 2,
  },
  radioCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleActive: {
    borderColor: palette.primary,
    backgroundColor: palette.primary,
  },
  blockBtn: {
    marginTop: spacing.sm,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.surface,
    alignItems: 'center',
  },
  blockBtnText: {
    fontSize: 13,
    fontFamily: 'Inter-SemiBold',
    color: palette.textSecondary,
    textAlign: 'center',
  },
});
