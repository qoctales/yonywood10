import { auth } from './firebase';
import { REQUIRE_AUTH } from '../config/flags';

export type SeriesStaffRole = 'EFFIGIE' | 'EQUIPE';

export interface SeriesRoleAssignment {
  seriesId: string;
  role: SeriesStaffRole;
}

export interface GameAccountDto {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  hasBirthDate: boolean;
  isAdult: boolean;
  isTeam: boolean;
  seriesRoles: SeriesRoleAssignment[];
  isSuspiciousRater: boolean;
  accountCreatedAt: string;
  balanceCauris: number;
  nextRefillDate: string;
  dailyEvaluationsRewardedCount: number;
  dailyEvaluationsRewardedMax: number;
  isAdmin: boolean;
}

export interface GameMeResponse {
  marketName: string;
  disclaimer: string;
  account: GameAccountDto;
}

export interface BirthDateSubmitResponse {
  hasBirthDate: true;
  isAdult: boolean;
  message: string;
}

export class GameApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const PREVIEW_UID_STORAGE_KEY = 'gbadoo_preview_uid';

export function getPreviewUserId(): string {
  if (typeof window === 'undefined') return 'preview-gbadoo-guest';
  try {
    const existing = window.localStorage.getItem(PREVIEW_UID_STORAGE_KEY);
    if (existing && /^preview-[a-zA-Z0-9_-]{4,64}$/.test(existing)) {
      return existing;
    }
    const rand =
      typeof window.crypto?.randomUUID === 'function'
        ? window.crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : Math.random().toString(36).slice(2, 14);
    const created = `preview-${rand}`;
    window.localStorage.setItem(PREVIEW_UID_STORAGE_KEY, created);
    return created;
  } catch {
    return 'preview-gbadoo-guest';
  }
}

async function getBearerHeaders(): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    };
  }
  if (!REQUIRE_AUTH) {
    return {
      'X-Preview-User-Id': getPreviewUserId(),
      'Content-Type': 'application/json'
    };
  }
  throw new GameApiError(401, 'Connexion requise.', 'AUTH_REQUIRED');
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new GameApiError(
      res.status,
      typeof data?.error === 'string' ? data.error : `Erreur HTTP ${res.status}`,
      typeof data?.code === 'string' ? data.code : undefined
    );
  }
  return data as T;
}

export async function fetchGameMeta(): Promise<{
  marketName: string;
  disclaimer: string;
  isLaunched: boolean;
}> {
  return requestJson('/api/game/meta');
}

export async function fetchGameMe(refUid?: string): Promise<GameMeResponse> {
  const headers = await getBearerHeaders();
  const query = refUid ? `?ref=${encodeURIComponent(refUid)}` : '';
  return requestJson(`/api/game/me${query}`, { headers });
}

export async function submitGameBirthDate(birthDate: string): Promise<BirthDateSubmitResponse> {
  const headers = await getBearerHeaders();
  return requestJson('/api/game/birth-date', {
    method: 'POST',
    headers,
    body: JSON.stringify({ birthDate })
  });
}

export async function setAdminTeamRole(userId: string, isTeam: boolean): Promise<{
  isTeam: boolean;
  liquidatedSeries: string[];
  creditedCauris: number;
}> {
  const headers = await getBearerHeaders();
  return requestJson('/api/game/admin/roles', {
    method: 'POST',
    headers,
    body: JSON.stringify({ userId, isTeam })
  });
}

export async function setAdminSeriesRole(
  userId: string,
  seriesId: string,
  role: SeriesStaffRole | null
): Promise<{
  seriesRoles: SeriesRoleAssignment[];
  liquidatedSeries: string[];
  creditedCauris: number;
}> {
  const headers = await getBearerHeaders();
  return requestJson('/api/game/admin/roles', {
    method: 'POST',
    headers,
    body: JSON.stringify({ userId, seriesId, role })
  });
}

export interface SeriesCriteriaAveragesDto {
  resonance: number | null;
  impact: number | null;
  authenticity: number | null;
  originality: number | null;
  overall: number | null;
}

export interface SeriesPricePointDto {
  timestamp: string;
  price: number;
  isDailySummary: boolean;
}

