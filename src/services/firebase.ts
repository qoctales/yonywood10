import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  setLogLevel,
  doc,
  getDocFromServer,
  type Firestore
} from 'firebase/firestore';
import { REQUIRE_AUTH } from '../config/flags';
interface FirebaseAppletConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  firestoreDatabaseId?: string;
}

const configModules = import.meta.glob<{ default?: FirebaseAppletConfig } & Partial<FirebaseAppletConfig>>(
  '/firebase-applet-config.json',
  { eager: true }
);
const loadedModule = configModules['/firebase-applet-config.json'];
const rawJsonConfig: Partial<FirebaseAppletConfig> =
  loadedModule?.default ?? loadedModule ?? {};

const firebaseConfig: FirebaseAppletConfig = {
  apiKey: rawJsonConfig.apiKey || import.meta.env.VITE_FIREBASE_API_KEY || 'unconfigured-api-key',
  authDomain:
    rawJsonConfig.authDomain ||
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    'unconfigured.firebaseapp.com',
  projectId:
    rawJsonConfig.projectId ||
    import.meta.env.VITE_FIREBASE_PROJECT_ID ||
    'unconfigured-project',
  storageBucket:
    rawJsonConfig.storageBucket || import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId:
    rawJsonConfig.messagingSenderId ||
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    '',
  appId: rawJsonConfig.appId || import.meta.env.VITE_FIREBASE_APP_ID || '1:0:web:unconfigured',
  firestoreDatabaseId:
    rawJsonConfig.firestoreDatabaseId || import.meta.env.VITE_FIREBASE_DATABASE_ID || '(default)'
};

export const isFirebaseConfigured = Boolean(
  (rawJsonConfig.apiKey || import.meta.env.VITE_FIREBASE_API_KEY) &&
    (rawJsonConfig.projectId || import.meta.env.VITE_FIREBASE_PROJECT_ID)
);

try {
  setLogLevel('error');
} catch {
  // Ignorer si l'environnement ne permet pas de modifier le niveau de log
}

export const app: FirebaseApp =
  getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

function initFirestore(): Firestore {
  const isBrowser = typeof window !== 'undefined';
  try {
    return initializeFirestore(
      app,
      isBrowser ? { experimentalForceLongPolling: true } : {},
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db: Firestore = initFirestore();
export const auth: Auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined' && REQUIRE_AUTH && isFirebaseConfigured) {
  void testConnection();
}
