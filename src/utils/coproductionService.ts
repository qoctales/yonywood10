import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  Timestamp,
  where,
  type Unsubscribe
} from 'firebase/firestore';
import { DOCUMENTARIES, DUOS } from '../data/mockData';
import { SERIES_REGISTRY, resolveCanonicalSeriesId, resolveSeriesById } from '../data/seriesRegistry';
import { INITIAL_SERIES_ENVELOPES } from '../data/adminBackOfficeData';
import { auth, db, handleFirestoreError, OperationType } from '../services/firebase';
import { recordSharePurchase } from '../services/firestoreService';
import { getUserVideoSubmissions } from './userVideoService';

export interface SeriesCoproductionStats {
  seriesId: string;
  seriesTitle: string;
  posterUrl: string;
  viewsCount: number;
  duosCount: number;
  videosCount: number;
}

export interface UserCoproductionEntry {
  seriesId: string;
  seriesTitle: string;
  posterUrl: string;
  sharesCount: number;
  unitAmountFcfa: number;
  status: 'ACTIVE_DEMO';
  updatedAt: string;
}

export const DEMO_SHARE_UNIT_FCFA = 20000;
const USER_COPRODUCTIONS_KEY = 'yonywood_user_coproductions';
export const COPRODUCTIONS_UPDATED_EVENT = 'yonywood:coproductions-updated';

let firestoreCoproductions: UserCoproductionEntry[] = [];
let optimisticCoproductions: UserCoproductionEntry[] = [];
let purchaseDocIdsBySeries = new Map<string, string[]>();
let coproductionUnsub: Unsubscribe | null = null;
let activeSyncUid: string | null = null;

