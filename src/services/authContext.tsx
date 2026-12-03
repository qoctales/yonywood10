import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe
} from 'firebase/firestore';
import { UserAccount, UserRole } from '../types';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType
} from './firebase';
import { startUserVideosSync, stopUserVideosSync } from '../utils/userVideoService';
import { fetchGameMe, getPreviewUserId, submitGameBirthDate } from './gameApi';
import { REQUIRE_AUTH } from '../config/flags';
import { startPublicProfilesSync, stopPublicProfilesSync } from '../utils/publicProfileService';
import { startMessagingSync, stopMessagingSync } from '../utils/messagingService';
import { startEvaluationsSync, stopEvaluationsSync } from '../utils/evaluationService';
import { startUserPreferencesSync, stopUserPreferencesSync } from '../utils/userPreferencesService';
import { startTransactionsSync, stopTransactionsSync } from '../utils/transactionService';
import { startLineageInvitationsSync, stopLineageInvitationsSync } from '../utils/lineageService';

const BOOTSTRAP_ADMIN_EMAIL = 'romeoeshe@gmail.com';

export const DEFAULT_ADMIN_USER: UserAccount = {
  id: 'usr-admin-romeo',
  email: BOOTSTRAP_ADMIN_EMAIL,
  name: 'Romeo Nonvide',
  role: 'ADMIN',
  accountType: 'INDIVIDUAL',
  handle: '@romeo',
  avatarUrl: '/assets/duos/paroles-armel.jpg',
  bio: 'Réalisateur & Fondateur Yonywood à Cotonou.',
  city: 'Cotonou',
  territory: 'Cotonou',
  country: 'Bénin',
  messagePermission: 'all',
  createdAt: '2026-01-15',
  individualDetails: {
    firstName: 'Romeo',
    lastName: 'Nonvide',
    profession: 'Réalisateur & Fondateur'
  }
};

export interface RegisterPayload {
  name?: string;
  email?: string;
  password?: string;
  accountType?: 'INDIVIDUAL' | 'ORGANIZATION';
  orgType?: 'ENTERPRISE' | 'ASSOCIATION' | 'COOPERATIVE' | 'INSTITUTION';
  sector?: string;
  legalRepresentative?: string;
  territory?: string;
  country?: string;
  birthDate?: string;
}

interface AuthContextType {
  currentUser: UserAccount | null;
  usersList: UserAccount[];
  authReady: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  loginWithGoogle: (draft?: RegisterPayload) => Promise<{ success: boolean; message?: string }>;
  login: (email: string, password?: string) => Promise<{ success: boolean; message?: string }>;
  register: (payload: RegisterPayload | string, email?: string, password?: string) => Promise<{ success: boolean; message?: string }>;
  updateProfile: (data: Partial<UserAccount>) => Promise<void>;
  changePassword: (newPassword: string) => { success: boolean; message?: string };
  logout: () => Promise<void>;
  updateUserRole: (userId: string, newRole: UserRole) => void;
  deleteUser: (userId: string) => void;
}

const defaultAuthContext: AuthContextType = {
  currentUser: null,
  usersList: [],
  authReady: false,
  isAuthenticated: false,
  isAdmin: false,
  loginWithGoogle: async () => ({ success: false, message: 'Auth non initialisé' }),
  login: async () => ({ success: false, message: 'Utilisez la connexion Google.' }),
  register: async () => ({ success: false, message: 'Utilisez la connexion Google.' }),
  updateProfile: async () => {},
  changePassword: () => ({ success: false, message: 'Mot de passe géré via Google.' }),
  logout: async () => {},
  updateUserRole: () => {},
  deleteUser: () => {}
};

const AuthContext = createContext<AuthContextType>(defaultAuthContext);

function sanitizeHandle(rawName: string): string {
  const slug = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return `@${(slug || 'membre').slice(0, 50)}`;
}

