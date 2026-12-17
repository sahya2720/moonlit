import { PrimaryButton } from '@/components/ui';
import { palette, spacing } from '@/theme';
import { router, Stack } from 'expo-router';
import { Home } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function NotFoundScreen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }} edges={['top', 'bottom']}>
      <Stack.Screen options={{ title: 'Route not found' }} />
      <View style={styles.container}>
        <View style={styles.iconBox}>
          <Home size={34} color={palette.primary} strokeWidth={2} />
        </View>
        <Text style={styles.title}>Page not found</Text>
        <Text style={styles.subtitle}>
          This route does not exist in Swasthya Saathi. Return to the main Chandrapuri ASHA workspace.
        </Text>
        <PrimaryButton
          label="Return to Home"
          small
          onPress={() => router.replace('/(tabs)')}
          style={{ marginTop: spacing.sm }}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: palette.background,
    gap: spacing.xs,
  },
  iconBox: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#F3EEFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  title: { fontSize: 19, fontFamily: 'PlusJakartaSans-Bold', color: palette.textPrimary },
  subtitle: {
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textSecondary,
    textAlign: 'center',
    maxWidth: 360,
    lineHeight: 19,
  },
});