export interface QuotedSeriesStatsDto {
  seriesId: string;
  family: 'DUO' | 'FOCUS';
  title: string;
  subtitle: string;
  posterUrl: string;
  globalLaunched: boolean;
  seriesLaunched: boolean;
  isLaunched: boolean;
  launchedAt: string | null;
  currentPrice: number;
  vValue: number;
  dPressure: number;
  qQuality: number;
  pParticipation: number;
  change24hAbs: number;
  change24hPct: number;
  change7dAbs: number;
  change7dPct: number;
  change30dAbs: number;
  change30dPct: number;
  storytellersCount: number;
  evaluationsCount: number;
  criteriaAverages: SeriesCriteriaAveragesDto;
  caurisPlacedTotal: number;
  totalSharesHeld: number;
  expectationRank: number;
  priceHistory: SeriesPricePointDto[];
  updatedAt: string;
}

export async function fetchQuotedSeries(): Promise<{
  marketName: string;
  disclaimer: string;
  series: QuotedSeriesStatsDto[];
}> {
  const headers = await getBearerHeaders();
  return requestJson('/api/game/series', { headers });
}

export async function fetchQuotedSeriesDetail(seriesId: string): Promise<{
  marketName: string;
  disclaimer: string;
  serie: QuotedSeriesStatsDto;
}> {
  const headers = await getBearerHeaders();
  return requestJson(`/api/game/series/${encodeURIComponent(seriesId)}`, { headers });
}

export async function setAdminLaunchState(params: {
  isLaunched: boolean;
  seriesId?: string;
}): Promise<{
  globalLaunched: boolean;
  seriesId?: string;
  seriesLaunched?: boolean;
  effectiveLaunched: boolean;
}> {
  const headers = await getBearerHeaders();
  return requestJson('/api/game/admin/launch', {
    method: 'POST',
    headers,
    body: JSON.stringify(params)
  });
}

export type OrderSide = 'BUY' | 'SELL';

export interface PlacedOrderResponse {
  orderId: string;
  seriesId: string;
  seriesTitle: string;
  side: OrderSide;
  shares: number;
  unitPrice: number;
  grossCauris: number;
  feeCauris: number;
  netCauris: number;
  balanceCauris: number;
  createdAt: string;
  disclaimer: string;
}

export interface PortfolioPositionDto {
  seriesId: string;
  seriesTitle: string;
  family: 'DUO' | 'FOCUS';
  posterUrl: string;
  sharesTotal: number;
  sharesUnlocked: number;
  sharesLocked: number;
  nextUnlockAt: string | null;
  avgPurchasePrice: number;
  currentPrice: number;
  costBasisCauris: number;
  currentValueCauris: number;
  unrealizedDiffCauris: number;
  unrealizedDiffPct: number;
  portfolioWeightPct: number;
  isAtOrAboveCap: boolean;
}

export interface PortfolioOrderDto {
  id: string;
  seriesId: string;
  seriesTitle: string;
  side: OrderSide;
  shares: number;
  unitPrice: number;
  grossCauris: number;
  feeCauris: number;
  netCauris: number;
  createdAt: string;
}

export interface UserPortfolioDto {
  marketName: string;
  disclaimer: string;
  balanceCauris: number;
  holdingsValueCauris: number;
  totalPortfolioValueCauris: number;
  nextRefillDate: string;
  monthlyRefillCauris: number;
  leaderboardRank: number | null;
  isTeam: boolean;
  excludedSeriesIds: string[];
  positions: PortfolioPositionDto[];
  orders: PortfolioOrderDto[];
  valueHistory: Array<{ dayKey: string; valueCauris: number }>;
}

export async function placeMarketOrder(params: {
  seriesId: string;
  side: OrderSide;
  shares: number;
}): Promise<PlacedOrderResponse> {
  const headers = await getBearerHeaders();
  return requestJson('/api/game/orders', {
    method: 'POST',
    headers,
    body: JSON.stringify(params)
  });
}

export async function fetchUserPortfolio(): Promise<UserPortfolioDto> {
  const headers = await getBearerHeaders();
  return requestJson('/api/game/portfolio', { headers });
}

export type StoryFamily = 'DUO' | 'FOCUS' | 'SAGAS' | 'PORTRAIT';