function toIsoDate(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString().split('T')[0];
  }
  if (typeof value === 'string' && value.trim()) {
    return value.trim().slice(0, 32);
  }
  return new Date().toISOString().split('T')[0];
}

function mapFirestoreUser(uid: string, raw: Record<string, unknown>): UserAccount {
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Membre Yonywood';
  const accountType = raw.accountType === 'ORGANIZATION' ? 'ORGANIZATION' : 'INDIVIDUAL';
  const role: UserRole =
    raw.role === 'ADMIN' || raw.role === 'CREATOR' || raw.role === 'USER'
      ? raw.role
      : 'USER';

  return {
    id: uid,
    email: typeof raw.email === 'string' ? raw.email : '',
    name,
    role,
    accountType,
    handle: typeof raw.handle === 'string' ? raw.handle : sanitizeHandle(name),
    avatarUrl: typeof raw.avatarUrl === 'string' ? raw.avatarUrl : '/assets/duos/paroles-armel.jpg',
    bio: typeof raw.bio === 'string' ? raw.bio : undefined,
    city: typeof raw.city === 'string' ? raw.city : undefined,
    territory: typeof raw.territory === 'string' ? raw.territory : 'Cotonou',
    country: typeof raw.country === 'string' ? raw.country : 'Bénin',
    phone: typeof raw.phone === 'string' ? raw.phone : undefined,
    messagePermission:
      raw.messagePermission === 'all' ||
      raw.messagePermission === 'invitation' ||
      raw.messagePermission === 'none'
        ? raw.messagePermission
        : 'all',
    selectedSeriesFilter: Array.isArray(raw.selectedSeriesFilter)
      ? raw.selectedSeriesFilter.filter((s): s is string => typeof s === 'string').slice(0, 30)
      : undefined,
    createdAt: toIsoDate(raw.createdAt),
    ...(raw.orgDetails && typeof raw.orgDetails === 'object'
      ? { orgDetails: raw.orgDetails as UserAccount['orgDetails'] }
      : {}),
    ...(raw.individualDetails && typeof raw.individualDetails === 'object'
      ? { individualDetails: raw.individualDetails as UserAccount['individualDetails'] }
      : {})
  };
}

