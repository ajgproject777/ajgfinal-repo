import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Store,
  Users,
  Clock,
  CalendarCheck,
  RefreshCw,
  LogOut,
  CheckCircle2,
  XCircle,
  ExternalLink,
  AlertCircle,
  Ban,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import {
  getAdminStats,
  listAllRestaurants,
  listVerifications,
  reviewVerification,
  updateRestaurantStatus,
  type AdminPlatformStats,
  type AdminRestaurantItem,
  type AdminVerificationItem,
} from '../services/adminService';
import type { OwnerUser } from '../types';
import { formatDateTime } from '../utils/formatters';

interface AdminPortalProps {
  user: OwnerUser;
  onSignOut: () => void;
}

const DOC_LABELS: Record<string, string> = {
  fssai_license: 'FSSAI License',
  gstin_certificate: 'GSTIN Certificate',
  business_registration: 'Business Registration',
};

const statusBadgeStyle = (status: string) => {
  switch (status) {
    case 'verified':
    case 'approved':
      return {
        bg: 'rgba(16,185,129,0.12)',
        color: '#10B981',
        border: '1px solid rgba(16,185,129,0.28)',
      };
    case 'rejected':
    case 'suspended':
      return {
        bg: 'rgba(239,68,68,0.12)',
        color: '#EF4444',
        border: '1px solid rgba(239,68,68,0.28)',
      };
    default:
      return {
        bg: 'rgba(245,158,11,0.12)',
        color: '#F59E0B',
        border: '1px solid rgba(245,158,11,0.28)',
      };
  }
};

const formatStatusLabel = (status: string) => {
  switch (status) {
    case 'pending_verification':
      return 'Pending Verification';
    case 'verified':
      return 'Verified';
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'suspended':
      return 'Suspended';
    default:
      return 'Pending';
  }
};

