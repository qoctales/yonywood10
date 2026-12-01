import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe
} from 'firebase/firestore';
import { ReportItem } from '../types';
import { CooptationItem } from '../types/adminBackOffice';
import { auth, db, handleFirestoreError, OperationType } from '../services/firebase';

const BOOTSTRAP_ADMIN_EMAIL = 'romeoeshe@gmail.com';

export type CooptationProposedRole =
  | 'membre_coopte'
  | 'acteur_documentaire'
  | 'egerie'
  | 'distributeur_communautaire';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 6) || 'g1h2i3';
  return `${prefix}-${Date.now()}-${rand}`;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.trim()) return val.trim();
  return new Date().toISOString();
}

function sanitizeImageStr(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:')) {
    return trimmed.length <= 150000 ? trimmed : undefined;
  }
  return trimmed.slice(0, 2048);
}

export function subscribeFirestoreReports(
  uid: string | null,
  email: string | null | undefined,
  emailVerified: boolean | undefined,
  onData: (reports: ReportItem[]) => void
): Unsubscribe {
  if (!uid) {
    onData([]);
    return () => {};
  }
  const isBootstrapAdmin = email === BOOTSTRAP_ADMIN_EMAIL && emailVerified === true;
  const q = isBootstrapAdmin
    ? query(collection(db, 'reports'))
    : query(collection(db, 'reports'), where('reportedByUid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ReportItem[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        const tType = d.targetType;
        const targetType: ReportItem['targetType'] =
          tType === 'video' || tType === 'duo' || tType === 'protagonist' || tType === 'series' || tType === 'episode'
            ? tType
            : 'video';
        const st = d.status;
        const status: ReportItem['status'] =
          st === 'RESOLVED' || st === 'DISMISSED' ? st : 'PENDING';
        const reasonRaw = d.reason;
        const reason: ReportItem['reason'] =
          reasonRaw === 'inappropriate' ||
          reasonRaw === 'copyright' ||
          reasonRaw === 'violence' ||
          reasonRaw === 'misinformation' ||
          reasonRaw === 'other'
            ? reasonRaw
            : 'other';
        list.push({
          id: docSnap.id,
          reason,
          reasonLabel: typeof d.reasonLabel === 'string' ? d.reasonLabel : 'Signalement',
          details: typeof d.details === 'string' ? d.details : '',
          targetType,
          targetId: typeof d.targetId === 'string' ? d.targetId : '',
          targetTitle: typeof d.targetTitle === 'string' ? d.targetTitle : 'Contenu signalé',
          reportedBy: typeof d.reportedByName === 'string' ? d.reportedByName : 'Membre Gbadoo',
          createdAt: toIsoString(d.createdAt),
          status,
        });
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'reports');
    }
  );
}

