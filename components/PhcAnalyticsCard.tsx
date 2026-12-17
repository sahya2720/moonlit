import { fetchPhcAnalytics } from '@/services/api';
import { palette, radius, shadow, spacing } from '@/theme';
import type { PhcAnalyticsResponse } from '@/types';
import { BarChart3, Download } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

function buildCsv(data: PhcAnalyticsResponse): string {
  const header = [
    'Village',
    'Households',
    'Members',
    'HighRiskHH',
    'Pregnant',
    'Newborns',
    'Under5',
    'HTN',
    'Diabetes',
    'DueVisits',
    'UrgentVisits',
    'Referrals',
  ].join(',');
  const rows = data.villages.map((v) =>
    [
      v.village,
      v.households,
      v.members,
      v.highRiskHouseholds,
      v.pregnant,
      v.newborns,
      v.underFive,
      v.hypertension,
      v.diabetes,
      v.dueVisits,
      v.highPriorityVisits,
      v.referrals,
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export function PhcAnalyticsCard() {
  const [data, setData] = useState<PhcAnalyticsResponse | null>(null);
  const [exported, setExported] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPhcAnalytics().then((res) => {
      if (active && res) setData(res);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!data) return null;

  const handleExportCsv = async () => {
    const csv = buildCsv(data);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `swasthya-saathi-phc-report-${data.referenceDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setExported(true);
      setTimeout(() => setExported(false), 2500);
      return;
    }
    try {
      await Share.share({
        title: `PHC Coverage Report (${data.referenceDate})`,
        message: csv,
      });
    } catch {
      // ignore cancelled share
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.titleWrap}>
          <BarChart3 size={16} color={palette.primary} strokeWidth={2.2} />
          <View>
            <Text style={styles.title}>PHC Monthly Coverage Analytics</Text>
            <Text style={styles.subtitle}>
              {data.totals.households} HH · {data.totals.members} members · {data.totals.loggedVisits}{' '}
              vitals logged
            </Text>
          </View>
        </View>
        <TouchableOpacity style={styles.exportBtn} onPress={() => void handleExportCsv()} activeOpacity={0.85}>
          <Download size={13} color="#FFFFFF" strokeWidth={2.2} />
          <Text style={styles.exportText}>{exported ? 'Downloaded' : 'CSV'}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.tableHeader}>
        <Text style={[styles.th, { flex: 1.4 }]}>Village</Text>
        <Text style={styles.th}>HH</Text>
        <Text style={styles.th}>ANC</Text>
        <Text style={styles.th}>Urgent</Text>
        <Text style={styles.th}>Ref</Text>
      </View>
      {data.villages.map((v) => (
        <View key={v.village} style={styles.tableRow}>
          <Text style={[styles.tdName, { flex: 1.4 }]} numberOfLines={1}>
            {v.village}
          </Text>
          <Text style={styles.td}>{v.households}</Text>
          <Text style={styles.td}>{v.pregnant}</Text>
          <Text style={[styles.td, v.highPriorityVisits > 0 && { color: '#DC2626', fontFamily: 'PlusJakartaSans-Bold' }]}>
            {v.highPriorityVisits}
          </Text>
          <Text style={styles.td}>{v.referrals}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    ...shadow.card,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  title: { fontSize: 14, fontFamily: 'PlusJakartaSans-Bold', color: palette.textPrimary },
  subtitle: { fontSize: 11, fontFamily: 'PlusJakartaSans-Medium', color: palette.textTertiary },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: palette.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  exportText: { fontSize: 11, fontFamily: 'PlusJakartaSans-Bold', color: '#FFFFFF' },
  tableHeader: {
    flexDirection: 'row',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  th: {
    flex: 0.7,
    fontSize: 10,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.textTertiary,
    textAlign: 'right',
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: palette.surfaceMuted,
  },
  tdName: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textPrimary,
  },
  td: {
    flex: 0.7,
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-Medium',
    color: palette.textSecondary,
    textAlign: 'right',
  },
});
