import { fetchDailyBriefing } from '@/services/api';
import { palette, radius, shadow, spacing } from '@/theme';
import type { DailyBriefingResponse, LangCode } from '@/types';
import { router } from 'expo-router';
import { ArrowRight, MapPin, Sparkles } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export function DailyBriefingCard({
  village,
  language,
}: {
  village?: string;
  language: LangCode;
}) {
  const [briefing, setBriefing] = useState<DailyBriefingResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetchDailyBriefing(village, language).then((res) => {
      if (active && res) setBriefing(res);
    });
    return () => {
      active = false;
    };
  }, [village, language]);

  if (!briefing) return null;

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.badge}>
          <Sparkles size={12} color={palette.primary} strokeWidth={2.2} />
          <Text style={styles.badgeText}>AI Shift Briefing</Text>
        </View>
        <Text style={styles.modeText}>
          {briefing.llm?.configured ? `Hybrid ${briefing.llm.provider}` : 'Offline Agent'} ·{' '}
          {briefing.latencyMs}ms
        </Text>
      </View>

      <Text style={styles.narrative}>{briefing.narrative}</Text>

      {briefing.topVillages.length > 0 && (
        <View style={styles.villageRow}>
          {briefing.topVillages.map((v) => (
            <View key={v.village} style={styles.villagePill}>
              <MapPin size={11} color={palette.primaryDark} />
              <Text style={styles.villagePillText}>
                {v.village}: {v.highRiskCount} urgent
              </Text>
            </View>
          ))}
        </View>
      )}

      <TouchableOpacity
        style={styles.cta}
        activeOpacity={0.8}
        onPress={() => router.push('/(tabs)/assistant')}
      >
        <Text style={styles.ctaText}>Open Clinical Triage Agent</Text>
        <ArrowRight size={13} color={palette.primary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.borderStrong,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadow.card,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: palette.primarySoft,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: { fontSize: 11, fontFamily: 'PlusJakartaSans-Bold', color: palette.primaryDark },
  modeText: { fontSize: 10, fontFamily: 'PlusJakartaSans-Medium', color: palette.textTertiary },
  narrative: {
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-Medium',
    color: palette.textPrimary,
    lineHeight: 19,
  },
  villageRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  villagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: palette.background,
    borderWidth: 1,
    borderColor: palette.border,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  villagePillText: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textSecondary,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
    alignSelf: 'flex-start',
  },
  ctaText: { fontSize: 12, fontFamily: 'PlusJakartaSans-Bold', color: palette.primary },
});