function buildInitialProfileDocs(
  firebaseUser: FirebaseUser,
  draft?: RegisterPayload
): { privateDoc: Record<string, unknown>; publicDoc: Record<string, unknown> } {
  const email = (firebaseUser.email || '').trim().slice(0, 254);
  const rawName = (
    draft?.name?.trim() ||
    firebaseUser.displayName?.trim() ||
    email.split('@')[0] ||
    'Membre Yonywood'
  ).slice(0, 120);

  const accountType = draft?.accountType === 'ORGANIZATION' ? 'ORGANIZATION' : 'INDIVIDUAL';
  const territory = (draft?.territory?.trim() || 'Cotonou').slice(0, 120);
  const country = (draft?.country?.trim() || 'Bénin').slice(0, 120);
  const handle = sanitizeHandle(rawName);
  const isBootstrapAdmin = email === BOOTSTRAP_ADMIN_EMAIL && firebaseUser.emailVerified === true;
  const avatarUrl = (
    firebaseUser.photoURL?.trim() ||
    (accountType === 'ORGANIZATION' ? '/Posters/Sides/Builders.png' : '/assets/duos/paroles-armel.jpg')
  ).slice(0, 150000);

  const privateDoc: Record<string, unknown> = {
    id: firebaseUser.uid,
    email,
    name: rawName,
    role: isBootstrapAdmin ? 'ADMIN' : 'USER',
    accountType,
    handle,
    avatarUrl,
    city: territory,
    territory,
    country,
    messagePermission: 'all',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  if (accountType === 'ORGANIZATION') {
    privateDoc.orgDetails = {
      legalName: rawName,
      orgType: draft?.orgType || 'ENTERPRISE',
      sector: (draft?.sector || 'Culture & Patrimoine').trim().slice(0, 120),
      legalRepresentative: (draft?.legalRepresentative || '').trim().slice(0, 120),
      foundationYear: new Date().getFullYear()
    };
  } else {
    const parts = rawName.split(/\s+/);
    privateDoc.individualDetails = {
      firstName: (parts[0] || rawName).slice(0, 60),
      lastName: parts.slice(1).join(' ').slice(0, 60),
      profession: 'Créateur & Conteur'
    };
  }

  const publicDoc: Record<string, unknown> = {
    id: firebaseUser.uid,
    name: rawName,
    handle,
    accountType,
    avatarUrl,
    territory,
    country,
    isPublic: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  return { privateDoc, publicDoc };
}

const PREVIEW_PROFILE_STORAGE_KEY = 'gbadoo_preview_profile';

function loadGuestPreviewUser(): UserAccount {
  const previewUid = getPreviewUserId();
  const baseUser: UserAccount = {
    id: previewUid,
    email: '',
    name: 'Producteur Invité',
    role: 'USER',
    accountType: 'INDIVIDUAL',
    handle: '@invite',
    avatarUrl: '/assets/duos/paroles-armel.jpg',
    territory: 'Cotonou',
    country: 'Bénin',
    messagePermission: 'all',
    createdAt: new Date().toISOString().split('T')[0],
    individualDetails: {
      firstName: 'Producteur',
      lastName: 'Invité',
      profession: 'Producteur & Conteur'
    }
  };
  if (typeof window === 'undefined') return baseUser;
  try {
    const raw = window.localStorage.getItem(PREVIEW_PROFILE_STORAGE_KEY);
    if (!raw) return baseUser;
    const parsed = JSON.parse(raw) as Partial<UserAccount>;
    return {
      ...baseUser,
      ...parsed,
      id: previewUid
    };
  } catch {
    return baseUser;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() =>
    REQUIRE_AUTH ? null : loadGuestPreviewUser()
  );
  const [authReady, setAuthReady] = useState<boolean>(() => !REQUIRE_AUTH);
  const pendingDraftRef = useRef<RegisterPayload | undefined>(undefined);
  const profileUnsubRef = useRef<Unsubscribe | null>(null);

  useEffect(() => {
    if (!REQUIRE_AUTH) {
      const guest = loadGuestPreviewUser();
      setCurrentUser(guest);
      setAuthReady(true);
      try {
        const refUid =
          typeof window !== 'undefined'
            ? window.sessionStorage.getItem('gbadoo_invite_ref') || undefined
            : undefined;
        void fetchGameMe(refUid).catch(() => {});
      } catch {
        // ignore
      }
      return;
    }

    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (profileUnsubRef.current) {
        profileUnsubRef.current();
        profileUnsubRef.current = null;
      }

      if (!firebaseUser) {
        stopUserVideosSync();
        stopPublicProfilesSync();
        stopMessagingSync();
        stopEvaluationsSync();
        stopUserPreferencesSync();
        stopTransactionsSync();
        stopLineageInvitationsSync();
        setCurrentUser(null);
        setAuthReady(true);
        return;
      }

      const userRef = doc(db, 'users', firebaseUser.uid);

      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const draft = pendingDraftRef.current;
          pendingDraftRef.current = undefined;
          const { privateDoc, publicDoc } = buildInitialProfileDocs(firebaseUser, draft);
          const batch = writeBatch(db);
          batch.set(userRef, privateDoc);
          batch.set(doc(db, 'public_profiles', firebaseUser.uid), publicDoc);
          await batch.commit();
        } else {
          pendingDraftRef.current = undefined;
        }
      } catch (error) {
        setAuthReady(true);
        handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
      }

      profileUnsubRef.current = onSnapshot(
        userRef,
        (docSnap) => {
          if (docSnap.exists()) {
            setCurrentUser(mapFirestoreUser(firebaseUser.uid, docSnap.data() as Record<string, unknown>));
          }
          setAuthReady(true);
        },
        (error) => {
          setAuthReady(true);
          handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
        }
      );

      startUserVideosSync(firebaseUser.uid, firebaseUser.email, firebaseUser.emailVerified);
      try {
        const refUid =
          typeof window !== 'undefined'
            ? window.sessionStorage.getItem('gbadoo_invite_ref') || undefined
            : undefined;
        const birthDateToRecord = pendingDraftRef.current?.birthDate;
        void fetchGameMe(refUid)
          .then((me) => {
            if (birthDateToRecord && !me.account.hasBirthDate) {
              return submitGameBirthDate(birthDateToRecord);
            }
          })
          .catch(() => {});
      } catch {
        // ignore
      }
      startPublicProfilesSync(firebaseUser.uid);
      startMessagingSync(firebaseUser.uid);
      startEvaluationsSync(firebaseUser.uid);
      startUserPreferencesSync(firebaseUser.uid);
      startTransactionsSync(firebaseUser.uid);
      startLineageInvitationsSync(firebaseUser.uid);
    });

    return () => {
      unsubAuth();
      if (profileUnsubRef.current) {
        profileUnsubRef.current();
        profileUnsubRef.current = null;
      }
      stopUserVideosSync();
      stopPublicProfilesSync();
      stopMessagingSync();
      stopEvaluationsSync();
      stopUserPreferencesSync();
      stopTransactionsSync();
      stopLineageInvitationsSync();
    };
  }, []);

  const loginWithGoogle = async (
    draft?: RegisterPayload
  ): Promise<{ success: boolean; message?: string }> => {
    if (!isFirebaseConfigured) {
      return {
        success: false,
        message: 'Configuration Firebase absente. Rechargez l’application après la configuration.'
      };
    }
    pendingDraftRef.current = draft;
    try {
      await signInWithPopup(auth, googleProvider);
      return { success: true };
    } catch (error: unknown) {
      pendingDraftRef.current = undefined;
      const code = (error as { code?: string })?.code;
      console.error('[Auth] Google Sign-In error:', code || error);
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { success: false, message: 'Connexion Google annulée.' };
      }
      if (code === 'auth/popup-blocked') {
        return {
          success: false,
          message: 'La fenêtre de connexion Google a été bloquée par votre navigateur.'
        };
      }
      if (code === 'auth/unauthorized-domain') {
        return {
          success: false,
          message: 'Ce domaine n’est pas encore autorisé dans Firebase Authentication.'
        };
      }
      if (code === 'auth/operation-not-allowed') {
        return {
          success: false,
          message: 'La connexion Google n’est pas activée sur ce projet Firebase.'
        };
      }
      if (code === 'auth/network-request-failed') {
        return {
          success: false,
          message: 'Erreur réseau lors de la connexion Google. Vérifiez votre connexion.'
        };
      }
      return {
        success: false,
        message: 'Impossible de finaliser la connexion Google. Veuillez réessayer.'
      };
    }
  };

  const login = async (_email: string, _password?: string): Promise<{ success: boolean; message?: string }> => {
    return loginWithGoogle();
  };

  const register = async (
    payload: RegisterPayload | string
  ): Promise<{ success: boolean; message?: string }> => {
    const draft = typeof payload === 'object' ? payload : { name: payload };
    return loginWithGoogle(draft);
  };

  const updateProfile = async (data: Partial<UserAccount>): Promise<void> => {
    if (!REQUIRE_AUTH) {
      setCurrentUser((prev) => {
        const next = { ...(prev || loadGuestPreviewUser()), ...data };
        try {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(PREVIEW_PROFILE_STORAGE_KEY, JSON.stringify(next));
          }
        } catch {
          // ignore
        }
        return next;
      });
      return;
    }

    const uid = auth.currentUser?.uid;
    if (!uid) return;

    const privateUpdate: Record<string, unknown> = {
      updatedAt: serverTimestamp()
    };
    const publicUpdate: Record<string, unknown> = {
      updatedAt: serverTimestamp()
    };

    if (typeof data.name === 'string' && data.name.trim()) {
      const cleanName = data.name.trim().slice(0, 120);
      privateUpdate.name = cleanName;
      publicUpdate.name = cleanName;
    }
    if (typeof data.handle === 'string' && data.handle.trim()) {
      const cleanHandle = data.handle.trim().slice(0, 64);
      privateUpdate.handle = cleanHandle;
      publicUpdate.handle = cleanHandle;
    }
    if (data.accountType === 'INDIVIDUAL' || data.accountType === 'ORGANIZATION') {
      privateUpdate.accountType = data.accountType;
      publicUpdate.accountType = data.accountType;
    }
    if (typeof data.avatarUrl === 'string' && data.avatarUrl.trim()) {
      const cleanAvatar = data.avatarUrl.trim().slice(0, 150000);
      privateUpdate.avatarUrl = cleanAvatar;
      publicUpdate.avatarUrl = cleanAvatar;
    }
    if (typeof data.bio === 'string') {
      privateUpdate.bio = data.bio.trim().slice(0, 1000);
    }
    if (typeof data.city === 'string') {
      privateUpdate.city = data.city.trim().slice(0, 120);
    }
    if (typeof data.territory === 'string') {
      const cleanTerritory = data.territory.trim().slice(0, 120);
      privateUpdate.territory = cleanTerritory;
      publicUpdate.territory = cleanTerritory;
    }
    if (typeof data.country === 'string') {
      const cleanCountry = data.country.trim().slice(0, 120);
      privateUpdate.country = cleanCountry;
      publicUpdate.country = cleanCountry;
    }
    if (typeof data.phone === 'string') {
      privateUpdate.phone = data.phone.trim().slice(0, 32);
    }
    if (
      data.messagePermission === 'all' ||
      data.messagePermission === 'invitation' ||
      data.messagePermission === 'none'
    ) {
      privateUpdate.messagePermission = data.messagePermission;
    }
    if (Array.isArray(data.selectedSeriesFilter)) {
      privateUpdate.selectedSeriesFilter = data.selectedSeriesFilter
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 100))
        .slice(0, 30);
    }
    if (data.orgDetails && typeof data.orgDetails === 'object') {
      privateUpdate.orgDetails = data.orgDetails;
    }
    if (data.individualDetails && typeof data.individualDetails === 'object') {
      privateUpdate.individualDetails = data.individualDetails;
    }

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', uid), privateUpdate);
      if (Object.keys(publicUpdate).length > 1) {
        batch.update(doc(db, 'public_profiles', uid), publicUpdate);
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const changePassword = (_newPassword: string): { success: boolean; message?: string } => {
    return {
      success: false,
      message: 'La sécurité du mot de passe est gérée directement par votre compte Google.'
    };
  };

  const logout = async (): Promise<void> => {
    if (!REQUIRE_AUTH) {
      return;
    }
    stopUserVideosSync();
    stopPublicProfilesSync();
    stopMessagingSync();
    stopEvaluationsSync();
    stopUserPreferencesSync();
    stopTransactionsSync();
    stopLineageInvitationsSync();
    await signOut(auth);
  };

  const updateUserRole = (userId: string, newRole: UserRole) => {
    if (!auth.currentUser?.uid) return;
    void updateDoc(doc(db, 'users', userId), {
      role: newRole,
      updatedAt: serverTimestamp()
    }).catch((error) => {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
    });
  };

  const deleteUser = (_userId: string) => {
    // La suppression de compte utilisateur s'effectue côté administration console Firebase.
  };

  const isAuthenticated = Boolean(currentUser);
  const isAdmin = currentUser?.role === 'ADMIN';
  const usersList = currentUser ? [currentUser] : [];

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        usersList,
        authReady,
        isAuthenticated,
        isAdmin,
        loginWithGoogle,
        login,
        register,
        updateProfile,
        changePassword,
        logout,
        updateUserRole,
        deleteUser
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  return context ?? defaultAuthContext;
};