export interface WatchProgressDto {
  videoId: string;
  watchedSeconds: number;
  durationSeconds: number;
  ratio: number;
  canEvaluate: boolean;
}

export interface UserEvaluationDto {
  videoId: string;
  resonance: number;
  impact: number;
  authenticity: number;
  originality: number;
  meanScore: number;
  editableUntil: string;
  updatedAt: string;
}

export interface SubmittedEvaluationDto {
  evaluationId: string;
  videoId: string;
  seriesId: string;
  family: StoryFamily;
  resonance: number;
  impact: number;
  authenticity: number;
  originality: number;
  meanScore: number;
  weight: number;
  isHolderAtEval: boolean;
  isSuspicious: boolean;
  editableUntil: string;
  caurisAwardedToEvaluator: number;
  dailyEvaluationsRewardedCount: number;
  dailyEvaluationsRewardedMax: number;
  isUpdate: boolean;
}

export interface VideoPublicAveragesDto {
  videoId: string;
  evaluationsCount: number;
  resonance: number | null;
  impact: number | null;
  authenticity: number | null;
  originality: number | null;
  overall: number | null;
}

export async function pingVideoWatchProgress(params: {
  videoId: string;
  seriesId?: string;
  family?: StoryFamily;
  deltaSeconds: number;
  durationSeconds: number;
}): Promise<WatchProgressDto> {
  const headers = await getBearerHeaders();
  return requestJson('/api/game/watch', {
    method: 'POST',
    headers,
    body: JSON.stringify(params)
  });
}

export async function fetchWatchProgressBatch(
  videoIds: string[]
): Promise<Record<string, WatchProgressDto>> {
  if (videoIds.length === 0) return {};
  const headers = await getBearerHeaders();
  const data = await requestJson<{ progress: Record<string, WatchProgressDto> }>(
    `/api/game/watch?videoIds=${encodeURIComponent(videoIds.join(','))}`,
    { headers }
  );
  return data.progress || {};
}

export async function submitFourCriteriaEvaluation(params: {
  videoId: string;
  seriesId: string;
  family: StoryFamily;
  authorUserId?: string;
  resonance: number;
  impact: number;
  authenticity: number;
  originality: number;
}): Promise<SubmittedEvaluationDto> {
  const headers = await getBearerHeaders();
  return requestJson('/api/game/evaluations', {
    method: 'POST',
    headers,
    body: JSON.stringify(params)
  });
}

export async function fetchUserEvaluationsBatch(
  videoIds: string[]
): Promise<Record<string, UserEvaluationDto>> {
  if (videoIds.length === 0) return {};
  const headers = await getBearerHeaders();
  const data = await requestJson<{ evaluations: Record<string, UserEvaluationDto> }>(
    `/api/game/evaluations?videoIds=${encodeURIComponent(videoIds.join(','))}`,
    { headers }
  );
  return data.evaluations || {};
}

export async function fetchPublicVideoAveragesBatch(
  videoIds: string[]
): Promise<Record<string, VideoPublicAveragesDto>> {
  if (videoIds.length === 0) return {};
  const data = await requestJson<{ averages: Record<string, VideoPublicAveragesDto> }>(
    `/api/game/videos/averages?videoIds=${encodeURIComponent(videoIds.join(','))}`
  );
  return data.averages || {};
}

export interface DuoEvaluationStateDto {
  duoId: string;
  evaluationsCount: number;
  userEvaluation: {
    resonance: number;
    impact: number;
    authenticity: number;
    originality: number;
    updatedAt: string;
  } | null;
  publicAverages: {
    resonance: number | null;
    impact: number | null;
    authenticity: number | null;
    originality: number | null;
  };
}

export async function submitDuoEvaluation(params: {
  duoId: string;
  seriesId?: string;
  resonance: number;
  impact: number;
  authenticity: number;
  originality: number;
}): Promise<DuoEvaluationStateDto> {
  const headers = await getBearerHeaders();
  return requestJson('/api/game/duos/evaluate', {
    method: 'POST',
    headers,
    body: JSON.stringify(params)
  });
}

