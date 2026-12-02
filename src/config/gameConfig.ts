/**
 * Configuration unique et centralisée du jeu fictif Gbadoo (« Productions »).
 * Toutes les valeurs numériques du cahier des charges résident ici.
 */

export const MARKET_NAME = 'Productions' as const;
export const GAME_DISCLAIMER = 'Jeu : cauris fictifs, aucune valeur réelle' as const;
export const CAURI_SINGULAR = 'cauri' as const;
export const CAURI_PLURAL = 'cauris' as const;
export const GAME_TIMEZONE = 'Africa/Porto-Novo' as const; // UTC+1 (Bénin)

export const GAME_CONFIG = {
  // ── Marché & Cours ───────────────────────────────────────────────────────
  STARTING_PRICE: 10,
  MIN_FLOOR_PRICE: 1,
  DAILY_MAX_CHANGE_RATE: 0.10, // ±10 % max par 24 h
  BAYESIAN_PRIOR_WEIGHT: 20, // lissage 20 × 50
  BAYESIAN_PRIOR_MEAN: 50,
  PARTICIPATION_TARGET_STORYTELLERS: 50, // P = min(1, conteurs / 50)
  MARKET_PRESSURE_MAX: 0.20, // ±20 % max pour D
  MARKET_PRESSURE_WINDOW_DAYS: 14,
  MARKET_PRESSURE_SCALE_CAURIS: 2000, // plancher de normalisation pour éviter la saturation au 1er ordre
  HISTORY_HOURLY_RETENTION_DAYS: 30, // points > 30 j agrégés en résumé journalier
  PRICE_CRON_INTERVAL_MS: 60 * 60 * 1000, // recalcul horaire

  // ── Ordres & Portefeuille ────────────────────────────────────────────────
  MIN_SHARES_PER_ORDER: 1,
  ORDER_FEE_RATE: 0.01, // 1 % brûlé
  MIN_ORDER_FEE_CAURIS: 1, // frais fictifs minimum par ordre
  SELL_LOCK_HOURS: 24,
  MAX_PORTFOLIO_SERIES_SHARE: 0.40, // 40 % max de la valeur pré-ordre hors frais sur une série
  MIN_ADULT_AGE: 18,

  // ── Cauris & Plafonds ────────────────────────────────────────────────────
  INITIAL_SIGNUP_CAURIS: 1000,
  MONTHLY_REFILL_CAURIS: 300,
  EVALUATION_REWARD_CAURIS: 1,
  MAX_REWARDED_EVALS_PER_DAY: 30,
  STORY_VALIDATED_REWARD_CAURIS: 25,
  MAX_REWARDED_STORIES_PER_MONTH: 10,
  REFERRAL_REWARD_CAURIS: 50,
  MAX_REFERRALS_PER_MONTH: 5,

  // ── Gain du conteur sur évaluations reçues ───────────────────────────────
  STORYTELLER_REWARD_TIERS: [
    { minMean: 85, cauris: 3 },
    { minMean: 70, cauris: 2 },
    { minMean: 50, cauris: 1 },
    { minMean: 0, cauris: 0 }
  ] as const,
  MAX_STORYTELLER_CAURIS_PER_VIDEO: 150,
  MAX_STORYTELLER_CAURIS_PER_MONTH: 600,

  // ── Évaluations & Anti-triche ────────────────────────────────────────────
  MIN_WATCH_RATIO: 0.80, // 80 % de visionnage actif obligatoire
  EVAL_EDIT_WINDOW_HOURS: 24,
  YOUNG_ACCOUNT_DAYS: 7,
  YOUNG_ACCOUNT_WEIGHT: 0.5,
  AUTHOR_STATS_MIN_EVALUATIONS: 10,
  IDENTICAL_SCORE_WINDOW: 10,
  IDENTICAL_SCORE_REPEAT_THRESHOLD: 5 // ≥ 5 notes identiques exactes sur les 10 dernières évals => suspect
} as const;

export type EvaluationCriterionKey = 'resonance' | 'impact' | 'authenticity' | 'originality';

export interface EvaluationCriterionMeta {
  key: EvaluationCriterionKey;
  label: string;
  description: string;
}

export const EVALUATION_CRITERIA: readonly EvaluationCriterionMeta[] = [
  {
    key: 'resonance',
    label: 'Résonance',
    description: "je me reconnais dans cette histoire, ou je suis d'accord avec elle."
  },
  {
    key: 'impact',
    label: 'Impact',
    description: "cette histoire m'a fait réfléchir, ou agir, même si je ne suis pas d'accord."
  },
  {
    key: 'authenticity',
    label: 'Authenticité',
    description: "cette histoire m'a semblé vraie."
  },
  {
    key: 'originality',
    label: 'Originalité',
    description: "je n'avais jamais entendu une histoire comme celle-là."
  }
] as const;

export type QuotedSeriesFamily = 'DUO' | 'FOCUS';

export interface QuotedSeriesDefinition {
  id: string;
  family: QuotedSeriesFamily;
  title: string;
  subtitle: string;
  posterUrl: string;
}

