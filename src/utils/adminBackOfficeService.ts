import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../services/firebase';
import { BackOfficeApplication, UserRole } from '../types';
import { AdminAuditLog, AdminUserAccount } from '../types/adminBackOffice';
import { BACKOFFICE_APPLICATIONS } from '../data/mockData';

export const BOOTSTRAP_ADMIN_EMAIL = 'romeoeshe@gmail.com';

export function isVerifiedBootstrapAdmin(
  email?: string | null,
  emailVerified?: boolean
): boolean {
  return (
    typeof email === 'string' &&
    email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
    emailVerified === true
  );
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        result[key] = stripUndefinedDeep(val);
      }
    }
    return result as T;
  }
  return value;
}

function sanitizeId(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || `id_${Date.now()}`;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val.trim();
  }
  return new Date().toISOString();
}

function toSafeAppStatus(raw: unknown): BackOfficeApplication['status'] {
  const valid: BackOfficeApplication['status'][] = [
    'NOUVELLES',
    'CONTROLE_TECHNIQUE',
    'AVIS_FORET',
    'COMITE',
    'REVISIONS',
    'APPROUVEES',
    'PUBLIEES'
  ];
  return typeof raw === 'string' && valid.includes(raw as BackOfficeApplication['status'])
    ? (raw as BackOfficeApplication['status'])
    : 'NOUVELLES';
}

function toSafeTechStatus(raw: unknown): BackOfficeApplication['technicalStatus'] {
  if (raw === 'VALIDE' || raw === 'EN_ATTENTE' || raw === 'REVISION_REQUISE') return raw;
  return 'EN_ATTENTE';
}

function mapBackOfficeApplication(docId: string, raw: Record<string, unknown>): BackOfficeApplication {
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : docId,
    candidateName: typeof raw.candidateName === 'string' ? raw.candidateName : 'Candidat Gbadoo',
    candidatePhoto: typeof raw.candidatePhoto === 'string' ? raw.candidatePhoto : '/assets/duos/paroles-armel.jpg',
    documentaryId: typeof raw.documentaryId === 'string' ? raw.documentaryId : 'series-gbadoo',
    documentaryTitle: typeof raw.documentaryTitle === 'string' ? raw.documentaryTitle : 'Gbadoo',
    universeGroup: typeof raw.universeGroup === 'string' ? raw.universeGroup : 'Patrimoine',
    territory: typeof raw.territory === 'string' ? raw.territory : 'Cotonou',
    submittedDate: typeof raw.submittedDate === 'string' ? raw.submittedDate : new Date().toISOString().split('T')[0],
    assignedReviewer: typeof raw.assignedReviewer === 'string' ? raw.assignedReviewer : 'Romeo Nonvide',
    videoDuration: typeof raw.videoDuration === 'string' ? raw.videoDuration : '02:30',
    technicalStatus: toSafeTechStatus(raw.technicalStatus),
    status: toSafeAppStatus(raw.status)
  };
}

function buildBackOfficeDocPayload(app: BackOfficeApplication): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: sanitizeId(app.id),
    candidateName: (app.candidateName || 'Candidat').trim().slice(0, 120),
    documentaryId: (app.documentaryId || 'series-gbadoo').trim().slice(0, 100),
    documentaryTitle: (app.documentaryTitle || 'Gbadoo').trim().slice(0, 160),
    universeGroup: (app.universeGroup || 'Patrimoine').trim().slice(0, 120),
    territory: (app.territory || 'Cotonou').trim().slice(0, 120),
    submittedDate: (app.submittedDate || new Date().toISOString().split('T')[0]).trim().slice(0, 32),
    assignedReviewer: (app.assignedReviewer || 'Romeo Nonvide').trim().slice(0, 120),
    videoDuration: (app.videoDuration || '02:00').trim().slice(0, 32),
    technicalStatus: toSafeTechStatus(app.technicalStatus),
    status: toSafeAppStatus(app.status)
  };
  if (typeof app.candidatePhoto === 'string' && app.candidatePhoto.trim()) {
    payload.candidatePhoto = app.candidatePhoto.trim().slice(0, 150000);
  }
  return payload;
}

