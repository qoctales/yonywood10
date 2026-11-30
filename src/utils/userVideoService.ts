import {
  collection,
  deleteDoc,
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
import { UserVideoSubmission, ProfileVideoTab } from '../types';
import { auth, db, handleFirestoreError, OperationType } from '../services/firebase';

export type { UserVideoSubmission, ProfileVideoTab };

export const USER_VIDEOS_UPDATED_EVENT = 'yonywood:user-videos-updated';

export const MAX_VIDEOS_PER_PROFILE_TAB = 8;
export const MAX_VIDEO_TITLE_LENGTH = 28;
const MAX_STORED_TITLE_LENGTH = 120;
const MAX_SYNOPSIS_LENGTH = 2000;
const MAX_URL_LENGTH = 2048;
const MAX_IMAGE_STR_LENGTH = 150000;
const BOOTSTRAP_ADMIN_EMAIL = 'romeoeshe@gmail.com';

export const PROFILE_TAB_LABELS: Record<ProfileVideoTab, string> = {
  parcours: 'Parcours de vie',
  projets: 'Initiative personnelle'
};

export interface ProfileTabQuotaStatus {
  tab: ProfileVideoTab;
  label: string;
  count: number;
  max: number;
  isLimitReached: boolean;
  canAdd: boolean;
  limitMessage: string | null;
}

export class ProfileTabVideoLimitError extends Error {
  readonly code = 'PROFILE_TAB_LIMIT_REACHED';
  readonly tab: ProfileVideoTab;
  readonly currentCount: number;
  readonly max: number;

  constructor(tab: ProfileVideoTab, currentCount: number, max: number, message?: string) {
    super(message || getProfileTabLimitMessage(tab));
    this.name = 'ProfileTabVideoLimitError';
    this.tab = tab;
    this.currentCount = currentCount;
    this.max = max;
  }
}

export type SaveUserVideoResult =
  | { ok: true; submission: UserVideoSubmission }
  | { ok: false; error: string; code: 'PROFILE_TAB_LIMIT_REACHED'; tab: ProfileVideoTab; currentCount: number; max: number };

let cachedSubmissions: UserVideoSubmission[] = [];
let approvedUnsub: Unsubscribe | null = null;
let ownUnsub: Unsubscribe | null = null;
let activeSyncUid: string | null = null;

const approvedMap = new Map<string, UserVideoSubmission>();
const ownMap = new Map<string, UserVideoSubmission>();

function notifyUserVideosUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(USER_VIDEOS_UPDATED_EVENT));
  }
}

function toIsoDateString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString().split('T')[0];
  }
  if (typeof val === 'string' && val.trim()) {
    return val.trim().slice(0, 32);
  }
  return new Date().toISOString().split('T')[0];
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function mapDocToSubmission(id: string, raw: Record<string, unknown>): UserVideoSubmission {
  const createdMs = toMillis(raw.createdAt);
  return {
    id,
    userId: typeof raw.userId === 'string' ? raw.userId : '',
    userType: raw.userType === 'ORGANIZATION' ? 'ORGANIZATION' : 'INDIVIDUAL',
    authorName: typeof raw.authorName === 'string' ? raw.authorName : 'Membre Gbadoo',
    authorAvatarUrl: typeof raw.authorAvatarUrl === 'string' ? raw.authorAvatarUrl : undefined,
    title: typeof raw.title === 'string' ? raw.title : 'Récit vidéo',
    synopsis: typeof raw.synopsis === 'string' ? raw.synopsis : '',
    questionText: typeof raw.questionText === 'string' ? raw.questionText : undefined,
    universe: typeof raw.universe === 'string' ? raw.universe : 'studio',
    profileTab:
      raw.profileTab === 'parcours' || raw.profileTab === 'projets'
        ? raw.profileTab
        : undefined,
    videoUrl: typeof raw.videoUrl === 'string' ? raw.videoUrl : '/sample.mp4',
    thumbnailUrl: typeof raw.thumbnailUrl === 'string' ? raw.thumbnailUrl : undefined,
    partId: raw.partId === 'part-a' || raw.partId === 'part-b' ? raw.partId : undefined,
    companyName: typeof raw.companyName === 'string' ? raw.companyName : undefined,
    spotThemeTitle: typeof raw.sagaThemeTitle === 'string' ? raw.sagaThemeTitle : undefined,
    spotSubject: typeof raw.sagaSubject === 'string' ? raw.sagaSubject : undefined,
    sagaThemeTitle: typeof raw.sagaThemeTitle === 'string' ? raw.sagaThemeTitle : undefined,
    sagaSubject: typeof raw.sagaSubject === 'string' ? raw.sagaSubject : undefined,
    credits:
      raw.credits && typeof raw.credits === 'object'
        ? (raw.credits as UserVideoSubmission['credits'])
        : undefined,
    status:
      raw.status === 'APPROVED' || raw.status === 'REJECTED' || raw.status === 'PENDING'
        ? raw.status
        : 'PENDING',
    rejectionReason: typeof raw.rejectionReason === 'string' ? raw.rejectionReason : undefined,
    createdAt: toIsoDateString(raw.createdAt),
    reviewedAt: raw.reviewedAt ? toIsoDateString(raw.reviewedAt) : undefined,
    ...(createdMs ? {} : {})
  };
}

