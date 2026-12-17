import { fetchProtocolLibrary } from '@/services/api';
import { palette, radius, spacing } from '@/theme';
import type { ProtocolLibraryItem } from '@/types';
import { BookOpen, Search, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

export function ProtocolLibraryModal({
  visible,
  onClose,
  onAskAbout,
}: {
  visible: boolean;
  onClose: () => void;
  onAskAbout?: (question: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [items, setItems] = useState<ProtocolLibraryItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    fetchProtocolLibrary(query, category).then((res) => {
      if (!active) return;
      if (res) {
        setCategories(res.categories);
        setItems(res.protocols);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [visible, query, category]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.iconBox}>
                <BookOpen size={16} color={palette.primary} strokeWidth={2.2} />
              </View>
              <View>
                <Text style={styles.title}>Offline NHM / WHO Protocol Library</Text>
                <Text style={styles.subtitle}>{items.length} protocol sections available offline</Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.8}>
              <X size={18} color={palette.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.searchWrap}>
            <Search size={15} color={palette.textTertiary} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search ANC, HBNC, MUAC, immunisation, danger signs..."
              placeholderTextColor={palette.textTertiary}
              value={query}
              onChangeText={setQuery}
            />
            {query ? (
              <TouchableOpacity onPress={() => setQuery('')}>
                <X size={14} color={palette.textTertiary} />
              </TouchableOpacity>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.catRow}
            style={{ flexGrow: 0 }}
          >
            <TouchableOpacity
              style={[styles.catChip, category === '' && styles.catChipActive]}
              onPress={() => setCategory('')}
            >
              <Text style={[styles.catText, category === '' && styles.catTextActive]}>All</Text>
            </TouchableOpacity>
            {categories.map((cat) => (
              <TouchableOpacity
                key={cat}
                style={[styles.catChip, category === cat && styles.catChipActive]}
                onPress={() => setCategory(cat)}
              >
                <Text style={[styles.catText, category === cat && styles.catTextActive]}>{cat}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {loading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator color={palette.primary} />
              <Text style={styles.loadingText}>Loading offline protocol corpus...</Text>
            </View>
          ) : (
            <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: spacing.xl }}>
              {items.map((item) => (
                <View key={`${item.id}-${item.section}`} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={styles.idBadge}>
                      <Text style={styles.idBadgeText}>{item.id}</Text>
                    </View>
                    <Text style={styles.catLabel}>{item.category}</Text>
                  </View>
                  <Text style={styles.cardTitle}>{item.sectionTitle || item.section}</Text>
                  <Text style={styles.cardBody} numberOfLines={4}>
                    {item.content}
                  </Text>
                  {onAskAbout ? (
                    <TouchableOpacity
                      style={styles.askBtn}
                      activeOpacity={0.8}
                      onPress={() => {
                        onAskAbout(`Explain protocol ${item.id}: ${item.sectionTitle || item.section}`);
                        onClose();
                      }}
                    >
                      <Text style={styles.askBtnText}>Ask AI Agent about this</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ))}
              {items.length === 0 && (
                <Text style={styles.emptyText}>No protocol sections matched your search.</Text>
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: palette.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '86%',
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 15, fontFamily: 'PlusJakartaSans-Bold', color: palette.textPrimary },
  subtitle: { fontSize: 11, fontFamily: 'PlusJakartaSans-Medium', color: palette.textTertiary },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: palette.background,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textPrimary,
  },
  catRow: { gap: 6, paddingBottom: spacing.sm },
  catChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: palette.surfaceMuted,
    borderWidth: 1,
    borderColor: palette.border,
  },
  catChipActive: {
    backgroundColor: palette.primary,
    borderColor: palette.primary,
  },
  catText: { fontSize: 11, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textSecondary },
  catTextActive: { color: '#FFFFFF' },
  loadingWrap: { paddingVertical: 40, alignItems: 'center', gap: 8 },
  loadingText: { fontSize: 12, fontFamily: 'PlusJakartaSans-Medium', color: palette.textTertiary },
  list: { maxHeight: 460 },
  card: {
    backgroundColor: palette.background,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 12,
    marginBottom: 10,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  idBadge: {
    backgroundColor: palette.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  idBadgeText: { fontSize: 11, fontFamily: 'PlusJakartaSans-Bold', color: palette.primaryDark },
  catLabel: { fontSize: 11, fontFamily: 'PlusJakartaSans-Medium', color: palette.textTertiary },
  cardTitle: { fontSize: 13, fontFamily: 'PlusJakartaSans-Bold', color: palette.textPrimary, marginBottom: 4 },
  cardBody: { fontSize: 12, fontFamily: 'PlusJakartaSans-Regular', color: palette.textSecondary, lineHeight: 18 },
  askBtn: {
    marginTop: 8,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: palette.primarySoft,
  },
  askBtnText: { fontSize: 11, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.primaryDark },
  emptyText: {
    textAlign: 'center',
    paddingVertical: 30,
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-Medium',
    color: palette.textTertiary,
  },
});
