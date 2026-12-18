import { useAppStore } from '@/store/appStore';
import { palette, radius, shadow, spacing } from '@/theme';
import type { Household } from '@/types';
import { type Href, router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  Droplet,
  HeartPulse,
  House,
  MapPin,
  Phone,
  RefreshCw,
  Siren,
  Timer,
  UserCheck,
  WifiOff,
  Wind,
  X,
  Zap,
} from 'lucide-react-native';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const priorityColors: Record<string, string> = {
  high: '#DC2626',
  medium: '#B45309',
  low: '#4338CA',
};

const priorityBg: Record<string, string> = {
  high: '#FEE2E2',
  medium: '#FEF3C7',
  low: '#EEF2FF',
};

export function PriorityBadge({ priority }: { priority: string }) {
  return (
    <View style={[styles.badge, { backgroundColor: priorityBg[priority] ?? priorityBg.low }]}>
      <Text style={[styles.badgeText, { color: priorityColors[priority] ?? priorityColors.low }]}>
        {priority.toUpperCase()}
      </Text>
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export function Chip({
  label,
  active,
  onPress,
  tone = 'green',
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  tone?: 'green' | 'red';
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[
        styles.chip,
        active
          ? tone === 'red'
            ? { backgroundColor: palette.error, borderColor: palette.error }
            : { backgroundColor: '#EEF2FF', borderColor: '#6366F1' }
          : { backgroundColor: palette.surface },
      ]}
      activeOpacity={0.8}
    >
      <Text
        style={[
          styles.chipText,
          active && { color: tone === 'red' ? '#FFFFFF' : '#3730A3', fontFamily: 'Inter-SemiBold' },
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export function PrimaryButton({
  label,
  icon,
  onPress,
  danger,
  small,
  style,
}: {
  label: string;
  icon?: React.ReactNode;
  onPress?: () => void;
  danger?: boolean;
  small?: boolean;
  style?: object;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={[style]} disabled={!onPress}>
      <LinearGradient
        colors={danger ? ['#DC2626', '#B91C1C'] : ['#4F46E5', '#3730A3']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={small ? styles.btnSmall : styles.btn}
      >
        {icon}
        <Text style={small ? styles.btnSmallText : styles.btnText}>{label}</Text>
      </LinearGradient>
    </TouchableOpacity>
  );
}

export function EmptyState({ title, message }: { title: string; message: string }) {
  return (
    <View style={styles.empty}>
      <ClipboardList size={34} color={palette.textTertiary} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{message}</Text>
    </View>
  );
}

export function StatCard({
  value,
  label,
  icon,
  tone,
}: {
  value: string | number;
  label: string;
  icon: React.ReactNode;
  tone: 'green' | 'red' | 'amber' | 'teal';
}) {
  const bg = {
    green: '#EEF2FF',
    red: '#FEE2E2',
    amber: '#FEF3C7',
    teal: '#F5F3FF',
  }[tone];
  const fg = {
    green: palette.primary,
    red: '#DC2626',
    amber: '#B45309',
    teal: '#6D28D9',
  }[tone];
  return (
    <View style={[styles.statCard, { backgroundColor: bg }]}>
      <View style={styles.statIcon}>{icon}</View>
      <Text style={[styles.statValue, { color: fg }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function HouseholdCard({ h, onPress }: { h: Household; onPress: () => void }) {
  const pregnantCount = h.members.filter((m) => m.isPregnant).length;
  const childCount = h.members.filter((m) => m.childAgeMonths !== undefined).length;
  const ncdCount = h.members.filter((m) => (m.chronicDiseases?.length ?? 0) > 0).length;
  const displayName = h.headName ? `${h.headName} Family` : `${h.familyName} Family`;

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85}>
      <Card style={styles.householdCard}>
        <View style={styles.householdRow}>
          <View style={styles.householdIcon}>
            <House size={20} color={palette.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.householdTitleRow}>
              <Text style={styles.householdName} numberOfLines={1}>
                {displayName} · {h.houseNumber}
              </Text>
              {h.highRisk && (
                <View style={styles.riskBadge}>
                  <AlertCircle size={11} color={palette.error} />
                  <Text style={styles.riskBadgeText}>HIGH RISK</Text>
                </View>
              )}
            </View>
            <View style={styles.householdMetaRow}>
              <MapPin size={13} color={palette.textTertiary} />
              <Text style={styles.householdMeta} numberOfLines={1}>
                {h.village}, {h.block} · {h.id}
                {h.lastVisit ? ` · Last ${h.lastVisit}` : ''}
              </Text>
            </View>
            <View style={styles.cohortTagsRow}>
              <View style={styles.cohortTag}>
                <HeartPulse size={11} color={palette.textSecondary} />
                <Text style={styles.cohortTagText}>{h.members.length} members</Text>
              </View>
              {pregnantCount > 0 ? (
                <View style={[styles.cohortTag, { backgroundColor: '#FCE7F3' }]}>
                  <Text style={[styles.cohortTagText, { color: '#9D174D' }]}>
                    {pregnantCount} Pregnant
                  </Text>
                </View>
              ) : null}
              {childCount > 0 ? (
                <View style={[styles.cohortTag, { backgroundColor: '#EEF2FF' }]}>
                  <Text style={[styles.cohortTagText, { color: '#4338CA' }]}>
                    {childCount} Child
                  </Text>
                </View>
              ) : null}
              {ncdCount > 0 ? (
                <View style={[styles.cohortTag, { backgroundColor: '#FEF3C7' }]}>
                  <Text style={[styles.cohortTagText, { color: '#92400E' }]}>
                    {ncdCount} NCD
                  </Text>
                </View>
              ) : null}
            </View>
            {h.pendingActivities.length > 0 && (
              <View style={styles.pendingRow}>
                <Timer size={13} color="#B45309" />
                <Text style={styles.pendingText} numberOfLines={1}>
                  {h.pendingActivities[0]}
                  {h.pendingActivities.length > 1 ? ` (+${h.pendingActivities.length - 1} more)` : ''}
                </Text>
              </View>
            )}
          </View>
          <ChevronRight size={18} color={palette.textTertiary} />
        </View>
      </Card>
    </TouchableOpacity>
  );
}

export function VisitRow({
  icon,
  title,
  subtitle,
  right,
  priority,
  style,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  right?: React.ReactNode;
  priority?: string;
  style?: object;
  onPress?: () => void;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={onPress ? 0.85 : 1}>
      <View style={[styles.visitRow, style]}>
        <View style={styles.visitIcon}>{icon}</View>
        <View style={{ flex: 1 }}>
          <View style={styles.visitTitleRow}>
            <Text style={styles.visitTitle} numberOfLines={1}>
              {title}
            </Text>
            {priority && <PriorityBadge priority={priority} />}
          </View>
          <Text style={styles.visitSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        </View>
        {right}
      </View>
    </TouchableOpacity>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  icon,
  danger,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <LinearGradient
      colors={danger ? ['#DC2626', '#991B1B'] : ['#4F46E5', '#3730A3']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.header}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerIcon}>{icon}</View>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{title}</Text>
          {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
        </View>
      </View>
    </LinearGradient>
  );
}

export function MockBanner({ label = 'MOCK DATA' }: { label?: string }) {
  return (
    <View style={styles.mockBanner}>
      <Text style={styles.mockBannerText}>{label}</Text>
    </View>
  );
}

export function StatusPill({ online, label }: { online: boolean; label: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: online ? '#EEF2FF' : '#FEF3C7' }]}>
      <View style={[styles.dot, { backgroundColor: online ? palette.primary : '#B45309' }]} />
      <Text style={[styles.pillText, { color: online ? palette.primary : '#B45309' }]}>{label}</Text>
    </View>
  );
}

export function EmergencyIcon({ name, color, size }: { name: string; color: string; size: number }) {
  switch (name) {
    case 'droplet':
      return <Droplet size={size} color={color} strokeWidth={2} />;
    case 'zap':
      return <Zap size={size} color={color} strokeWidth={2} />;
    case 'wind':
      return <Wind size={size} color={color} strokeWidth={2} />;
    default:
      return <Siren size={size} color={color} strokeWidth={2} />;
  }
}

export function navigateBackSafe(fallback: Href = '/') {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace(fallback);
  }
}

export function BackButtonRow({
  label = 'Back',
  fallback = '/',
}: {
  label?: string;
  fallback?: Href;
}) {
  return (
    <TouchableOpacity
      style={styles.backRow}
      onPress={() => navigateBackSafe(fallback)}
      activeOpacity={0.8}
    >
      <ArrowLeft size={18} color={palette.primary} strokeWidth={2.2} />
      <Text style={styles.backRowText}>{label}</Text>
    </TouchableOpacity>
  );
}

export function BackendStatusBanner({ compact = false }: { compact?: boolean }) {
  const {
    isLoadingBackend,
    isSyncing,
    backendConnected,
    syncError,
    clearSyncError,
    isOnline,
    toggleOnline,
    pendingSyncCount,
    syncNow,
    refreshFromBackend,
  } = useAppStore();

  if (isSyncing || isLoadingBackend) {
    return (
      <View style={[styles.statusBanner, styles.statusLoading, compact && styles.statusCompact]}>
        <ActivityIndicator size="small" color={palette.primary} />
        <Text style={[styles.statusText, { color: palette.primary }]}>
          {isSyncing
            ? 'Syncing local records with Chandrapuri backend...'
            : 'Loading HC05 register and daily visits...'}
        </Text>
      </View>
    );
  }

  if (syncError) {
    return (
      <View style={[styles.statusBanner, styles.statusWarn, compact && styles.statusCompact]}>
        <AlertCircle size={15} color="#B45309" strokeWidth={2} />
        <Text style={[styles.statusText, { color: '#92400E', flex: 1 }]}>{syncError}</Text>
        {isOnline ? (
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => (pendingSyncCount > 0 ? syncNow() : void refreshFromBackend())}
            activeOpacity={0.8}
          >
            <RefreshCw size={12} color="#92400E" />
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity onPress={clearSyncError} hitSlop={8} activeOpacity={0.7}>
          <X size={15} color="#92400E" />
        </TouchableOpacity>
      </View>
    );
  }

  if (!isOnline) {
    return (
      <View style={[styles.statusBanner, styles.statusWarn, compact && styles.statusCompact]}>
        <WifiOff size={15} color="#B45309" strokeWidth={2} />
        <Text style={[styles.statusText, { color: '#92400E', flex: 1 }]}>
          Offline Mode — changes saved locally on device
          {pendingSyncCount > 0 ? ` (${pendingSyncCount} queued)` : ''}
        </Text>
        <TouchableOpacity style={styles.retryBtn} onPress={toggleOnline} activeOpacity={0.8}>
          <RefreshCw size={12} color="#92400E" />
          <Text style={styles.retryText}>Go Online</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (backendConnected === false) {
    return (
      <View style={[styles.statusBanner, styles.statusWarn, compact && styles.statusCompact]}>
        <WifiOff size={15} color="#B45309" strokeWidth={2} />
        <Text style={[styles.statusText, { color: '#92400E', flex: 1 }]}>
          Backend unreachable — showing cached on-device data
          {pendingSyncCount > 0 ? ` (${pendingSyncCount} queued)` : ''}
        </Text>
        <TouchableOpacity
          style={styles.retryBtn}
          onPress={() => void refreshFromBackend()}
          activeOpacity={0.8}
        >
          <RefreshCw size={12} color="#92400E" />
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (backendConnected === true && pendingSyncCount > 0) {
    return (
      <View style={[styles.statusBanner, styles.statusLoading, compact && styles.statusCompact]}>
        <AlertCircle size={15} color={palette.primary} strokeWidth={2} />
        <Text style={[styles.statusText, { color: palette.primaryDark, flex: 1 }]}>
          {pendingSyncCount} local change{pendingSyncCount === 1 ? '' : 's'} ready to upload
        </Text>
        <TouchableOpacity
          style={[styles.retryBtn, { backgroundColor: '#DCFCE7' }]}
          onPress={syncNow}
          activeOpacity={0.8}
        >
          <RefreshCw size={12} color={palette.primaryDark} />
          <Text style={[styles.retryText, { color: palette.primaryDark }]}>Sync Now</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return null;
}

export function AreaScopeToggle({ compact = false }: { compact?: boolean }) {
  const { areaScope, setAreaScope, activeAsha } = useAppStore();
  const villagesText = activeAsha.villages.join(', ');

  return (
    <View style={[styles.scopeWrap, compact && styles.scopeWrapCompact]}>
      <TouchableOpacity
        style={[styles.scopeBtn, areaScope === 'my_villages' && styles.scopeBtnActive]}
        onPress={() => setAreaScope('my_villages')}
        activeOpacity={0.85}
      >
        <Text
          numberOfLines={1}
          style={[styles.scopeText, areaScope === 'my_villages' && styles.scopeTextActive]}
        >
          {compact ? 'My Villages' : `My Villages (${villagesText})`}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.scopeBtn, areaScope === 'all_chandrapuri' && styles.scopeBtnActive]}
        onPress={() => setAreaScope('all_chandrapuri')}
        activeOpacity={0.85}
      >
        <Text
          numberOfLines={1}
          style={[styles.scopeText, areaScope === 'all_chandrapuri' && styles.scopeTextActive]}
        >
          All Chandrapuri
        </Text>
      </TouchableOpacity>
    </View>
  );
}

export function AppShellTopBar({ showEmergency = true }: { showEmergency?: boolean }) {
  const { activeAsha, endSession } = useAppStore();

  return (
    <View style={styles.shellBar}>
      <TouchableOpacity
        style={styles.shellWorkerBtn}
        onPress={endSession}
        activeOpacity={0.8}
      >
        <UserCheck size={15} color={palette.primary} strokeWidth={2.2} />
        <View style={{ flexShrink: 1 }}>
          <Text numberOfLines={1} style={styles.shellWorkerName}>
            {activeAsha.name.split(' ')[0]} · Switch
          </Text>
          <Text numberOfLines={1} style={styles.shellWorkerVillages}>
            {activeAsha.villages.join(', ')}
          </Text>
        </View>
      </TouchableOpacity>

      <View style={styles.shellRight}>
        <AreaScopeToggle compact />
        {showEmergency ? (
          <TouchableOpacity
            style={styles.sosBtn}
            onPress={() => router.push('/(tabs)/emergency')}
            activeOpacity={0.85}
          >
            <Siren size={15} color="#FFFFFF" strokeWidth={2.4} />
            <Text style={styles.sosBtnText}>SOS</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

export { Phone };

const styles = StyleSheet.create({
  card: {
    backgroundColor: palette.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...shadow.card,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: 'Inter-SemiBold',
    color: palette.textPrimary,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: { fontSize: 10, fontFamily: 'Inter-Bold', letterSpacing: 0.5 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: palette.border,
    marginRight: spacing.sm,
  },
  chipText: { fontSize: 13, fontFamily: 'Inter-Medium', color: palette.textSecondary },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: 16,
    borderRadius: radius.md,
  },
  btnSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.sm,
  },
  btnText: { color: '#FFFFFF', fontSize: 15, fontFamily: 'Inter-SemiBold' },
  btnSmallText: { color: '#FFFFFF', fontSize: 13, fontFamily: 'Inter-SemiBold' },
  empty: { alignItems: 'center', padding: spacing.xl, gap: spacing.xs },
  emptyTitle: { fontSize: 15, fontFamily: 'Inter-SemiBold', color: palette.textSecondary },
  emptyText: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    color: palette.textTertiary,
    textAlign: 'center',
    lineHeight: 20,
  },
  statCard: {
    flex: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 2,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.05)',
  },
  statIcon: { marginBottom: 4 },
  statValue: { fontSize: 22, fontFamily: 'Inter-Bold' },
  statLabel: {
    fontSize: 11,
    fontFamily: 'Inter-Medium',
    color: palette.textSecondary,
    lineHeight: 15,
  },
  householdCard: { marginBottom: spacing.sm },
  householdRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  householdIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  householdTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  householdName: { fontSize: 15, fontFamily: 'Inter-SemiBold', color: palette.textPrimary, flex: 1 },
  riskBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  riskBadgeText: { fontSize: 9, fontFamily: 'Inter-Bold', color: palette.error },
  householdMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  householdMeta: { fontSize: 12, fontFamily: 'Inter-Regular', color: palette.textTertiary, flexShrink: 1 },
  cohortTagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  cohortTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  cohortTagText: { fontSize: 10, fontFamily: 'Inter-SemiBold', color: palette.textSecondary },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
    backgroundColor: '#FEF3C7',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  pendingText: { fontSize: 11, fontFamily: 'Inter-Medium', color: '#B45309' },
  visitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: palette.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...shadow.card,
  },
  visitIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  visitTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: 2 },
  visitTitle: { fontSize: 14, fontFamily: 'Inter-SemiBold', color: palette.textPrimary, flex: 1 },
  visitSubtitle: { fontSize: 12, fontFamily: 'Inter-Regular', color: palette.textTertiary },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: 28,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 20, fontFamily: 'Inter-Bold', color: '#FFFFFF' },
  headerSubtitle: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    color: 'rgba(255,255,255,0.85)',
    marginTop: 2,
  },
  mockBanner: {
    backgroundColor: '#FEF3C7',
    borderLeftWidth: 3,
    borderLeftColor: '#B45309',
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
  },
  mockBannerText: { fontSize: 11, fontFamily: 'Inter-SemiBold', color: '#B45309' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontSize: 12, fontFamily: 'Inter-SemiBold' },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  backRowText: { fontSize: 13, fontFamily: 'Inter-SemiBold', color: palette.primary },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  statusCompact: {
    marginHorizontal: 0,
    marginTop: 0,
    marginBottom: spacing.sm,
  },
  statusLoading: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
  },
  statusWarn: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  statusText: {
    fontSize: 12,
    fontFamily: 'Inter-Medium',
    lineHeight: 16,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#FDE68A',
  },
  retryText: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
    color: '#92400E',
  },
  scopeWrap: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    padding: 3,
    gap: 3,
    alignSelf: 'flex-start',
  },
  scopeWrapCompact: {
    padding: 2,
  },
  scopeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  scopeBtnActive: {
    backgroundColor: '#EEF2FF',
  },
  scopeText: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
    color: palette.textSecondary,
  },
  scopeTextActive: {
    color: '#3730A3',
  },
  shellBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    backgroundColor: palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  shellWorkerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: '#F5F3FF',
    flexShrink: 1,
  },
  shellWorkerName: {
    fontSize: 12,
    fontFamily: 'Inter-SemiBold',
    color: palette.textPrimary,
  },
  shellWorkerVillages: {
    fontSize: 10,
    fontFamily: 'Inter-Medium',
    color: palette.textTertiary,
  },
  shellRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sosBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
  },
  sosBtnText: {
    fontSize: 12,
    fontFamily: 'Inter-Bold',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
});
