import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, X } from 'lucide-react';
import {
  EVALUATION_CRITERIA,
  EvaluationCriterionKey
} from '../../config/gameConfig';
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
  posterUrl,
  onEvaluated
}) => {
  const [scores, setScores] = useState<NullableScores>(INITIAL_NULL_SCORES);
  const [existingEditableUntil, setExistingEditableUntil] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<SubmittedEvaluationDto | null>(null);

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
      ariaLabel="Évaluer cette histoire"
      backdropClassName="bg-[#0C0A09]/75 backdrop-blur-[2px]"
      className="bg-white p-3.5 sm:p-4 space-y-3"
    >
      {/* En-tête : miniature couverture vidéo + titre simple */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-200/80">
        <div className="flex items-center gap-2.5 min-w-0">
          {posterUrl ? (
            <div className="w-8 h-11 sm:w-9 sm:h-12 rounded-lg overflow-hidden border border-stone-200 shadow-xs bg-stone-100 shrink-0">
              <img
                src={posterUrl}
                alt={storyTitle || 'Couverture'}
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
            <h3 className="font-serif text-[13px] sm:text-sm font-bold text-[#2A1A14] leading-tight truncate">
              Évaluer cette histoire
            </h3>
            {storyTitle && (
              <p className="text-[11px] text-[#7A6A63] truncate mt-0.5">{storyTitle}</p>
            )}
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
        <div className="py-3 text-center space-y-2.5">
          <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <p className="text-xs sm:text-sm font-bold text-[#2A1A14]">
            {confirmation.isUpdate ? 'Évaluation mise à jour' : 'Évaluation enregistrée'}
          </p>
          <p className="text-xs text-[#6E6254] tabular-nums">
            {confirmation.meanScore.toFixed(0)} / 100
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 rounded-xl bg-[#2A1A14] hover:bg-[#9C432A] text-white text-xs font-semibold transition cursor-pointer"
          >
            Fermer
          </button>
        </div>
      ) : (
        <>
          {/* 4 critères épurés : Résonance, Impact, Authenticité, Originalité (0 à 100) */}
          <div className="space-y-2.5">
            {EVALUATION_CRITERIA.map((criterion) => {
              const value = scores[criterion.key];
              const isPlaced = value !== null;

              return (
                <div key={criterion.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#2A1A14]">{criterion.label}</span>
                    <span
                      className={`text-[11px] font-bold tabular-nums ${
                        isPlaced ? 'text-[#9C432A]' : 'text-stone-400'
                      }`}
                    >
                      {isPlaced ? `${value} / 100` : '—'}
                    </span>
                  </div>

                  <div className="relative h-5 flex items-center">
                    <div className="w-full h-1.5 rounded-full bg-stone-200 overflow-hidden">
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
                      className="absolute inset-0 w-full h-5 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                    />
                    <div
                      className={`absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-white shadow pointer-events-none ${
                        isPlaced ? 'bg-[#9C432A]' : 'bg-stone-300'
                      }`}
                      style={{ left: `calc(${isPlaced ? value : 50}% - 7px)` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {editWindowExpired && (
            <p className="text-[11px] text-[#6E6254] text-center">
              Évaluation définitive (délai de 24 h écoulé).
            </p>
          )}

          {error && (
            <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1.5">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={!allPlaced || editWindowExpired || submitting}
            onClick={() => void handleSubmit()}
            className="w-full py-2 px-3 rounded-xl bg-[#9C432A] hover:bg-[#2A1A14] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold transition shadow-sm cursor-pointer"
          >
            {submitting
              ? 'Enregistrement...'
              : !allPlaced
                ? 'Placer les 4 curseurs'
                : existingEditableUntil
                  ? 'Mettre à jour'
                  : 'Valider'}
          </button>
        </>
      )}
    </CardWidthModal>
  );
};
