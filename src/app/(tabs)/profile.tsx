import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useAuth } from '../../store/auth';
import { colors, radius, spacing, typography } from '../../theme/tokens';
import { DemoBanner } from '../../components/DemoBanner';
import { DEMO_MODE, PHONE_PATTERN } from '../../config';

export default function ProfileTabRoute() {
  const { user, signOut, updateProfile } = useAuth();

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [savedMessage, setSavedMessage] = useState('');

  const handleSignOut = async () => {
    await signOut();
    router.replace('/login');
  };

  const openEditModal = () => {
    setEditName(user?.name || '');
    setEditPhone(user?.phone || '');
    setEditError('');
    setEditOpen(true);
  };

  const handleSaveProfile = async () => {
    const trimmedName = editName.trim();
    const trimmedPhone = editPhone.trim();

    if (trimmedName.length < 2) {
      setEditError('Full name must be at least 2 characters.');
      return;
    }
    if (trimmedPhone && !PHONE_PATTERN.test(trimmedPhone)) {
      setEditError('Enter a valid phone number.');
      return;
    }

    setEditError('');
    setSaving(true);
    try {
      await updateProfile({
        name: trimmedName,
        phone: trimmedPhone || null,
      });
      setEditOpen(false);
      setSavedMessage('Profile updated successfully.');
      setTimeout(() => setSavedMessage(''), 3000);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  const displayName = user?.name || (user?.email ? user.email.split('@')[0] : 'Guest Traveller');
  const displayEmail = user?.email || 'guest@dinego.in';
  const role = user?.role || 'traveller';

  return (
    <SafeAreaView style={styles.container}>
      {DEMO_MODE && <DemoBanner />}
      <ScrollView contentContainerStyle={styles.scroll}>
        {!!savedMessage && (
          <View style={styles.savedBanner} accessibilityRole="alert">
            <Ionicons name="checkmark-circle" size={16} color={colors.success} />
            <Text style={styles.savedBannerText}>{savedMessage}</Text>
          </View>
        )}

        {/* User Card */}
        <View style={styles.userCard}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={32} color={colors.brandPrimary} />
          </View>
          <View style={styles.userInfo}>
            <Text style={styles.userName}>{displayName}</Text>
            <Text style={styles.userEmail}>{displayEmail}</Text>
            {!!user?.phone && <Text style={styles.userPhone}>{user.phone}</Text>}
            <View style={styles.roleBadgeContainer}>
              <View
                style={[
                  styles.roleBadge,
                  role === 'owner' ? styles.roleBadgeOwner : styles.roleBadgeTraveller,
                ]}
              >
                <Text
                  style={[
                    styles.roleBadgeText,
                    role === 'owner' ? styles.roleBadgeTextOwner : styles.roleBadgeTextTraveller,
                  ]}
                >
                  {role === 'owner' ? 'Restaurant Owner' : 'Traveller'}
                </Text>
              </View>
            </View>
          </View>

          {!!user && (
            <Pressable
              style={styles.editProfileBtn}
              onPress={openEditModal}
              accessibilityRole="button"
              accessibilityLabel="Edit profile"
            >
              <Ionicons name="create-outline" size={16} color={colors.brandPrimary} />
              <Text style={styles.editProfileBtnText}>Edit</Text>
            </Pressable>
          )}
        </View>

        {/* Status & Diagnostics */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Authentication Status</Text>

          <View style={styles.infoRow}>
            <Ionicons
              name={DEMO_MODE ? 'alert-circle-outline' : 'checkmark-circle-outline'}
              size={20}
              color={DEMO_MODE ? colors.warningText : colors.success}
            />
            <View style={styles.infoCol}>
              <Text style={styles.infoLabel}>Mode</Text>
              <Text style={styles.infoValue}>
                {DEMO_MODE ? 'Offline Demo (Simulated Session)' : 'Live Backend Authentication'}
              </Text>
            </View>
          </View>

          {DEMO_MODE && (
            <View style={styles.demoNote}>
              <Text style={styles.demoNoteText}>
                The mobile app is currently running in local demo mode. No live server credentials or user database records have been modified.
              </Text>
            </View>
          )}
        </View>

        {/* Restaurant Management / Partner Portal */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Restaurant Partner Portal</Text>
          <TouchableOpacity
            style={styles.partnerCard}
            onPress={() => router.push('/owner/dashboard')}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Open restaurant owner dashboard"
          >
            <Ionicons name="business-outline" size={24} color={colors.partnerAccent} />
            <View style={styles.partnerCardText}>
              <Text style={styles.partnerCardTitle}>
                {role === 'owner' ? 'Open Owner Dashboard' : 'Preview Partner Dashboard (Demo)'}
              </Text>
              <Text style={styles.partnerCardSub}>
                Table availability, live kitchen queue, incoming route orders, and instant menu stock controls.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.partnerAccent} />
          </TouchableOpacity>
        </View>

        {/* App Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Application</Text>
          <View style={styles.infoRow}>
            <Ionicons name="phone-portrait-outline" size={20} color={colors.mutedForeground} />
            <View style={styles.infoCol}>
              <Text style={styles.infoLabel}>Framework</Text>
              <Text style={styles.infoValue}>Expo SDK 58 (Expo Router)</Text>
            </View>
          </View>
          <View style={styles.infoRow}>
            <Ionicons name="code-slash-outline" size={20} color={colors.mutedForeground} />
            <View style={styles.infoCol}>
              <Text style={styles.infoLabel}>Runtime</Text>
              <Text style={styles.infoValue}>React Native 0.88.0</Text>
            </View>
          </View>
        </View>

        {/* Sign Out Action */}
        <TouchableOpacity
          style={styles.signOutButton}
          onPress={handleSignOut}
          activeOpacity={0.8}
        >
          <Ionicons name="log-out-outline" size={20} color={colors.error} />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal
        visible={editOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEditOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Profile</Text>
              <Pressable onPress={() => setEditOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={colors.mutedForeground} />
              </Pressable>
            </View>

            {!!editError && (
              <View style={styles.modalErrorBox} accessibilityRole="alert">
                <Text style={styles.modalErrorText}>{editError}</Text>
              </View>
            )}

            <Text style={styles.inputLabel}>Full Name</Text>
            <TextInput
              style={styles.modalInput}
              value={editName}
              onChangeText={setEditName}
              placeholder="Enter your full name"
              placeholderTextColor={colors.mutedForeground}
              autoCapitalize="words"
            />

            <Text style={styles.inputLabel}>Phone Number</Text>
            <TextInput
              style={styles.modalInput}
              value={editPhone}
              onChangeText={setEditPhone}
              placeholder="+91 98765 43210"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="phone-pad"
            />

            <View style={styles.modalActions}>
              <Pressable
                style={styles.modalCancelBtn}
                onPress={() => setEditOpen(false)}
                disabled={saving}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalSaveBtn, saving && { opacity: 0.7 }]}
                onPress={handleSaveProfile}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={colors.onBrand} />
                ) : (
                  <Text style={styles.modalSaveText}>Save Changes</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    padding: spacing.lg,
  },
  savedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(110, 231, 183, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(110, 231, 183, 0.3)',
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  savedBannerText: {
    color: colors.success,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.semiBold,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontSize: typography.fontSize.lg,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  userEmail: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.regular,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  userPhone: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.regular,
    color: colors.secondaryForeground,
    marginTop: 2,
  },
  roleBadgeContainer: {
    marginTop: 6,
    flexDirection: 'row',
  },
  roleBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  roleBadgeTraveller: {
    backgroundColor: 'rgba(255, 107, 53, 0.15)',
  },
  roleBadgeOwner: {
    backgroundColor: 'rgba(123, 208, 255, 0.15)',
  },
  roleBadgeText: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.semiBold,
  },
  roleBadgeTextTraveller: {
    color: colors.brandPrimary,
  },
  roleBadgeTextOwner: {
    color: colors.partnerAccent,
  },
  editProfileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMid,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  editProfileBtnText: {
    color: colors.brandPrimary,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
  },
  section: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.semiBold,
    color: colors.mutedForeground,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: spacing.md,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  infoCol: {
    flex: 1,
  },
  infoLabel: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.medium,
    color: colors.mutedForeground,
  },
  infoValue: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.regular,
    color: colors.foreground,
    marginTop: 1,
  },
  demoNote: {
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.warningBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warningBorder,
  },
  demoNoteText: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.regular,
    color: colors.warningText,
    lineHeight: 18,
  },
  partnerCard: {
    flexDirection: 'row',
    gap: spacing.md,
    backgroundColor: colors.surfaceMid,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(123, 208, 255, 0.2)',
  },
  partnerCardText: {
    flex: 1,
  },
  partnerCardTitle: {
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
    color: colors.partnerAccent,
    marginBottom: 4,
  },
  partnerCardSub: {
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.regular,
    color: colors.secondaryForeground,
    lineHeight: 18,
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.3)',
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
  signOutText: {
    fontSize: typography.fontSize.base,
    fontFamily: typography.fontFamily.semiBold,
    color: colors.error,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  modalTitle: {
    fontSize: typography.fontSize.md,
    fontFamily: typography.fontFamily.bold,
    color: colors.foreground,
  },
  modalErrorBox: {
    backgroundColor: 'rgba(248,113,113,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.35)',
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  modalErrorText: {
    color: colors.error,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.medium,
  },
  inputLabel: {
    color: colors.secondaryForeground,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.semiBold,
    marginBottom: 6,
    marginTop: spacing.sm,
  },
  modalInput: {
    backgroundColor: colors.surfaceMid,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    color: colors.foreground,
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.regular,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  modalCancelBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMid,
  },
  modalCancelText: {
    color: colors.secondaryForeground,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.semiBold,
  },
  modalSaveBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary,
    minWidth: 110,
    alignItems: 'center',
  },
  modalSaveText: {
    color: colors.onBrand,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.bold,
  },
});
