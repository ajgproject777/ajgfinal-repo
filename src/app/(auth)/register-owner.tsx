import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { DemoBanner } from '../../components/DemoBanner';
import { DineGoLogo } from '../../components/DineGoLogo';
import { PasswordField } from '../../components/PasswordField';
import { PrimaryButton } from '../../components/PrimaryButton';
import { TextField } from '../../components/TextField';
import { DEMO_MODE, MIN_PASSWORD_LENGTH, PHONE_PATTERN } from '../../config';
import type { VerificationDocumentType } from '../../services/authService';
import { useAuth } from '../../store/auth';
import { colors, radius, spacing, typography } from '../../theme/tokens';
import { validateEmail, validateNewPassword } from '../../validation';

type Form = {
  name: string;
  email: string;
  phone: string;
  password: string;
  confirm: string;
  restaurantName: string;
  cuisine: string;
  address: string;
  city: string;
  contactEmail: string;
  documentType: VerificationDocumentType;
  licenseNumber: string;
  documentUrl: string;
  submittedNotes: string;
};

type Errors = Partial<Record<keyof Form, string>>;

const INITIAL_FORM: Form = {
  name: '',
  email: '',
  phone: '',
  password: '',
  confirm: '',
  restaurantName: '',
  cuisine: '',
  address: '',
  city: '',
  contactEmail: '',
  documentType: 'fssai_license',
  licenseNumber: '',
  documentUrl: '',
  submittedNotes: '',
};

const DOC_OPTIONS: { value: VerificationDocumentType; label: string }[] = [
  { value: 'fssai_license', label: 'FSSAI License' },
  { value: 'gstin_certificate', label: 'GSTIN Cert' },
  { value: 'business_registration', label: 'Business Reg' },
];

