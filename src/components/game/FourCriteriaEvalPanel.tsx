import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, X } from 'lucide-react';
import {
  EVALUATION_CRITERIA,
  EvaluationCriterionKey,
  QUOTED_SERIES_BY_ID
} from '../../config/gameConfig';
import { resolveSeriesById } from '../../data/seriesRegistry';
import { getDimension, getSubcategory } from '../../data/dimensionsData';
import {
  fetchUserEvaluationsBatch,
  GameApiError,
  StoryFamily,
  submitFourCriteriaEvaluation,
  SubmittedEvaluationDto
} from '../../services/gameApi';
import { celestialAudio } from '../../utils/celestialAudio';
import { CardWidthModal } from '../shared/CardWidthModal';

export interface FourCriteriaEvalPanelProps {
  isOpen: boolean;
  onClose: () => void;
  videoId: string;
  seriesId: string;
  family: StoryFamily;
  authorUserId?: string;
  storyTitle?: string;
  seriesTitle?: string;
  posterUrl?: string;
  canEvaluate?: boolean;
  watchRatio?: number;
  onEvaluated?: (result: SubmittedEvaluationDto) => void;
}

type NullableScores = Record<EvaluationCriterionKey, number | null>;

const INITIAL_NULL_SCORES: NullableScores = {
  resonance: null,
  impact: null,
  authenticity: null,
  originality: null
};

