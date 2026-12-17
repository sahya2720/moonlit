import { ListGroup, ListRow } from '@/components/CalmPrimitives';
import { PhcAnalyticsCard } from '@/components/PhcAnalyticsCard';
import { ProtocolLibraryModal } from '@/components/ProtocolLibraryModal';
import { AreaScopeToggle, BackendStatusBanner, Card, PrimaryButton, SectionTitle } from '@/components/ui';
import { languageNames, t, type LangCode } from '@/data/i18n';
import { API_BASE_URL } from '@/services/api';
import {
  inspectSpeechVoices,
  speakProtocolReply,
  stopProtocolSpeech,
  VOICE_LANG_OPTIONS,
} from '@/services/voiceOutput';
import { palette, radius, spacing } from '@/theme';
import { useAppStore } from '@/store/appStore';
import { router } from 'expo-router';
import {
  Bot,
  Check,
  ChevronRight,
  Cloud,
  CloudUpload,
  Database,
  Languages,
  MapPin,
  Mic,
  RefreshCw,
  Users,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

function workerInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export default function ProfileScreen() {
  const {
    isOnline,
    toggleOnline,
    language,
    setLanguage,
    ashaWorkers,
    activeAsha,
    setActiveAshaId,
    areaScope,
    endSession,
    voiceInputEnabled,
    setVoiceInputEnabled,
    readAloudEnabled,
    setReadAloudEnabled,
    voiceLanguage,
    setVoiceLanguage,
    pendingSyncCount,
    pendingBreakdown,
    lastSyncTime,
    lastSyncSummary,
    isSyncing,
    isLoadingBackend,
    backendConnected,
    syncNow,
    refreshFromBackend,
    resetLocalCache,
    households,
    scopedHouseholds,
    visits,
    scopedVisits,
    referrals,
  } = useAppStore();

  const [showWorkerPicker, setShowWorkerPicker] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<{
    supported: boolean;
    voiceNames: Partial<Record<LangCode, string>>;
  }>({ supported: false, voiceNames: {} });
  const [testingVoiceLang, setTestingVoiceLang] = useState<LangCode | null>(null);

  useEffect(() => {
    void inspectSpeechVoices().then(setVoiceStatus);
    return () => stopProtocolSpeech();
  }, []);

  const handleTestVoice = async (targetLang: LangCode) => {
    const samples: Record<LangCode, string> = {
      en: 'Namaste. Voice replies are active in English.',
      te: 'నమస్తే. ప్రోటోకాల్ సమాధానాలు తెలుగులో వినిపిస్తాయి.',
      hi: 'नमस्ते। प्रोटोकॉल उत्तर अब हिन्दी आवाज़ में उपलब्ध हैं।',
    };
    setTestingVoiceLang(targetLang);
    await speakProtocolReply({
      text: samples[targetLang],
      lang: targetLang,
      onEnd: () => setTestingVoiceLang(null),
      onError: () => setTestingVoiceLang(null),
    });
  };

  const handleResetCache = async () => {
    setResetting(true);
    try {
      await resetLocalCache();
      setConfirmReset(false);
    } finally {
      setResetting(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.profileHeader}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{workerInitials(activeAsha.name) || 'AS'}</Text>
          </View>
          <Text style={styles.name}>{activeAsha.name}</Text>
          <Text style={styles.role}>ASHA Worker · ID {activeAsha.id}</Text>
          <View style={styles.locationRow}>
            <MapPin size={13} color="rgba(255,255,255,0.85)" strokeWidth={2} />
            <Text style={styles.location}>
              {activeAsha.villages.join(', ')} · Chandrapuri Block
            </Text>
          </View>
          <View style={styles.switchActionsRow}>
            <TouchableOpacity
              style={styles.switchBtn}
              onPress={() => setShowWorkerPicker(true)}
              activeOpacity={0.85}
            >
              <Users size={14} color="#FFFFFF" strokeWidth={2} />
              <Text style={styles.switchBtnText}>{t('switchWorker', language)}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.switchBtn}
              onPress={endSession}
              activeOpacity={0.85}
            >
              <RefreshCw size={14} color="#FFFFFF" strokeWidth={2} />
              <Text style={styles.switchBtnText}>Change Shift</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <Text style={styles.statNum}>{scopedHouseholds.length}</Text>
              <Text style={styles.statLabel}>
                {areaScope === 'my_villages' ? 'My Villages' : 'All Block'} ({households.length})
              </Text>
            </View>
            <View style={[styles.stat, styles.statDivider]}>
              <Text style={styles.statNum}>{scopedVisits.length}</Text>
              <Text style={styles.statLabel}>Scoped Visits ({visits.length})</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statNum}>{referrals.length}</Text>
              <Text style={styles.statLabel}>Referrals</Text>
            </View>
          </View>
        </View>

        <View style={styles.sectionWrap}>
          <SectionTitle>{t('areaScopeTitle', language)}</SectionTitle>
        </View>
        <Card style={{ marginHorizontal: spacing.lg }}>
          <Text style={styles.rowTitle}>
            {areaScope === 'my_villages'
              ? `My Villages (${activeAsha.villages.join(', ')})`
              : 'All Chandrapuri Block'}
          </Text>
          <Text style={[styles.rowHint, { marginBottom: spacing.sm }]}>
            Default shows your assigned villages while keeping all {households.length} block families and{' '}
            {visits.length} VIS visits one tap away.
          </Text>
          <AreaScopeToggle />
        </Card>

        <View style={styles.sectionWrap}>
          <SectionTitle>{t('connectivity', language)}</SectionTitle>
        </View>
        <BackendStatusBanner />
        <Card style={{ marginHorizontal: spacing.lg }}>
          <View style={styles.rowBetween}>
            <View style={styles.rowStart}>
              <View style={[styles.rowIcon, { backgroundColor: isOnline ? '#F3EEFF' : '#FEF3C7' }]}>
                {isOnline ? (
                  <Wifi size={18} color={palette.primary} strokeWidth={2} />
                ) : (
                  <WifiOff size={18} color="#B45309" strokeWidth={2} />
                )}
              </View>
              <View>
                <Text style={styles.rowTitle}>
                  {isOnline ? t('online', language) : t('offline', language)}
                </Text>
                <Text style={styles.rowHint}>Simulates connectivity for backend API &amp; sync</Text>
              </View>
            </View>
            <Switch
              value={isOnline}
              onValueChange={toggleOnline}
              trackColor={{ false: palette.border, true: palette.primary }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={[styles.rowBetween, { marginTop: spacing.md }]}>
            <View style={styles.rowStart}>
              <View style={[styles.rowIcon, { backgroundColor: '#F3EEFF' }]}>
                <CloudUpload size={18} color={palette.primary} strokeWidth={2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>
                  {pendingSyncCount > 0 ? `${pendingSyncCount} records waiting` : 'All data synced'}
                </Text>
                <Text style={styles.rowHint}>
                  {pendingSyncCount > 0
                    ? `${pendingBreakdown.households} household(s) · ${pendingBreakdown.referrals} referral(s) · ${pendingBreakdown.visits} visit update(s)`
                    : lastSyncTime
                      ? `Last sync ${lastSyncTime.toLocaleTimeString()}`
                      : 'No sync yet this session'}
                </Text>
              </View>
            </View>
          </View>
          {lastSyncSummary ? (
            <View style={styles.syncSuccessBanner}>
              <Check size={14} color={palette.primaryDark} strokeWidth={2.5} />
              <Text style={styles.syncSuccessText}>{lastSyncSummary}</Text>
            </View>
          ) : null}
          <View style={styles.syncBtnRow}>
            <PrimaryButton
              label={isSyncing ? 'Syncing…' : t('syncNow', language)}
              icon={<RefreshCw size={15} color="#FFFFFF" strokeWidth={2} />}
              small
              onPress={isOnline && !isSyncing ? syncNow : undefined}
              style={{ flex: 1 }}
            />
            <TouchableOpacity
              style={[
                styles.refreshBtn,
                (!isOnline || isLoadingBackend || isSyncing) && { opacity: 0.5 },
              ]}
              disabled={!isOnline || isLoadingBackend || isSyncing}
              onPress={() => void refreshFromBackend()}
              activeOpacity={0.85}
            >
              <Text style={styles.refreshBtnText}>
                {isLoadingBackend ? 'Loading…' : 'Reload'}
              </Text>
            </TouchableOpacity>
          </View>
          {!isOnline && (
            <Text style={styles.syncWarning}>Go online (toggle above) to run the sync.</Text>
          )}
        </Card>

        <PhcAnalyticsCard />

        <View style={styles.sectionWrap}>
          <SectionTitle>Field Tools</SectionTitle>
        </View>
        <View style={{ marginHorizontal: spacing.lg }}>
          <ListGroup>
            <ListRow
              title="Offline NHM / WHO Protocol Library"
              subtitle="Browse all 107 clinical protocol sections offline"
              badge="107 docs"
              badgeTone="brand"
              onPress={() => setShowLibrary(true)}
            />
            <ListRow
              title="Full Visit Planner"
              subtitle="Search and filter all 346 VIS schedule items"
              onPress={() => router.push('/(tabs)/visits')}
            />
            <ListRow
              title="Full-Screen Protocol Assistant"
              subtitle="Voice input, multilingual read-aloud & Agent mode"
              isLast
              onPress={() => router.push('/(tabs)/assistant')}
            />
          </ListGroup>
        </View>

        <ProtocolLibraryModal
          visible={showLibrary}
          onClose={() => setShowLibrary(false)}
          onAskAbout={(q) =>
            router.push({ pathname: '/(tabs)/assistant', params: { prefill: q } })
          }
        />

        <View style={styles.sectionWrap}>
          <SectionTitle>{t('languageTitle', language)}</SectionTitle>
        </View>
        <Card style={{ marginHorizontal: spacing.lg }}>
          <View style={styles.languageRow}>
            <Languages size={18} color={palette.primary} strokeWidth={2} />
            <Text style={styles.rowTitle}>App language</Text>
          </View>
          <View style={styles.languageOptions}>
            {(Object.keys(languageNames) as LangCode[]).map((code) => (
              <TouchableOpacity
                key={code}
                style={[styles.languageBtn, language === code && styles.languageBtnActive]}
                onPress={() => setLanguage(code)}
                activeOpacity={0.8}
              >
                <Text
                  style={[styles.languageText, language === code && styles.languageTextActive]}
                >
                  {languageNames[code]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.rowHint}>
            Updates navigation tabs and core dashboard/profile labels across English, Telugu, and Hindi.
          </Text>
        </Card>

        <View style={styles.sectionWrap}>
          <SectionTitle>{t('voiceAssistant', language)}</SectionTitle>
        </View>
        <Card style={{ marginHorizontal: spacing.lg }}>
          <View style={styles.rowBetween}>
            <View style={styles.rowStart}>
              <View style={[styles.rowIcon, { backgroundColor: '#F3EEFF' }]}>
                <Mic size={18} color={palette.primary} strokeWidth={2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Voice input for assistant</Text>
                <Text style={styles.rowHint}>Enables microphone dictation button in Protocol Assistant (Web Speech)</Text>
              </View>
            </View>
            <Switch
              value={voiceInputEnabled}
              onValueChange={setVoiceInputEnabled}
              trackColor={{ false: palette.border, true: palette.primary }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={[styles.rowBetween, { marginTop: spacing.md }]}>
            <View style={styles.rowStart}>
              <View style={[styles.rowIcon, { backgroundColor: '#F3EEFF' }]}>
                <Bot size={18} color={palette.primary} strokeWidth={2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Read answers aloud</Text>
                <Text style={styles.rowHint}>
                  Speaks assistant replies in English (en-IN), Telugu (te-IN), or Hindi (hi-IN) on Web
                </Text>
              </View>
            </View>
            <Switch
              value={readAloudEnabled}
              onValueChange={setReadAloudEnabled}
              trackColor={{ false: palette.border, true: palette.primary }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.resetDivider} />
          <View style={styles.languageRow}>
            <Volume2 size={17} color={palette.primary} strokeWidth={2} />
            <Text style={styles.rowTitle}>Reply &amp; voice language</Text>
          </View>
          <View style={styles.languageOptions}>
            {VOICE_LANG_OPTIONS.map((opt) => (
              <TouchableOpacity
                key={opt.code}
                style={[
                  styles.voiceOptionBtn,
                  voiceLanguage === opt.code && styles.languageBtnActive,
                ]}
                onPress={() => setVoiceLanguage(opt.code)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.languageText,
                    voiceLanguage === opt.code && styles.languageTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.rowHint}>
            Auto follows Telugu or Hindi input script and app language, or lock replies + speech to EN,
            తెలుగు, or हिन्दी.
          </Text>

          <View style={styles.voiceTestRow}>
            {(
              [
                { code: 'en', label: 'Test EN' },
                { code: 'te', label: 'Test తెలుగు' },
                { code: 'hi', label: 'Test हिन्दी' },
              ] as { code: LangCode; label: string }[]
            ).map((item) => (
              <TouchableOpacity
                key={item.code}
                style={[
                  styles.voiceTestBtn,
                  testingVoiceLang === item.code && styles.voiceTestBtnActive,
                ]}
                onPress={() => void handleTestVoice(item.code)}
                activeOpacity={0.8}
              >
                <Volume2
                  size={13}
                  color={testingVoiceLang === item.code ? '#FFFFFF' : palette.primaryDark}
                  strokeWidth={2}
                />
                <Text
                  style={[
                    styles.voiceTestText,
                    testingVoiceLang === item.code && { color: '#FFFFFF' },
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {voiceStatus.supported && (
            <Text style={[styles.rowHint, { marginTop: 6 }]}>
              Browser voices: EN ({voiceStatus.voiceNames.en ?? 'en-IN fallback'}) · TE (
              {voiceStatus.voiceNames.te ?? 'te-IN fallback'}) · HI (
              {voiceStatus.voiceNames.hi ?? 'hi-IN fallback'})
            </Text>
          )}
        </Card>

        <View style={styles.sectionWrap}>
          <SectionTitle>{t('storageData', language)}</SectionTitle>
        </View>
        <Card style={{ marginHorizontal: spacing.lg }}>
          <View style={styles.rowStart}>
            <View style={[styles.rowIcon, { backgroundColor: '#F3EEFF' }]}>
              <Database size={18} color={palette.primary} strokeWidth={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>On-device AsyncStorage + offline queue</Text>
              <Text style={styles.rowHint}>
                {households.length} households · {visits.length} VIS visits · {referrals.length} referrals
                cached locally for offline persistence.
              </Text>
            </View>
          </View>
          <View style={[styles.rowStart, { marginTop: spacing.md }]}>
            <View style={[styles.rowIcon, { backgroundColor: '#F6F4FA' }]}>
              <Cloud size={18} color="#7C3AED" strokeWidth={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>
                Local FastAPI backend ({backendConnected ? 'connected' : isOnline ? 'unreachable' : 'offline mode'})
              </Text>
              <Text style={styles.rowHint}>
                Endpoint: {API_BASE_URL} · 107-section HC05 corpus, ESC safety rules, and 500-household VIS schedule.
              </Text>
            </View>
          </View>

          <View style={styles.resetDivider} />
          {!confirmReset ? (
            <TouchableOpacity
              style={styles.resetTriggerBtn}
              onPress={() => setConfirmReset(true)}
              activeOpacity={0.8}
            >
              <Text style={styles.resetTriggerText}>Clear On-Device Cache &amp; Reload</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.confirmBox}>
              <Text style={styles.confirmText}>
                Clear cached chat, visit overrides, and offline queue on this device and reload fresh?
              </Text>
              <View style={styles.confirmActions}>
                <TouchableOpacity
                  style={styles.confirmCancelBtn}
                  onPress={() => setConfirmReset(false)}
                  disabled={resetting}
                >
                  <Text style={styles.confirmCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.confirmDangerBtn}
                  onPress={() => void handleResetCache()}
                  disabled={resetting}
                >
                  <Text style={styles.confirmDangerText}>
                    {resetting ? 'Clearing…' : 'Confirm Reset'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </Card>

        <TouchableOpacity
          style={styles.linkRow}
          onPress={() => router.push('/(tabs)/referrals')}
          activeOpacity={0.8}
        >
          <Text style={styles.linkText}>{t('openReferralsLink', language)}</Text>
          <ChevronRight size={18} color={palette.textTertiary} strokeWidth={2} />
        </TouchableOpacity>

        <Text style={styles.version}>Swasthya Saathi · HC05 Offline Companion · Synthetic Chandrapuri data</Text>
        <View style={{ height: spacing.xl }} />
      </ScrollView>

      <Modal visible={showWorkerPicker} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('switchWorker', language)}</Text>
            <Text style={styles.rowHint}>Select active Chandrapuri Block ASHA profile</Text>
            <View style={{ marginTop: spacing.md, gap: spacing.xs }}>
              {ashaWorkers.map((w) => {
                const selected = w.id === activeAsha.id;
                return (
                  <TouchableOpacity
                    key={w.id}
                    style={[styles.workerOption, selected && styles.workerOptionActive]}
                    onPress={() => {
                      setActiveAshaId(w.id);
                      setShowWorkerPicker(false);
                    }}
                    activeOpacity={0.8}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.workerName}>
                        {w.name} ({w.id})
                      </Text>
                      <Text style={styles.workerVillages}>Villages: {w.villages.join(', ')}</Text>
                    </View>
                    {selected && <Check size={18} color={palette.primary} strokeWidth={2.5} />}
                  </TouchableOpacity>
                );
              })}
            </View>
            <TouchableOpacity
              style={styles.modalClose}
              onPress={() => setShowWorkerPicker(false)}
              activeOpacity={0.8}
            >
              <Text style={styles.modalCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  sectionWrap: { paddingHorizontal: spacing.lg },
  container: { paddingBottom: spacing.xl },
  profileHeader: {
    backgroundColor: palette.primary,
    alignItems: 'center',
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    paddingHorizontal: spacing.lg,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 22, fontFamily: 'PlusJakartaSans-Bold', color: '#FFFFFF' },
  name: { fontSize: 20, fontFamily: 'PlusJakartaSans-Bold', color: '#FFFFFF', marginTop: spacing.sm },
  role: { fontSize: 13, fontFamily: 'PlusJakartaSans-Medium', color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  location: { fontSize: 12, fontFamily: 'PlusJakartaSans-Regular', color: 'rgba(255,255,255,0.85)' },
  switchActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  switchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  switchBtnText: { fontSize: 12, fontFamily: 'PlusJakartaSans-SemiBold', color: '#FFFFFF' },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: radius.md,
    marginTop: spacing.md,
    paddingVertical: spacing.sm,
    alignSelf: 'stretch',
  },
  stat: { flex: 1, alignItems: 'center' },
  statDivider: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  statNum: { fontSize: 18, fontFamily: 'PlusJakartaSans-Bold', color: '#FFFFFF' },
  statLabel: { fontSize: 11, fontFamily: 'PlusJakartaSans-Medium', color: 'rgba(255,255,255,0.8)', marginTop: 1 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  rowStart: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { fontSize: 14, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textPrimary },
  rowHint: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textTertiary,
    lineHeight: 17,
    marginTop: 1,
  },
  syncWarning: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-Medium',
    color: '#B45309',
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  syncSuccessBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F3EEFF',
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: 8,
    marginTop: spacing.sm,
  },
  syncSuccessText: {
    flex: 1,
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.primaryDark,
  },
  syncBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  refreshBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.sm,
    backgroundColor: '#F6F4FA',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  refreshBtnText: {
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.primaryDark,
  },
  resetDivider: {
    height: 1,
    backgroundColor: palette.border,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  resetTriggerBtn: {
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: radius.sm,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  resetTriggerText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: '#B91C1C',
  },
  confirmBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  confirmText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-Medium',
    color: '#991B1B',
    lineHeight: 17,
  },
  confirmActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.xs,
  },
  confirmCancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: palette.border,
  },
  confirmCancelText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textSecondary,
  },
  confirmDangerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#DC2626',
  },
  confirmDangerText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: '#FFFFFF',
  },
  languageRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.sm },
  languageOptions: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
  languageBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: palette.border,
    alignItems: 'center',
    backgroundColor: palette.background,
  },
  languageBtnActive: { borderColor: palette.primary, backgroundColor: '#F3EEFF' },
  voiceOptionBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: palette.border,
    alignItems: 'center',
    backgroundColor: palette.background,
  },
  voiceTestRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  voiceTestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F6F4FA',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  voiceTestBtnActive: {
    backgroundColor: palette.primary,
    borderColor: palette.primary,
  },
  voiceTestText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.primaryDark,
  },
  languageText: { fontSize: 13, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textSecondary },
  languageTextActive: { color: palette.primary },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: palette.surface,
    marginTop: spacing.md,
    marginHorizontal: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    borderRadius: radius.md,
  },
  linkText: { fontSize: 14, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.primary },
  version: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textTertiary,
    textAlign: 'center',
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    lineHeight: 16,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(20, 40, 32, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    width: '100%',
    maxWidth: 440,
  },
  modalTitle: { fontSize: 17, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textPrimary },
  workerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.background,
  },
  workerOptionActive: {
    borderColor: palette.primary,
    backgroundColor: '#F3EEFF',
  },
  workerName: { fontSize: 14, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textPrimary },
  workerVillages: { fontSize: 12, fontFamily: 'PlusJakartaSans-Regular', color: palette.textSecondary, marginTop: 2 },
  modalClose: { alignItems: 'center', paddingTop: spacing.md },
  modalCloseText: { fontSize: 14, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textTertiary },
});