export async function resolveFirestoreReport(
  reportId: string,
  status: 'RESOLVED' | 'DISMISSED'
): Promise<void> {
  if (!auth.currentUser?.uid) return;
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function submitCooptation(params: {
  seriesId: string;
  seriesTitle: string;
  referentName?: string;
  referentAvatar?: string;
  recommendedPersonName: string;
  recommendedPersonEmail?: string;
  recommendedPersonProfile?: string;
  proposedRole: CooptationProposedRole;
  motivation?: string;
}): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Connexion requise pour soumettre une cooptation.');
  }
  const id = makeSafeId('coopt');
  const payload: Record<string, unknown> = {
    seriesId: (params.seriesId || 'modernite-tradition').trim().slice(0, 100),
    seriesTitle: (params.seriesTitle || 'Série Gbadoo').trim().slice(0, 160),
    referentId: uid,
    referentName: (params.referentName || auth.currentUser?.displayName || 'Membre Gbadoo').trim().slice(0, 120),
    recommendedPersonName: params.recommendedPersonName.trim().slice(0, 120),
    proposedRole: params.proposedRole,
    status: 'EN_ATTENTE',
    filiationPercent: 2,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const avatar = sanitizeImageStr(params.referentAvatar || auth.currentUser?.photoURL);
  if (avatar) payload.referentAvatar = avatar;

  const email = params.recommendedPersonEmail?.trim().slice(0, 254);
  if (email) payload.recommendedPersonEmail = email;

  const profile = params.recommendedPersonProfile?.trim().slice(0, 200);
  if (profile) payload.recommendedPersonProfile = profile;

  const motivation = params.motivation?.trim().slice(0, 1500);
  if (motivation) payload.motivation = motivation;

  try {
    await setDoc(doc(db, 'cooptations', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `cooptations/${id}`);
  }
}

export function subscribeFirestoreCooptations(
  uid: string | null,
  email: string | null | undefined,
  emailVerified: boolean | undefined,
  onData: (cooptations: CooptationItem[]) => void
): Unsubscribe {
  if (!uid) {
    onData([]);
    return () => {};
  }
  const isBootstrapAdmin = email === BOOTSTRAP_ADMIN_EMAIL && emailVerified === true;
  const q = isBootstrapAdmin
    ? query(collection(db, 'cooptations'))
    : query(collection(db, 'cooptations'), where('referentId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CooptationItem[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        const st = d.status;
        const status: CooptationItem['status'] =
          st === 'VALIDEE' || st === 'REFUSEE' ? st : 'EN_ATTENTE';
        list.push({
          id: docSnap.id,
          seriesId: typeof d.seriesId === 'string' ? d.seriesId : 'modernite-tradition',
          seriesTitle: typeof d.seriesTitle === 'string' ? d.seriesTitle : 'Série Gbadoo',
          referentId: typeof d.referentId === 'string' ? d.referentId : '',
          referentName: typeof d.referentName === 'string' ? d.referentName : 'Membre Gbadoo',
          referentRole: 'Référent Gbadoo',
          recommendedPersonName:
            typeof d.recommendedPersonName === 'string' ? d.recommendedPersonName : 'Candidat',
          recommendedPersonEmail:
            typeof d.recommendedPersonEmail === 'string' ? d.recommendedPersonEmail : '',
          recommendedPersonProfile:
            typeof d.recommendedPersonProfile === 'string' && d.recommendedPersonProfile
              ? d.recommendedPersonProfile
              : typeof d.motivation === 'string'
                ? d.motivation
                : '',
          recommendedDate: toIsoString(d.createdAt),
          status,
          rejectionReason: typeof d.rejectionReason === 'string' ? d.rejectionReason : undefined,
          admissionDate: status === 'VALIDEE' ? toIsoString(d.updatedAt) : undefined,
          filiationPercent: Number(d.filiationPercent ?? 2),
          lineageVolumeGenerated: 0,
          lineageCommissionsPaid: 0,
          reviewerName: typeof d.reviewerName === 'string' ? d.reviewerName : undefined,
        });
      });
      list.sort((a, b) => b.recommendedDate.localeCompare(a.recommendedDate));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'cooptations');
    }
  );
}

export async function approveCooptationFirestore(
  cooptationId: string,
  reviewerName: string
): Promise<void> {
  if (!auth.currentUser?.uid) return;
  try {
    await updateDoc(doc(db, 'cooptations', cooptationId), {
      status: 'VALIDEE',
      reviewerName: (reviewerName || 'Administrateur').trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `cooptations/${cooptationId}`);
  }
}

export async function rejectCooptationFirestore(
  cooptationId: string,
  rejectionReason: string,
  reviewerName: string
): Promise<void> {
  if (!auth.currentUser?.uid) return;
  try {
    await updateDoc(doc(db, 'cooptations', cooptationId), {
      status: 'REFUSEE',
      rejectionReason: (rejectionReason || 'Refus motivé').trim().slice(0, 500),
      reviewerName: (reviewerName || 'Administrateur').trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `cooptations/${cooptationId}`);
  }
}