function rebuildCacheFromMaps(): void {
  const merged = new Map<string, UserVideoSubmission>();
  approvedMap.forEach((v, k) => merged.set(k, v));
  ownMap.forEach((v, k) => merged.set(k, v));
  cachedSubmissions = Array.from(merged.values()).sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );
  notifyUserVideosUpdated();
}

export function stopUserVideosSync(): void {
  if (approvedUnsub) {
    approvedUnsub();
    approvedUnsub = null;
  }
  if (ownUnsub) {
    ownUnsub();
    ownUnsub = null;
  }
  approvedMap.clear();
  ownMap.clear();
  cachedSubmissions = [];
  activeSyncUid = null;
  notifyUserVideosUpdated();
}

export function startUserVideosSync(uid: string | null, email?: string | null, emailVerified?: boolean): void {
  if (!uid) {
    stopUserVideosSync();
    return;
  }
  if (activeSyncUid === uid && approvedUnsub && ownUnsub) {
    return;
  }
  stopUserVideosSync();
  activeSyncUid = uid;

  const isBootstrapAdmin = email === BOOTSTRAP_ADMIN_EMAIL && emailVerified === true;

  const approvedQuery = isBootstrapAdmin
    ? query(collection(db, 'submitted_videos'))
    : query(collection(db, 'submitted_videos'), where('status', '==', 'APPROVED'));

  approvedUnsub = onSnapshot(
    approvedQuery,
    (snapshot) => {
      approvedMap.clear();
      snapshot.forEach((d) => {
        approvedMap.set(d.id, mapDocToSubmission(d.id, d.data() as Record<string, unknown>));
      });
      rebuildCacheFromMaps();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'submitted_videos');
    }
  );

  const ownQuery = query(collection(db, 'submitted_videos'), where('userId', '==', uid));
  ownUnsub = onSnapshot(
    ownQuery,
    (snapshot) => {
      ownMap.clear();
      snapshot.forEach((d) => {
        ownMap.set(d.id, mapDocToSubmission(d.id, d.data() as Record<string, unknown>));
      });
      rebuildCacheFromMaps();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `submitted_videos?userId=${uid}`);
    }
  );
}

function sanitizeOptionalStr(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : undefined;
}

function sanitizeCredits(
  credits: UserVideoSubmission['credits']
): Record<string, string[]> | undefined {
  if (!credits) return undefined;
  const result: Record<string, string[]> = {};
  const keys = [
    'protagonistes',
    'realisation',
    'cadrage',
    'montage',
    'son',
    'postProduction'
  ] as const;

  for (const key of keys) {
    const arr = credits[key];
    if (Array.isArray(arr)) {
      const cleaned = arr
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim().slice(0, 100))
        .slice(0, 10);
      if (cleaned.length > 0) {
        result[key] = cleaned;
      }
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function buildSafeVideoId(): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 6) || 'abc123';
  return `vid-${Date.now()}-${rand}`;
}

export function resolveSubmissionProfileTab(
  submission: Pick<UserVideoSubmission, 'profileTab' | 'universe'>
): ProfileVideoTab | null {
  if (submission.profileTab === 'parcours' || submission.profileTab === 'projets') {
    return submission.profileTab;
  }
  const u = (submission.universe || '').toLowerCase().trim();
  if (
    u === 'projets' ||
    u === 'initiatives' ||
    u === 'soi-projets' ||
    u === 'portrait-initiative' ||
    u.startsWith('initiative-')
  ) {
    return 'projets';
  }
  if (
    u === 'parcours' ||
    u === 'soi-parcours' ||
    u === 'portrait-parcours' ||
    u === 'recit' ||
    u === 'soi' ||
    u.startsWith('portrait-') ||
    u.startsWith('soi-')
  ) {
    return 'parcours';
  }
  return null;
}

export function getProfileTabLimitMessage(tab: ProfileVideoTab): string {
  const label = PROFILE_TAB_LABELS[tab];
  return `Vous avez atteint le maximum de ${MAX_VIDEOS_PER_PROFILE_TAB} vidéos pour l’onglet « ${label} ».`;
}