export function subscribeBackOfficeApplications(
  email: string | null | undefined,
  emailVerified: boolean | undefined,
  onChange: (apps: BackOfficeApplication[]) => void
): Unsubscribe {
  if (!isVerifiedBootstrapAdmin(email, emailVerified)) {
    return () => {};
  }

  let hasAttemptedSeed = false;

  return onSnapshot(
    collection(db, 'backoffice_applications'),
    async (snapshot) => {
      if (snapshot.empty && !hasAttemptedSeed && BACKOFFICE_APPLICATIONS.length > 0) {
        hasAttemptedSeed = true;
        try {
          const batch = writeBatch(db);
          for (const app of BACKOFFICE_APPLICATIONS) {
            const safeId = sanitizeId(app.id);
            batch.set(doc(db, 'backoffice_applications', safeId), {
              ...buildBackOfficeDocPayload({ ...app, id: safeId }),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            });
          }
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'backoffice_applications/seed');
        }
        return;
      }

      const list: BackOfficeApplication[] = [];
      snapshot.forEach((docSnap) => {
        list.push(mapBackOfficeApplication(docSnap.id, docSnap.data() as Record<string, unknown>));
      });
      onChange(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'backoffice_applications');
    }
  );
}

export async function updateBackOfficeApplicationStatusFirestore(
  app: BackOfficeApplication,
  newStatus: BackOfficeApplication['status']
): Promise<void> {
  if (!auth.currentUser?.uid) return;
  const safeId = sanitizeId(app.id);
  const ref = doc(db, 'backoffice_applications', safeId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        status: newStatus,
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(ref, {
        ...buildBackOfficeDocPayload({ ...app, id: safeId, status: newStatus }),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `backoffice_applications/${safeId}`);
  }
}

const VALID_AUDIT_MODULES: AdminAuditLog['module'][] = [
  'USERS',
  'HERITAGE',
  'SERIES',
  'PRODUCTEURS',
  'COOPTATIONS',
  'PUBLICITE',
  'FINANCES',
  'MODERATION',
  'CONFIGURATION'
];

function mapAuditLog(docId: string, raw: Record<string, unknown>): AdminAuditLog {
  const mod =
    typeof raw.module === 'string' && VALID_AUDIT_MODULES.includes(raw.module as AdminAuditLog['module'])
      ? (raw.module as AdminAuditLog['module'])
      : 'CONFIGURATION';
  return {
    id: docId,
    timestamp: toIsoString(raw.createdAt),
    authorName: typeof raw.authorName === 'string' ? raw.authorName : 'Administrateur',
    authorEmail: typeof raw.authorEmail === 'string' ? raw.authorEmail : BOOTSTRAP_ADMIN_EMAIL,
    authorRole: typeof raw.authorRole === 'string' ? raw.authorRole : 'Superadministrateur',
    module: mod,
    action: typeof raw.action === 'string' ? raw.action : '',
    targetId: typeof raw.targetId === 'string' ? raw.targetId : '',
    targetTitle: typeof raw.targetTitle === 'string' ? raw.targetTitle : '',
    justification: typeof raw.justification === 'string' ? raw.justification : undefined
  };
}

export function subscribeAdminAuditLogs(
  email: string | null | undefined,
  emailVerified: boolean | undefined,
  onChange: (logs: AdminAuditLog[]) => void
): Unsubscribe {
  if (!isVerifiedBootstrapAdmin(email, emailVerified)) {
    return () => {};
  }

  const q = query(collection(db, 'admin_audit_logs'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: AdminAuditLog[] = [];
      snapshot.forEach((docSnap) => {
        list.push(mapAuditLog(docSnap.id, docSnap.data() as Record<string, unknown>));
      });
      onChange(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'admin_audit_logs');
    }
  );
}

export async function appendAdminAuditLogFirestore(
  entry: Omit<AdminAuditLog, 'id' | 'timestamp'>
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payload: Record<string, unknown> = {
    authorUid: uid,
    authorName: (entry.authorName || 'Romeo Nonvide').trim().slice(0, 120),
    authorEmail: (entry.authorEmail || auth.currentUser?.email || BOOTSTRAP_ADMIN_EMAIL).trim().slice(0, 254),
    authorRole: (entry.authorRole || 'Superadministrateur').trim().slice(0, 80),
    module: VALID_AUDIT_MODULES.includes(entry.module) ? entry.module : 'CONFIGURATION',
    action: (entry.action || 'Action administrative').trim().slice(0, 240),
    targetId: (entry.targetId || 'system').trim().slice(0, 128),
    targetTitle: (entry.targetTitle || 'Cible').trim().slice(0, 200),
    createdAt: serverTimestamp()
  };
  if (typeof entry.justification === 'string' && entry.justification.trim()) {
    payload.justification = entry.justification.trim().slice(0, 1000);
  }

  try {
    await setDoc(doc(db, 'admin_audit_logs', logId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `admin_audit_logs/${logId}`);
  }
}

export interface AdminDatasetSnapshot {
  items?: unknown[];
  platformFee?: number;
}

export function subscribeAdminDatasets(
  email: string | null | undefined,
  emailVerified: boolean | undefined,
  onChange: (datasets: Record<string, AdminDatasetSnapshot>) => void
): Unsubscribe {
  if (!isVerifiedBootstrapAdmin(email, emailVerified)) {
    return () => {};
  }

  return onSnapshot(
    collection(db, 'admin_datasets'),
    (snapshot) => {
      const result: Record<string, AdminDatasetSnapshot> = {};
      snapshot.forEach((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        result[docSnap.id] = {
          items: Array.isArray(raw.items) ? raw.items : undefined,
          platformFee: typeof raw.platformFee === 'number' ? raw.platformFee : undefined
        };
      });
      onChange(result);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'admin_datasets');
    }
  );
}

export async function saveAdminDatasetFirestore(
  datasetId: string,
  data: { items?: unknown[]; platformFee?: number }
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = sanitizeId(datasetId);
  const ref = doc(db, 'admin_datasets', safeId);

  const updateFields: Record<string, unknown> = {
    updatedByUid: uid,
    updatedAt: serverTimestamp()
  };

  if (Array.isArray(data.items)) {
    updateFields.items = stripUndefinedDeep(data.items.slice(0, 200));
  }
  if (typeof data.platformFee === 'number' && !Number.isNaN(data.platformFee)) {
    updateFields.platformFee = Math.max(0, Math.min(50, data.platformFee));
  }

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, updateFields);
    } else {
      await setDoc(ref, {
        datasetId: safeId,
        ...updateFields,
        createdAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admin_datasets/${safeId}`);
  }
}

export function subscribeAdminFirestoreUsers(
  email: string | null | undefined,
  emailVerified: boolean | undefined,
  onChange: (users: AdminUserAccount[]) => void
): Unsubscribe {
  if (!isVerifiedBootstrapAdmin(email, emailVerified)) {
    return () => {};
  }

  return onSnapshot(
    collection(db, 'users'),
    (snapshot) => {
      const list: AdminUserAccount[] = [];
      snapshot.forEach((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        const role = raw.role === 'ADMIN' || raw.role === 'CREATOR' ? raw.role : 'USER';
        const emailStr = typeof raw.email === 'string' ? raw.email : '';
        const isFounder = emailStr.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
        const businessRoles: AdminUserAccount['businessRoles'] =
          role === 'ADMIN'
            ? ['auteur', 'referent_cooptation', 'producteur']
            : role === 'CREATOR'
              ? ['auteur', 'acteur_documentaire']
              : ['membre_coopte'];
        const adminRoles: AdminUserAccount['adminRoles'] = isFounder
          ? ['superadministrateur', 'responsable_editorial']
          : role === 'ADMIN'
            ? ['responsable_editorial']
            : [];

        list.push({
          id: docSnap.id,
          email: emailStr,
          name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Membre Gbadoo',
          avatarUrl: typeof raw.avatarUrl === 'string' ? raw.avatarUrl : '/assets/duos/paroles-armel.jpg',
          bio: typeof raw.bio === 'string' ? raw.bio : undefined,
          territory: typeof raw.territory === 'string' ? raw.territory : 'Cotonou',
          country: typeof raw.country === 'string' ? raw.country : 'Bénin',
          accountStatus: role === 'ADMIN' ? 'VERIFIE' : 'ACTIF',
          businessRoles,
          adminRoles,
          sharesCount: 0,
          createdAt: toIsoString(raw.createdAt).split('T')[0],
          lastActiveAt: toIsoString(raw.updatedAt)
        });
      });
      onChange(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  );
}

export async function syncAdminUserRoleMarker(
  targetUserId: string,
  targetEmail: string,
  nextAppRole: UserRole
): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) return;

  // Mise à jour du rôle dans /users/{targetUserId} uniquement si le document Firestore existe
  try {
    const userRef = doc(db, 'users', targetUserId);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      await updateDoc(userRef, {
        role: nextAppRole,
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUserId}`);
  }

  // Mise à jour du marqueur /admins/{targetUserId} si bootstrap admin connecté
  if (isVerifiedBootstrapAdmin(auth.currentUser?.email, auth.currentUser?.emailVerified)) {
    const adminRef = doc(db, 'admins', targetUserId);
    try {
      if (nextAppRole === 'ADMIN') {
        const adminSnap = await getDoc(adminRef);
        if (adminSnap.exists()) {
          await updateDoc(adminRef, {
            email: targetEmail.trim().slice(0, 254),
            grantedByUid: actorUid,
            active: true
          });
        } else {
          await setDoc(adminRef, {
            uid: targetUserId,
            email: targetEmail.trim().slice(0, 254),
            grantedByUid: actorUid,
            active: true,
            createdAt: serverTimestamp()
          });
        }
      } else {
        await deleteDoc(adminRef);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `admins/${targetUserId}`);
    }
  }
}
