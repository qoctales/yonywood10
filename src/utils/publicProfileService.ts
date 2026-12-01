import {
  collection,
  getDocs,
  onSnapshot,
  query,
  where,
  type Unsubscribe
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../services/firebase';
import type { AffiliationPerson } from '../types';

export interface PublicProfileRecord {
  id: string;
  name: string;
  handle: string;
  accountType: 'INDIVIDUAL' | 'ORGANIZATION';
  avatarUrl: string;
  territory: string;
  country: string;
  isPublic: boolean;
}

export const PUBLIC_PROFILES_UPDATED_EVENT = 'yonywood:public-profiles-updated';

let cachedProfiles: PublicProfileRecord[] = [];
let profilesUnsub: Unsubscribe | null = null;
let activeUid: string | null = null;
const previewAffiliationCache = new Map<string, AffiliationPerson>();

export function cachePreviewAffiliationPerson(person: AffiliationPerson): void {
  if (!person?.id) return;
  previewAffiliationCache.set(person.id, person);
}

export function getCachedPreviewAffiliationPerson(id: string): AffiliationPerson | null {
  if (!id) return null;
  return previewAffiliationCache.get(id) ?? null;
}

function notifyPublicProfilesUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(PUBLIC_PROFILES_UPDATED_EVENT));
  }
}

function mapPublicProfile(id: string, raw: Record<string, unknown>): PublicProfileRecord {
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Membre Gbadoo';
  return {
    id,
    name,
    handle:
      typeof raw.handle === 'string' && raw.handle.trim()
        ? raw.handle.trim()
        : `@${name.split(' ')[0].toLowerCase().replace(/[^a-z0-9]/g, '') || 'membre'}`,
    accountType: raw.accountType === 'ORGANIZATION' ? 'ORGANIZATION' : 'INDIVIDUAL',
    avatarUrl:
      typeof raw.avatarUrl === 'string' && raw.avatarUrl.trim()
        ? raw.avatarUrl.trim()
        : '/assets/duos/paroles-armel.jpg',
    territory: typeof raw.territory === 'string' && raw.territory.trim() ? raw.territory.trim() : 'Cotonou',
    country: typeof raw.country === 'string' && raw.country.trim() ? raw.country.trim() : 'Bénin',
    isPublic: raw.isPublic === true,
  };
}

export function stopPublicProfilesSync(): void {
  if (profilesUnsub) {
    profilesUnsub();
    profilesUnsub = null;
  }
  activeUid = null;
  cachedProfiles = [];
  notifyPublicProfilesUpdated();
}

export function startPublicProfilesSync(uid: string | null): void {
  if (!uid) {
    stopPublicProfilesSync();
    return;
  }
  if (activeUid === uid && profilesUnsub) {
    return;
  }
  stopPublicProfilesSync();
  activeUid = uid;

  const q = query(collection(db, 'public_profiles'), where('isPublic', '==', true));
  profilesUnsub = onSnapshot(
    q,
    (snapshot) => {
      const list: PublicProfileRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(mapPublicProfile(docSnap.id, docSnap.data() as Record<string, unknown>));
      });
      cachedProfiles = list.sort((a, b) => a.name.localeCompare(b.name));
      notifyPublicProfilesUpdated();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'public_profiles');
    }
  );
}

export function getPublicProfiles(): PublicProfileRecord[] {
  return cachedProfiles;
}

export function getPublicProfileById(uid: string): PublicProfileRecord | undefined {
  return cachedProfiles.find((p) => p.id === uid);
}

export async function fetchPublicProfileById(uid: string): Promise<PublicProfileRecord | null> {
  const fromCache = getPublicProfileById(uid);
  if (fromCache) return fromCache;
  if (!auth.currentUser?.uid || !uid) return null;

  try {
    const q = query(
      collection(db, 'public_profiles'),
      where('isPublic', '==', true),
      where('id', '==', uid)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return mapPublicProfile(d.id, d.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `public_profiles?id=${uid}`);
  }
}