export default function RegisterOwnerRoute() {
  const { registerOwner } = useAuth();
  const [form, setForm] = useState<Form>(INITIAL_FORM);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);

  const setField = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: '' }));
  };

  const validate = (): Errors => {
    const next: Errors = {};
    if (form.name.trim().length < 2) next.name = 'Full name must be at least 2 characters';
    const emailErr = validateEmail(form.email);
    if (emailErr) next.email = emailErr;
    if (form.phone.trim() && !PHONE_PATTERN.test(form.phone.trim())) {
      next.phone = 'Enter a valid phone number';
    }
    const passErr = validateNewPassword(form.password);
    if (passErr) next.password = passErr;
    if (!form.confirm) next.confirm = 'Confirm your password';
    else if (form.confirm !== form.password) next.confirm = 'Passwords do not match';

    if (form.restaurantName.trim().length < 2) {
      next.restaurantName = 'Restaurant or cafe name is required';
    }
    if (form.cuisine.trim().length < 2) {
      next.cuisine = 'Primary cuisine is required';
    }
    if (form.address.trim().length < 5) {
      next.address = 'Street address must be at least 5 characters';
    }
    if (form.city.trim().length < 2) {
      next.city = 'City is required';
    }
    if (form.contactEmail.trim()) {
      const contactErr = validateEmail(form.contactEmail, 'Contact email');
      if (contactErr) next.contactEmail = contactErr;
    }

    if (form.licenseNumber.trim().length < 3) {
      next.licenseNumber = 'License / registration number is required';
    }
    if (form.documentUrl.trim().length < 5) {
      next.documentUrl = 'Document URL or reference link is required';
    }

    return next;
  };

  const handleSubmit = async () => {
    if (loading) return;
    const next = validate();
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length > 0) {
      setFormError('Please review the highlighted fields before submitting.');
      return;
    }

    setLoading(true);
    try {
      await registerOwner({
        name: form.name,
        email: form.email,
        phone: form.phone.trim() || undefined,
        password: form.password,
        restaurant_name: form.restaurantName,
        cuisine: form.cuisine,
        address: form.address,
        city: form.city,
        contact_email: form.contactEmail.trim() || undefined,
        document_type: form.documentType,
        license_number: form.licenseNumber,
        document_url: form.documentUrl,
        submitted_notes: form.submittedNotes.trim() || undefined,
      });
      router.replace('/owner/dashboard');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not complete partner registration.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {DEMO_MODE && <DemoBanner />}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            onPress={() => router.back()}
            hitSlop={10}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={22} color={colors.foreground} />
          </Pressable>

          <DineGoLogo size="md" />
          <Text style={styles.title}>Partner Registration</Text>
          <Text style={styles.subtitle}>
            List your restaurant or cafe on DineGo and submit KYC / FSSAI verification directly from mobile.
          </Text>

          {!!formError && (
            <View style={styles.formError} accessibilityRole="alert">
              <Ionicons name="alert-circle" size={16} color={colors.error} />
              <Text style={styles.formErrorText}>{formError}</Text>
            </View>
          )}

          {/* Section 1: Owner Account */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionHeader}>1. OWNER ACCOUNT</Text>
            <TextField
              label="Owner Full Name *"
              value={form.name}
              onChangeText={(v) => setField('name', v)}
              placeholder="e.g. Rajesh Nair"
              autoCapitalize="words"
              error={errors.name}
            />
            <TextField
              label="Account Email *"
              value={form.email}
              onChangeText={(v) => setField('email', v)}
              placeholder="owner@cafe.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              error={errors.email}
            />
            <TextField
              label="Phone Number (optional)"
              value={form.phone}
              onChangeText={(v) => setField('phone', v)}
              placeholder="+91 98470 11223"
              keyboardType="phone-pad"
              error={errors.phone}
            />
            <PasswordField
              label="Password *"
              value={form.password}
              onChangeText={(v) => setField('password', v)}
              placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
              error={errors.password}
            />
            <PasswordField
              label="Confirm Password *"
              value={form.confirm}
              onChangeText={(v) => setField('confirm', v)}
              placeholder="Re-enter password"
              error={errors.confirm}
            />
          </View>

          {/* Section 2: Restaurant / Cafe Details */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionHeader}>2. RESTAURANT / CAFE DETAILS</Text>
            <TextField
              label="Restaurant or Cafe Name *"
              value={form.restaurantName}
              onChangeText={(v) => setField('restaurantName', v)}
              placeholder="e.g. Aroma Coffee House"
              error={errors.restaurantName}
            />
            <TextField
              label="Primary Cuisine *"
              value={form.cuisine}
              onChangeText={(v) => setField('cuisine', v)}
              placeholder="e.g. Artisan Coffee & Bakery"
              error={errors.cuisine}
            />
            <TextField
              label="Street Address *"
              value={form.address}
              onChangeText={(v) => setField('address', v)}
              placeholder="Shop 4, Marine Drive Link Road"
              error={errors.address}
            />
            <TextField
              label="City *"
              value={form.city}
              onChangeText={(v) => setField('city', v)}
              placeholder="e.g. Kochi"
              error={errors.city}
            />
            <TextField
              label="Business Contact Email (optional)"
              value={form.contactEmail}
              onChangeText={(v) => setField('contactEmail', v)}
              placeholder="hello@cafe.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              error={errors.contactEmail}
            />
          </View>

          {/* Section 3: KYC / FSSAI Verification */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionHeader}>3. KYC / FSSAI VERIFICATION</Text>
            <Text style={styles.fieldLabel}>Document Type *</Text>
            <View style={styles.docTypeRow}>
              {DOC_OPTIONS.map((opt) => {
                const active = form.documentType === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setField('documentType', opt.value)}
                    style={[styles.docChip, active && styles.docChipActive]}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.docChipText, active && styles.docChipTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextField
              label="License / Registration Number *"
              value={form.licenseNumber}
              onChangeText={(v) => setField('licenseNumber', v)}
              placeholder="e.g. 11326001000456"
              autoCapitalize="characters"
              error={errors.licenseNumber}
            />
            <TextField
              label="Verification Document URL *"
              value={form.documentUrl}
              onChangeText={(v) => setField('documentUrl', v)}
              placeholder="https://drive.google.com/file/..."
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              error={errors.documentUrl}
            />
            <TextField
              label="Verification Notes (optional)"
              value={form.submittedNotes}
              onChangeText={(v) => setField('submittedNotes', v)}
              placeholder="Any details for the DineGo verification team"
            />
          </View>

          <View style={{ marginTop: 8 }}>
            <PrimaryButton
              title="Submit Partner Application"
              loadingTitle="Submitting KYC…"
              loading={loading}
              onPress={handleSubmit}
            />
          </View>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Already registered as a partner? </Text>
            <Pressable onPress={() => router.replace('/login')} hitSlop={8}>
              <Text style={styles.footerLink}>Sign In</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scroll: { padding: spacing.lg, paddingBottom: 48, gap: spacing.md },
  backBtn: { width: 36, height: 36, justifyContent: 'center', marginLeft: -6 },
  title: {
    color: colors.foreground,
    fontSize: typography.fontSize.xxl,
    fontFamily: typography.fontFamily.bold,
    marginTop: spacing.sm,
  },
  subtitle: {
    color: colors.mutedForeground,
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.regular,
    lineHeight: 20,
    marginBottom: spacing.xs,
  },
  formError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(248,113,113,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.35)',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  formErrorText: {
    flex: 1,
    color: colors.error,
    fontSize: typography.fontSize.xs,
    fontFamily: typography.fontFamily.medium,
  },
  sectionCard: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
  },
  sectionHeader: {
    color: colors.partnerAccent,
    fontSize: 11,
    fontFamily: typography.fontFamily.bold,
    letterSpacing: 0.7,
    marginBottom: spacing.md,
  },
  fieldLabel: {
    color: colors.secondaryForeground,
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 8,
  },
  docTypeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  docChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMid,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  docChipActive: {
    backgroundColor: 'rgba(255, 107, 53, 0.16)',
    borderColor: colors.brandPrimary,
  },
  docChipText: {
    color: colors.secondaryForeground,
    fontSize: 12,
    fontFamily: typography.fontFamily.semiBold,
  },
  docChipTextActive: {
    color: colors.brandPrimary,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  footerText: {
    color: colors.mutedForeground,
    fontSize: typography.fontSize.sm,
  },
  footerLink: {
    color: colors.brandPrimary,
    fontSize: typography.fontSize.sm,
    fontFamily: typography.fontFamily.bold,
  },
});
