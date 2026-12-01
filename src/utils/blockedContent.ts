// Système unifié de blocage des vidéos et contenus par l'utilisateur
// Synchronisé avec Firestore (/user_preferences/{uid}) via userPreferencesService

import {
  getBlockedVideoIdsFromPrefs,
  setBlockedVideoState
} from './userPreferencesService';

export function getBlockedVideoIds(): string[] {
  if (typeof window === 'undefined') return [];
  return getBlockedVideoIdsFromPrefs();
}

export function isVideoBlocked(videoId?: string | null): boolean {
  if (!videoId) return false;
  return getBlockedVideoIdsFromPrefs().includes(videoId);
}

export function blockVideo(videoId?: string | null): void {
  if (!videoId || typeof window === 'undefined') return;
  setBlockedVideoState(videoId, true);
}

export function unblockVideo(videoId?: string | null): void {
  if (!videoId || typeof window === 'undefined') return;
  setBlockedVideoState(videoId, false);
}
