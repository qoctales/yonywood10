import React, { useState, useEffect, useMemo } from 'react';
import { Award, BookOpen, Check } from 'lucide-react';
import { celestialAudio } from '../utils/celestialAudio';
import { Protagonist } from '../types';
import { formatFirstLetterOnly } from '../utils/textFormatters';
import { renderBrandTitle } from './shared/DuocumentairesTitle';
import { EVALUATION_CRITERIA, EvaluationCriterionKey } from '../config/gameConfig';
import { fetchDuoEvaluationsBatch, submitDuoEvaluation } from '../services/gameApi';

interface ResonanceFaceToFaceCardProps {
  protagonistA: Protagonist;
  protagonistB: Protagonist;
  seriesTitle?: string;
  seriesId?: string;
  duoQuestion?: string;
  duoId?: string;
  isActive?: boolean;
  onNavigateToSlide?: (slideIndex: 0 | 1 | 2) => void;
  onNavigateToPortrait: (protagonistId: string) => void;
}

type NullableDuoScores = Record<EvaluationCriterionKey, number | null>;

const INITIAL_DUO_SCORES: NullableDuoScores = {
  resonance: null,
  impact: null,
  authenticity: null,
  originality: null
};

const DUO_EVAL_STORAGE_PREFIX = 'yonywood_duo_eval:';