/**
 * Les 16 séries cotées sur le « Marché des histoires » :
 * 8 Duocumentaires + 8 Focus. Jamais les Sagas ni les Portraits individuels.
 */
export const QUOTED_SERIES_CATALOG: readonly QuotedSeriesDefinition[] = [
  // 8 Duocumentaires
  {
    id: 'modernite-tradition',
    family: 'DUO',
    title: 'Modernité ‹ › Tradition',
    subtitle: 'Duocumentaire',
    posterUrl: encodeURI('/Posters/Duos/Modernite\u0301 <> Tradition.png')
  },
  {
    id: 'jesus-legba',
    family: 'DUO',
    title: 'Jesus ‹ › Legba',
    subtitle: 'Duocumentaire',
    posterUrl: encodeURI('/Posters/Duos/Jesus <> Legba.png')
  },
  {
    id: 'phd-apprentis',
    family: 'DUO',
    title: 'PhD ‹ › Apprentis',
    subtitle: 'Duocumentaire',
    posterUrl: encodeURI('/Posters/Duos/PhD <> Apprentis.png')
  },
  {
    id: 'blacks-one-wowmen',
    family: 'DUO',
    title: 'Blacks One ‹ › Wowmen',
    subtitle: 'Duocumentaire',
    posterUrl: encodeURI('/Posters/Duos/Blacks One <> Wowmen.png')
  },
  {
    id: 'bambous-irokos',
    family: 'DUO',
    title: 'Bambous ‹ › Irokos',
    subtitle: 'Duocumentaire',
    posterUrl: encodeURI('/Posters/Duos/Bambous <> Irokos.png')
  },
  {
    id: 'horizons-benin',
    family: 'DUO',
    title: 'Horizons ‹ › Benin',
    subtitle: 'Duocumentaire',
    posterUrl: encodeURI('/Posters/Duos/Horizons <> Benin.png')
  },
  {
    id: 'builders-coachs',
    family: 'DUO',
    title: 'Builders ‹ › Coachs',
    subtitle: 'Duocumentaire',
    posterUrl: encodeURI('/Posters/Duos/Builders <> Coachs.jpg')
  },
  {
    id: 'regards-paroles',
    family: 'DUO',
    title: 'Images ‹ › Paroles',
    subtitle: 'Duocumentaire',
    posterUrl: encodeURI('/Posters/Duos/Images <> Paroles.png')
  },
  // 8 Focus
  {
    id: 'fiat-luxe',
    family: 'FOCUS',
    title: 'Fiat Luxe',
    subtitle: 'Focus',
    posterUrl: encodeURI('/Posters/Focus/Fiat Luxe.png?v=2')
  },
  {
    id: 'e-vivi',
    family: 'FOCUS',
    title: 'Dixeat',
    subtitle: 'Focus',
    posterUrl: encodeURI('/Posters/Focus/E Vivi.png?v=2')
  },
  {
    id: 'pour-rire',
    family: 'FOCUS',
    title: 'Fou rire',
    subtitle: 'Focus',
    posterUrl: encodeURI('/Posters/Focus/Fou Rire.png?v=2')
  },
  {
    id: 'cv',
    family: 'FOCUS',
    title: 'Mon Histoire fera le Job',
    subtitle: 'Focus',
    posterUrl: encodeURI('/Posters/Focus/Mon histoire fera le job.png?v=2')
  },
  {
    id: 'votre-honneur',
    family: 'FOCUS',
    title: 'Votre Honneur',
    subtitle: 'Focus',
    posterUrl: encodeURI('/Posters/Focus/Votre Honneur.png?v=3')
  },
  {
    id: 'hoxo',
    family: 'FOCUS',
    title: 'Hoxò',
    subtitle: 'Focus',
    posterUrl: encodeURI('/Posters/Focus/Hoxo\u0300.png?v=3')
  },
  {
    id: 'diasporas',
    family: 'FOCUS',
    title: 'Black To Roots',
    subtitle: 'Focus',
    posterUrl: encodeURI('/Posters/Focus/Diasporas.png?v=3')
  },
  {
    id: 'artistes',
    family: 'FOCUS',
    title: 'Hall des arts',
    subtitle: 'Focus',
    posterUrl: encodeURI('/Posters/Focus/Artistes.png?v=3')
  }
] as const;

export const QUOTED_SERIES_BY_ID: Record<string, QuotedSeriesDefinition> = Object.fromEntries(
  QUOTED_SERIES_CATALOG.map((s) => [s.id, s])
);

export function formatCauris(amount: number, decimals = 0): string {
  const value = Number.isFinite(amount) ? amount : 0;
  const rounded = decimals > 0 ? Number(value.toFixed(decimals)) : Math.round(value);
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(rounded);
  const absVal = Math.abs(rounded);
  const unit = absVal <= 1 ? CAURI_SINGULAR : CAURI_PLURAL;
  return `${formatted} ${unit}`;
}
