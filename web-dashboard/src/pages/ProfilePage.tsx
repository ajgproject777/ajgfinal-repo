import React, { useState } from 'react';
import {
  Store,
  MapPin,
  Clock,
  Phone,
  Mail,
  ShieldCheck,
  CheckCircle2,
  Edit3,
  Power,
  Utensils,
  AlertCircle,
  FileText,
} from 'lucide-react';
import { useDashboard } from '../store/DashboardContext';
import { Modal } from '../components/Modal';
import type { RestaurantProfile, VerificationStatus } from '../types';

const DOCUMENT_LABELS: Record<string, string> = {
  fssai_license: 'FSSAI License',
  gstin_certificate: 'GSTIN Certificate',
  business_registration: 'Business Registration',
};

const getVerificationBadgeStyle = (status: VerificationStatus) => {
  switch (status) {
    case 'verified':
      return {
        label: 'Verified DineGo Partner',
        bg: 'rgba(16,185,129,0.12)',
        color: '#10B981',
        border: '1px solid rgba(16,185,129,0.3)',
        Icon: ShieldCheck,
      };
    case 'rejected':
      return {
        label: 'Verification Rejected',
        bg: 'rgba(239,68,68,0.12)',
        color: '#EF4444',
        border: '1px solid rgba(239,68,68,0.3)',
        Icon: AlertCircle,
      };
    default:
      return {
        label: 'Pending Verification',
        bg: 'rgba(245,158,11,0.12)',
        color: '#F59E0B',
        border: '1px solid rgba(245,158,11,0.3)',
        Icon: Clock,
      };
  }
};

