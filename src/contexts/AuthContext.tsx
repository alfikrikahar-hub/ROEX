import React, { createContext, useContext, useState, useCallback } from 'react';
import { UserProfile } from '../types';

const LOCAL_PROFILE_KEY = 'roe_local_v1_active_profile';

export const DEFAULT_LOCAL_PROFILE: UserProfile = {
  uid: 'local_admin',
  email: 'admin@retailops.local',
  displayName: 'Retail Operations Admin',
  photoURL: '',
  role: 'super_admin',
  assignedRegion: 'Central',
  assignedOutletIds: [],
  phone: '',
  jobTitle: 'Head of Retail Operations',
  isActive: true,
};

function loadStoredProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
    if (raw) {
      return { ...DEFAULT_LOCAL_PROFILE, ...(JSON.parse(raw) as Partial<UserProfile>) };
    }
  } catch {
    // Ignore storage read errors and fall back to default profile
  }
  return DEFAULT_LOCAL_PROFILE;
}

interface AuthContextValue {
  firebaseUser: null;
  profile: UserProfile;
  authReady: boolean;
  loading: boolean;
  error: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  canManageOps: boolean;
  isSuperAdmin: boolean;
  isManagementOrAbove: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<UserProfile>(() => loadStoredProfile());

  const signInWithGoogle = async () => {
    // No authentication required in open workspace mode
  };

  const signOut = async () => {
    // No authentication session to clear in open workspace mode
  };

  const refreshProfile = useCallback(async () => {
    setProfile(loadStoredProfile());
  }, []);

  const role = profile.role;
  const isSuperAdmin = role === 'super_admin';
  const canManageOps =
    role === 'super_admin' || role === 'retail_ops_manager' || role === 'area_manager';
  const isManagementOrAbove = canManageOps || role === 'management';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser: null,
        profile,
        authReady: true,
        loading: false,
        error: null,
        signInWithGoogle,
        signOut,
        refreshProfile,
        canManageOps,
        isSuperAdmin,
        isManagementOrAbove,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
