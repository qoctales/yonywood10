import {
  collection,
  getDocs,
  query,
  where,
  updateDoc,
  deleteDoc,
  doc,
  setDoc,
  serverTimestamp
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { resolveCanonicalSeriesId, SERIES_REGISTRY_BY_ID } from '../data/seriesRegistry';

const normalizeSubmittedVideo = (video: VideoSubmission): { normalized: VideoSubmission; changed: boolean } => {
  const canonicalId = resolveCanonicalSeriesId(video.seriesId);
  if (!canonicalId || canonicalId === video.seriesId) {
    return { normalized: video, changed: false };
  }
  const canonicalTitle = SERIES_REGISTRY_BY_ID[canonicalId]?.title;
  return {
    normalized: {
      ...video,
      seriesId: canonicalId,
      seriesTitle: canonicalTitle || video.seriesTitle
    },
    changed: true
  };
};

export interface VideoSubmission {
  id?: string;
  userId: string;
  userName: string;
  userEmail?: string;
  seriesId: string;
  seriesTitle: string;
  question: string;
  videoUrl: string;
  protagonistName: string;
  protagonistRole: string;
  territory: string;
  country: string;
  pitch: string;
  viewsCount?: number;
  completionRate?: number;
  thumbnail?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'pending' | 'approved' | 'rejected';
  createdAt?: unknown;
}

export interface VideoReport {
  id?: string;
  targetType: 'video' | 'duo' | 'protagonist' | 'series' | 'episode';
  targetId: string;
  targetTitle: string;
  reason: string;
  reasonLabel: string;
  details?: string;
  reportedBy?: string;
  createdAt?: unknown;
  status: 'PENDING' | 'RESOLVED' | 'DISMISSED';
}

export interface SharePurchaseRecord {
  id?: string;
  seriesId: string;
  seriesTitle: string;
  userId: string;
  userName: string;
  userEmail?: string;
  sharesCount: number;
  pricePerShare: number;
  totalAmount: number;
  paymentMethod: 'card' | 'mobile_money' | 'free_starter';
  createdAt?: unknown;
}

const VALID_REPORT_REASONS = new Set(['inappropriate', 'copyright', 'violence', 'misinformation', 'other']);

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 6) || 'x1y2z3';
  return `${prefix}-${Date.now()}-${rand}`;
}

export async function recordSharePurchase(data: Omit<SharePurchaseRecord, 'id' | 'createdAt'>): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Connexion requise pour enregistrer une participation.');
  }
  const id = makeSafeId('share');
  const safeSeriesId = (data.seriesId || 'series').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 100);
  try {
    await setDoc(doc(db, 'share_purchases', id), {
      seriesId: safeSeriesId,
      seriesTitle: (data.seriesTitle || 'Série Gbadoo').trim().slice(0, 160),
      userId: uid,
      userName: (data.userName || auth.currentUser?.displayName || 'Coproducteur').trim().slice(0, 120),
      sharesCount: Math.max(1, Math.min(256, Math.round(Number(data.sharesCount) || 1))),
      pricePerShare: Math.max(0, Number(data.pricePerShare) || 0),
      totalAmount: Math.max(0, Number(data.totalAmount) || 0),
      paymentMethod: data.paymentMethod,
      createdAt: serverTimestamp()
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `share_purchases/${id}`);
  }
}

export async function getSeriesRemainingShares(seriesId: string, initialTaken: number = 179): Promise<number> {
  const maxShares = 256;
  const uid = auth.currentUser?.uid;
  if (!uid) return Math.max(0, maxShares - initialTaken);

  try {
    const q = query(
      collection(db, 'share_purchases'),
      where('userId', '==', uid),
      where('seriesId', '==', seriesId)
    );
    const snapshot = await getDocs(q);
    let bought = initialTaken;
    snapshot.forEach((d) => {
      bought += Number(d.data().sharesCount || 0);
    });
    return Math.max(0, maxShares - bought);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'share_purchases');
  }
}