export const ProfilePage: React.FC = () => {
  const { state, updateProfile, setRestaurantOpen } = useDashboard();
  const { profile, verifications } = state;

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [formState, setFormState] = useState<RestaurantProfile | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [togglingOpen, setTogglingOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  const showToast = (text: string, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => setToast(null), 3500);
  };

  if (!profile) {
    return (
      <div
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: 12,
          padding: '2.5rem',
          textAlign: 'center',
          color: 'var(--text-muted)',
          fontSize: '0.9rem',
        }}
      >
        No restaurant profile loaded yet.
      </div>
    );
  }

  const badge = getVerificationBadgeStyle(profile.verificationStatus);
  const BadgeIcon = badge.Icon;
  const latestKyc = verifications[0] ?? profile.latestVerification;

  const handleOpenEdit = () => {
    setFormState({ ...profile });
    setFormError('');
    setIsEditModalOpen(true);
  };

  const handleToggleOpen = async () => {
    setTogglingOpen(true);
    try {
      await setRestaurantOpen(!profile.isOpen);
      showToast(!profile.isOpen ? 'Restaurant marked Open.' : 'Restaurant marked Offline.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update restaurant status.', true);
    } finally {
      setTogglingOpen(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState) return;

    if (!formState.name.trim()) {
      setFormError('Restaurant name cannot be empty.');
      return;
    }
    if (!formState.phone.trim()) {
      setFormError('Contact telephone is required.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      await updateProfile({
        name: formState.name.trim(),
        tagline: formState.tagline.trim(),
        description: formState.description.trim(),
        address: formState.address.trim(),
        city: formState.city.trim(),
        phone: formState.phone.trim(),
        email: formState.email.trim(),
        cuisine: formState.cuisine.trim(),
        openingHours: formState.openingHours.trim(),
        priceRange: formState.priceRange,
      });
      setIsEditModalOpen(false);
      showToast('Restaurant profile successfully updated.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to update restaurant profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Toast */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: 80,
            right: 24,
            zIndex: 999,
            padding: '0.75rem 1.25rem',
            borderRadius: 10,
            backgroundColor: toast.isError ? '#EF4444' : '#10B981',
            color: '#fff',
            fontSize: '0.85rem',
            fontWeight: 600,
            boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
          }}
        >
          {toast.text}
        </div>
      )}

      {/* Top Banner Card */}
      <div
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: 16,
          padding: '1.75rem',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Subtle orange accent glow */}
        <div
          style={{
            position: 'absolute',
            top: -40,
            right: -40,
            width: 180,
            height: 180,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(238,108,77,0.15) 0%, transparent 70%)',
            pointerEvents: 'none',
          }}
        />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'center' }}>
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: 14,
                backgroundColor: 'rgba(238,108,77,0.12)',
                border: '1px solid rgba(238,108,77,0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--brand-orange)',
                flexShrink: 0,
              }}
            >
              <Store size={32} />
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <h2 style={{ fontSize: '1.5rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                  {profile.name}
                </h2>
                {/* Verification badge */}
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.2rem 0.65rem',
                    borderRadius: 999,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    backgroundColor: badge.bg,
                    color: badge.color,
                    border: badge.border,
                  }}
                >
                  <BadgeIcon size={14} />
                  <span>{badge.label}</span>
                </div>
              </div>

              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                Managed by <strong style={{ color: 'var(--text-primary)' }}>{profile.ownerName}</strong> · Partner ID: {profile.id}
              </p>
            </div>
          </div>

          {/* Action buttons */}
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            <button
              disabled={togglingOpen}
              onClick={handleToggleOpen}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.55rem 0.9rem',
                borderRadius: 8,
                fontSize: '0.82rem',
                fontWeight: 700,
                backgroundColor: profile.isOpen ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)',
                color: profile.isOpen ? '#EF4444' : '#10B981',
                border: `1px solid ${profile.isOpen ? 'rgba(239,68,68,0.25)' : 'rgba(16,185,129,0.25)'}`,
                cursor: togglingOpen ? 'not-allowed' : 'pointer',
                opacity: togglingOpen ? 0.65 : 1,
              }}
            >
              <Power size={14} /> {togglingOpen ? 'Updating...' : profile.isOpen ? 'Take Offline' : 'Mark Open'}
            </button>

            <button
              id="btn-edit-profile"
              onClick={handleOpenEdit}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.55rem 1rem',
                borderRadius: 8,
                backgroundColor: 'var(--brand-orange)',
                color: '#fff',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(238,108,77,0.3)',
              }}
            >
              <Edit3 size={15} /> Edit Profile
            </button>
          </div>
        </div>
      </div>

      {/* Two Column Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.25rem' }}>
        {/* Location & Contact Information */}
        <div
          style={{
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            borderRadius: 12,
            padding: '1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', fontWeight: 700 }}>
            <MapPin size={17} color="var(--brand-orange)" />
            <span>Location & Contact</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ backgroundColor: 'var(--bg-card)', padding: '0.85rem 1rem', borderRadius: 8 }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Listing Summary
              </div>
              <div style={{ fontSize: '0.9rem', fontWeight: 700, marginTop: '0.2rem', color: 'var(--brand-gold)' }}>
                {profile.tagline || 'DineGo Partner Restaurant & Cafe'}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                Price Tier: {profile.priceRange} · Rating: ★ {profile.rating.toFixed(1)} ({profile.reviewsCount} reviews)
              </div>
            </div>

            <div style={{ backgroundColor: 'var(--bg-card)', padding: '0.85rem 1rem', borderRadius: 8 }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Postal Address
              </div>
              <div style={{ fontSize: '0.85rem', fontWeight: 600, marginTop: '0.2rem', color: 'var(--text-primary)' }}>
                {profile.address}{profile.city ? `, ${profile.city}` : ''}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div style={{ backgroundColor: 'var(--bg-card)', padding: '0.75rem 0.85rem', borderRadius: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                  <Phone size={12} /> Telephone
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 600, marginTop: '0.25rem' }}>
                  {profile.phone || 'Not provided'}
                </div>
              </div>

              <div style={{ backgroundColor: 'var(--bg-card)', padding: '0.75rem 0.85rem', borderRadius: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                  <Mail size={12} /> Email
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 600, marginTop: '0.25rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {profile.email || 'Not provided'}
                </div>
              </div>
            </div>

            <div style={{ backgroundColor: 'var(--bg-card)', padding: '0.75rem 0.85rem', borderRadius: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                <Clock size={12} /> Operating Hours
              </div>
              <div style={{ fontSize: '0.85rem', fontWeight: 600, marginTop: '0.25rem' }}>
                {profile.openingHours || 'Hours not specified'}
              </div>
            </div>
          </div>
        </div>

        {/* Cuisines & Travel Facilities */}
        <div
          style={{
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            borderRadius: 12,
            padding: '1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', fontWeight: 700 }}>
            <Utensils size={17} color="#10B981" />
            <span>Cuisine & Travel Amenities</span>
          </div>

          {/* Description */}
          <div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.4rem' }}>
              Restaurant Bio
            </div>
            <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.6, backgroundColor: 'var(--bg-card)', padding: '0.85rem 1rem', borderRadius: 8 }}>
              {profile.description || 'No description added yet.'}
            </p>
          </div>

          {/* Cuisines */}
          <div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.45rem' }}>
              Cuisine Specialties
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {profile.cuisineTypes.map((c) => (
                <span
                  key={c}
                  style={{
                    padding: '0.3rem 0.75rem',
                    borderRadius: 999,
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    backgroundColor: 'rgba(238,108,77,0.12)',
                    color: 'var(--brand-orange)',
                    border: '1px solid rgba(238,108,77,0.25)',
                  }}
                >
                  {c}
                </span>
              ))}
            </div>
          </div>

          {/* Facilities */}
          <div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.45rem' }}>
              Traveller Amenities
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {profile.facilities.length === 0 ? (
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No amenities listed yet.</span>
              ) : (
                profile.facilities.map((fac) => (
                  <span
                    key={fac}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.3rem 0.75rem',
                      borderRadius: 8,
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      backgroundColor: 'var(--bg-card)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    <CheckCircle2 size={12} color="#10B981" />
                    {fac}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* KYC / FSSAI Verification Card */}
      <div
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: 12,
          padding: '1.5rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', fontWeight: 700 }}>
            <FileText size={17} color="var(--brand-gold)" />
            <span>KYC / FSSAI Verification</span>
          </div>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.2rem 0.65rem',
              borderRadius: 999,
              fontSize: '0.75rem',
              fontWeight: 700,
              backgroundColor: badge.bg,
              color: badge.color,
              border: badge.border,
            }}
          >
            <BadgeIcon size={13} />
            <span>{badge.label}</span>
          </span>
        </div>

        {latestKyc ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
            <div style={{ backgroundColor: 'var(--bg-card)', padding: '0.8rem 1rem', borderRadius: 8 }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                Document Type
              </div>
              <div style={{ fontSize: '0.85rem', fontWeight: 600, marginTop: '0.2rem' }}>
                {DOCUMENT_LABELS[latestKyc.documentType] ?? latestKyc.documentType}
              </div>
            </div>
            <div style={{ backgroundColor: 'var(--bg-card)', padding: '0.8rem 1rem', borderRadius: 8 }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                License / Registration No.
              </div>
              <div style={{ fontSize: '0.85rem', fontWeight: 600, marginTop: '0.2rem' }}>
                {latestKyc.licenseNumber || 'Not provided'}
              </div>
            </div>
            <div style={{ backgroundColor: 'var(--bg-card)', padding: '0.8rem 1rem', borderRadius: 8 }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                Submission Status
              </div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, marginTop: '0.2rem', textTransform: 'capitalize', color: badge.color }}>
                {latestKyc.status}
              </div>
            </div>
            {latestKyc.rejectionReason && (
              <div style={{ gridColumn: '1 / -1', backgroundColor: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', padding: '0.8rem 1rem', borderRadius: 8 }}>
                <div style={{ fontSize: '0.7rem', color: '#EF4444', fontWeight: 700, textTransform: 'uppercase' }}>
                  Rejection Reason
                </div>
                <div style={{ fontSize: '0.83rem', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                  {latestKyc.rejectionReason}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', backgroundColor: 'var(--bg-card)', padding: '0.85rem 1rem', borderRadius: 8 }}>
            {profile.verificationStatus === 'verified'
              ? 'This partner listing is verified and active for customer discovery and reservations.'
              : 'No KYC verification submission recorded yet.'}
          </div>
        )}
      </div>

      {/* Edit Profile Modal */}
      {isEditModalOpen && formState && (
        <Modal title="Edit Restaurant Profile" onClose={() => setIsEditModalOpen(false)} width={580}>
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {formError && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.6rem 0.85rem',
                  borderRadius: 8,
                  backgroundColor: 'rgba(239,68,68,0.1)',
                  border: '1px solid rgba(239,68,68,0.25)',
                  color: '#EF4444',
                  fontSize: '0.82rem',
                }}
              >
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{formError}</span>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  Restaurant / Cafe Name *
                </label>
                <input
                  type="text"
                  value={formState.name}
                  onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.85rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                    outline: 'none',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  Tagline
                </label>
                <input
                  type="text"
                  value={formState.tagline}
                  onChange={(e) => setFormState({ ...formState, tagline: e.target.value })}
                  placeholder="e.g. Authentic coastal dining & artisan coffee"
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.85rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Bio / Description
              </label>
              <textarea
                rows={3}
                value={formState.description}
                onChange={(e) => setFormState({ ...formState, description: e.target.value })}
                style={{
                  width: '100%',
                  padding: '0.6rem 0.85rem',
                  borderRadius: 8,
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem',
                  fontFamily: 'var(--font-family)',
                  outline: 'none',
                  resize: 'vertical',
                }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  Cuisine Specialties
                </label>
                <input
                  type="text"
                  value={formState.cuisine}
                  onChange={(e) => setFormState({ ...formState, cuisine: e.target.value })}
                  placeholder="e.g. Kerala, Seafood, Cafe"
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.85rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                    outline: 'none',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  Price Range
                </label>
                <select
                  value={formState.priceRange}
                  onChange={(e) => setFormState({ ...formState, priceRange: e.target.value as '₹' | '₹₹' | '₹₹₹' })}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.85rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                    outline: 'none',
                  }}
                >
                  <option value="₹">₹ (Budget)</option>
                  <option value="₹₹">₹₹ (Mid-range)</option>
                  <option value="₹₹₹">₹₹₹ (Premium)</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  Address
                </label>
                <input
                  type="text"
                  value={formState.address}
                  onChange={(e) => setFormState({ ...formState, address: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.85rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                    outline: 'none',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  City
                </label>
                <input
                  type="text"
                  value={formState.city}
                  onChange={(e) => setFormState({ ...formState, city: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.85rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  Contact Telephone *
                </label>
                <input
                  type="text"
                  value={formState.phone}
                  onChange={(e) => setFormState({ ...formState, phone: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.85rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                    outline: 'none',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  Contact Email
                </label>
                <input
                  type="email"
                  value={formState.email}
                  onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.85rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Operating Hours
              </label>
              <input
                type="text"
                value={formState.openingHours}
                onChange={(e) => setFormState({ ...formState, openingHours: e.target.value })}
                placeholder="e.g. 11:00 AM - 11:00 PM"
                style={{
                  width: '100%',
                  padding: '0.6rem 0.85rem',
                  borderRadius: 8,
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem',
                  outline: 'none',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                style={{
                  padding: '0.6rem 1rem',
                  borderRadius: 8,
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-color)',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                id="profile-form-submit"
                disabled={saving}
                style={{
                  padding: '0.6rem 1.25rem',
                  borderRadius: 8,
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  color: '#fff',
                  backgroundColor: 'var(--brand-orange)',
                  cursor: saving ? 'not-allowed' : 'pointer',
                  opacity: saving ? 0.65 : 1,
                  boxShadow: '0 4px 12px rgba(238,108,77,0.3)',
                }}
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
