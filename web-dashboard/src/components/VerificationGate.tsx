import React from 'react';
import {
  Clock,
  AlertCircle,
  Ban,
  RefreshCw,
  LogOut,
  UtensilsCrossed,
  ExternalLink,
  Store,
  FileText,
} from 'lucide-react';
import type {
  OwnerUser,
  RestaurantProfile,
  VerificationRecord,
  VerificationStatus,
} from '../types';
import { formatDateTime } from '../utils/formatters';

interface VerificationGateProps {
  user: OwnerUser;
  profile: RestaurantProfile | null;
  verifications: VerificationRecord[];
  restaurants: RestaurantProfile[];
  selectedRestaurantId: string | null;
  refreshing: boolean;
  error?: string | null;
  onSelectRestaurant: (id: string) => void;
  onRefresh: () => void;
  onSignOut: () => void;
}

const DOC_LABELS: Record<string, string> = {
  fssai_license: 'FSSAI License',
  gstin_certificate: 'GSTIN Certificate',
  business_registration: 'Business Registration',
};

function getGateCopy(status: VerificationStatus | undefined) {
  switch (status) {
    case 'rejected':
      return {
        badge: 'Rejected',
        heading: 'KYC Verification Rejected',
        description:
          'Your partner KYC / FSSAI submission could not be approved. Please review the feedback below and contact DineGo support to resubmit your documents.',
        color: '#EF4444',
        bg: 'rgba(239,68,68,0.12)',
        border: 'rgba(239,68,68,0.32)',
        Icon: AlertCircle,
      };
    case 'suspended':
      return {
        badge: 'Suspended',
        heading: 'Restaurant Listing Suspended',
        description:
          'Your restaurant or cafe listing has been suspended by DineGo Platform Administration. Reservations, food orders, and menu controls are disabled until reactivated. Contact DineGo support for assistance.',
        color: '#EF4444',
        bg: 'rgba(239,68,68,0.12)',
        border: 'rgba(239,68,68,0.32)',
        Icon: Ban,
      };
    default:
      return {
        badge: 'Pending Approval',
        heading: 'Application Under Admin Review',
        description:
          'Thank you for registering with DineGo. Your restaurant/cafe listing, reservations, food orders, and menu controls will unlock automatically as soon as DineGo Admin approves your submitted KYC/FSSAI documents.',
        color: '#F59E0B',
        bg: 'rgba(245,158,11,0.12)',
        border: 'rgba(245,158,11,0.32)',
        Icon: Clock,
      };
  }
}