export async function fetchDuoEvaluationsBatch(
  duoIds: string[]
): Promise<Record<string, DuoEvaluationStateDto>> {
  if (duoIds.length === 0) return {};
  const headers = await getBearerHeaders();
  const data = await requestJson<{ duos: Record<string, DuoEvaluationStateDto> }>(
    `/api/game/duos/evaluations?duoIds=${encodeURIComponent(duoIds.join(','))}`,
    { headers }
  );
  return data.duos || {};
}

export async function registerValidatedStoryServer(params: {
  videoId: string;
  seriesId: string;
  family: StoryFamily;
  authorUserId?: string;
  title: string;
  collaboratorsConsented?: boolean;
  isValidated?: boolean;
}): Promise<{
  videoId: string;
  authorCaurisAwarded: number;
  referrerCaurisAwarded: number;
}> {
  const headers = await getBearerHeaders();
  return requestJson('/api/game/stories/validated', {
    method: 'POST',
    headers,
    body: JSON.stringify(params)
  });
}

export type LeaderboardWindow = '7d' | '30d' | 'all';

export interface ScoreBucketDto {
  label: string;
  min: number;
  max: number;
  count: number;
  pct: number;
}

export interface AuthorCriterionDistributionDto {
  key: 'resonance' | 'impact' | 'authenticity' | 'originality';
  label: string;
  average: number | null;
  buckets: ScoreBucketDto[] | null;
}

export interface AuthorDailyEvolutionDto {
  dayKey: string;
  evaluationsCount: number;
  averageScore: number | null;
  caurisEarned: number;
}

export interface AuthorStoryStatsDto {
  videoId: string;
  seriesId: string;
  seriesTitle: string;
  title: string;
  viewsCount: number;
  evaluatorsCount: number;
  minEvaluationsForAverages: number;
  hasEnoughEvaluations: boolean;
  criteriaAverages: {
    resonance: number | null;
    impact: number | null;
    authenticity: number | null;
    originality: number | null;
    overall: number | null;
  };
  distributions: AuthorCriterionDistributionDto[];
  summarySentence: string | null;
  dailyEvolution: AuthorDailyEvolutionDto[];
  caurisEarnedFromEvaluations: number;
  caurisEarnedPublication: number;
  remainingVideoCap: number;
  maxVideoCap: number;
  monthlyStorytellerEarned: number;
  remainingMonthlyCap: number;
  maxMonthlyCap: number;
}

export interface ExpectationLeaderboardEntryDto {
  rank: number;
  seriesId: string;
  family: 'DUO' | 'FOCUS';
  title: string;
  subtitle: string;
  posterUrl: string;
  caurisPlacedTotal: number;
  totalSharesHeld: number;
  currentPrice: number;
  isLaunched: boolean;
  storytellersCount: number;
}

export interface SeriesLeaderboardEntryDto {
  rank: number;
  seriesId: string;
  family: 'DUO' | 'FOCUS';
  title: string;
  subtitle: string;
  posterUrl: string;
  currentPrice: number;
  change24hAbs: number;
  change24hPct: number;
  change7dPct: number;
  storytellersCount: number;
  evaluationsCount: number;
  overallAverage: number | null;
  isLaunched: boolean;
}

export interface DenicheurLeaderboardEntryDto {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  twrPct: number;
  totalPortfolioValueCauris: number;
  activeDaysCount: number;
  firstShareDay: string;
}

export interface LeaderboardsDto {
  marketName: string;
  disclaimer: string;
  globalLaunched: boolean;
  window: LeaderboardWindow;
  expectation: ExpectationLeaderboardEntryDto[];
  series: {
    byPrice: SeriesLeaderboardEntryDto[];
    topGainers24h: SeriesLeaderboardEntryDto[];
  };
  denicheurs: DenicheurLeaderboardEntryDto[];
}

export async function fetchAuthorStoryStats(videoId: string): Promise<AuthorStoryStatsDto> {
  const headers = await getBearerHeaders();
  return requestJson(`/api/game/my-stories/${encodeURIComponent(videoId)}/stats`, { headers });
}

export async function fetchGameLeaderboards(
  window: LeaderboardWindow = 'all'
): Promise<LeaderboardsDto> {
  const headers = await getBearerHeaders();
  return requestJson(`/api/game/leaderboards?window=${encodeURIComponent(window)}`, { headers });
}

