import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../services/firebase';

export type DuoWatchProgressMap = Record<string, { a: number; b: number }>;

export interface UserPreferencesState {
  blockedVideoIds: string[];
  duoWatchProgress: DuoWatchProgressMap;
  isMutedFourFaces: boolean;
  pushNewMessage: boolean;
  messagePreview: boolean;
}

export const USER_PREFERENCES_UPDATED_EVENT = 'yonywood:user-preferences-updated';
export const VIDEO_BLOCKED_EVENT = 'yonywood_video_blocked';

const BLOCKED_STORAGE_KEY = 'yonywood_blocked_videos';
const WATCH_STORAGE_KEY = 'yonywood_duo_watch_progress';
const FOUR_FACES_MUTE_KEY = 'yonywood_fourfaces_mute';
const PUSH_MSG_KEY = 'yonywood_push_msg';
const MSG_PREVIEW_KEY = 'yonywood_msg_preview';

function loadLocalPreferences(): UserPreferencesState {
  let blockedVideoIds: string[] = [];
  let duoWatchProgress: DuoWatchProgressMap = {};
  let isMutedFourFaces = true;
  let pushNewMessage = true;
  let messagePreview = true;

  if (typeof window !== 'undefined') {
    try {
      const rawBlocked = localStorage.getItem(BLOCKED_STORAGE_KEY);
      if (rawBlocked) {
        const parsed = JSON.parse(rawBlocked);
        if (Array.isArray(parsed)) {
          blockedVideoIds = parsed
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .map((v) => v.trim().slice(0, 128))
            .slice(0, 200);
        }
      }
    } catch {
      // ignore
    }
    try {
      const rawWatch = localStorage.getItem(WATCH_STORAGE_KEY);
      if (rawWatch) {
        const parsed = JSON.parse(rawWatch);
        if (parsed && typeof parsed === 'object') {
          duoWatchProgress = sanitizeWatchProgress(parsed);
        }
      }
    } catch {
      // ignore
    }
    try {
      const rawMute = localStorage.getItem(FOUR_FACES_MUTE_KEY);
      if (rawMute !== null) isMutedFourFaces = rawMute === 'true';
    } catch {
      // ignore
    }
    try {
      const rawPush = localStorage.getItem(PUSH_MSG_KEY);
      if (rawPush !== null) pushNewMessage = rawPush !== 'false';
    } catch {
      // ignore
    }
    try {
      const rawPreview = localStorage.getItem(MSG_PREVIEW_KEY);
      if (rawPreview !== null) messagePreview = rawPreview !== 'false';
    } catch {
      // ignore
    }
  }

  return {
    blockedVideoIds,
    duoWatchProgress,
    isMutedFourFaces,
    pushNewMessage,
    messagePreview
  };
}

function sanitizeWatchProgress(raw: unknown): DuoWatchProgressMap {
  if (!raw || typeof raw !== 'object') return {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 150);
  const clean: DuoWatchProgressMap = {};
  for (const [k, v] of entries) {
    const key = String(k).trim().slice(0, 128);
    if (!key || !v || typeof v !== 'object') continue;
    const obj = v as { a?: unknown; b?: unknown };
    clean[key] = {
      a: typeof obj.a === 'number' && Number.isFinite(obj.a) ? Math.max(0, Math.round(obj.a * 10) / 10) : 0,
      b: typeof obj.b === 'number' && Number.isFinite(obj.b) ? Math.max(0, Math.round(obj.b * 10) / 10) : 0
    };
  }
  return clean;
}

function saveLocalCache(state: UserPreferencesState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(BLOCKED_STORAGE_KEY, JSON.stringify(state.blockedVideoIds));
    localStorage.setItem(WATCH_STORAGE_KEY, JSON.stringify(state.duoWatchProgress));
    localStorage.setItem(FOUR_FACES_MUTE_KEY, String(state.isMutedFourFaces));
    localStorage.setItem(PUSH_MSG_KEY, String(state.pushNewMessage));
    localStorage.setItem(MSG_PREVIEW_KEY, String(state.messagePreview));
  } catch {
    // ignore storage quota errors
  }
}

let cachedPreferences: UserPreferencesState = loadLocalPreferences();
let prefsUnsub: Unsubscribe | null = null;
let activeUid: string | null = null;
let hasRemoteDoc = false;

function notifyPreferencesUpdated(videoId?: string): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent(USER_PREFERENCES_UPDATED_EVENT));
  if (videoId) {
    window.dispatchEvent(new CustomEvent(VIDEO_BLOCKED_EVENT, { detail: { videoId } }));
  }
}

export function stopUserPreferencesSync(): void {
  if (prefsUnsub) {
    prefsUnsub();
    prefsUnsub = null;
  }
  activeUid = null;
  hasRemoteDoc = false;
  cachedPreferences = loadLocalPreferences();
  notifyPreferencesUpdated();
}

