import React, { useCallback, useEffect, useState } from 'react';
import {
  User,
  Bell,
  Sliders,
  LogOut,
  Check,
  Smartphone,
  Mail,
  Volume2,
  Car,
  Shield,
  UserPlus,
  RefreshCw,
} from 'lucide-react';
import { useDashboard } from '../store/DashboardContext';
import {
  createOwnerStaff,
  fetchOwnerParking,
  fetchOwnerStaff,
  type OwnerParkingSummary,
  type SecurityStaffMember,
} from '../services/parkingService';
import type { OwnerUser } from '../types';

interface SettingsPageProps {
  user: OwnerUser;
  onSignOut: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ user, onSignOut }) => {
  const { state } = useDashboard();
  const [toast, setToast] = useState<string | null>(null);

  // Toggle states
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [smsAlerts, setSmsAlerts] = useState(true);
  const [audioPings, setAudioPings] = useState(false);
  const [autoAccept, setAutoAccept] = useState(false);
  const [bufferTime, setBufferTime] = useState('15');
  const [proximityRadius, setProximityRadius] = useState('15');

  // Parking & Gate Security state
  const activeRestaurantId = state.profile?.id ?? null;
  const [parkingSummary, setParkingSummary] = useState<OwnerParkingSummary | null>(null);
  const [staffList, setStaffList] = useState<SecurityStaffMember[]>([]);
  const [loadingParkingStaff, setLoadingParkingStaff] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const loadParkingAndStaff = useCallback(async () => {
    if (!activeRestaurantId) return;
    setLoadingParkingStaff(true);
    setStaffError(null);
    try {
      const [parkRes, staffRes] = await Promise.all([
        fetchOwnerParking(activeRestaurantId),
        fetchOwnerStaff(activeRestaurantId),
      ]);
      setParkingSummary(parkRes);
      setStaffList(staffRes);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not load parking & staff data.');
    } finally {
      setLoadingParkingStaff(false);
    }
  }, [activeRestaurantId]);

  useEffect(() => {
    void loadParkingAndStaff();
  }, [loadParkingAndStaff]);

  const handleCreateSecurityStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRestaurantId || creatingStaff) return;
    if (!staffName.trim() || !staffEmail.trim() || staffPassword.length < 8) {
      setStaffError('Provide staff name, valid email, and password (at least 8 characters).');
      return;
    }

    setCreatingStaff(true);
    setStaffError(null);
    try {
      const created = await createOwnerStaff({
        name: staffName.trim(),
        email: staffEmail.trim(),
        password: staffPassword,
        restaurant_id: activeRestaurantId,
      });
      setStaffList((prev) => [created, ...prev]);
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
      showToast(`Gate Security account created for ${created.email}`);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not create security staff account.');
    } finally {
      setCreatingStaff(false);
    }
  };

  const handleSavePreferences = () => {
    showToast('Dashboard display preferences updated for this session.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: 880 }}>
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
            backgroundColor: '#10B981',
            color: '#fff',
            fontSize: '0.85rem',
            fontWeight: 600,
            boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
          }}
        >
          {toast}
        </div>
      )}

      {/* Account Info Card */}
      <div
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: 14,
          padding: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', fontWeight: 700, marginBottom: '1.25rem' }}>
          <User size={17} color="var(--brand-orange)" />
          <span>Owner Account Information</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              backgroundColor: 'var(--brand-orange)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.2rem',
              fontWeight: 800,
              color: '#fff',
              flexShrink: 0,
            }}
          >
            {user.avatarInitials}
          </div>

          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>{user.name}</div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
              {user.email} · <span style={{ textTransform: 'capitalize' }}>{user.role}</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              Associated Restaurant: <strong style={{ color: 'var(--text-primary)' }}>{state.profile?.name ?? 'None selected'}</strong>
              {state.profile?.id ? ` (${state.profile.id})` : ''}
            </div>
          </div>

          <button
            id="settings-signout-btn"
            onClick={onSignOut}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1rem',
              borderRadius: 8,
              fontSize: '0.82rem',
              fontWeight: 600,
              color: '#EF4444',
              backgroundColor: 'rgba(239,68,68,0.08)',
              border: '1px solid rgba(239,68,68,0.25)',
              cursor: 'pointer',
              transition: 'background 0.15s',
            }}
          >
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </div>

      {/* Notification Preferences */}
      <div
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: 14,
          padding: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', fontWeight: 700, marginBottom: '1rem' }}>
          <Bell size={17} color="#7BD0FF" />
          <span>Notification Preferences</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {[
            {
              id: 'notif-email',
              title: 'Email Notifications',
              desc: 'Receive booking confirmations and daily summary reports at your registered email.',
              icon: <Mail size={16} color="var(--brand-orange)" />,
              checked: emailAlerts,
              onChange: setEmailAlerts,
            },
            {
              id: 'notif-sms',
              title: 'Arrival Fast-Alert SMS',
              desc: 'Send urgent SMS notifications when a customer is within 15 km of your restaurant.',
              icon: <Smartphone size={16} color="#10B981" />,
              checked: smsAlerts,
              onChange: setSmsAlerts,
            },
            {
              id: 'notif-audio',
              title: 'Kitchen Chime / Sound Alert',
              desc: 'Play a notification chime when a new pre-order arrives on the dashboard.',
              icon: <Volume2 size={16} color="var(--brand-gold)" />,
              checked: audioPings,
              onChange: setAudioPings,
            },
          ].map((item) => (
            <label
              key={item.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.85rem 1rem',
                borderRadius: 10,
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ padding: '0.4rem', borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.03)' }}>
                  {item.icon}
                </div>
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>{item.title}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                    {item.desc}
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(e) => item.onChange(e.target.checked)}
                style={{ accentColor: 'var(--brand-orange)', width: 18, height: 18, cursor: 'pointer' }}
              />
            </label>
          ))}
        </div>
      </div>

      {/* Restaurant Operating Preferences */}
      <div
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: 14,
          padding: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', fontWeight: 700, marginBottom: '1rem' }}>
          <Sliders size={17} color="var(--brand-gold)" />
          <span>Route Booking Settings</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
          {/* Buffer Time */}
          <div style={{ backgroundColor: 'var(--bg-card)', padding: '1rem', borderRadius: 10, border: '1px solid var(--border-color)' }}>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
              Table Buffer Duration
            </label>
            <select
              value={bufferTime}
              onChange={(e) => setBufferTime(e.target.value)}
              style={{
                width: '100%',
                padding: '0.55rem',
                borderRadius: 8,
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
                outline: 'none',
                cursor: 'pointer',
              }}
            >
              <option value="10">10 minutes before booking</option>
              <option value="15">15 minutes before booking</option>
              <option value="30">30 minutes before booking</option>
            </select>
            <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>
              Minimum advance notice required for incoming travellers.
            </span>
          </div>

          {/* Proximity Radius */}
          <div style={{ backgroundColor: 'var(--bg-card)', padding: '1rem', borderRadius: 10, border: '1px solid var(--border-color)' }}>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
              Travel Proximity Alert Trigger
            </label>
            <select
              value={proximityRadius}
              onChange={(e) => setProximityRadius(e.target.value)}
              style={{
                width: '100%',
                padding: '0.55rem',
                borderRadius: 8,
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
                outline: 'none',
                cursor: 'pointer',
              }}
            >
              <option value="10">10 km before arrival</option>
              <option value="15">15 km before arrival</option>
              <option value="25">25 km before arrival</option>
            </select>
            <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>
              Distance before arrival to send kitchen prep alerts.
            </span>
          </div>
        </div>

        {/* Auto Accept */}
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.85rem 1rem',
            marginTop: '1rem',
            borderRadius: 10,
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            cursor: 'pointer',
          }}
        >
          <div>
            <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>Auto-Accept Verified Travellers</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
              Automatically confirm bookings from verified users when tables are available within operating hours.
            </div>
          </div>
          <input
            type="checkbox"
            checked={autoAccept}
            onChange={(e) => setAutoAccept(e.target.checked)}
            style={{ accentColor: 'var(--brand-orange)', width: 18, height: 18, cursor: 'pointer' }}
          />
        </label>

        <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
            Note: Alert and operational rule toggles are stored as local browser UI preferences.
          </span>
          <button
            onClick={handleSavePreferences}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1.25rem',
              borderRadius: 8,
              fontSize: '0.85rem',
              fontWeight: 700,
              backgroundColor: 'var(--brand-orange)',
              color: '#fff',
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(238,108,77,0.3)',
            }}
          >
            <Check size={15} /> Save Preferences
          </button>
        </div>
      </div>

      {/* Parking & Gate Security */}
      <div
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: 14,
          padding: '1.5rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
            marginBottom: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', fontWeight: 700 }}>
            <Car size={17} color="#34D399" />
            <span>Parking &amp; Gate Security</span>
          </div>
          <button
            type="button"
            onClick={() => void loadParkingAndStaff()}
            disabled={loadingParkingStaff || !activeRestaurantId}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.4rem 0.75rem',
              borderRadius: 8,
              fontSize: '0.78rem',
              fontWeight: 600,
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-color)',
              cursor: 'pointer',
              opacity: loadingParkingStaff ? 0.6 : 1,
            }}
          >
            <RefreshCw size={13} /> {loadingParkingStaff ? 'Refreshing...' : 'Refresh Slots'}
          </button>
        </div>

        {/* Live Parking Slot Overview */}
        {parkingSummary ? (
          <div style={{ marginBottom: '1.5rem' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                gap: '0.65rem',
                marginBottom: '0.85rem',
              }}
            >
              {[
                { label: 'Total Slots', value: parkingSummary.total_slots, color: 'var(--text-primary)' },
                { label: 'Vacant', value: parkingSummary.vacant_slots, color: '#34D399' },
                { label: 'Reserved', value: parkingSummary.reserved_slots, color: '#F59E0B' },
                { label: 'Occupied', value: parkingSummary.occupied_slots, color: '#EF4444' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 10,
                    padding: '0.75rem 0.9rem',
                  }}
                >
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{stat.label}</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: stat.color, marginTop: '0.15rem' }}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {parkingSummary.slots.map((slot) => {
                const badgeColor =
                  slot.status === 'vacant'
                    ? '#34D399'
                    : slot.status === 'reserved'
                    ? '#F59E0B'
                    : '#EF4444';
                const badgeBg =
                  slot.status === 'vacant'
                    ? 'rgba(52,211,153,0.1)'
                    : slot.status === 'reserved'
                    ? 'rgba(245,158,11,0.12)'
                    : 'rgba(239,68,68,0.12)';
                return (
                  <div
                    key={slot.id}
                    title={slot.booking_ref ? `Booking: ${slot.booking_ref}` : slot.status}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.4rem 0.7rem',
                      borderRadius: 8,
                      backgroundColor: badgeBg,
                      border: `1px solid ${badgeColor}44`,
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      color: badgeColor,
                    }}
                  >
                    <span>{slot.slot_code}</span>
                    <span style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'capitalize' }}>
                      {slot.status}
                    </span>
                    {slot.booking_ref && (
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                        ({slot.booking_ref})
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
            {loadingParkingStaff ? 'Loading live parking bays...' : 'No parking bays configured for this restaurant.'}
          </div>
        )}

        {/* Security Staff Accounts */}
        <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.88rem', fontWeight: 700, marginBottom: '0.4rem' }}>
            <Shield size={15} color="#7BD0FF" />
            <span>Gate Security Mobile Accounts</span>
          </div>
          <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
            Create scoped login credentials for gate security guards to toggle live slot availability directly from the DineGo Mobile App.
          </p>

          {staffError && (
            <div
              style={{
                padding: '0.65rem 0.9rem',
                borderRadius: 8,
                backgroundColor: 'rgba(239,68,68,0.1)',
                border: '1px solid rgba(239,68,68,0.3)',
                color: '#EF4444',
                fontSize: '0.78rem',
                marginBottom: '0.9rem',
              }}
            >
              {staffError}
            </div>
          )}

          <form
            onSubmit={handleCreateSecurityStaff}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '0.75rem',
              marginBottom: '1.15rem',
            }}
          >
            <input
              type="text"
              placeholder="Guard Full Name"
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              style={{
                padding: '0.55rem 0.8rem',
                borderRadius: 8,
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                fontSize: '0.82rem',
              }}
            />
            <input
              type="email"
              placeholder="security.gate@restaurant.com"
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              style={{
                padding: '0.55rem 0.8rem',
                borderRadius: 8,
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                fontSize: '0.82rem',
              }}
            />
            <input
              type="password"
              placeholder="Password (min 8 chars)"
              value={staffPassword}
              onChange={(e) => setStaffPassword(e.target.value)}
              style={{
                padding: '0.55rem 0.8rem',
                borderRadius: 8,
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                fontSize: '0.82rem',
              }}
            />
            <button
              type="submit"
              disabled={creatingStaff || !activeRestaurantId}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
                padding: '0.55rem 1rem',
                borderRadius: 8,
                fontSize: '0.82rem',
                fontWeight: 700,
                backgroundColor: '#34D399',
                color: '#0B0F17',
                cursor: 'pointer',
                opacity: creatingStaff ? 0.65 : 1,
              }}
            >
              <UserPlus size={15} /> {creatingStaff ? 'Creating...' : 'Create Staff Login'}
            </button>
          </form>

          {staffList.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {staffList.map((member) => (
                <div
                  key={member.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    padding: '0.65rem 0.9rem',
                    borderRadius: 8,
                    backgroundColor: 'var(--bg-card)',
                    border: '1px solid var(--border-color)',
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.83rem', fontWeight: 600 }}>{member.name}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{member.email}</div>
                  </div>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      padding: '0.2rem 0.55rem',
                      borderRadius: 999,
                      backgroundColor: 'rgba(123,208,255,0.12)',
                      color: '#7BD0FF',
                      textTransform: 'uppercase',
                    }}
                  >
                    Gate Security
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              No gate security accounts assigned to this restaurant yet.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