export function formatFcfa(amount: number): string {
  const safeAmount = Math.max(0, Math.round(amount));
  const formatted = safeAmount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${formatted} FCFA`;
}

const BASE_SERIES_VIEWS: Record<string, number> = {
  'modernite-tradition': 14200,
  'jesus-legba': 18900,
  'phd-apprentis': 11400,
  'blacks-one-wowmen': 24600,
  'bambous-irokos': 15800,
  'horizons-benin': 13500,
  'builders-coachs': 21300,
  'regards-paroles': 12900,
};

function notifyCoproductionsUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(COPRODUCTIONS_UPDATED_EVENT));
  }
}

function toIsoDate(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val.trim();
  }
  return new Date().toISOString();
}

export function stopCoproductionsSync(): void {
  if (coproductionUnsub) {
    coproductionUnsub();
    coproductionUnsub = null;
  }
  activeSyncUid = null;
  firestoreCoproductions = [];
  optimisticCoproductions = [];
  purchaseDocIdsBySeries = new Map();
  notifyCoproductionsUpdated();
}

export function startCoproductionsSync(uid: string | null): void {
  if (!uid) {
    stopCoproductionsSync();
    return;
  }
  if (activeSyncUid === uid && coproductionUnsub) {
    return;
  }
  stopCoproductionsSync();
  activeSyncUid = uid;

  const q = query(collection(db, 'share_purchases'), where('userId', '==', uid));
  coproductionUnsub = onSnapshot(
    q,
    (snapshot) => {
      const grouped = new Map<string, UserCoproductionEntry>();
      const nextDocIds = new Map<string, string[]>();

      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        const rawSeriesId = typeof data.seriesId === 'string' ? data.seriesId : '';
        const canonicalId = resolveCanonicalSeriesId(rawSeriesId) || rawSeriesId;
        const seriesMeta = resolveSeriesById(canonicalId);
        if (!canonicalId) return;

        const docIds = nextDocIds.get(canonicalId) || [];
        docIds.push(docSnap.id);
        nextDocIds.set(canonicalId, docIds);

        const count = Math.max(1, Number(data.sharesCount || 1));
        const unit = Number(data.pricePerShare) > 0 ? Number(data.pricePerShare) : DEMO_SHARE_UNIT_FCFA;
        const updatedIso = toIsoDate(data.createdAt);

        const existing = grouped.get(canonicalId);
        if (existing) {
          existing.sharesCount += count;
          if (updatedIso > existing.updatedAt) {
            existing.updatedAt = updatedIso;
          }
        } else {
          grouped.set(canonicalId, {
            seriesId: canonicalId,
            seriesTitle:
              seriesMeta?.title ||
              (typeof data.seriesTitle === 'string' && data.seriesTitle) ||
              canonicalId,
            posterUrl:
              seriesMeta?.posterUrl || '/Posters/Duos/Modernite%CC%81%20%3C%3E%20Tradition.png',
            sharesCount: count,
            unitAmountFcfa: unit,
            status: 'ACTIVE_DEMO',
            updatedAt: updatedIso,
          });
        }
      });

      purchaseDocIdsBySeries = nextDocIds;
      firestoreCoproductions = Array.from(grouped.values()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt)
      );
      optimisticCoproductions = [];
      notifyCoproductionsUpdated();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'share_purchases');
    }
  );
}

export function getSeriesStats(rawSeriesId: string): SeriesCoproductionStats {
  const canonicalId = resolveCanonicalSeriesId(rawSeriesId) || rawSeriesId;
  const registryEntry = resolveSeriesById(canonicalId) || SERIES_REGISTRY[0];
  const docItem = DOCUMENTARIES.find((d) => d.id === registryEntry.id);
  const envelope = INITIAL_SERIES_ENVELOPES.find((e) => e.seriesId === registryEntry.id);

  const matchingDuos = DUOS.filter(
    (d) => (resolveCanonicalSeriesId(d.documentaryId) || d.documentaryId) === registryEntry.id
  );
  const allUserVideos = getUserVideoSubmissions().filter(
    (v) =>
      v.universe === registryEntry.id ||
      resolveCanonicalSeriesId(v.universe) === registryEntry.id
  );

  const duosCount = Math.max(
    matchingDuos.length,
    docItem?.protagonistsCount ? Math.floor(docItem.protagonistsCount / 2) : 1
  );
  const videosCount = matchingDuos.length * 2 + allUserVideos.length;
  const baseViews = BASE_SERIES_VIEWS[registryEntry.id] ?? 10000;
  const envelopeFactor = envelope ? Math.round(envelope.totalRaised * 0.45) : 0;
  const viewsCount = baseViews + envelopeFactor + allUserVideos.length * 120;

  return {
    seriesId: registryEntry.id,
    seriesTitle: registryEntry.title,
    posterUrl: docItem?.coverImage || registryEntry.posterUrl,
    viewsCount,
    duosCount,
    videosCount: Math.max(videosCount, duosCount * 2),
  };
}

function getLocalFallbackCoproductions(): UserCoproductionEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(USER_COPRODUCTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry: UserCoproductionEntry) => {
        const canonicalId = resolveCanonicalSeriesId(entry.seriesId) || entry.seriesId;
        const series = resolveSeriesById(canonicalId);
        if (!series) return null;
        return {
          seriesId: series.id,
          seriesTitle: series.title,
          posterUrl: series.posterUrl,
          sharesCount: Math.max(1, Number(entry.sharesCount) || 1),
          unitAmountFcfa: Number(entry.unitAmountFcfa) || DEMO_SHARE_UNIT_FCFA,
          status: 'ACTIVE_DEMO' as const,
          updatedAt: entry.updatedAt || new Date().toISOString(),
        };
      })
      .filter((item): item is UserCoproductionEntry => Boolean(item));
  } catch {
    return [];
  }
}

export function getUserCoproductions(): UserCoproductionEntry[] {
  if (auth.currentUser?.uid || activeSyncUid) {
    if (optimisticCoproductions.length > 0) {
      return optimisticCoproductions;
    }
    return firestoreCoproductions;
  }
  return getLocalFallbackCoproductions();
}

export function addUserCoproduction(
  rawSeriesId: string,
  additionalShares = 1
): UserCoproductionEntry[] {
  const safeShares = Math.max(1, Math.min(256, Math.round(additionalShares)));
  const stats = getSeriesStats(rawSeriesId);
  const existing = getUserCoproductions();
  const idx = existing.findIndex((item) => item.seriesId === stats.seriesId);
  const now = new Date().toISOString();

  let updated: UserCoproductionEntry[];
  if (idx >= 0) {
    updated = existing.map((item, i) =>
      i === idx
        ? {
            ...item,
            sharesCount: item.sharesCount + safeShares,
            updatedAt: now,
          }
        : item
    );
  } else {
    updated = [
      {
        seriesId: stats.seriesId,
        seriesTitle: stats.seriesTitle,
        posterUrl: stats.posterUrl,
        sharesCount: safeShares,
        unitAmountFcfa: DEMO_SHARE_UNIT_FCFA,
        status: 'ACTIVE_DEMO',
        updatedAt: now,
      },
      ...existing,
    ];
  }

  const uid = auth.currentUser?.uid;
  if (uid) {
    optimisticCoproductions = updated;
    notifyCoproductionsUpdated();

    void recordSharePurchase({
      seriesId: stats.seriesId,
      seriesTitle: stats.seriesTitle,
      userId: uid,
      userName: auth.currentUser?.displayName?.trim() || 'Coproducteur',
      sharesCount: safeShares,
      pricePerShare: DEMO_SHARE_UNIT_FCFA,
      totalAmount: safeShares * DEMO_SHARE_UNIT_FCFA,
      paymentMethod: 'free_starter',
    }).catch(() => {
      // L'erreur est déjà journalisée par handleFirestoreError dans recordSharePurchase
    });
    return updated;
  }

  try {
    localStorage.setItem(USER_COPRODUCTIONS_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
  notifyCoproductionsUpdated();
  return updated;
}

export function removeUserCoproduction(rawSeriesId: string): UserCoproductionEntry[] {
  const canonicalId = resolveCanonicalSeriesId(rawSeriesId) || rawSeriesId;
  const existing = getUserCoproductions();
  const updated = existing.filter((item) => item.seriesId !== canonicalId);

  if (auth.currentUser?.uid) {
    firestoreCoproductions = updated;
    optimisticCoproductions = updated;
    const docIds = purchaseDocIdsBySeries.get(canonicalId) || [];
    purchaseDocIdsBySeries.delete(canonicalId);
    notifyCoproductionsUpdated();

    docIds.forEach((docId) => {
      void deleteDoc(doc(db, 'share_purchases', docId)).catch((error) => {
        handleFirestoreError(error, OperationType.DELETE, `share_purchases/${docId}`);
      });
    });
    return updated;
  }

  try {
    localStorage.setItem(USER_COPRODUCTIONS_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  notifyCoproductionsUpdated();
  return updated;
}

export function formatViewsCompact(count: number): string {
  if (count >= 1000) {
    const k = (count / 1000).toFixed(1).replace(/\.0$/, '');
    return `${k} k`;
  }
  return String(count);
}
