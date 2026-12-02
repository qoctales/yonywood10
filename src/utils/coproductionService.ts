import { DOCUMENTARIES, DUOS } from '../data/mockData';
import { SERIES_REGISTRY, resolveCanonicalSeriesId, resolveSeriesById } from '../data/seriesRegistry';
import { INITIAL_SERIES_ENVELOPES } from '../data/adminBackOfficeData';
import { GAME_CONFIG } from '../config/gameConfig';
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
  unitAmountCauris: number;
  status: 'ACTIVE';
  updatedAt: string;
}

export const COPRODUCTIONS_UPDATED_EVENT = 'gbadoo:positions-updated';

let serverPositionsCache: UserCoproductionEntry[] = [];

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

export function stopCoproductionsSync(): void {
  serverPositionsCache = [];
  notifyCoproductionsUpdated();
}

export function startCoproductionsSync(_uid: string | null): void {
  // Les positions du Marché des histoires sont servies exclusivement par l'API serveur /api/game/portfolio
  if (!_uid) {
    stopCoproductionsSync();
  }
}

export function setServerPositionsCache(entries: UserCoproductionEntry[]): void {
  serverPositionsCache = entries;
  notifyCoproductionsUpdated();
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

export function getUserCoproductions(): UserCoproductionEntry[] {
  return serverPositionsCache;
}

export function addUserCoproduction(
  _rawSeriesId: string,
  _additionalShares = 1
): UserCoproductionEntry[] {
  // Plus d'écriture locale ni Firestore directe : passer par /api/game/orders
  return serverPositionsCache;
}

export function removeUserCoproduction(_rawSeriesId: string): UserCoproductionEntry[] {
  // Plus d'écriture locale ni Firestore directe : passer par /api/game/orders
  return serverPositionsCache;
}

export function formatViewsCompact(count: number): string {
  if (count >= 1000) {
    const k = (count / 1000).toFixed(1).replace(/\.0$/, '');
    return `${k} k`;
  }
  return String(count);
}

export { GAME_CONFIG };
