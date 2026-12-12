import React, { useState } from 'react';
import {
  UtensilsCrossed,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowLeft,
  ShieldCheck,
  Store,
  User,
} from 'lucide-react';
import { registerOwner } from '../services/authService';
import type { OwnerUser } from '../types';

interface RegisterOwnerPageProps {
  onRegistered: (user: OwnerUser) => void;
  onBackToLogin: () => void;
}

type DocType = 'fssai_license' | 'gstin_certificate' | 'business_registration';

export const RegisterOwnerPage: React.FC<RegisterOwnerPageProps> = ({
  onRegistered,
  onBackToLogin,
}) => {
  // 1. Owner Account
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // 2. Restaurant / Cafe Details
  const [restaurantName, setRestaurantName] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [contactEmail, setContactEmail] = useState('');

  // 3. KYC / FSSAI Verification
  const [documentType, setDocumentType] = useState<DocType>('fssai_license');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [submittedNotes, setSubmittedNotes] = useState('');

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const validate = (): string | null => {
    if (name.trim().length < 2) return 'Owner full name must be at least 2 characters.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return 'Please enter a valid owner email address.';
    }
    if (password.length < 8) return 'Password must be at least 8 characters.';
    if (password !== confirmPassword) return 'Passwords do not match.';

    if (restaurantName.trim().length < 2) return 'Restaurant or cafe name is required.';
    if (cuisine.trim().length < 2) return 'Cuisine type is required.';
    if (address.trim().length < 5) return 'Street address must be at least 5 characters.';
    if (city.trim().length < 2) return 'City is required.';
    if (contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
      return 'Please enter a valid contact email.';
    }

    if (licenseNumber.trim().length < 3) {
      return 'License / registration number is required (minimum 3 characters).';
    }
    if (documentUrl.trim().length < 5) {
      return 'Verification document URL or reference is required.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError('');
    setLoading(true);
    try {
      const user = await registerOwner({
        name,
        email,
        phone,
        password,
        restaurant_name: restaurantName,
        cuisine,
        address,
        city,
        contact_email: contactEmail || undefined,
        document_type: documentType,
        license_number: licenseNumber,
        document_url: documentUrl,
        submitted_notes: submittedNotes || undefined,
      });
      onRegistered(user);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not complete partner registration.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      backgroundColor: 'var(--bg-primary)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '2rem 1.25rem',
      fontFamily: 'var(--font-family)',
    }}>
      <div style={{ width: '100%', maxWidth: 680 }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              backgroundColor: 'var(--brand-orange)',
              width: 44, height: 44, borderRadius: 12,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 6px 18px rgba(238,108,77,0.3)',
            }}>
              <UtensilsCrossed size={22} color="#FFFFFF" />
            </div>
            <div>
              <h1 style={{ fontSize: '1.35rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                Partner Onboarding & KYC
              </h1>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Register your restaurant or cafe with DineGo
              </p>
            </div>
          </div>

          <button
            type="button"
            id="btn-back-to-login"
            onClick={onBackToLogin}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.5rem 0.9rem',
              borderRadius: 8,
              backgroundColor: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-secondary)',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <ArrowLeft size={14} /> Back to Sign In
          </button>
        </div>

        {/* Registration Card */}
        <form
          onSubmit={handleSubmit}
          noValidate
          style={{
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            borderRadius: 16,
            padding: '1.75rem',
            boxShadow: '0 12px 40px rgba(0,0,0,0.4)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.5rem',
          }}
        >
          {error && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: '0.5rem',
              padding: '0.7rem 0.95rem', borderRadius: 8,
              backgroundColor: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)',
              color: '#EF4444', fontSize: '0.83rem',
            }}>
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {/* Section 1: Owner Account */}
          <div>
            <div style={sectionTitleStyle}>
              <User size={15} color="var(--brand-orange)" />
              <span>1. Owner Account</span>
            </div>
            <div style={twoColGrid}>
              <div>
                <label style={labelStyle}>Full Name *</label>
                <input
                  id="reg-owner-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Meera Nair"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Email Address *</label>
                <input
                  id="reg-owner-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="meera@cafe.in"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Phone Number</label>
                <input
                  id="reg-owner-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Password (min 8 chars) *</label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="reg-owner-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    style={{ ...inputStyle, paddingRight: '2.4rem' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    style={{
                      position: 'absolute', right: '0.7rem', top: '50%',
                      transform: 'translateY(-50%)', color: 'var(--text-muted)', display: 'flex',
                    }}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
              <div>
                <label style={labelStyle}>Confirm Password *</label>
                <input
                  id="reg-owner-confirm"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  style={inputStyle}
                />
              </div>
            </div>
          </div>

          <div style={{ height: 1, backgroundColor: 'var(--border-color)' }} />

          {/* Section 2: Restaurant / Cafe Details */}
          <div>
            <div style={sectionTitleStyle}>
              <Store size={15} color="#7BD0FF" />
              <span>2. Restaurant / Cafe Details</span>
            </div>
            <div style={twoColGrid}>
              <div>
                <label style={labelStyle}>Restaurant / Cafe Name *</label>
                <input
                  id="reg-rest-name"
                  type="text"
                  value={restaurantName}
                  onChange={(e) => setRestaurantName(e.target.value)}
                  placeholder="e.g. Malabar Brew Cafe"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Cuisine Type *</label>
                <input
                  id="reg-rest-cuisine"
                  type="text"
                  value={cuisine}
                  onChange={(e) => setCuisine(e.target.value)}
                  placeholder="e.g. South Indian & Cafe"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Street Address *</label>
                <input
                  id="reg-rest-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. MG Road, Ernakulam"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>City *</label>
                <input
                  id="reg-rest-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Kochi"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Public Contact Email (optional)</label>
                <input
                  id="reg-rest-contact-email"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="Defaults to owner email"
                  style={inputStyle}
                />
              </div>
            </div>
          </div>

          <div style={{ height: 1, backgroundColor: 'var(--border-color)' }} />

          {/* Section 3: KYC / FSSAI Verification */}
          <div>
            <div style={sectionTitleStyle}>
              <ShieldCheck size={15} color="#10B981" />
              <span>3. KYC / FSSAI Verification</span>
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.9rem', lineHeight: 1.5 }}>
              Your establishment starts in <strong>Pending Verification</strong> until your submitted food safety or business registration document is approved.
            </p>
            <div style={twoColGrid}>
              <div>
                <label style={labelStyle}>Document Type *</label>
                <select
                  id="reg-kyc-doc-type"
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value as DocType)}
                  style={{ ...inputStyle, cursor: 'pointer' }}
                >
                  <option value="fssai_license">FSSAI License</option>
                  <option value="gstin_certificate">GSTIN Certificate</option>
                  <option value="business_registration">Business Registration</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>License / Registration Number *</label>
                <input
                  id="reg-kyc-license"
                  type="text"
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder="e.g. FSSAI-11324001000234"
                  style={inputStyle}
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={labelStyle}>Document URL / Cloud Reference *</label>
                <input
                  id="reg-kyc-url"
                  type="text"
                  value={documentUrl}
                  onChange={(e) => setDocumentUrl(e.target.value)}
                  placeholder="https://storage.example.com/kyc/fssai-certificate.pdf"
                  style={inputStyle}
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={labelStyle}>Verification Notes (optional)</label>
                <textarea
                  id="reg-kyc-notes"
                  rows={2}
                  value={submittedNotes}
                  onChange={(e) => setSubmittedNotes(e.target.value)}
                  placeholder="Validity date or additional details for reviewers..."
                  style={{ ...inputStyle, resize: 'vertical' }}
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            id="reg-owner-submit"
            disabled={loading}
            style={{
              width: '100%',
              padding: '0.85rem',
              borderRadius: 10,
              backgroundColor: loading ? 'rgba(238,108,77,0.5)' : 'var(--brand-orange)',
              color: '#FFFFFF',
              fontSize: '0.92rem',
              fontWeight: 700,
              cursor: loading ? 'not-allowed' : 'pointer',
              boxShadow: '0 4px 16px rgba(238,108,77,0.35)',
            }}
          >
            {loading ? 'Submitting Onboarding & KYC…' : 'Create Partner Account & Submit KYC'}
          </button>
        </form>
      </div>
    </div>
  );
};

const sectionTitleStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.5rem',
  fontSize: '0.92rem',
  fontWeight: 700,
  color: 'var(--text-primary)',
  marginBottom: '0.85rem',
};

const twoColGrid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
  gap: '0.85rem',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.78rem',
  fontWeight: 600,
  color: 'var(--text-secondary)',
  marginBottom: '0.35rem',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.62rem 0.85rem',
  borderRadius: 8,
  border: '1px solid var(--border-color)',
  backgroundColor: 'var(--bg-card)',
  color: 'var(--text-primary)',
  fontSize: '0.86rem',
  fontFamily: 'var(--font-family)',
  outline: 'none',
};