function readCachedDuoScores(duoId: string): NullableDuoScores | null {
  try {
    const raw = localStorage.getItem(`${DUO_EVAL_STORAGE_PREFIX}${duoId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NullableDuoScores>;
    if (
      typeof parsed.resonance === 'number' &&
      typeof parsed.impact === 'number' &&
      typeof parsed.authenticity === 'number' &&
      typeof parsed.originality === 'number'
    ) {
      return {
        resonance: parsed.resonance,
        impact: parsed.impact,
        authenticity: parsed.authenticity,
        originality: parsed.originality
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedDuoScores(duoId: string, scores: Record<EvaluationCriterionKey, number>): void {
  try {
    localStorage.setItem(`${DUO_EVAL_STORAGE_PREFIX}${duoId}`, JSON.stringify(scores));
  } catch {
    // ignore storage errors
  }
}

function getProtagonistDisplayName(protagonist: Protagonist): string {
  if (protagonist.firstName?.trim()) return protagonist.firstName.trim();
  const fullName = protagonist.name || '';
  if (!fullName) return '';
  const trimmed = fullName.trim();
  if (/^Chef\s+/i.test(trimmed)) {
    return trimmed.replace(/^Chef\s+/i, '').split(/\s+/)[0] || trimmed;
  }
  if (/^(Père|Soeur|Frère|Dr|Dre|Coach|Maître|Dah)\b/i.test(trimmed)) {
    const parts = trimmed.split(/\s+/);
    return parts.slice(0, 2).join(' ');
  }
  return trimmed.split(/\s+/)[0];
}

export const ResonanceFaceToFaceCard: React.FC<ResonanceFaceToFaceCardProps> = ({
  protagonistA,
  protagonistB,
  seriesTitle,
  seriesId,
  duoQuestion,
  duoId = 'default-duo',
  isActive = true,
  onNavigateToSlide,
  onNavigateToPortrait
}) => {
  const [activeTab, setActiveTab] = useState<'question' | 'evaluate'>('question');
  const [scores, setScores] = useState<NullableDuoScores>(() => readCachedDuoScores(duoId) ?? INITIAL_DUO_SCORES);
  const [hasSubmitted, setHasSubmitted] = useState<boolean>(() => Boolean(readCachedDuoScores(duoId)));
  const [justSaved, setJustSaved] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [evaluationsCount, setEvaluationsCount] = useState<number>(0);

  // Synchroniser quand on change de duo
  useEffect(() => {
    const cached = readCachedDuoScores(duoId);
    setScores(cached ?? INITIAL_DUO_SCORES);
    setHasSubmitted(Boolean(cached));
    setJustSaved(false);
    setEvaluationsCount(0);
  }, [duoId]);

  useEffect(() => {
    if (!isActive || activeTab !== 'evaluate') return;
    let cancelled = false;
    void fetchDuoEvaluationsBatch([duoId])
      .then((map) => {
        if (cancelled) return;
        const entry = map[duoId];
        if (!entry) return;
        setEvaluationsCount(entry.evaluationsCount);
        if (entry.userEvaluation) {
          const next = {
            resonance: entry.userEvaluation.resonance,
            impact: entry.userEvaluation.impact,
            authenticity: entry.userEvaluation.authenticity,
            originality: entry.userEvaluation.originality
          };
          setScores(next);
          setHasSubmitted(true);
          writeCachedDuoScores(duoId, next);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isActive, activeTab, duoId]);

  // Question nettoyée et découpée en mots
  const cleanQuestion = useMemo(() => {
    return (duoQuestion || 'Quelle résonance ce dialogue éveille-t-il en vous\u00A0?')
      .replace(/^[«"'\s]+|[»"'\s]+$/g, '')
      .trim();
  }, [duoQuestion]);

  const words = useMemo(() => cleanQuestion.split(/\s+/), [cleanQuestion]);

  const wordRanges = useMemo(() => {
    let searchPos = 0;
    return words.map((word) => {
      const start = cleanQuestion.indexOf(word, searchPos);
      const effectiveStart = start !== -1 ? start : searchPos;
      const end = effectiveStart + word.length;
      searchPos = end;
      return { word, start: effectiveStart, end };
    });
  }, [cleanQuestion, words]);

  const [revealedCharCount, setRevealedCharCount] = useState<number>(0);

  useEffect(() => {
    setRevealedCharCount(0);
    if (activeTab !== 'question' || !isActive) return;

    const total = cleanQuestion.length;
    if (total === 0) return;

    const timer = setInterval(() => {
      setRevealedCharCount((prev) => {
        if (prev >= total) {
          clearInterval(timer);
          return total;
        }
        return prev + 1;
      });
    }, 25);

    return () => clearInterval(timer);
  }, [cleanQuestion, activeTab, isActive, duoId]);

  const displayNameA = getProtagonistDisplayName(protagonistA);
  const displayNameB = getProtagonistDisplayName(protagonistB);

  const allPlaced =
    scores.resonance !== null &&
    scores.impact !== null &&
    scores.authenticity !== null &&
    scores.originality !== null;

  const handleSliderChange = (key: EvaluationCriterionKey, rawVal: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(rawVal)));
    setScores((prev) => ({ ...prev, [key]: clamped }));
    setJustSaved(false);
  };

  const handleSaveDuo = async () => {
    if (!allPlaced || saving) return;
    setSaving(true);
    const payload = {
      duoId,
      seriesId: seriesId || seriesTitle || 'duo',
      resonance: scores.resonance!,
      impact: scores.impact!,
      authenticity: scores.authenticity!,
      originality: scores.originality!
    };
    writeCachedDuoScores(duoId, {
      resonance: payload.resonance,
      impact: payload.impact,
      authenticity: payload.authenticity,
      originality: payload.originality
    });
    try {
      const updated = await submitDuoEvaluation(payload);
      setEvaluationsCount(updated.evaluationsCount);
    } catch {
      // Sauvegarde locale déjà effectuée
    } finally {
      celestialAudio.playOrbSelect();
      setHasSubmitted(true);
      setJustSaved(true);
      setSaving(false);
    }
  };

  return (
    <div className="relative w-full h-full max-h-full rounded-2xl sm:rounded-3xl overflow-hidden bg-gradient-to-b from-[#A84A2C] via-[#943F24] to-[#7B321B] text-white p-2.5 sm:p-3 md:p-3.5 flex flex-col justify-between select-none border border-[#C86747]/60 shadow-2xl">
      {/* Halo lumineux doux */}
      <div
        className="absolute inset-0 opacity-30 pointer-events-none transition-all duration-300"
        style={{
          background:
            'radial-gradient(circle at 50% 18%, rgba(255, 215, 175, 0.28) 0%, rgba(162, 72, 43, 0) 75%)'
        }}
      />

      {/* SECTION HAUTE : TITRE & VIGNETTES A ET B */}
      <div className="relative z-20 flex-1 flex flex-col justify-between min-h-0 pt-0.5 sm:pt-1 pb-1.5 sm:pb-2">
        <div className="flex items-center justify-center w-full shrink-0 min-w-0 px-1">
          <div className="bg-[#0C0A09]/72 backdrop-blur-sm px-2.5 sm:px-3.5 py-1 rounded-full border border-white/20 shadow-xs max-w-full">
            <span className="font-editorial text-[8px] sm:text-[10px] font-semibold text-white tracking-wide leading-tight block text-center drop-shadow-xs">
              {renderBrandTitle(formatFirstLetterOnly(seriesTitle) || 'Duocumentaires', 'dark')}
            </span>
          </div>
        </div>

        <div className="flex-1 flex items-center justify-around w-full px-1 sm:px-2 my-auto min-h-0 pt-0.5 sm:pt-1">
          {/* Protagoniste A */}
          <div
            onClick={() =>
              onNavigateToSlide ? onNavigateToSlide(0) : onNavigateToPortrait(protagonistA.id)
            }
            className="group flex flex-col items-center cursor-pointer transition-transform active:scale-95"
            title={`Voir et évaluer la vidéo de ${displayNameA}`}
          >
            <div className="relative w-19 sm:w-23 md:w-25 aspect-[3/4] rounded-xl sm:rounded-2xl overflow-hidden border-2 border-white/95 shadow-xl bg-[#0C0A09]/30 group-hover:scale-105 transition-transform">
              <img
                src={protagonistA.photoUrl}
                alt={displayNameA}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover pointer-events-none"
                loading="lazy"
                decoding="async"
              />
            </div>
            <span className="mt-2.5 sm:mt-3 text-[11px] sm:text-xs md:text-[12.5px] font-semibold text-white/95 tracking-tight text-center whitespace-nowrap drop-shadow-xs px-0.5">
              {displayNameA}
            </span>
          </div>

          <div className="flex items-center justify-center px-1 shrink-0 pb-4 sm:pb-5">
            <span className="font-editorial text-lg sm:text-xl md:text-2xl text-white/75 tracking-widest pointer-events-none select-none">
              ‹ ›
            </span>
          </div>

          {/* Protagoniste B */}
          <div
            onClick={() =>
              onNavigateToSlide ? onNavigateToSlide(2) : onNavigateToPortrait(protagonistB.id)
            }
            className="group flex flex-col items-center cursor-pointer transition-transform active:scale-95"
            title={`Voir et évaluer la vidéo de ${displayNameB}`}
          >
            <div className="relative w-19 sm:w-23 md:w-25 aspect-[3/4] rounded-xl sm:rounded-2xl overflow-hidden border-2 border-white/95 shadow-xl bg-[#0C0A09]/30 group-hover:scale-105 transition-transform">
              <img
                src={protagonistB.photoUrl}
                alt={displayNameB}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover pointer-events-none"
                loading="lazy"
                decoding="async"
              />
            </div>
            <span className="mt-2.5 sm:mt-3 text-[11px] sm:text-xs md:text-[12.5px] font-semibold text-white/95 tracking-tight text-center whitespace-nowrap drop-shadow-xs px-0.5">
              {displayNameB}
            </span>
          </div>
        </div>
      </div>

      {/* SECTION BASSE : THÈME OU ÉVALUATION INTERACTIVE DU DUO (4 CURSEURS 0–100 GAUCHE ↔ DROITE) */}
      <div className="relative z-20 w-full shrink-0 pt-0.5 pb-0.5 flex flex-col items-center">
        <div className="w-full h-[215px] sm:h-[245px] md:h-[265px] bg-white text-stone-900 rounded-2xl sm:rounded-3xl p-2.5 sm:p-3.5 md:p-4 shadow-xl border border-white/40 flex flex-col justify-between overflow-hidden">
          <div className="flex items-center justify-between pb-1.5 border-b border-stone-100 shrink-0">
            <span className="text-[10.5px] sm:text-xs uppercase tracking-wider font-semibold text-stone-500">
              {activeTab === 'question' ? 'Thème' : 'Évaluer le duo'}
            </span>

            <div className="flex items-center gap-1.5 bg-stone-100 p-0.5 sm:p-1 rounded-full border border-stone-200">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveTab('question');
                  celestialAudio.playOrbSelect();
                }}
                className={`p-1.5 rounded-full transition-all cursor-pointer ${
                  activeTab === 'question'
                    ? 'bg-[#A2482B] text-white shadow-xs'
                    : 'text-[#A2482B]/75 hover:text-[#A2482B]'
                }`}
                title="Afficher le thème"
                aria-label="Afficher le thème"
              >
                <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveTab('evaluate');
                  celestialAudio.playOrbSelect();
                }}
                className={`p-1.5 rounded-full transition-all cursor-pointer ${
                  activeTab === 'evaluate'
                    ? 'bg-[#A2482B] text-white shadow-xs'
                    : 'text-[#A2482B]/75 hover:text-[#A2482B]'
                }`}
                title="Évaluer la pertinence du duo"
                aria-label="Évaluer la pertinence du duo"
              >
                <Award className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
          </div>

          {activeTab === 'question' ? (
            <div className="flex-1 flex flex-col justify-between pt-1 sm:pt-1.5 pb-0.5 px-1 sm:px-2 overflow-hidden min-h-0">
              <div
                className="flex-1 flex items-center justify-center text-center px-1 sm:px-2 cursor-pointer select-text my-auto min-h-0"
                onClick={() => setRevealedCharCount(cleanQuestion.length)}
                title="Cliquer pour afficher tout le texte immédiatement"
              >
                <p className="font-ui text-[12px] sm:text-[13px] md:text-[13.5px] leading-snug sm:leading-relaxed text-center max-w-[96%] font-light tracking-normal text-stone-700">
                  {wordRanges.map(({ word, start }, wIdx) => (
                    <span
                      key={`q-word-${wIdx}-${word}`}
                      className="inline-block mx-[2px] text-stone-700 font-light"
                    >
                      {word.split('').map((char, cIdx) => {
                        const charGlobalIndex = start + cIdx;
                        const isCharRevealed = charGlobalIndex < revealedCharCount;
                        return (
                          <span
                            key={`c-${cIdx}`}
                            className={`transition-opacity duration-75 ${
                              isCharRevealed ? 'opacity-100' : 'opacity-0'
                            }`}
                          >
                            {char}
                          </span>
                        );
                      })}
                    </span>
                  ))}
                </p>
              </div>
            </div>
          ) : (
            <div
              className="flex-1 flex flex-col justify-between pt-1.5 pb-0.5 min-h-0 overflow-y-auto no-scrollbar"
              onTouchStart={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              {/* Repères gauche (A) et droite (B) */}
              <div className="flex items-center justify-between text-[10px] sm:text-[10.5px] font-semibold shrink-0 px-0.5">
                <span className="truncate max-w-[44%] text-[#9C432A]">{displayNameA}</span>
                {evaluationsCount > 0 && (
                  <span className="text-[9px] font-normal text-stone-400">
                    {evaluationsCount} avis
                  </span>
                )}
                <span className="truncate max-w-[44%] text-right text-[#2A1A14]">{displayNameB}</span>
              </div>

              {/* 4 curseurs fins et épurés gauche ↔ droite entre A et B */}
              <div className="space-y-1.5 sm:space-y-2 my-auto py-0.5">
                {EVALUATION_CRITERIA.map((criterion) => {
                  const val = scores[criterion.key];
                  const isPlaced = val !== null;
                  const fillLeftPct = isPlaced ? Math.min(50, val) : 50;
                  const fillWidthPct = isPlaced ? Math.abs(val - 50) : 0;
                  const favorsLeft = isPlaced && val < 50;

                  return (
                    <div key={criterion.key} className="space-y-1">
                      <div className="flex items-center justify-between text-[9.5px] sm:text-[10px] leading-none tabular-nums">
                        <span className="min-w-[28px] font-semibold text-[#9C432A]">
                          {isPlaced ? `${100 - val}%` : ''}
                        </span>
                        <span className="text-stone-600 font-medium">{criterion.label}</span>
                        <span className="min-w-[28px] text-right font-semibold text-[#2A1A14]">
                          {isPlaced ? `${val}%` : ''}
                        </span>
                      </div>

                      <div className="relative h-3 flex items-center">
                        <div className="w-full h-[2px] rounded-full bg-stone-200/90 relative">
                          <div className="absolute top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2 w-[1.5px] h-1.5 bg-stone-300 rounded-full" />
                          {isPlaced && fillWidthPct > 0 && (
                            <div
                              className={`absolute top-0 bottom-0 rounded-full transition-all duration-75 ${
                                favorsLeft ? 'bg-[#9C432A]' : 'bg-[#2A1A14]'
                              }`}
                              style={{
                                left: `${fillLeftPct}%`,
                                width: `${fillWidthPct}%`
                              }}
                            />
                          )}
                        </div>

                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={isPlaced ? val : 50}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pct = Math.round(
                              ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100
                            );
                            handleSliderChange(criterion.key, pct);
                          }}
                          onChange={(e) =>
                            handleSliderChange(criterion.key, parseInt(e.target.value, 10))
                          }
                          aria-label={`${criterion.label} entre ${displayNameA} et ${displayNameB}`}
                          className="absolute inset-0 w-full h-4 opacity-0 cursor-pointer z-10"
                        />

                        <div
                          className={`absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full border-[1.5px] border-white shadow-xs pointer-events-none transition-transform ${
                            isPlaced
                              ? favorsLeft
                                ? 'bg-[#9C432A]'
                                : 'bg-[#2A1A14]'
                              : 'bg-stone-300'
                          }`}
                          style={{ left: `calc(${isPlaced ? val : 50}% - 5px)` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Bouton de validation fin et centré */}
              <div className="flex justify-center pt-0.5 shrink-0">
                <button
                  type="button"
                  disabled={!allPlaced || saving}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleSaveDuo();
                  }}
                  className={`px-5 py-1 rounded-full text-[10.5px] font-semibold tracking-wide transition inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    justSaved
                      ? 'bg-emerald-700 text-white'
                      : 'bg-[#9C432A] hover:bg-[#2A1A14] text-white'
                  }`}
                >
                  {justSaved ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Validé</span>
                    </>
                  ) : saving ? (
                    <span>Envoi...</span>
                  ) : hasSubmitted ? (
                    <span>Mettre à jour</span>
                  ) : (
                    <span>Valider</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