export function getUserVideoSubmissions(userId?: string): UserVideoSubmission[] {
  if (userId) {
    return cachedSubmissions.filter((v) => v.userId === userId);
  }
  return cachedSubmissions;
}

export function getUserProfileTabSubmissions(userId: string, tab: ProfileVideoTab): UserVideoSubmission[] {
  return getUserVideoSubmissions(userId).filter((v) => resolveSubmissionProfileTab(v) === tab);
}

export function getProfileTabQuotaStatus(
  userId: string,
  tab: ProfileVideoTab,
  baseExistingCount = 0
): ProfileTabQuotaStatus {
  const storedInTab = getUserProfileTabSubmissions(userId, tab);
  const count = Math.max(0, baseExistingCount) + storedInTab.length;
  const isLimitReached = count >= MAX_VIDEOS_PER_PROFILE_TAB;
  return {
    tab,
    label: PROFILE_TAB_LABELS[tab],
    count,
    max: MAX_VIDEOS_PER_PROFILE_TAB,
    isLimitReached,
    canAdd: !isLimitReached,
    limitMessage: isLimitReached ? getProfileTabLimitMessage(tab) : null
  };
}

export function trySaveUserVideoSubmission(
  submission: Omit<UserVideoSubmission, 'id' | 'createdAt' | 'status'>,
  options?: { baseExistingCount?: number }
): SaveUserVideoResult {
  const authUid = auth.currentUser?.uid || submission.userId;
  const resolvedTab = resolveSubmissionProfileTab(submission);

  if (resolvedTab) {
    const quota = getProfileTabQuotaStatus(
      authUid,
      resolvedTab,
      options?.baseExistingCount ?? 0
    );
    if (quota.isLimitReached) {
      return {
        ok: false,
        code: 'PROFILE_TAB_LIMIT_REACHED',
        tab: resolvedTab,
        currentCount: quota.count,
        max: quota.max,
        error: quota.limitMessage || getProfileTabLimitMessage(resolvedTab)
      };
    }
  }

  const videoId = buildSafeVideoId();
  const cleanTitle = (submission.title || 'Récit vidéo').trim().slice(0, MAX_STORED_TITLE_LENGTH) || 'Récit vidéo';
  const cleanSynopsis = (submission.synopsis || cleanTitle).trim().slice(0, MAX_SYNOPSIS_LENGTH) || cleanTitle;
  const cleanAuthorName = (submission.authorName || 'Membre Gbadoo').trim().slice(0, 120) || 'Membre Gbadoo';
  const cleanUniverse = (submission.universe || 'studio').trim().slice(0, 100) || 'studio';
  const cleanVideoUrl = (submission.videoUrl || '/sample.mp4').trim().slice(0, MAX_URL_LENGTH) || '/sample.mp4';
  const cleanCredits = sanitizeCredits(submission.credits);

  const newItem: UserVideoSubmission = {
    ...submission,
    id: videoId,
    userId: authUid,
    title: cleanTitle,
    synopsis: cleanSynopsis,
    authorName: cleanAuthorName,
    universe: cleanUniverse,
    videoUrl: cleanVideoUrl,
    ...(resolvedTab ? { profileTab: resolvedTab } : {}),
    status: 'PENDING',
    createdAt: new Date().toISOString().split('T')[0]
  };

  ownMap.set(videoId, newItem);
  rebuildCacheFromMaps();

  if (auth.currentUser?.uid) {
    const payload: Record<string, unknown> = {
      id: videoId,
      userId: auth.currentUser.uid,
      userType: submission.userType === 'ORGANIZATION' ? 'ORGANIZATION' : 'INDIVIDUAL',
      authorName: cleanAuthorName,
      title: cleanTitle,
      synopsis: cleanSynopsis,
      universe: cleanUniverse,
      videoUrl: cleanVideoUrl,
      status: 'PENDING',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const optAuthorAvatar = sanitizeOptionalStr(submission.authorAvatarUrl, MAX_IMAGE_STR_LENGTH);
    if (optAuthorAvatar) payload.authorAvatarUrl = optAuthorAvatar;

    if (resolvedTab) payload.profileTab = resolvedTab;

    const optQuestion = sanitizeOptionalStr(submission.questionText, 500);
    if (optQuestion) payload.questionText = optQuestion;

    const optThumb = sanitizeOptionalStr(submission.thumbnailUrl, MAX_IMAGE_STR_LENGTH);
    if (optThumb) payload.thumbnailUrl = optThumb;

    if (submission.partId === 'part-a' || submission.partId === 'part-b') {
      payload.partId = submission.partId;
    }

    const optCompany = sanitizeOptionalStr(submission.companyName, 120);
    if (optCompany) payload.companyName = optCompany;

    const optSagaTheme = sanitizeOptionalStr(submission.sagaThemeTitle || submission.spotThemeTitle, 160);
    if (optSagaTheme) payload.sagaThemeTitle = optSagaTheme;

    const optSagaSubject = sanitizeOptionalStr(submission.sagaSubject || submission.spotSubject, 1000);
    if (optSagaSubject) payload.sagaSubject = optSagaSubject;

    if (cleanCredits) payload.credits = cleanCredits;

    void setDoc(doc(db, 'submitted_videos', videoId), payload).catch((error) => {
      handleFirestoreError(error, OperationType.CREATE, `submitted_videos/${videoId}`);
    });
  }

  return { ok: true, submission: newItem };
}

export function saveUserVideoSubmission(
  submission: Omit<UserVideoSubmission, 'id' | 'createdAt' | 'status'>,
  options?: { baseExistingCount?: number }
): UserVideoSubmission {
  const result = trySaveUserVideoSubmission(submission, options);
  if ('error' in result) {
    throw new ProfileTabVideoLimitError(result.tab, result.currentCount, result.max, result.error);
  }
  return result.submission;
}

export function deleteUserVideoSubmission(id: string): void {
  ownMap.delete(id);
  approvedMap.delete(id);
  rebuildCacheFromMaps();

  if (auth.currentUser?.uid) {
    void deleteDoc(doc(db, 'submitted_videos', id)).catch((error) => {
      handleFirestoreError(error, OperationType.DELETE, `submitted_videos/${id}`);
    });
  }
}

export function updateVideoSubmissionStatus(
  id: string,
  status: 'APPROVED' | 'REJECTED' | 'PENDING',
  reason?: string
): void {
  const existingItem = ownMap.get(id) || approvedMap.get(id);
  if (existingItem) {
    const updatedItem: UserVideoSubmission = {
      ...existingItem,
      status,
      rejectionReason: reason,
      reviewedAt: new Date().toISOString().split('T')[0]
    };
    if (ownMap.has(id)) ownMap.set(id, updatedItem);
    if (status === 'APPROVED') {
      approvedMap.set(id, updatedItem);
    } else {
      approvedMap.delete(id);
    }
    rebuildCacheFromMaps();
  }

  if (auth.currentUser?.uid) {
    const updatePayload: Record<string, unknown> = {
      status,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    const cleanReason = sanitizeOptionalStr(reason, 500);
    if (cleanReason) {
      updatePayload.rejectionReason = cleanReason;
    }
    void updateDoc(doc(db, 'submitted_videos', id), updatePayload).catch((error) => {
      handleFirestoreError(error, OperationType.UPDATE, `submitted_videos/${id}`);
    });
  }
}

export function updateUserVideoTitle(id: string, newTitle: string): UserVideoSubmission | null {
  const cleanTitle = newTitle.trim().slice(0, MAX_VIDEO_TITLE_LENGTH);
  if (!cleanTitle) return null;

  const existingItem = ownMap.get(id) || approvedMap.get(id);
  if (!existingItem) return null;

  const updatedItem: UserVideoSubmission = { ...existingItem, title: cleanTitle };
  if (ownMap.has(id)) ownMap.set(id, updatedItem);
  if (approvedMap.has(id)) approvedMap.set(id, updatedItem);
  rebuildCacheFromMaps();

  if (auth.currentUser?.uid) {
    void updateDoc(doc(db, 'submitted_videos', id), {
      title: cleanTitle,
      updatedAt: serverTimestamp()
    }).catch((error) => {
      handleFirestoreError(error, OperationType.UPDATE, `submitted_videos/${id}`);
    });
  }

  return updatedItem;
}

export function updateUserVideoThumbnail(id: string, thumbnailUrl: string): UserVideoSubmission | null {
  const cleanThumb = thumbnailUrl.trim().slice(0, MAX_IMAGE_STR_LENGTH);
  if (!cleanThumb) return null;

  const existingItem = ownMap.get(id) || approvedMap.get(id);
  if (!existingItem) return null;

  const updatedItem: UserVideoSubmission = { ...existingItem, thumbnailUrl: cleanThumb };
  if (ownMap.has(id)) ownMap.set(id, updatedItem);
  if (approvedMap.has(id)) approvedMap.set(id, updatedItem);
  rebuildCacheFromMaps();

  if (auth.currentUser?.uid) {
    void updateDoc(doc(db, 'submitted_videos', id), {
      thumbnailUrl: cleanThumb,
      updatedAt: serverTimestamp()
    }).catch((error) => {
      handleFirestoreError(error, OperationType.UPDATE, `submitted_videos/${id}`);
    });
  }

  return updatedItem;
}
