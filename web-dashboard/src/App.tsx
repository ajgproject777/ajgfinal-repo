import React, { useEffect, useState } from 'react';
import type { NavPage, OwnerUser } from './types';
import { DashboardProvider, useDashboard } from './store/DashboardContext';
import { onUnauthorized } from './services/apiClient';
import { logoutOwner, restoreOwnerSession } from './services/authService';
import { LoginPage } from './pages/LoginPage';
import { RegisterOwnerPage } from './pages/RegisterOwnerPage';
import { AdminPortal } from './pages/AdminPortal';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { VerificationGate } from './components/VerificationGate';
import { OverviewPage } from './pages/OverviewPage';
import { ReservationsPage } from './pages/ReservationsPage';
import { OrdersPage } from './pages/OrdersPage';
import { MenuPage } from './pages/MenuPage';
import { ReviewsPage } from './pages/ReviewsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';

const DashboardContent: React.FC<{ user: OwnerUser; onSignOut: () => void }> = ({
  user,
  onSignOut,
}) => {
  const [currentPage, setCurrentPage] = useState<NavPage>('overview');
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const {
    state,
    loading,
    refreshing,
    error,
    clearError,
    selectRestaurant,
    refreshData,
  } = useDashboard();

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 768px)');
    const update = () => {
      setIsMobile(mq.matches);
      if (!mq.matches) {
        setMobileNavOpen(false);
      }
    };
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  if (loading && !state.profile) {
    return (
      <div
        style={{
          minHeight: '100vh',
          backgroundColor: 'var(--bg-primary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-secondary)',
          fontFamily: 'var(--font-family)',
          fontSize: '0.92rem',
        }}
      >
        Loading your restaurant data…
      </div>
    );
  }

  if (!state.profile || state.profile.verificationStatus !== 'verified') {
    return (
      <VerificationGate
        user={user}
        profile={state.profile}
        verifications={state.verifications}
        restaurants={state.restaurants}
        selectedRestaurantId={state.selectedRestaurantId}
        refreshing={refreshing}
        error={error}
        onSelectRestaurant={selectRestaurant}
        onRefresh={() => void refreshData()}
        onSignOut={onSignOut}
      />
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        minHeight: '100vh',
        backgroundColor: 'var(--bg-primary)',
        fontFamily: 'var(--font-family)',
      }}
    >
      <Sidebar
        current={currentPage}
        onNavigate={setCurrentPage}
        onSignOut={onSignOut}
        restaurants={state.restaurants}
        selectedRestaurantId={state.selectedRestaurantId}
        onSelectRestaurant={selectRestaurant}
        restaurantName={state.profile.name || 'Partner Portal'}
        isOpen={state.profile.isOpen}
        isMobile={isMobile}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
          height: '100vh',
          overflowY: 'auto',
        }}
      >
        <Topbar
          currentPage={currentPage}
          user={user}
          onNavigate={setCurrentPage}
          onSignOut={onSignOut}
          isMobile={isMobile}
          onOpenMobileMenu={() => setMobileNavOpen(true)}
        />

        <main
          style={{
            flex: 1,
            padding: isMobile ? '1rem 1rem 2rem' : '1.75rem 2rem 3rem',
            maxWidth: 1350,
            width: '100%',
            margin: '0 auto',
          }}
        >
          {error && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                padding: '0.75rem 1rem',
                marginBottom: '1.25rem',
                borderRadius: 10,
                backgroundColor: 'rgba(239,68,68,0.1)',
                border: '1px solid rgba(239,68,68,0.3)',
                color: '#EF4444',
                fontSize: '0.84rem',
              }}
            >
              <span>{error}</span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => void refreshData()}
                  style={{ color: '#EF4444', fontWeight: 700, fontSize: '0.8rem' }}
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={clearError}
                  style={{ color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.8rem' }}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {currentPage === 'overview' && <OverviewPage onNavigate={setCurrentPage} />}
          {currentPage === 'reservations' && <ReservationsPage />}
          {currentPage === 'orders' && <OrdersPage />}
          {currentPage === 'menu' && <MenuPage />}
          {currentPage === 'reviews' && <ReviewsPage />}
          {currentPage === 'profile' && <ProfilePage />}
          {currentPage === 'settings' && <SettingsPage user={user} onSignOut={onSignOut} />}
        </main>
      </div>
    </div>
  );
};

export function App() {
  const [user, setUser] = useState<OwnerUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [authView, setAuthView] = useState<'login' | 'register'>('login');

  useEffect(() => {
    const unsubscribe = onUnauthorized(() => {
      setUser(null);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    let active = true;
    restoreOwnerSession()
      .then((restored) => {
        if (active) setUser(restored);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSignOut = async () => {
    setUser(null);
    setAuthView('login');
    await logoutOwner();
  };

  if (checkingSession) {
    return (
      <div
        style={{
          minHeight: '100vh',
          backgroundColor: 'var(--bg-primary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-secondary)',
          fontFamily: 'var(--font-family)',
          fontSize: '0.92rem',
        }}
      >
        Verifying partner session…
      </div>
    );
  }

  if (!user) {
    if (authView === 'register') {
      return (
        <RegisterOwnerPage
          onRegistered={(u) => setUser(u)}
          onBackToLogin={() => setAuthView('login')}
        />
      );
    }
    return (
      <LoginPage
        onLogin={(u) => setUser(u)}
        onSwitchToRegister={() => setAuthView('register')}
      />
    );
  }

  if (user.role === 'admin') {
    return <AdminPortal user={user} onSignOut={handleSignOut} />;
  }

  return (
    <DashboardProvider ownerUser={user}>
      <DashboardContent user={user} onSignOut={handleSignOut} />
    </DashboardProvider>
  );
}

export default App;
