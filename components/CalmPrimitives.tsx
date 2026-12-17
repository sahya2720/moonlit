import { palette, radius, shadow, spacing } from '@/theme';
import { ChevronRight, X } from 'lucide-react-native';
import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ViewStyle,
} from 'react-native';

export function ListGroup({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.listGroup, style]}>{children}</View>;
}

export function ListRow({
  title,
  subtitle,
  leading,
  badge,
  badgeTone = 'neutral',
  showChevron = true,
  isLast = false,
  onPress,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  leading?: React.ReactNode;
  badge?: string;
  badgeTone?: 'danger' | 'warning' | 'success' | 'brand' | 'neutral';
  showChevron?: boolean;
  isLast?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const toneColors = {
    danger: { bg: palette.errorSoft, fg: palette.error },
    warning: { bg: palette.warningSoft, fg: palette.warning },
    success: { bg: palette.successSoft, fg: palette.success },
    brand: { bg: palette.primarySoft, fg: palette.primaryDark },
    neutral: { bg: palette.surfaceMuted, fg: palette.textSecondary },
  }[badgeTone];

  const content = (
    <View style={[styles.listRow, !isLast && styles.listRowBorder]}>
      {leading ? <View style={styles.leadingWrap}>{leading}</View> : null}
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: toneColors.bg }]}>
          <Text style={[styles.badgeText, { color: toneColors.fg }]}>{badge}</Text>
        </View>
      ) : null}
      {showChevron && onPress ? (
        <ChevronRight size={18} color={palette.textTertiary} strokeWidth={2} />
      ) : null}
    </View>
  );

  if (!onPress) return content;

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
    >
      {content}
    </TouchableOpacity>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <View style={styles.segTrack} accessibilityRole="tablist">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <TouchableOpacity
            key={opt.value}
            style={[styles.segBtn, active && styles.segBtnActive]}
            onPress={() => onChange(opt.value)}
            activeOpacity={0.8}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.segText, active && styles.segTextActive]} numberOfLines={1}>
              {opt.label}
              {opt.count !== undefined ? ` (${opt.count})` : ''}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function BottomSheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle}>{title}</Text>
              {subtitle ? <Text style={styles.sheetSubtitle}>{subtitle}</Text> : null}
            </View>
            <TouchableOpacity
              style={styles.sheetClose}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close sheet"
            >
              <X size={18} color={palette.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView style={{ maxHeight: 480 }} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  listGroup: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.border,
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 60,
  },
  listRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  leadingWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    lineHeight: 21,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textPrimary,
  },
  rowSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textSecondary,
  },
  badge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 12,
    fontFamily: 'PlusJakartaSans-Bold',
  },
  segTrack: {
    flexDirection: 'row',
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  segBtnActive: {
    backgroundColor: palette.surface,
    ...shadow.card,
  },
  segText: {
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-SemiBold',
    color: palette.textSecondary,
  },
  segTextActive: {
    color: palette.textPrimary,
    fontFamily: 'PlusJakartaSans-Bold',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: palette.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: spacing.lg,
    paddingTop: 10,
    paddingBottom: spacing.xl,
    ...shadow.overlay,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: palette.borderStrong,
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: 'PlusJakartaSans-Bold',
    color: palette.textPrimary,
  },
  sheetSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: 'PlusJakartaSans-Medium',
    color: palette.textSecondary,
    marginTop: 2,
  },
  sheetClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