export function startUserPreferencesSync(uid: string | null): void {
  if (!uid) {
    stopUserPreferencesSync();
    return;
  }
  if (activeUid === uid && prefsUnsub) {
    return;
  }
  stopUserPreferencesSync();
  activeUid = uid;

  const prefRef = doc(db, 'user_preferences', uid);
  prefsUnsub = onSnapshot(
    prefRef,
    (docSnap) => {
      if (docSnap.exists()) {
        hasRemoteDoc = true;
        const data = docSnap.data() as Record<string, unknown>;
        cachedPreferences = {
          blockedVideoIds: Array.isArray(data.blockedVideoIds)
            ? data.blockedVideoIds
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                .map((id) => id.trim().slice(0, 128))
                .slice(0, 200)
            : [],
          duoWatchProgress: sanitizeWatchProgress(data.duoWatchProgress),
          isMutedFourFaces:
            typeof data.isMutedFourFaces === 'boolean' ? data.isMutedFourFaces : true,
          pushNewMessage:
            typeof data.pushNewMessage === 'boolean' ? data.pushNewMessage : true,
          messagePreview:
            typeof data.messagePreview === 'boolean' ? data.messagePreview : true
        };
        saveLocalCache(cachedPreferences);
        notifyPreferencesUpdated();
      } else {
        hasRemoteDoc = false;
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, `user_preferences/${uid}`);
    }
  );
}

async function persistRemotePreferences(next: UserPreferencesState): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  const prefRef = doc(db, 'user_preferences', uid);
  const payload = {
    blockedVideoIds: next.blockedVideoIds.slice(0, 200),
    duoWatchProgress: sanitizeWatchProgress(next.duoWatchProgress),
    isMutedFourFaces: next.isMutedFourFaces,
    pushNewMessage: next.pushNewMessage,
    messagePreview: next.messagePreview,
    updatedAt: serverTimestamp()
  };

  try {
    if (hasRemoteDoc) {
      await updateDoc(prefRef, payload);
    } else {
      await setDoc(prefRef, {
        userId: uid,
        ...payload,
        createdAt: serverTimestamp()
      });
      hasRemoteDoc = true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `user_preferences/${uid}`);
  }
}

export function getUserPreferences(): UserPreferencesState {
  return cachedPreferences;
}

export function getBlockedVideoIdsFromPrefs(): string[] {
  return cachedPreferences.blockedVideoIds;
}

export function setBlockedVideoState(videoId: string, blocked: boolean): void {
  const cleanId = videoId.trim().slice(0, 128);
  if (!cleanId) return;

  const currentList = cachedPreferences.blockedVideoIds;
  const nextList = blocked
    ? currentList.includes(cleanId)
      ? currentList
      : [...currentList, cleanId].slice(-200)
    : currentList.filter((id) => id !== cleanId);

  cachedPreferences = {
    ...cachedPreferences,
    blockedVideoIds: nextList
  };
  saveLocalCache(cachedPreferences);
  notifyPreferencesUpdated(cleanId);
  void persistRemotePreferences(cachedPreferences);
}

export function getDuoWatchProgress(): DuoWatchProgressMap {
  return cachedPreferences.duoWatchProgress;
}

export function updateDuoWatchProgress(
  nextMap: DuoWatchProgressMap,
  syncRemote = true
): void {
  const sanitized = sanitizeWatchProgress(nextMap);
  cachedPreferences = {
    ...cachedPreferences,
    duoWatchProgress: sanitized
  };
  saveLocalCache(cachedPreferences);
  if (syncRemote && auth.currentUser?.uid) {
    void persistRemotePreferences(cachedPreferences);
  }
}

export function getFourFacesMuted(): boolean {
  return cachedPreferences.isMutedFourFaces;
}

export function setFourFacesMuted(muted: boolean): void {
  cachedPreferences = {
    ...cachedPreferences,
    isMutedFourFaces: Boolean(muted)
  };
  saveLocalCache(cachedPreferences);
  notifyPreferencesUpdated();
  if (auth.currentUser?.uid) {
    void persistRemotePreferences(cachedPreferences);
  }
}

export function updateMessagingNotificationPrefs(prefs: {
  pushNotification: boolean;
  preview: boolean;
}): void {
  cachedPreferences = {
    ...cachedPreferences,
    pushNewMessage: Boolean(prefs.pushNotification),
    messagePreview: Boolean(prefs.preview)
  };
  saveLocalCache(cachedPreferences);
  notifyPreferencesUpdated();
  if (auth.currentUser?.uid) {
    void persistRemotePreferences(cachedPreferences);
  }
}
