import { useAppStore } from '@/store/appStore';
import { palette, radius, shadow, spacing } from '@/theme';
import type { Household } from '@/types';
import { type Href, router } from 'expo-router';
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
  low: '#7C3AED',
};

const priorityBg: Record<string, string> = {
  high: '#FEE2E2',
  medium: '#FEF3C7',
  low: '#EDE9FE',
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
          ? {
              backgroundColor: tone === 'red' ? palette.error : palette.primary,
              borderColor: tone === 'red' ? palette.error : palette.primary,
            }
          : { backgroundColor: palette.surface },
      ]}
      activeOpacity={0.8}
    >
      <Text style={[styles.chipText, active && { color: '#FFFFFF' }]}>{label}</Text>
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
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[
        small ? styles.btnSmall : styles.btn,
        { backgroundColor: danger ? palette.error : palette.primary },
        !onPress && { opacity: 0.55 },
        style,
      ]}
      disabled={!onPress}
    >
      {icon}
      <Text style={small ? styles.btnSmallText : styles.btnText}>{label}</Text>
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
  const iconBg = {
    green: '#F3EEFF',
    red: '#FEE2E2',
    amber: '#FEF3C7',
    teal: '#EDE9FE',
  }[tone];
  const fg = {
    green: palette.primaryDark,
    red: '#DC2626',
    amber: '#B45309',
    teal: '#7C3AED',
  }[tone];
  return (
    <View style={styles.statCard}>
      <View style={styles.statTopRow}>
        <View style={[styles.statIconWrap, { backgroundColor: iconBg }]}>{icon}</View>
        <Text style={[styles.statValue, { color: fg }]}>{value}</Text>
      </View>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function HouseholdCard({ h, onPress }: { h: Household; onPress: () => void }) {
  const pregnantCount = h.members.filter((m) => m.isPregnant).length;
  const childCount = h.members.filter((m) => m.childAgeMonths !== undefined).length;
  const ncdCount = h.members.filter((m) => (m.chronicDiseases?.length ?? 0) > 0).length;
  const displayName = h.headName ? `${h.headName} Family` : `${h.familyName} Family`;

  const cohortSummary = [
    `${h.members.length} members`,
    pregnantCount > 0 ? `${pregnantCount} Pregnant` : null,
    childCount > 0 ? `${childCount} Child` : null,
    ncdCount > 0 ? `${ncdCount} NCD` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.82}>
      <Card style={styles.householdCard}>
        <View style={styles.householdRow}>
          <View style={[styles.householdIcon, h.highRisk && { backgroundColor: '#FEF2F2' }]}>
            <House size={18} color={h.highRisk ? palette.error : palette.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.householdTitleRow}>
              <Text style={styles.householdName} numberOfLines={1}>
                {displayName}
              </Text>
              <Text style={styles.householdNum}>{h.houseNumber}</Text>
              {h.highRisk && (
                <View style={styles.riskBadge}>
                  <AlertCircle size={10} color={palette.error} />
                  <Text style={styles.riskBadgeText}>HIGH RISK</Text>
                </View>
              )}
            </View>
            <View style={styles.householdMetaRow}>
              <MapPin size={12} color={palette.textTertiary} />
              <Text style={styles.householdMeta} numberOfLines={1}>
                {h.village} · {cohortSummary}
              </Text>
            </View>
            {h.pendingActivities.length > 0 && (
              <View style={styles.pendingRow}>
                <Timer size={12} color="#B45309" />
                <Text style={styles.pendingText} numberOfLines={1}>
                  {h.pendingActivities[0]}
                  {h.pendingActivities.length > 1 ? ` (+${h.pendingActivities.length - 1})` : ''}
                </Text>
              </View>
            )}
          </View>
          <ChevronRight size={17} color={palette.textTertiary} />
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
  right,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  danger?: boolean;
  right?: React.ReactNode;
}) {
  return (
    <View style={[styles.header, danger && styles.headerDanger]}>
      <View style={styles.headerRow}>
        {icon ? (
          <View style={[styles.headerIcon, danger && styles.headerIconDanger]}>{icon}</View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, danger && { color: '#991B1B' }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {right}
      </View>
    </View>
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
    <View style={[styles.pill, { backgroundColor: online ? '#F3EEFF' : '#FEF3C7' }]}>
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
          style={[styles.retryBtn, { backgroundColor: '#EDE9FE' }]}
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
    padding: 14,
    borderWidth: 1,
    borderColor: palette.border,
    ...shadow.card,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textPrimary,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    letterSpacing: -0.1,
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  badgeText: { fontSize: 10, fontFamily: 'PlusJakartaSans-Bold', letterSpacing: 0.4 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: palette.border,
    marginRight: 6,
  },
  chipText: { fontSize: 12, fontFamily: 'PlusJakartaSans-Medium', color: palette.textSecondary },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: radius.sm,
  },
  btnSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
  },
  btnText: { color: '#FFFFFF', fontSize: 14, fontFamily: 'PlusJakartaSans-SemiBold' },
  btnSmallText: { color: '#FFFFFF', fontSize: 12, fontFamily: 'PlusJakartaSans-SemiBold' },
  empty: { alignItems: 'center', padding: spacing.xl, gap: spacing.xs },
  emptyTitle: { fontSize: 15, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textSecondary },
  emptyText: {
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textTertiary,
    textAlign: 'center',
    lineHeight: 20,
  },
  statCard: {
    flex: 1,
    backgroundColor: palette.surface,
    borderRadius: radius.md,
    padding: 13,
    gap: 6,
    borderWidth: 1,
    borderColor: palette.border,
    ...shadow.card,
  },
  statTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  statIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: { fontSize: 21, fontFamily: 'PlusJakartaSans-Bold', letterSpacing: -0.3 },
  statLabel: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-Medium',
    color: palette.textSecondary,
    lineHeight: 15,
  },
  householdCard: { marginBottom: spacing.sm },
  householdRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  householdIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#F3EEFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  householdTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  householdName: { fontSize: 14, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textPrimary, flexShrink: 1 },
  householdNum: { fontSize: 12, fontFamily: 'PlusJakartaSans-Medium', color: palette.textTertiary },
  riskBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  riskBadgeText: { fontSize: 9, fontFamily: 'PlusJakartaSans-Bold', color: palette.error },
  householdMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  householdMeta: { fontSize: 12, fontFamily: 'PlusJakartaSans-Regular', color: palette.textSecondary, flexShrink: 1 },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
    backgroundColor: '#FFFBEB',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  pendingText: { fontSize: 11, fontFamily: 'PlusJakartaSans-Medium', color: '#B45309' },
  visitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: palette.surface,
    borderRadius: radius.md,
    padding: 13,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: palette.border,
    ...shadow.card,
  },
  visitIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#F3EEFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  visitTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: 2 },
  visitTitle: { fontSize: 14, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textPrimary, flex: 1 },
  visitSubtitle: { fontSize: 12, fontFamily: 'PlusJakartaSans-Regular', color: palette.textTertiary },
  header: {
    backgroundColor: palette.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  headerDanger: {
    backgroundColor: '#FEF2F2',
    borderBottomColor: '#FECACA',
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconDanger: {
    backgroundColor: palette.error,
  },
  headerTitle: { fontSize: 18, fontFamily: 'PlusJakartaSans-Bold', color: palette.textPrimary, letterSpacing: -0.2 },
  headerSubtitle: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textSecondary,
    marginTop: 1,
  },
  mockBanner: {
    backgroundColor: '#FEF3C7',
    borderLeftWidth: 3,
    borderLeftColor: '#B45309',
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
  },
  mockBannerText: { fontSize: 11, fontFamily: 'PlusJakartaSans-SemiBold', color: '#B45309' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontSize: 12, fontFamily: 'PlusJakartaSans-SemiBold' },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  backRowText: { fontSize: 13, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.primary },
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
    backgroundColor: '#F3EEFF',
    borderColor: '#DDD6FE',
  },
  statusWarn: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  statusText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-Medium',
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
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: '#92400E',
  },
  scopeWrap: {
    flexDirection: 'row',
    backgroundColor: '#EDE9F6',
    borderRadius: 9,
    padding: 3,
    gap: 2,
    alignSelf: 'flex-start',
  },
  scopeWrapCompact: {
    padding: 2,
  },
  scopeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
  },
  scopeBtnActive: {
    backgroundColor: palette.surface,
    ...shadow.card,
  },
  scopeText: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textSecondary,
  },
  scopeTextActive: {
    color: palette.primaryDark,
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
    backgroundColor: '#F6F4FA',
    flexShrink: 1,
  },
  shellWorkerName: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textPrimary,
  },
  shellWorkerVillages: {
    fontSize: 10,
    fontFamily: 'PlusJakartaSans-Medium',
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
    fontFamily: 'PlusJakartaSans-Bold',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
});
