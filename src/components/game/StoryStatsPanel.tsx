import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Eye,
  Lock,
  MessageSquareHeart,
  Sparkles,
  TrendingUp,
  Users,
  X
} from 'lucide-react';
import { formatCauris, GAME_DISCLAIMER } from '../../config/gameConfig';
import { AuthorStoryStatsDto, fetchAuthorStoryStats, GameApiError } from '../../services/gameApi';

interface StoryStatsPanelProps {
  isOpen: boolean;
  videoId: string | null;
  videoTitle?: string;
  onClose: () => void;
}

export const StoryStatsPanel: React.FC<StoryStatsPanelProps> = ({
  isOpen,
  videoId,
  videoTitle,
  onClose
}) => {
  const [stats, setStats] = useState<AuthorStoryStatsDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notRegisteredYet, setNotRegisteredYet] = useState(false);

  useEffect(() => {
    if (!isOpen || !videoId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotRegisteredYet(false);

    fetchAuthorStoryStats(videoId)
      .then((res) => {
        if (!cancelled) {
          setStats(res);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof GameApiError && err.status === 404) {
          setNotRegisteredYet(true);
          setStats(null);
        } else {
          setError(
            err instanceof Error
              ? err.message
              : 'Impossible de charger les statistiques de cette histoire.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, videoId]);

  if (!isOpen || !videoId) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0C0A09]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Statistiques privées de votre histoire"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[88dvh] bg-[#FAF7F2] text-[#2A1A14] rounded-3xl border border-stone-200 shadow-2xl overflow-hidden flex flex-col"
      >
        {/* En-tête */}
        <div className="px-4 py-3 border-b border-stone-200/80 bg-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#9C432A]">
              <Lock className="w-3 h-3" />
              <span>Statistiques privées du conteur</span>
            </div>
            <h2 className="font-serif text-sm sm:text-base font-bold text-[#2A1A14] truncate mt-0.5">
              {stats?.title || videoTitle || 'Votre histoire'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl hover:bg-[#9C432A]/10 text-[#9C432A] flex items-center justify-center shrink-0 cursor-pointer transition"
            aria-label="Fermer les statistiques"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Contenu */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2">
              <div className="w-8 h-8 rounded-full border-2 border-[#9C432A]/25 border-t-[#9C432A] animate-spin" />
              <p className="text-xs text-[#7A6A63]">Chargement de vos statistiques...</p>
            </div>
          ) : notRegisteredYet ? (
            <div className="rounded-2xl bg-white border border-stone-200 p-4 text-center space-y-2">
              <BarChart3 className="w-6 h-6 text-[#9C432A] mx-auto" />
              <p className="text-xs sm:text-sm font-semibold text-[#2A1A14]">
                Aucune donnée reçue pour le moment
              </p>
              <p className="text-xs text-[#6E6254] leading-relaxed">
                Les statistiques détaillées apparaîtront dès les premiers visionnages et
                évaluations de votre histoire.
              </p>
            </div>
          ) : error ? (
            <div className="rounded-2xl bg-white border border-rose-200 p-4 text-center">
              <p className="text-xs sm:text-sm font-medium text-rose-700">{error}</p>
            </div>
          ) : stats ? (
            <>
              {/* Vues, évaluateurs et cauris gagnés */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-white border border-stone-200 p-2.5 text-center">
                  <div className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#7A6A63]">
                    <Eye className="w-3 h-3 text-[#9C432A]" />
                    <span>Vues</span>
                  </div>
                  <div className="text-base sm:text-lg font-bold text-[#2A1A14] tabular-nums mt-0.5">
                    {stats.viewsCount}
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-stone-200 p-2.5 text-center">
                  <div className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#7A6A63]">
                    <Users className="w-3 h-3 text-[#9C432A]" />
                    <span>Évals</span>
                  </div>
                  <div className="text-base sm:text-lg font-bold text-[#2A1A14] tabular-nums mt-0.5">
                    {stats.evaluatorsCount}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#2A1A14] text-[#FBF8F4] p-2.5 text-center">
                  <div className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#E8C97A]">
                    <Sparkles className="w-3 h-3" />
                    <span>Cauris</span>
                  </div>
                  <div className="text-base sm:text-lg font-bold tabular-nums mt-0.5">
                    +{stats.caurisEarnedFromEvaluations}
                  </div>
                </div>
              </div>

              {/* Plafonds restants */}
              <div className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6E6254]">Plafond de cette vidéo</span>
                  <span className="font-bold text-[#2A1A14] tabular-nums">
                    {stats.caurisEarnedFromEvaluations} / {formatCauris(stats.maxVideoCap)} · reste{' '}
                    {formatCauris(stats.remainingVideoCap)}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#9C432A]"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((stats.caurisEarnedFromEvaluations / Math.max(1, stats.maxVideoCap)) * 100)
                      )}%`
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[#6E6254]">Plafond conteur ce mois</span>
                  <span className="font-semibold text-[#2A1A14] tabular-nums">
                    {stats.monthlyStorytellerEarned} / {formatCauris(stats.maxMonthlyCap)} · reste{' '}
                    {formatCauris(stats.remainingMonthlyCap)}
                  </span>
                </div>
                {stats.caurisEarnedPublication > 0 && (
                  <p className="text-[11px] text-[#7A6A63]">
                    Bonus de publication validée déjà crédité : +{formatCauris(stats.caurisEarnedPublication)}
                  </p>
                )}
              </div>

              {/* Lecture neutre et bienveillante + 4 moyennes (seuil 10 évals) */}
              {!stats.hasEnoughEvaluations ? (
                <div className="rounded-2xl bg-amber-50/90 border border-amber-200 p-3.5 space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2A1A14]">
                    <Lock className="w-3.5 h-3.5 text-[#9C432A]" />
                    <span>
                      Moyennes disponibles dès {stats.minEvaluationsForAverages} évaluations
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#6E6254] leading-relaxed">
                    Actuellement {stats.evaluatorsCount} sur {stats.minEvaluationsForAverages}. Par
                    bienveillance et confidentialité, aucune note individuelle ni moyenne partielle
                    n’est affichée avant ce seuil.
                  </p>
                </div>
              ) : (
                <>
                  {stats.summarySentence && (
                    <div className="rounded-2xl bg-[#2A1A14] text-[#FBF8F4] p-3.5 space-y-1">
                      <div className="inline-flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider text-[#E8C97A] font-semibold">
                        <MessageSquareHeart className="w-3.5 h-3.5" />
                        <span>Lecture d’ensemble</span>
                      </div>
                      <p className="text-xs sm:text-sm font-medium leading-relaxed">
                        {stats.summarySentence}
                      </p>
                    </div>
                  )}

                  {/* Moyennes + répartitions 4 tranches */}
                  <div className="space-y-2.5">
                    {stats.distributions.map((dist) => (
                      <div
                        key={dist.key}
                        className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#2A1A14]">{dist.label}</span>
                          <span className="text-xs font-bold text-[#9C432A] tabular-nums">
                            {dist.average !== null ? `${Math.round(dist.average)} / 100` : '—'}
                          </span>
                        </div>

                        {dist.buckets && (
                          <div className="grid grid-cols-4 gap-1.5">
                            {dist.buckets.map((bucket) => (
                              <div
                                key={bucket.label}
                                className="rounded-xl bg-[#FAF7F2] border border-stone-200/80 px-1.5 py-1.5 text-center"
                              >
                                <div className="text-[9.5px] text-[#7A6A63] font-medium">
                                  {bucket.label}
                                </div>
                                <div className="text-[11px] font-bold text-[#2A1A14] tabular-nums mt-0.5">
                                  {Math.round(bucket.pct)} %
                                </div>
                                <div className="text-[9px] text-[#7A6A63] tabular-nums">
                                  ({bucket.count})
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* Évolution jour par jour */}
              {stats.dailyEvolution.length > 0 && (
                <div className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2A1A14]">
                    <TrendingUp className="w-3.5 h-3.5 text-[#9C432A]" />
                    <span>Évolution jour par jour</span>
                  </div>
                  <div className="divide-y divide-stone-100">
                    {stats.dailyEvolution.map((day) => (
                      <div
                        key={day.dayKey}
                        className="py-1.5 flex items-center justify-between text-[11px] tabular-nums"
                      >
                        <span className="font-medium text-[#2A1A14]">{day.dayKey}</span>
                        <span className="text-[#6E6254]">
                          {day.evaluationsCount} éval{day.evaluationsCount > 1 ? 's' : ''}
                          {day.averageScore !== null ? ` · moy. ${Math.round(day.averageScore)}` : ''}
                        </span>
                        <span className="font-semibold text-[#9C432A]">
                          +{day.caurisEarned} {day.caurisEarned > 1 ? 'cauris' : 'cauri'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[10.5px] text-center text-[#7A6A63] leading-relaxed">
                Aucune note individuelle, identité d’évaluateur ou comparaison avec d’autres conteurs
                n’est affichée. {GAME_DISCLAIMER}
              </p>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