export const AdminPortal: React.FC<AdminPortalProps> = ({ user, onSignOut }) => {
  const [activeTab, setActiveTab] = useState<'verifications' | 'restaurants'>('verifications');
  const [verifFilter, setVerifFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [restFilter, setRestFilter] = useState<
    'all' | 'verified' | 'pending_verification' | 'rejected' | 'suspended'
  >('all');

  const [stats, setStats] = useState<AdminPlatformStats | null>(null);
  const [verifications, setVerifications] = useState<AdminVerificationItem[]>([]);
  const [restaurants, setRestaurants] = useState<AdminRestaurantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  // Reject modal state
  const [rejectTarget, setRejectTarget] = useState<AdminVerificationItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [rejectError, setRejectError] = useState('');

  const showToast = (text: string, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => setToast(null), 3500);
  };

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [statsRes, verifRes, restRes] = await Promise.all([
          getAdminStats(),
          listVerifications(verifFilter),
          listAllRestaurants(restFilter),
        ]);
        setStats(statsRes);
        setVerifications(verifRes);
        setRestaurants(restRes);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load admin portal data.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [verifFilter, restFilter]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const handleApprove = async (item: AdminVerificationItem) => {
    setBusyId(item.id);
    try {
      await reviewVerification(item.id, {
        action: 'approve',
        admin_notes: 'Approved via DineGo Admin Portal',
      });
      showToast(`${item.restaurant_name} approved and published for discovery.`);
      await loadData(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval failed.', true);
    } finally {
      setBusyId(null);
    }
  };

  const openRejectModal = (item: AdminVerificationItem) => {
    setRejectTarget(item);
    setRejectionReason('');
    setAdminNotes('');
    setRejectError('');
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!rejectionReason.trim()) {
      setRejectError('Please provide a clear rejection reason for the partner.');
      return;
    }

    setBusyId(rejectTarget.id);
    setRejectError('');
    try {
      await reviewVerification(rejectTarget.id, {
        action: 'reject',
        rejection_reason: rejectionReason.trim(),
        admin_notes: adminNotes.trim() || undefined,
      });
      const name = rejectTarget.restaurant_name;
      setRejectTarget(null);
      showToast(`${name} verification rejected.`);
      await loadData(true);
    } catch (err) {
      setRejectError(err instanceof Error ? err.message : 'Rejection failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRestaurantStatus = async (
    rest: AdminRestaurantItem,
    nextStatus: 'verified' | 'suspended'
  ) => {
    setBusyId(rest.id);
    try {
      await updateRestaurantStatus(
        rest.id,
        nextStatus,
        nextStatus === 'suspended' ? 'Suspended by Platform Admin' : 'Reactivated by Platform Admin'
      );
      showToast(
        nextStatus === 'suspended'
          ? `${rest.name} suspended from discovery.`
          : `${rest.name} reactivated as verified.`
      );
      await loadData(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status update failed.', true);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: 'var(--bg-primary)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-family)',
      }}
    >
      {/* Toast */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: 84,
            right: 24,
            zIndex: 1100,
            padding: '0.75rem 1.25rem',
            borderRadius: 10,
            backgroundColor: toast.isError ? '#EF4444' : '#10B981',
            color: '#fff',
            fontSize: '0.85rem',
            fontWeight: 600,
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          }}
        >
          {toast.text}
        </div>
      )}

      {/* Top Header */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          backgroundColor: 'rgba(13, 17, 23, 0.92)',
          backdropFilter: 'blur(10px)',
          borderBottom: '1px solid var(--border-color)',
        }}
      >
        <div
          style={{
            maxWidth: 1320,
            margin: '0 auto',
            padding: '0.9rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 10,
                backgroundColor: 'var(--brand-orange)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                boxShadow: '0 4px 16px rgba(238,108,77,0.35)',
              }}
            >
              <ShieldCheck size={20} />
            </div>
            <div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                Dine<span style={{ color: 'var(--brand-orange)' }}>Go</span> Admin Verification Portal
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Signed in as {user.name} ({user.email})
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <button
              type="button"
              id="admin-refresh-btn"
              onClick={() => void loadData(true)}
              disabled={refreshing}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 0.9rem',
                borderRadius: 8,
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: refreshing ? 'wait' : 'pointer',
              }}
            >
              <RefreshCw size={14} />
              <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              id="admin-signout-btn"
              onClick={onSignOut}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 0.9rem',
                borderRadius: 8,
                backgroundColor: 'rgba(239,68,68,0.1)',
                border: '1px solid rgba(239,68,68,0.3)',
                color: '#EF4444',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 1320, margin: '0 auto', padding: '1.75rem 1.5rem 3rem' }}>
        {error && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              padding: '0.8rem 1rem',
              marginBottom: '1.25rem',
              borderRadius: 10,
              backgroundColor: 'rgba(239,68,68,0.1)',
              border: '1px solid rgba(239,68,68,0.3)',
              color: '#EF4444',
              fontSize: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadData(false)}
              style={{ fontWeight: 700, color: '#EF4444', cursor: 'pointer' }}
            >
              Retry
            </button>
          </div>
        )}

        {/* KPI Bar */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '1rem',
            marginBottom: '1.75rem',
          }}
        >
          {[
            {
              label: 'Total Users',
              value: stats?.total_users ?? '—',
              sub: 'Travellers, owners & admins',
              icon: <Users size={18} color="#7BD0FF" />,
              accent: 'rgba(123,208,255,0.14)',
            },
            {
              label: 'Verified Restaurants',
              value: stats ? `${stats.verified_restaurants} / ${stats.total_restaurants}` : '—',
              sub: 'Live on traveller discovery',
              icon: <Store size={18} color="#10B981" />,
              accent: 'rgba(16,185,129,0.14)',
            },
            {
              label: 'Pending KYC',
              value: stats?.pending_verifications ?? '—',
              sub: 'Awaiting document review',
              icon: <Clock size={18} color="#F59E0B" />,
              accent: 'rgba(245,158,11,0.14)',
            },
            {
              label: 'Total Bookings',
              value: stats?.total_bookings ?? '—',
              sub: 'Across all listed venues',
              icon: <CalendarCheck size={18} color="var(--brand-orange)" />,
              accent: 'rgba(238,108,77,0.14)',
            },
          ].map((kpi) => (
            <div
              key={kpi.label}
              style={{
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: 12,
                padding: '1.15rem 1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.9rem',
              }}
            >
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 10,
                  backgroundColor: kpi.accent,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {kpi.icon}
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                  {kpi.label}
                </div>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: '0.1rem' }}>
                  {kpi.value}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{kpi.sub}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Section Tabs */}
        <div
          style={{
            display: 'flex',
            gap: '0.6rem',
            borderBottom: '1px solid var(--border-color)',
            paddingBottom: '0.85rem',
            marginBottom: '1.25rem',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            id="tab-kyc-queue"
            onClick={() => setActiveTab('verifications')}
            style={{
              padding: '0.55rem 1.1rem',
              borderRadius: 8,
              fontSize: '0.85rem',
              fontWeight: 700,
              cursor: 'pointer',
              backgroundColor:
                activeTab === 'verifications' ? 'var(--brand-orange)' : 'var(--bg-secondary)',
              color: activeTab === 'verifications' ? '#fff' : 'var(--text-secondary)',
              border:
                activeTab === 'verifications'
                  ? '1px solid var(--brand-orange)'
                  : '1px solid var(--border-color)',
            }}
          >
            KYC Verification Queue
          </button>

          <button
            type="button"
            id="tab-registered-restaurants"
            onClick={() => setActiveTab('restaurants')}
            style={{
              padding: '0.55rem 1.1rem',
              borderRadius: 8,
              fontSize: '0.85rem',
              fontWeight: 700,
              cursor: 'pointer',
              backgroundColor:
                activeTab === 'restaurants' ? 'var(--brand-orange)' : 'var(--bg-secondary)',
              color: activeTab === 'restaurants' ? '#fff' : 'var(--text-secondary)',
              border:
                activeTab === 'restaurants'
                  ? '1px solid var(--brand-orange)'
                  : '1px solid var(--border-color)',
            }}
          >
            Registered Restaurants ({restaurants.length})
          </button>
        </div>

        {loading ? (
          <div style={{ padding: '3.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            Loading platform compliance queue…
          </div>
        ) : activeTab === 'verifications' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Filter Pills */}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {(['pending', 'approved', 'rejected', 'all'] as const).map((status) => {
                const active = verifFilter === status;
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setVerifFilter(status)}
                    style={{
                      padding: '0.4rem 0.9rem',
                      borderRadius: 999,
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      textTransform: 'capitalize',
                      cursor: 'pointer',
                      backgroundColor: active ? 'rgba(238,108,77,0.16)' : 'var(--bg-secondary)',
                      color: active ? 'var(--brand-orange)' : 'var(--text-secondary)',
                      border: active
                        ? '1px solid var(--brand-orange)'
                        : '1px solid var(--border-color)',
                    }}
                  >
                    {status}
                  </button>
                );
              })}
            </div>

            {verifications.length === 0 ? (
              <div
                style={{
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 12,
                  padding: '3rem',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  fontSize: '0.88rem',
                }}
              >
                No KYC submissions in the "{verifFilter}" queue.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '1rem' }}>
                {verifications.map((item) => {
                  const badge = statusBadgeStyle(item.status);
                  const isBusy = busyId === item.id;

                  return (
                    <div
                      key={item.id}
                      style={{
                        backgroundColor: 'var(--bg-secondary)',
                        border: '1px solid var(--border-color)',
                        borderRadius: 12,
                        padding: '1.25rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.9rem',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          flexWrap: 'wrap',
                          gap: '0.75rem',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>
                              {item.restaurant_name}
                            </h3>
                            <span
                              style={{
                                padding: '0.18rem 0.6rem',
                                borderRadius: 999,
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                backgroundColor: badge.bg,
                                color: badge.color,
                                border: badge.border,
                              }}
                            >
                              {formatStatusLabel(item.status)}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                            {[item.restaurant_city, item.restaurant_cuisine].filter(Boolean).join(' · ') || 'Restaurant / Cafe'} · Owner: <strong>{item.owner_name}</strong> ({item.owner_email})
                          </div>
                        </div>

                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          Submitted {formatDateTime(item.created_at)}
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                          gap: '0.75rem',
                        }}
                      >
                        <div style={{ backgroundColor: 'var(--bg-card)', padding: '0.75rem 0.9rem', borderRadius: 8 }}>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                            Document Type
                          </div>
                          <div style={{ fontSize: '0.85rem', fontWeight: 600, marginTop: '0.2rem' }}>
                            {DOC_LABELS[item.document_type] ?? item.document_type}
                          </div>
                        </div>

                        <div style={{ backgroundColor: 'var(--bg-card)', padding: '0.75rem 0.9rem', borderRadius: 8 }}>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                            License / Registration No.
                          </div>
                          <div style={{ fontSize: '0.85rem', fontWeight: 600, marginTop: '0.2rem', fontFamily: 'monospace' }}>
                            {item.license_number || 'Not provided'}
                          </div>
                        </div>

                        <div style={{ backgroundColor: 'var(--bg-card)', padding: '0.75rem 0.9rem', borderRadius: 8 }}>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                            Submitted Document
                          </div>
                          <a
                            href={item.document_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              fontSize: '0.82rem',
                              fontWeight: 700,
                              color: '#7BD0FF',
                              marginTop: '0.2rem',
                              wordBreak: 'break-all',
                            }}
                          >
                            <span>View KYC Document</span>
                            <ExternalLink size={13} />
                          </a>
                        </div>
                      </div>

                      {item.submitted_notes && (
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          <strong style={{ color: 'var(--text-primary)' }}>Partner Notes:</strong>{' '}
                          {item.submitted_notes}
                        </div>
                      )}

                      {item.rejection_reason && (
                        <div
                          style={{
                            padding: '0.65rem 0.85rem',
                            borderRadius: 8,
                            backgroundColor: 'rgba(239,68,68,0.08)',
                            border: '1px solid rgba(239,68,68,0.25)',
                            fontSize: '0.8rem',
                          }}
                        >
                          <strong style={{ color: '#EF4444' }}>Rejection Reason:</strong>{' '}
                          {item.rejection_reason}
                        </div>
                      )}

                      {item.status === 'pending' && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', paddingTop: '0.25rem' }}>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openRejectModal(item)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              padding: '0.5rem 1rem',
                              borderRadius: 8,
                              fontSize: '0.82rem',
                              fontWeight: 700,
                              backgroundColor: 'rgba(239,68,68,0.12)',
                              color: '#EF4444',
                              border: '1px solid rgba(239,68,68,0.3)',
                              cursor: isBusy ? 'not-allowed' : 'pointer',
                              opacity: isBusy ? 0.6 : 1,
                            }}
                          >
                            <XCircle size={14} /> Reject
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApprove(item)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              padding: '0.5rem 1.1rem',
                              borderRadius: 8,
                              fontSize: '0.82rem',
                              fontWeight: 700,
                              backgroundColor: '#10B981',
                              color: '#fff',
                              cursor: isBusy ? 'not-allowed' : 'pointer',
                              opacity: isBusy ? 0.6 : 1,
                            }}
                          >
                            <CheckCircle2 size={14} /> {isBusy ? 'Approving…' : 'Approve & Verify'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {(
                ['all', 'verified', 'pending_verification', 'rejected', 'suspended'] as const
              ).map((st) => {
                const active = restFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setRestFilter(st)}
                    style={{
                      padding: '0.4rem 0.9rem',
                      borderRadius: 999,
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      backgroundColor: active ? 'rgba(238,108,77,0.16)' : 'var(--bg-secondary)',
                      color: active ? 'var(--brand-orange)' : 'var(--text-secondary)',
                      border: active
                        ? '1px solid var(--brand-orange)'
                        : '1px solid var(--border-color)',
                    }}
                  >
                    {st === 'all' ? 'All' : formatStatusLabel(st)}
                  </button>
                );
              })}
            </div>

            <div
              style={{
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: 12,
                overflowX: 'auto',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)' }}>
                    {['Restaurant / Cafe', 'City & Cuisine', 'Owner', 'Listing Status', 'Open', 'Actions'].map(
                      (col) => (
                        <th
                          key={col}
                          style={{
                            padding: '0.85rem 1rem',
                            textAlign: 'left',
                            fontSize: '0.72rem',
                            textTransform: 'uppercase',
                            letterSpacing: '0.06em',
                          }}
                        >
                          {col}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody>
                  {restaurants.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        No restaurants match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    restaurants.map((r) => {
                      const badge = statusBadgeStyle(r.status);
                      const isBusy = busyId === r.id;
                      return (
                        <tr key={r.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td style={{ padding: '0.85rem 1rem', fontWeight: 700 }}>
                            <div>{r.name}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                              {r.address}
                            </div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                            {r.city || '—'} · {r.cuisine || '—'}
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ fontWeight: 600 }}>{r.owner_name}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{r.owner_email}</div>
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <span
                              style={{
                                padding: '0.2rem 0.6rem',
                                borderRadius: 999,
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                backgroundColor: badge.bg,
                                color: badge.color,
                                border: badge.border,
                              }}
                            >
                              {formatStatusLabel(r.status)}
                            </span>
                          </td>
                          <td style={{ padding: '0.85rem 1rem', color: r.is_open ? '#10B981' : '#EF4444', fontWeight: 600 }}>
                            {r.is_open ? 'Open' : 'Closed'}
                          </td>
                          <td style={{ padding: '0.85rem 1rem' }}>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                              {r.status !== 'verified' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleRestaurantStatus(r, 'verified')}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                    padding: '0.35rem 0.7rem',
                                    borderRadius: 6,
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    backgroundColor: 'rgba(16,185,129,0.12)',
                                    color: '#10B981',
                                    border: '1px solid rgba(16,185,129,0.3)',
                                    cursor: isBusy ? 'not-allowed' : 'pointer',
                                  }}
                                >
                                  <CheckCircle2 size={13} /> Activate
                                </button>
                              )}
                              {r.status !== 'suspended' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleRestaurantStatus(r, 'suspended')}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                    padding: '0.35rem 0.7rem',
                                    borderRadius: 6,
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    backgroundColor: 'rgba(239,68,68,0.12)',
                                    color: '#EF4444',
                                    border: '1px solid rgba(239,68,68,0.3)',
                                    cursor: isBusy ? 'not-allowed' : 'pointer',
                                  }}
                                >
                                  <Ban size={13} /> Suspend
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <Modal
          title={`Reject KYC: ${rejectTarget.restaurant_name}`}
          onClose={() => setRejectTarget(null)}
          width={480}
        >
          <form onSubmit={handleConfirmReject} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {rejectError && (
              <div
                style={{
                  padding: '0.6rem 0.85rem',
                  borderRadius: 8,
                  backgroundColor: 'rgba(239,68,68,0.1)',
                  border: '1px solid rgba(239,68,68,0.3)',
                  color: '#EF4444',
                  fontSize: '0.82rem',
                }}
              >
                {rejectError}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Rejection Reason *
              </label>
              <textarea
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g. FSSAI license number does not match submitted document."
                style={{
                  width: '100%',
                  padding: '0.6rem 0.85rem',
                  borderRadius: 8,
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem',
                  fontFamily: 'var(--font-family)',
                  outline: 'none',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Internal Admin Notes (Optional)
              </label>
              <input
                type="text"
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Internal audit remark"
                style={{
                  width: '100%',
                  padding: '0.6rem 0.85rem',
                  borderRadius: 8,
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem',
                  outline: 'none',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                style={{
                  padding: '0.55rem 1rem',
                  borderRadius: 8,
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === rejectTarget.id}
                style={{
                  padding: '0.55rem 1.1rem',
                  borderRadius: 8,
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: '#fff',
                  backgroundColor: '#EF4444',
                  cursor: busyId === rejectTarget.id ? 'not-allowed' : 'pointer',
                  opacity: busyId === rejectTarget.id ? 0.65 : 1,
                }}
              >
                {busyId === rejectTarget.id ? 'Rejecting…' : 'Confirm Rejection'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