export const VerificationGate: React.FC<VerificationGateProps> = ({
  user,
  profile,
  verifications,
  restaurants,
  selectedRestaurantId,
  refreshing,
  error,
  onSelectRestaurant,
  onRefresh,
  onSignOut,
}) => {
  const gate = getGateCopy(profile?.verificationStatus);
  const GateIcon = gate.Icon;
  const latestKyc = verifications[0] ?? profile?.latestVerification ?? null;

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: 'var(--bg-primary)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-family)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Minimal Header */}
      <header
        style={{
          borderBottom: '1px solid var(--border-color)',
          backgroundColor: 'var(--bg-secondary)',
          padding: '0.9rem 1.5rem',
        }}
      >
        <div
          style={{
            maxWidth: 960,
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 9,
                backgroundColor: 'var(--brand-orange)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <UtensilsCrossed size={18} color="#fff" />
            </div>
            <div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800 }}>
                Dine<span style={{ color: 'var(--brand-orange)' }}>Go</span> Partner Portal
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                Signed in as {user.name} ({user.email})
              </div>
            </div>
          </div>

          {restaurants.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <label
                htmlFor="gate-restaurant-select"
                style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}
              >
                Switch Restaurant:
              </label>
              <select
                id="gate-restaurant-select"
                value={selectedRestaurantId ?? ''}
                onChange={(e) => onSelectRestaurant(e.target.value)}
                style={{
                  padding: '0.4rem 0.7rem',
                  borderRadius: 8,
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                }}
              >
                {restaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.verificationStatus === 'verified' ? 'Verified' : r.verificationStatus})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </header>

      {/* Main Gate Card */}
      <main
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2rem 1.25rem',
        }}
      >
        <div style={{ width: '100%', maxWidth: 760, display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {error && (
            <div
              style={{
                padding: '0.75rem 1rem',
                borderRadius: 10,
                backgroundColor: 'rgba(239,68,68,0.1)',
                border: '1px solid rgba(239,68,68,0.3)',
                color: '#EF4444',
                fontSize: '0.84rem',
              }}
            >
              {error}
            </div>
          )}

          {/* Primary Status Card */}
          <div
            style={{
              backgroundColor: 'var(--bg-secondary)',
              border: `1px solid ${gate.border}`,
              borderRadius: 16,
              padding: '1.75rem',
              boxShadow: '0 14px 40px rgba(0,0,0,0.35)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 12,
                  backgroundColor: gate.bg,
                  border: `1px solid ${gate.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: gate.color,
                  flexShrink: 0,
                }}
              >
                <GateIcon size={26} />
              </div>

              <div style={{ flex: 1, minWidth: 240 }}>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '0.2rem 0.65rem',
                    borderRadius: 999,
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    backgroundColor: gate.bg,
                    color: gate.color,
                    border: `1px solid ${gate.border}`,
                    marginBottom: '0.5rem',
                  }}
                >
                  {gate.badge}
                </span>
                <h1 style={{ fontSize: '1.35rem', fontWeight: 800, margin: '0 0 0.4rem' }}>
                  {gate.heading}
                </h1>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
                  {gate.description}
                </p>
              </div>
            </div>

            {/* Rejection reason / Admin notes */}
            {profile?.verificationStatus === 'rejected' &&
              (latestKyc?.rejectionReason || latestKyc?.adminNotes) && (
                <div
                  style={{
                    marginTop: '1.25rem',
                    padding: '0.9rem 1rem',
                    borderRadius: 10,
                    backgroundColor: 'rgba(239,68,68,0.08)',
                    border: '1px solid rgba(239,68,68,0.28)',
                    fontSize: '0.84rem',
                    lineHeight: 1.5,
                  }}
                >
                  {latestKyc.rejectionReason && (
                    <div>
                      <strong style={{ color: '#EF4444' }}>Rejection Reason: </strong>
                      <span>{latestKyc.rejectionReason}</span>
                    </div>
                  )}
                  {latestKyc.adminNotes && (
                    <div style={{ marginTop: '0.35rem', color: 'var(--text-secondary)' }}>
                      <strong style={{ color: 'var(--text-primary)' }}>Admin Notes: </strong>
                      <span>{latestKyc.adminNotes}</span>
                    </div>
                  )}
                </div>
              )}

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                id="gate-refresh-btn"
                disabled={refreshing}
                onClick={onRefresh}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.65rem 1.15rem',
                  borderRadius: 10,
                  backgroundColor: 'var(--brand-orange)',
                  color: '#fff',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  cursor: refreshing ? 'wait' : 'pointer',
                  opacity: refreshing ? 0.7 : 1,
                }}
              >
                <RefreshCw size={15} />
                <span>{refreshing ? 'Checking Status…' : 'Refresh Approval Status'}</span>
              </button>

              <button
                type="button"
                id="gate-signout-btn"
                onClick={onSignOut}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.65rem 1.1rem',
                  borderRadius: 10,
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <LogOut size={15} />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {/* Read-only Summary Cards */}
          {profile && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                gap: '1rem',
              }}
            >
              {/* Restaurant Details */}
              <div
                style={{
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 12,
                  padding: '1.25rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.9rem' }}>
                  <Store size={16} color="var(--brand-orange)" />
                  <span>Submitted Restaurant Details</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.82rem' }}>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Name: </span>
                    <strong>{profile.name}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Cuisine: </span>
                    <span>{profile.cuisine || '—'}</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Address: </span>
                    <span>
                      {profile.address}
                      {profile.city ? `, ${profile.city}` : ''}
                    </span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Listing Status: </span>
                    <span style={{ color: gate.color, fontWeight: 700, textTransform: 'capitalize' }}>
                      {profile.verificationStatus.replace('_', ' ')}
                    </span>
                  </div>
                </div>
              </div>

              {/* KYC Submission */}
              <div
                style={{
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 12,
                  padding: '1.25rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.9rem' }}>
                  <FileText size={16} color="#7BD0FF" />
                  <span>Submitted KYC / FSSAI Record</span>
                </div>
                {latestKyc ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.82rem' }}>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Document Type: </span>
                      <strong>{DOC_LABELS[latestKyc.documentType] ?? latestKyc.documentType}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>License Number: </span>
                      <span style={{ fontFamily: 'monospace' }}>
                        {latestKyc.licenseNumber || 'Not provided'}
                      </span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Submitted: </span>
                      <span>{formatDateTime(latestKyc.createdAt)}</span>
                    </div>
                    <div>
                      <a
                        href={latestKyc.documentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          color: '#7BD0FF',
                          fontWeight: 600,
                        }}
                      >
                        <span>View Submitted Document</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    No KYC submission details found yet.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