export async function getAllSeriesRemainingShares(defaultTakenMap: Record<string, number> = {}): Promise<Record<string, number>> {
  const maxShares = 256;
  const result: Record<string, number> = {};
  const uid = auth.currentUser?.uid;

  const purchasesBySeries: Record<string, number> = {};
  if (uid) {
    try {
      const q = query(collection(db, 'share_purchases'), where('userId', '==', uid));
      const snapshot = await getDocs(q);
      snapshot.forEach((d) => {
        const data = d.data();
        const sId = resolveCanonicalSeriesId(data.seriesId) || data.seriesId;
        if (sId) {
          purchasesBySeries[sId] = (purchasesBySeries[sId] || 0) + Number(data.sharesCount || 0);
        }
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'share_purchases');
    }
  }

  Object.keys(defaultTakenMap).forEach((seriesId) => {
    const baseTaken = defaultTakenMap[seriesId] ?? 179;
    const bought = purchasesBySeries[seriesId] || 0;
    result[seriesId] = Math.max(0, maxShares - (baseTaken + bought));
  });

  return result;
}

export async function submitVideoToForest(
  data: Omit<VideoSubmission, 'id' | 'status' | 'createdAt'>
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Connexion requise pour soumettre une vidéo.');
  }
  const id = makeSafeId('vid');
  try {
    await setDoc(doc(db, 'submitted_videos', id), {
      id,
      userId: uid,
      userType: 'INDIVIDUAL',
      authorName: (data.userName || data.protagonistName || 'Créateur').trim().slice(0, 120),
      title: (data.pitch || data.seriesTitle || 'Récit vidéo').trim().slice(0, 120),
      synopsis: (data.pitch || 'Soumission Studio').trim().slice(0, 2000),
      universe: (data.seriesId || 'studio').trim().slice(0, 100),
      seriesId: (data.seriesId || '').trim().slice(0, 100),
      seriesTitle: (data.seriesTitle || '').trim().slice(0, 160),
      questionText: (data.question || '').trim().slice(0, 500),
      videoUrl: (data.videoUrl || '/sample.mp4').trim().slice(0, 2048),
      ...(data.thumbnail ? { thumbnailUrl: data.thumbnail.trim().slice(0, 150000) } : {}),
      status: 'APPROVED',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `submitted_videos/${id}`);
  }
}

export async function fetchSubmittedVideos(): Promise<VideoSubmission[]> {
  if (!auth.currentUser?.uid) return [];
  try {
    const q = query(collection(db, 'submitted_videos'), where('status', '==', 'APPROVED'));
    const snapshot = await getDocs(q);
    const results: VideoSubmission[] = [];
    snapshot.forEach((d) => {
      results.push(normalizeSubmittedVideo({ id: d.id, ...(d.data() as Omit<VideoSubmission, 'id'>) }).normalized);
    });
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'submitted_videos');
  }
}

export async function fetchUserSubmittedVideos(userId?: string): Promise<VideoSubmission[]> {
  const currentUid = auth.currentUser?.uid;
  const targetUid = userId || currentUid;
  if (!targetUid || !currentUid) return [];
  try {
    const q =
      targetUid === currentUid
        ? query(collection(db, 'submitted_videos'), where('userId', '==', targetUid))
        : query(
            collection(db, 'submitted_videos'),
            where('userId', '==', targetUid),
            where('status', '==', 'APPROVED')
          );
    const snapshot = await getDocs(q);
    const results: VideoSubmission[] = [];
    snapshot.forEach((d) => {
      results.push(normalizeSubmittedVideo({ id: d.id, ...(d.data() as Omit<VideoSubmission, 'id'>) }).normalized);
    });
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `submitted_videos?userId=${targetUid}`);
  }
}

export async function updateSubmittedVideoTitle(videoId: string, newTitle: string): Promise<void> {
  if (!auth.currentUser?.uid) return;
  try {
    await updateDoc(doc(db, 'submitted_videos', videoId), {
      title: newTitle.trim().slice(0, 120),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `submitted_videos/${videoId}`);
  }
}

export async function deleteSubmittedVideo(videoId: string): Promise<void> {
  if (!auth.currentUser?.uid) return;
  try {
    await deleteDoc(doc(db, 'submitted_videos', videoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `submitted_videos/${videoId}`);
  }
}

export async function submitVideoReport(
  report: Omit<VideoReport, 'id' | 'createdAt' | 'status'>
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Connexion requise pour signaler un contenu.');
  }

  const id = makeSafeId('rep');
  const safeReason = VALID_REPORT_REASONS.has(report.reason) ? report.reason : 'other';
  const reporterName =
    auth.currentUser?.displayName?.trim().slice(0, 120) ||
    report.reportedBy?.trim().slice(0, 120) ||
    'Membre Gbadoo';

  const payload: Record<string, unknown> = {
    targetType: report.targetType,
    targetId: (report.targetId || 'unknown').trim().slice(0, 128),
    targetTitle: (report.targetTitle || 'Contenu signalé').trim().slice(0, 200),
    reason: safeReason,
    reasonLabel: (report.reasonLabel || 'Autre motif').trim().slice(0, 120),
    reportedByUid: uid,
    reportedByName: reporterName,
    status: 'PENDING',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const cleanDetails = report.details?.trim().slice(0, 1500);
  if (cleanDetails) {
    payload.details = cleanDetails;
  }

  try {
    await setDoc(doc(db, 'reports', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${id}`);
  }
}
