import React from 'react';
import { View, StyleSheet, Text, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Href, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LoginScreen } from '../../screens/LoginScreen';
import { DemoBanner } from '../../components/DemoBanner';
import { RolePill } from '../../components/ui/RolePill';
import { AppUser, useAuth, UserRole } from '../../store/auth';
import { DEMO_MODE } from '../../config';
import { colors, radius, spacing, typography } from '../../theme/tokens';
import { AuthUser } from '../../services/authService';

export default function LoginRoute() {
  const { selectedRole, setSelectedRole, signIn } = useAuth();

  const handleSignedIn = (user: AuthUser) => {
    const role = 'role' in user ? (user as AppUser).role : selectedRole;
    if (role === 'security') {
      router.replace('/security/parking' as Href);
    } else if (role === 'owner') {
      router.replace('/owner/dashboard');
    } else {
      router.replace('/home');
    }
  };

  const handleRegister = () => {
    router.push('/register');
  };

  const handleForgotPassword = () => {
    router.push('/forgot-password');
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {DEMO_MODE && <DemoBanner />}

      {/* Role Selector Header */}
      <View style={styles.roleHeader}>
        <RolePill
          selectedRole={selectedRole}
          onSelectRole={(role: UserRole) => setSelectedRole(role)}
        />

        {selectedRole === 'owner' && (
          <View style={styles.ownerNotice}>
            <View style={styles.ownerNoticeHeader}>
              <Ionicons name="storefront-outline" size={18} color={colors.partnerAccent} />
              <Text style={styles.ownerNoticeTitle}>Restaurant & Cafe Partner</Text>
            </View>
            <Text style={styles.ownerNoticeText}>
              Sign in below to manage your bookings, opening status, and menu stock on mobile, or register a new listing with KYC verification.
            </Text>
            <Pressable
              style={styles.registerOwnerBtn}
              onPress={() => router.push('/register-owner' as Href)}
              accessibilityRole="button"
            >
              <Ionicons name="add-circle-outline" size={16} color={colors.brandPrimary} />
              <Text style={styles.registerOwnerBtnText}>Register your restaurant or cafe</Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Preserved Login Screen */}
      <View style={styles.screenWrapper}>
        <LoginScreen
          onAuthenticate={signIn}
          onSignedIn={handleSignedIn}
          onRegister={handleRegister}
          onForgotPassword={handleForgotPassword}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  roleHeader: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    backgroundColor: colors.background,
  },
  ownerNotice: {
    backgroundColor: colors.surfaceHigh,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(123, 208, 255, 0.3)',
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  ownerNoticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  ownerNoticeTitle: {
    color: colors.partnerAccent,
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
  },
  ownerNoticeText: {
    color: colors.secondaryForeground,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.regular,
    lineHeight: 18,
  },
  registerOwnerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(123, 208, 255, 0.2)',
  },
  registerOwnerBtnText: {
    color: colors.brandPrimary,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
  },
  screenWrapper: {
    flex: 1,
  },
});
