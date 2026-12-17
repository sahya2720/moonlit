import { FloatingAgentChatbot } from '@/components/FloatingAgentChatbot';
import { AreaScopeToggle, AppShellTopBar } from '@/components/ui';
import { t } from '@/data/i18n';
import { useAppStore } from '@/store/appStore';
import { palette, radius, spacing } from '@/theme';
import { router, Tabs, usePathname } from 'expo-router';
import {
  Bot,
  Calendar,
  ClipboardCheck,
  House,
  RefreshCw,
  Siren,
  User,
  Users,
} from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

function isNavActive(name: string, pathname: string): boolean {
  if (name === 'index') return pathname === '/' || pathname === '/index';
  if (name === 'households') {
    return (
      pathname.startsWith('/households') ||
      pathname.startsWith('/household-detail') ||
      pathname.startsWith('/add-household')
    );
  }
  return pathname.startsWith(`/${name}`);
}

export default function TabLayout() {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { language, activeAsha, areaScope, endSession, scopedVisits, referrals } = useAppStore();

  const openVisitsCount = scopedVisits.filter((v) => !v.completed).length;
  const openReferralsCount = referrals.filter((r) => r.status !== 'completed').length;

  const navItems = [
    { name: 'index', label: 'Today', href: '/(tabs)' as const, Icon: House, badge: openVisitsCount },
    { name: 'households', label: 'Families', href: '/(tabs)/households' as const, Icon: Users, badge: 0 },
    {
      name: 'referrals',
      label: 'Cases',
      href: '/(tabs)/referrals' as const,
      Icon: ClipboardCheck,
      badge: openReferralsCount,
    },
    { name: 'profile', label: 'More', href: '/(tabs)/profile' as const, Icon: User, badge: 0 },
  ];

  const onEmergency = pathname.startsWith('/emergency');

  return (
    <View style={[styles.root, { flexDirection: isWide ? 'row' : 'column' }]}>
      {isWide ? (
        <View style={[styles.sidebar, { paddingTop: Math.max(insets.top, spacing.md) }]}>
          <View style={styles.brandBlock}>
            <Text style={styles.brandTitle}>Swasthya Saathi</Text>
            <Text style={styles.brandSub}>Chandrapuri HC05 Companion</Text>
          </View>

          <View style={styles.workerCard}>
            <View style={styles.workerTop}>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={styles.workerName}>
                  {activeAsha.name}
                </Text>
                <Text numberOfLines={1} style={styles.workerMeta}>
                  ID {activeAsha.id} · {activeAsha.villages.join(', ')}
                </Text>
              </View>
              <TouchableOpacity style={styles.switchChip} onPress={endSession} activeOpacity={0.8}>
                <RefreshCw size={12} color={palette.primary} strokeWidth={2.2} />
                <Text style={styles.switchChipText}>Switch</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.scopeSection}>
              <AreaScopeToggle compact />
            </View>
          </View>

          <ScrollView style={styles.navScroll} showsVerticalScrollIndicator={false}>
            {navItems.map(({ name, label, href, Icon, badge }) => {
              const active = isNavActive(name, pathname);
              return (
                <TouchableOpacity
                  key={name}
                  style={[styles.navItem, active && styles.navItemActive]}
                  onPress={() => router.push(href)}
                  activeOpacity={0.8}
                >
                  <Icon
                    size={17}
                    color={active ? palette.primary : palette.textSecondary}
                    strokeWidth={active ? 2.2 : 1.9}
                  />
                  <Text style={[styles.navLabel, active && styles.navLabelActive]}>{label}</Text>
                  {badge > 0 ? (
                    <View style={[styles.navBadge, active && styles.navBadgeActive]}>
                      <Text style={[styles.navBadgeText, active && styles.navBadgeTextActive]}>
                        {badge}
                      </Text>
                    </View>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <TouchableOpacity
            style={[styles.sidebarSosBtn, onEmergency && styles.sidebarSosActive]}
            onPress={() => router.push('/(tabs)/emergency')}
            activeOpacity={0.85}
          >
            <Siren size={16} color={onEmergency ? '#FFFFFF' : palette.error} strokeWidth={2.2} />
            <Text style={[styles.sidebarSosText, onEmergency && { color: '#FFFFFF' }]}>
              {t('emergencies', language)} / SOS
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ paddingTop: insets.top, backgroundColor: palette.surface }}>
          <AppShellTopBar showEmergency />
        </View>
      )}

      <SafeAreaInsetsContext.Provider
        value={{
          top: isWide ? insets.top : 0,
          bottom: insets.bottom,
          left: insets.left,
          right: insets.right,
        }}
      >
        <View style={[styles.mainPane, isWide && styles.mainPaneWide]}>
          <View style={[styles.contentFrame, isWide && styles.contentFrameWide]}>
            <Tabs
              screenOptions={{
                headerShown: false,
                tabBarActiveTintColor: palette.primary,
                tabBarInactiveTintColor: palette.textTertiary,
                tabBarStyle: isWide
                  ? { display: 'none' }
                  : {
                      backgroundColor: palette.surface,
                      borderTopColor: palette.border,
                      height: 66 + insets.bottom,
                      paddingTop: 8,
                      paddingBottom: Math.max(8, insets.bottom),
                    },
                tabBarItemStyle: { paddingHorizontal: 0, minHeight: 48 },
                tabBarLabelStyle: { fontSize: 12, fontFamily: 'PlusJakartaSans-SemiBold' },
              }}
            >
              <Tabs.Screen
                name="index"
                options={{
                  title: 'Today',
                  tabBarIcon: ({ color, size }) => <House size={size} color={color} strokeWidth={2} />,
                }}
              />
              <Tabs.Screen
                name="households"
                options={{
                  title: 'Families',
                  tabBarIcon: ({ color, size }) => <Users size={size} color={color} strokeWidth={2} />,
                }}
              />
              <Tabs.Screen
                name="referrals"
                options={{
                  title: 'Cases',
                  tabBarIcon: ({ color, size }) => (
                    <ClipboardCheck size={size} color={color} strokeWidth={2} />
                  ),
                }}
              />
              <Tabs.Screen
                name="profile"
                options={{
                  title: 'More',
                  tabBarIcon: ({ color, size }) => <User size={size} color={color} strokeWidth={2} />,
                }}
              />
              <Tabs.Screen
                name="assistant"
                options={{
                  title: t('assistant', language),
                  tabBarButton: () => null,
                  tabBarItemStyle: { display: 'none' },
                }}
              />
              <Tabs.Screen
                name="visits"
                options={{
                  title: t('visits', language),
                  tabBarButton: () => null,
                  tabBarItemStyle: { display: 'none' },
                }}
              />
              <Tabs.Screen
                name="emergency"
                options={{
                  title: t('emergencies', language),
                  tabBarButton: () => null,
                  tabBarItemStyle: { display: 'none' },
                }}
              />
              <Tabs.Screen
                name="household-detail"
                options={{
                  title: 'Household Detail',
                  tabBarButton: () => null,
                  tabBarItemStyle: { display: 'none' },
                }}
              />
              <Tabs.Screen
                name="add-household"
                options={{
                  title: 'Register Household',
                  tabBarButton: () => null,
                  tabBarItemStyle: { display: 'none' },
                }}
              />
            </Tabs>
          </View>
        </View>
      </SafeAreaInsetsContext.Provider>
      <FloatingAgentChatbot />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: palette.background,
  },
  sidebar: {
    width: 224,
    backgroundColor: palette.surface,
    borderRightWidth: 1,
    borderRightColor: palette.border,
    paddingHorizontal: 14,
    paddingBottom: spacing.md,
  },
  brandBlock: {
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  brandTitle: {
    fontSize: 16,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.primaryDark,
    letterSpacing: -0.2,
  },
  brandSub: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-Medium',
    color: palette.textTertiary,
    marginTop: 2,
  },
  workerCard: {
    backgroundColor: '#F6F4FA',
    borderRadius: radius.sm,
    padding: 10,
    borderWidth: 1,
    borderColor: palette.border,
    marginBottom: 12,
  },
  workerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  workerName: {
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textPrimary,
  },
  workerMeta: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textSecondary,
    marginTop: 2,
  },
  switchChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  switchChipText: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.primary,
  },
  scopeSection: {
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: '#E8E3F2',
    gap: 6,
  },
  scopeLabel: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-Medium',
    color: palette.textSecondary,
  },
  sidebarSosBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radius.sm,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
    marginTop: spacing.sm,
  },
  sidebarSosActive: {
    backgroundColor: '#DC2626',
    borderColor: '#DC2626',
  },
  sidebarSosText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.error,
  },
  navScroll: {
    flex: 1,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    marginBottom: 2,
  },
  navItemActive: {
    backgroundColor: palette.primarySoft,
  },
  navLabel: {
    flex: 1,
    fontSize: 14,
    fontFamily: 'PlusJakartaSans-Medium',
    color: palette.textSecondary,
  },
  navLabelActive: {
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.primaryDark,
  },
  navBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: palette.surfaceMuted,
  },
  navBadgeActive: {
    backgroundColor: palette.primary,
  },
  navBadgeText: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textSecondary,
  },
  navBadgeTextActive: {
    color: '#FFFFFF',
  },
  mainPane: {
    flex: 1,
    backgroundColor: palette.background,
  },
  mainPaneWide: {
    backgroundColor: palette.background,
    alignItems: 'center',
  },
  contentFrame: {
    flex: 1,
    width: '100%',
  },
  contentFrameWide: {
    maxWidth: 760,
    backgroundColor: palette.background,
  },
});
