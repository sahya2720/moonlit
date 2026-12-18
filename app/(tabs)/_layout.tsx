import { AreaScopeToggle, AppShellTopBar } from '@/components/ui';
import { t } from '@/data/i18n';
import { scopeReferralsForWorker } from '@/services/sessionPersistence';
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
  const openReferralsCount = scopeReferralsForWorker(referrals, activeAsha, areaScope).filter(
    (r) => r.status !== 'completed'
  ).length;

  const navItems = [
    { name: 'index', label: t('home', language), href: '/(tabs)' as const, Icon: House, badge: 0 },
    { name: 'assistant', label: t('assistant', language), href: '/(tabs)/assistant' as const, Icon: Bot, badge: 0 },
    { name: 'households', label: t('households', language), href: '/(tabs)/households' as const, Icon: Users, badge: 0 },
    {
      name: 'visits',
      label: t('visits', language),
      href: '/(tabs)/visits' as const,
      Icon: Calendar,
      badge: openVisitsCount,
    },
    {
      name: 'referrals',
      label: t('referrals', language),
      href: '/(tabs)/referrals' as const,
      Icon: ClipboardCheck,
      badge: openReferralsCount,
    },
    { name: 'profile', label: t('profile', language), href: '/(tabs)/profile' as const, Icon: User, badge: 0 },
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
              <Text style={styles.scopeLabel}>
                {areaScope === 'my_villages' ? 'Active scope: My Villages' : 'Active scope: All Chandrapuri'}
              </Text>
              <AreaScopeToggle compact />
            </View>
          </View>

          <TouchableOpacity
            style={[styles.sidebarSosBtn, onEmergency && styles.sidebarSosActive]}
            onPress={() => router.push('/(tabs)/emergency')}
            activeOpacity={0.85}
          >
            <Siren size={18} color="#FFFFFF" strokeWidth={2.2} />
            <Text style={styles.sidebarSosText}>{t('emergencies', language)} / SOS</Text>
          </TouchableOpacity>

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
                    size={18}
                    color={active ? palette.primary : palette.textSecondary}
                    strokeWidth={active ? 2.3 : 2}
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
                      height: 62 + insets.bottom,
                      paddingTop: 6,
                      paddingBottom: Math.max(8, insets.bottom),
                    },
                tabBarItemStyle: { paddingHorizontal: 0 },
                tabBarLabelStyle: { fontSize: 10, fontFamily: 'Inter-SemiBold' },
              }}
            >
              <Tabs.Screen
                name="index"
                options={{
                  title: t('home', language),
                  tabBarIcon: ({ color, size }) => <House size={size - 1} color={color} strokeWidth={2} />,
                }}
              />
              <Tabs.Screen
                name="assistant"
                options={{
                  title: t('assistant', language),
                  tabBarIcon: ({ color, size }) => <Bot size={size - 1} color={color} strokeWidth={2} />,
                }}
              />
              <Tabs.Screen
                name="households"
                options={{
                  title: t('households', language),
                  tabBarIcon: ({ color, size }) => <Users size={size - 1} color={color} strokeWidth={2} />,
                }}
              />
              <Tabs.Screen
                name="visits"
                options={{
                  title: t('visits', language),
                  tabBarIcon: ({ color, size }) => <Calendar size={size - 1} color={color} strokeWidth={2} />,
                }}
              />
              <Tabs.Screen
                name="referrals"
                options={{
                  title: t('referrals', language),
                  tabBarIcon: ({ color, size }) => (
                    <ClipboardCheck size={size - 1} color={color} strokeWidth={2} />
                  ),
                }}
              />
              <Tabs.Screen
                name="profile"
                options={{
                  title: t('profile', language),
                  tabBarIcon: ({ color, size }) => <User size={size - 1} color={color} strokeWidth={2} />,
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
      {!pathname.startsWith('/assistant') && (
        <TouchableOpacity
          testID="floating-bot-btn"
          style={[styles.floatingBotBtn, { bottom: isWide ? 24 : 76 + insets.bottom }]}
          onPress={() => router.push('/(tabs)/assistant')}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Open AI Assistant"
        >
          <Bot size={20} color="#FFFFFF" strokeWidth={2.2} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: palette.background,
  },
  sidebar: {
    width: 256,
    backgroundColor: palette.surface,
    borderRightWidth: 1,
    borderRightColor: palette.border,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  brandBlock: {
    paddingBottom: spacing.sm,
    marginBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  brandTitle: {
    fontSize: 17,
    fontFamily: 'Inter-Bold',
    color: palette.primaryDark,
  },
  brandSub: {
    fontSize: 11,
    fontFamily: 'Inter-Medium',
    color: palette.textTertiary,
    marginTop: 2,
  },
  workerCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: radius.md,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: spacing.sm,
  },
  workerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  workerName: {
    fontSize: 13,
    fontFamily: 'Inter-SemiBold',
    color: palette.textPrimary,
  },
  workerMeta: {
    fontSize: 11,
    fontFamily: 'Inter-Regular',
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
    borderColor: '#C7D2FE',
  },
  switchChipText: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
    color: palette.primary,
  },
  scopeSection: {
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 6,
  },
  scopeLabel: {
    fontSize: 11,
    fontFamily: 'Inter-Medium',
    color: palette.textSecondary,
  },
  sidebarSosBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: '#DC2626',
    borderRadius: radius.sm,
    paddingVertical: 11,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.sm,
  },
  sidebarSosActive: {
    backgroundColor: '#991B1B',
  },
  sidebarSosText: {
    fontSize: 13,
    fontFamily: 'Inter-Bold',
    color: '#FFFFFF',
  },
  navScroll: {
    flex: 1,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    marginBottom: 4,
  },
  navItemActive: {
    backgroundColor: '#EEF2FF',
  },
  navLabel: {
    flex: 1,
    fontSize: 14,
    fontFamily: 'Inter-Medium',
    color: palette.textSecondary,
  },
  navLabelActive: {
    fontFamily: 'Inter-SemiBold',
    color: palette.primaryDark,
  },
  navBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#EEF2F6',
  },
  navBadgeActive: {
    backgroundColor: palette.primary,
  },
  navBadgeText: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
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
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  contentFrame: {
    flex: 1,
    width: '100%',
  },
  contentFrameWide: {
    maxWidth: 1080,
    backgroundColor: palette.background,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: palette.border,
  },
  floatingBotBtn: {
    position: 'absolute',
    right: 16,
    zIndex: 50,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 4,
  },
});