export const FourCriteriaEvalPanel: React.FC<FourCriteriaEvalPanelProps> = ({
  isOpen,
  onClose,
  videoId,
  seriesId,
  family,
  authorUserId,
  storyTitle,
  seriesTitle,
  posterUrl,
  onEvaluated
}) => {
  const [scores, setScores] = useState<NullableScores>(INITIAL_NULL_SCORES);
  const [existingEditableUntil, setExistingEditableUntil] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<SubmittedEvaluationDto | null>(null);

  const resolvedSeriesTitle =
    seriesTitle?.trim() ||
    QUOTED_SERIES_BY_ID[seriesId]?.title ||
    resolveSeriesById(seriesId)?.title ||
    getDimension(seriesId)?.label ||
    getSubcategory(seriesId)?.label ||
    (storyTitle && storyTitle.includes(' — ')
      ? storyTitle.split(' — ').slice(1).join(' — ').trim()
      : '') ||
    'Série';

  useEffect(() => {
    if (!isOpen || !videoId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setConfirmation(null);

    void fetchUserEvaluationsBatch([videoId])
      .then((evalMap) => {
        if (cancelled) return;
        const prev = evalMap[videoId];
        if (prev) {
          setScores({
            resonance: prev.resonance,
            impact: prev.impact,
            authenticity: prev.authenticity,
            originality: prev.originality
          });
          setExistingEditableUntil(prev.editableUntil);
        } else {
          setScores(INITIAL_NULL_SCORES);
          setExistingEditableUntil(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setScores(INITIAL_NULL_SCORES);
          setExistingEditableUntil(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, videoId]);

  const allPlaced =
    scores.resonance !== null &&
    scores.impact !== null &&
    scores.authenticity !== null &&
    scores.originality !== null;

  const editWindowExpired = Boolean(
    existingEditableUntil && new Date().toISOString() > existingEditableUntil
  );

  const handleSliderSelect = (key: EvaluationCriterionKey, rawValue: number) => {
    if (editWindowExpired) return;
    const clamped = Math.max(0, Math.min(100, Math.round(rawValue)));
    setScores((prev) => ({ ...prev, [key]: clamped }));
    setError(null);
  };

  const handleSubmit = async () => {
    if (!allPlaced || editWindowExpired || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await submitFourCriteriaEvaluation({
        videoId,
        seriesId,
        family,
        authorUserId,
        resonance: scores.resonance!,
        impact: scores.impact!,
        authenticity: scores.authenticity!,
        originality: scores.originality!
      });
      celestialAudio?.playOrbSelect?.();
      setExistingEditableUntil(res.editableUntil);
      setConfirmation(res);
      onEvaluated?.(res);
    } catch (err) {
      setError(err instanceof GameApiError ? err.message : 'Erreur lors de l’envoi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CardWidthModal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={resolvedSeriesTitle}
      backdropClassName="bg-[#0C0A09]/75 backdrop-blur-[2px]"
      className="bg-white p-3.5 sm:p-4 space-y-2.5"
    >
      {/* En-tête épuré : photo + nom de la série uniquement */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-200/80">
        <div className="flex items-center gap-2.5 min-w-0">
          {posterUrl ? (
            <div className="w-8 h-10 sm:w-9 sm:h-11 rounded-lg overflow-hidden border border-stone-200 shadow-xs bg-stone-100 shrink-0">
              <img
                src={posterUrl}
                alt={resolvedSeriesTitle}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <div className="w-8 h-8 rounded-xl bg-[#9C432A]/12 text-[#9C432A] flex items-center justify-center shrink-0">
              <Award className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <h3 className="font-serif text-xs sm:text-[13px] font-bold text-[#2A1A14] leading-snug line-clamp-2">
              {resolvedSeriesTitle}
            </h3>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded-lg bg-stone-100 hover:bg-[#9C432A]/10 text-[#9C432A] flex items-center justify-center cursor-pointer shrink-0"
          aria-label="Fermer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {loading ? (
        <div className="py-6 flex justify-center">
          <div className="w-6 h-6 rounded-full border-2 border-[#9C432A]/25 border-t-[#9C432A] animate-spin" />
        </div>
      ) : confirmation ? (
        <div className="py-4 text-center space-y-2">
          <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <p className="text-xs sm:text-sm font-bold text-[#2A1A14]">
            {confirmation.isUpdate ? 'Évaluation mise à jour' : 'Évaluation enregistrée'}
          </p>
          <p className="text-[11px] font-semibold text-[#6E6254] tabular-nums">
            {confirmation.meanScore.toFixed(0)}%
          </p>
        </div>
      ) : (
        <>
          {/* 4 critères épurés : Résonance, Impact, Authenticité, Originalité (0 à 100 %) */}
          <div className="space-y-2">
            {EVALUATION_CRITERIA.map((criterion) => {
              const value = scores[criterion.key];
              const isPlaced = value !== null;

              return (
                <div key={criterion.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] sm:text-[11px] font-medium text-[#2A1A14]">
                      {criterion.label}
                    </span>
                    <span
                      className={`text-[10px] sm:text-[10.5px] font-semibold tabular-nums ${
                        isPlaced ? 'text-[#9C432A]' : 'text-stone-400'
                      }`}
                    >
                      {isPlaced ? `${value}%` : '—'}
                    </span>
                  </div>

                  <div className="relative h-3.5 flex items-center">
                    <div className="w-full h-[1.5px] rounded-full bg-stone-200/90 overflow-hidden">
                      {isPlaced && (
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#9C432A] to-[#C89B3C]"
                          style={{ width: `${value}%` }}
                        />
                      )}
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      disabled={editWindowExpired}
                      value={isPlaced ? value : 50}
                      onPointerDown={(e) => {
                        if (!isPlaced && !editWindowExpired) {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const pct = Math.round(
                            ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100
                          );
                          handleSliderSelect(criterion.key, pct);
                        }
                      }}
                      onChange={(e) =>
                        handleSliderSelect(criterion.key, parseInt(e.target.value, 10))
                      }
                      aria-label={criterion.label}
                      className="absolute inset-0 w-full h-4 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                    />
                    <div
                      className={`absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full border-[1.5px] border-white shadow-xs pointer-events-none ${
                        isPlaced ? 'bg-[#9C432A]' : 'bg-stone-300'
                      }`}
                      style={{ left: `calc(${isPlaced ? value : 50}% - 5px)` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {editWindowExpired && (
            <p className="text-[10.5px] text-[#6E6254] text-center">
              Évaluation définitive (délai de 24 h écoulé).
            </p>
          )}

          {error && (
            <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1.5">
              {error}
            </p>
          )}

          <div className="flex justify-center pt-0.5">
            <button
              type="button"
              disabled={!allPlaced || editWindowExpired || submitting}
              onClick={() => void handleSubmit()}
              className="px-6 py-1.5 rounded-full bg-[#9C432A] hover:bg-[#2A1A14] disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10.5px] sm:text-[11px] font-semibold tracking-wide transition shadow-xs cursor-pointer"
            >
              {submitting
                ? 'Enregistrement...'
                : existingEditableUntil
                  ? 'Mettre à jour'
                  : 'Valider'}
            </button>
          </div>
        </>
      )}
    </CardWidthModal>
  );
};
