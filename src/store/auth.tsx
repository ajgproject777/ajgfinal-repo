import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import {
  AuthUser,
  OwnerRegisterInput,
  RegisterInput,
  UpdateProfileInput,
  fetchCurrentUser,
  register as serviceRegister,
  registerOwner as serviceRegisterOwner,
  signIn as serviceSignIn,
  signOut as serviceSignOut,
  updateProfile as serviceUpdateProfile,
} from '../services/authService';
import { onUnauthorized } from '../services/apiClient';
import {
  USER_STORAGE_KEY,
  clearStoredAuth,
  getAccessToken,
  getRefreshToken,
  safeStorageSet,
} from '../services/tokenStorage';
import { DEMO_MODE } from '../config';

export type UserRole = 'traveller' | 'owner' | 'security';

export interface AppUser extends AuthUser {
  role: UserRole;
  isDemoSession: boolean;
}

interface AuthContextType {
  user: AppUser | null;
  isLoading: boolean;
  selectedRole: UserRole;
  setSelectedRole: (role: UserRole) => void;
  signIn: (email: string, password: string) => Promise<AppUser>;
  register: (input: RegisterInput) => Promise<AppUser>;
  registerOwner: (input: OwnerRegisterInput) => Promise<AppUser>;
  updateProfile: (input: UpdateProfileInput) => Promise<AppUser>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedRole, setSelectedRole] = useState<UserRole>('traveller');

  useEffect(() => {
    const unsubscribe = onUnauthorized(() => {
      setUser(null);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    async function loadStoredAuth() {
      try {
        // In DEMO_MODE, do not automatically restore a simulated session on startup.
        if (DEMO_MODE) {
          setIsLoading(false);
          return;
        }

        const [accessToken, refreshToken] = await Promise.all([
          getAccessToken(),
          getRefreshToken(),
        ]);

        if (!accessToken && !refreshToken) {
          setIsLoading(false);
          return;
        }

        const me = await fetchCurrentUser();
        if (me.role === 'admin') {
          await clearStoredAuth();
          setUser(null);
          return;
        }
        const resolvedRole: UserRole =
          me.role === 'security'
            ? 'security'
            : me.role === 'owner'
              ? 'owner'
              : 'traveller';
        const appUser: AppUser = {
          ...me,
          role: resolvedRole,
          isDemoSession: false,
        };
        setUser(appUser);
        setSelectedRole(resolvedRole);
        await safeStorageSet(USER_STORAGE_KEY, JSON.stringify(appUser));
      } catch {
        await clearStoredAuth();
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    }
    loadStoredAuth();
  }, []);

  const handleSignIn = async (email: string, password: string): Promise<AppUser> => {
    const authResult = await serviceSignIn(email, password);
    if (!DEMO_MODE && authResult.role === 'admin') {
      await clearStoredAuth();
      throw new Error('Admin accounts must sign in via the DineGo Web Admin Portal.');
    }
    const resolvedRole: UserRole = DEMO_MODE
      ? selectedRole
      : authResult.role === 'security'
        ? 'security'
        : authResult.role === 'owner'
          ? 'owner'
          : 'traveller';

    const appUser: AppUser = {
      ...authResult,
      role: resolvedRole,
      isDemoSession: DEMO_MODE,
    };
    setSelectedRole(resolvedRole);
    setUser(appUser);
    await safeStorageSet(USER_STORAGE_KEY, JSON.stringify(appUser));
    return appUser;
  };

  const handleRegister = async (input: RegisterInput): Promise<AppUser> => {
    const authResult = await serviceRegister(input);
    const appUser: AppUser = {
      ...authResult,
      role: 'traveller',
      isDemoSession: DEMO_MODE,
    };
    setSelectedRole('traveller');
    setUser(appUser);
    await safeStorageSet(USER_STORAGE_KEY, JSON.stringify(appUser));
    return appUser;
  };

  const handleRegisterOwner = async (input: OwnerRegisterInput): Promise<AppUser> => {
    const authResult = await serviceRegisterOwner(input);
    const appUser: AppUser = {
      ...authResult,
      role: 'owner',
      isDemoSession: DEMO_MODE,
    };
    setSelectedRole('owner');
    setUser(appUser);
    await safeStorageSet(USER_STORAGE_KEY, JSON.stringify(appUser));
    return appUser;
  };

  const handleUpdateProfile = async (input: UpdateProfileInput): Promise<AppUser> => {
    const updatedFields = await serviceUpdateProfile(input);
    const nextUser: AppUser = {
      ...(user || { name: '', email: '', role: selectedRole, isDemoSession: DEMO_MODE }),
      ...updatedFields,
      role:
        updatedFields.role === 'owner' ||
        updatedFields.role === 'traveller' ||
        updatedFields.role === 'security'
          ? updatedFields.role
          : user?.role ?? selectedRole,
      isDemoSession: DEMO_MODE,
    };
    setUser(nextUser);
    await safeStorageSet(USER_STORAGE_KEY, JSON.stringify(nextUser));
    return nextUser;
  };

  const handleSignOut = async () => {
    setUser(null);
    await serviceSignOut();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        selectedRole,
        setSelectedRole,
        signIn: handleSignIn,
        register: handleRegister,
        registerOwner: handleRegisterOwner,
        updateProfile: handleUpdateProfile,
        signOut: handleSignOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
