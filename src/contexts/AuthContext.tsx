import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut, User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  getFriendlyErrorMessage,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import { UserProfile, UserRole } from '../types';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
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
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ensureUserProfile = useCallback(async (user: User): Promise<UserProfile> => {
    const userRef = doc(db, 'users', user.uid);
    const staffRef = doc(db, 'staffDirectory', user.uid);
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const existing = snap.data() as UserProfile;
        if (existing.role === 'super_admin' && existing.assignedRegion !== 'All Regions') {
          const updated: UserProfile = { ...existing, assignedRegion: 'All Regions' };
          await setDoc(
            userRef,
            { assignedRegion: 'All Regions', updatedAt: serverTimestamp() },
            { merge: true }
          );
          await setDoc(
            staffRef,
            {
              uid: user.uid,
              displayName: existing.displayName,
              role: existing.role,
              assignedRegion: 'All Regions',
              jobTitle: existing.jobTitle || 'Head of Retail Operations',
              isActive: existing.isActive,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          return updated;
        }
        return existing;
      }

      const isBootstrap =
        user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() && user.emailVerified;
      const initialRole: UserRole = isBootstrap ? 'super_admin' : 'outlet_manager';
      const initialRegion = isBootstrap ? 'All Regions' : 'Central';
      const displayName = (user.displayName || user.email?.split('@')[0] || 'Team Member').slice(0, 120);

      const newProfile: UserProfile = {
        uid: user.uid,
        email: (user.email || '').slice(0, 200),
        displayName,
        photoURL: (user.photoURL || '').slice(0, 500),
        role: initialRole,
        assignedRegion: initialRegion,
        assignedOutletIds: [],
        phone: '',
        jobTitle: isBootstrap ? 'Head of Retail Operations' : 'Outlet Manager',
        isActive: true,
      };

      await setDoc(userRef, {
        ...newProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(staffRef, {
        uid: user.uid,
        displayName,
        role: initialRole,
        assignedRegion: initialRegion,
        jobTitle: newProfile.jobTitle,
        isActive: true,
        updatedAt: serverTimestamp(),
      });

      return newProfile;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  }, []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setError(null);
      if (user) {
        try {
          const prof = await ensureUserProfile(user);
          setProfile(prof);
        } catch (err) {
          console.error('Failed to load profile:', err);
          setError(getFriendlyErrorMessage(err));
          setProfile(null);
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [ensureUserProfile]);

  const signInWithGoogle = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
    setProfile(null);
    setFirebaseUser(null);
  };

  const refreshProfile = async () => {
    if (!firebaseUser) return;
    try {
      const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (snap.exists()) {
        setProfile(snap.data() as UserProfile);
      }
    } catch (err) {
      console.error('Profile refresh failed:', err);
    }
  };

  const role = profile?.role;
  const isSuperAdmin = role === 'super_admin';
  const canManageOps =
    role === 'super_admin' || role === 'retail_ops_manager' || role === 'area_manager';
  const isManagementOrAbove = canManageOps || role === 'management';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        loading,
        error,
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
