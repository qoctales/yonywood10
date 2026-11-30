import React, { useState, useEffect, useCallback } from 'react';
import { Pause, Scroll, X, Loader2 } from 'lucide-react';
import {
  PLATFORM_ONBOARDING_STEPS,
  PLATFORM_ONBOARDING_STORAGE_KEY,
  PlatformOnboardingPageId,
  PlatformOnboardingStep,
} from '../constants/platformOnboardingContent';
import { TvPlayerIcon } from './YonywoodBrandIcons';
import { StageCarousel3D } from './shared/StageCarousel3D';
import { CardWidthModal } from './shared/CardWidthModal';
import { renderBrandTitle } from './shared/DuocumentairesTitle';
import { episodeVoiceReader } from '../utils/episodeVoiceReader';

export function markPlatformOnboardingSeen(): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(PLATFORM_ONBOARDING_STORAGE_KEY, '1');
    }
  } catch {
    // ignore storage errors
  }
}

export function hasSeenPlatformOnboarding(): boolean {
  try {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem(PLATFORM_ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

export const PlatformOnboardingScreen: React.FC = () => {
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [playingStepId, setPlayingStepId] = useState<PlatformOnboardingPageId | null>(null);
  const [loadingStepId, setLoadingStepId] = useState<PlatformOnboardingPageId | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [papyrusStep, setPapyrusStep] = useState<PlatformOnboardingStep | null>(null);
  const [failedPosterIds, setFailedPosterIds] = useState<Record<string, boolean>>({});

  const activeStep = PLATFORM_ONBOARDING_STEPS[currentIndex] || PLATFORM_ONBOARDING_STEPS[0];

  const stopVoicePlayback = useCallback(() => {
    episodeVoiceReader.stop();
    setPlayingStepId(null);
    setLoadingStepId(null);
    setVoiceError(null);
  }, []);

  useEffect(() => {
    PLATFORM_ONBOARDING_STEPS.forEach((step) => {
      const img = new window.Image();
      img.src = step.posterUrl;
    });
  }, []);

  useEffect(() => {
    return () => {
      episodeVoiceReader.stop();
    };
  }, []);

  useEffect(() => {
    stopVoicePlayback();
  }, [currentIndex, stopVoicePlayback]);

  useEffect(() => {
    if (!activeStep) return;
    const timer = window.setTimeout(() => {
      episodeVoiceReader.preload(
        {
          mode: 'presentation',
          episodeTitle: activeStep.title,
          synopsis: activeStep.papyrusText,
        },
        { cacheOnly: true }
      );
    }, 280);
    return () => window.clearTimeout(timer);
  }, [activeStep]);

  const handleToggleVoice = useCallback(
    (step: PlatformOnboardingStep, idx: number, isCenter: boolean) => {
      if (!isCenter) {
        setCurrentIndex(idx);
        return;
      }

      if (playingStepId === step.id || loadingStepId === step.id) {
        stopVoicePlayback();
        return;
      }

      setVoiceError(null);
      episodeVoiceReader.speak({
        mode: 'presentation',
        episodeTitle: step.title,
        synopsis: step.papyrusText,
        onLoadStart: () => {
          setLoadingStepId(step.id);
          setPlayingStepId(null);
        },
        onStart: () => {
          setLoadingStepId(null);
          setPlayingStepId(step.id);
        },
        onEnd: () => {
          setLoadingStepId(null);
          setPlayingStepId(null);
        },
        onError: (msg) => {
          setLoadingStepId(null);
          setPlayingStepId(null);
          setVoiceError(msg || "La lecture vocale n'est pas disponible.");
        },
      });
    },
    [playingStepId, loadingStepId, stopVoicePlayback]
  );

  return (
    <div className="w-full h-full max-h-full px-3 sm:px-6 pb-4 sm:pb-6 pt-1 overflow-hidden flex flex-col justify-center text-[#1C1917] select-none bg-transparent">
      <div className="flex-1 w-full max-w-4xl mx-auto min-h-0 overflow-hidden flex flex-col justify-center">
        <StageCarousel3D
          items={PLATFORM_ONBOARDING_STEPS}
          currentIndex={currentIndex}
          onIndexChange={(nextIdx) => {
            setCurrentIndex(nextIdx);
          }}
          getKey={(step) => step.id}
          circular={true}
          dragDisabled={Boolean(papyrusStep)}
          showDesktopArrows={false}
          showMobileArrows={false}
          renderCard={(step, idx, { isCenter }) => {
            const isPlayingThis = isCenter && playingStepId === step.id;
            const isLoadingThis = isCenter && loadingStepId === step.id;
            const isAnimatingPoster = isPlayingThis || isLoadingThis;
            const isImageFailed = Boolean(failedPosterIds[step.id]);

            return (
              <div className="relative w-full h-full flex flex-col justify-between p-2.5 sm:p-4 text-white bg-gradient-to-b from-[#2A1A14] via-[#1C1917] to-[#0C0A09] overflow-hidden">
                {!isImageFailed && (
                  <img
                    src={step.posterUrl}
                    alt={step.title}
                    loading={isCenter ? 'eager' : 'lazy'}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedPosterIds((prev) =>
                        prev[step.id] ? prev : { ...prev, [step.id]: true }
                      )
                    }
                    className={`absolute inset-0 w-full h-full object-cover pointer-events-none transition-transform duration-500 ${
                      isAnimatingPoster ? 'animate-poster-kenburns' : 'scale-100'
                    }`}
                  />
                )}

                {isPlayingThis && (
                  <div
                    className="absolute inset-0 pointer-events-none animate-pulse-halo"
                    style={{
                      background:
                        'radial-gradient(circle at 50% 42%, rgba(232, 188, 90, 0.22) 0%, rgba(156, 67, 42, 0.08) 45%, transparent 72%)',
                    }}
                  />
                )}

                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(to bottom, rgba(12, 10, 9, 0.25) 0%, transparent 42%, rgba(12, 10, 9, 0.48) 68%, rgba(12, 10, 9, 0.92) 100%)',
                  }}
                />

                {/* HAUT : Titre à gauche + Télé vintage (lecture vocale) à droite */}
                <div className="relative z-10 flex items-center justify-between gap-1.5 w-full min-w-0">
                  <div className="inline-flex w-fit max-w-[calc(100%-48px)] items-center px-2.5 sm:px-3 py-1 rounded-full bg-[#0C0A09]/70 backdrop-blur-sm border border-white/20 shadow-md">
                    <span className="font-editorial text-[9px] sm:text-xs font-semibold text-white leading-none whitespace-nowrap tracking-[0.02em] select-none truncate">
                      {renderBrandTitle(step.title, 'dark')}
                    </span>
                  </div>

                  <div
                    className="flex items-center gap-1.5 shrink-0"
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleToggleVoice(step, idx, isCenter);
                      }}
                      className={`w-8.5 h-8.5 rounded-xl backdrop-blur-sm border flex items-center justify-center transition-all duration-200 cursor-pointer shadow-md hover:scale-105 active:scale-95 shrink-0 ${
                        isPlayingThis || isLoadingThis
                          ? 'bg-[#9C432A] border-[#FBF8F4]/50 text-[#FBF8F4]'
                          : 'bg-[#2A1A14]/75 hover:bg-[#9C432A] text-[#FBF8F4] border-[#FBF8F4]/25 hover:border-[#9C432A]'
                      }`}
                      title={
                        isLoadingThis
                          ? 'Chargement de la voix...'
                          : isPlayingThis
                            ? 'Mettre en pause'
                            : `Écouter ${step.title}`
                      }
                      aria-label={
                        isLoadingThis
                          ? 'Chargement de la voix'
                          : isPlayingThis
                            ? 'Mettre en pause'
                            : `Écouter ${step.title}`
                      }
                    >
                      {isLoadingThis ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FBF8F4]" />
                      ) : isPlayingThis ? (
                        <Pause className="w-3.5 h-3.5 fill-[#FBF8F4] text-[#FBF8F4]" />
                      ) : (
                        <TvPlayerIcon className="w-5 h-5 text-[#FBF8F4]" strokeWidth={1.85} />
                      )}
                    </button>
                  </div>
                </div>

                {/* BAS : Sous-texte centré légèrement au-dessus du bouton Papyrus */}
                <div
                  className="relative z-10 w-full flex flex-col mt-auto pointer-events-auto"
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  {isCenter && voiceError && (
                    <p
                      role="status"
                      className="text-[10px] font-medium text-[#FFE099] bg-[#0C0A09]/80 border border-[#FFE099]/30 rounded-lg px-2 py-1 leading-tight mb-2 self-center text-center"
                    >
                      {voiceError}
                    </p>
                  )}

                  <p className="w-full text-center text-[9px] min-[375px]:text-[9.5px] sm:text-[11px] font-medium text-[#FBF8F4] leading-snug tracking-[0.015em] whitespace-nowrap truncate drop-shadow-[0_1px_5px_rgba(0,0,0,0.92)] mb-5 sm:mb-7 px-0.5">
                    {step.tagline}
                  </p>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (!isCenter) {
                        setCurrentIndex(idx);
                        return;
                      }
                      setPapyrusStep(step);
                    }}
                    className="self-start w-8.5 h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] text-[#FBF8F4] border border-[#FBF8F4]/25 hover:border-[#9C432A] flex items-center justify-center transition-all duration-200 cursor-pointer shadow-md hover:scale-105 active:scale-95 shrink-0"
                    title="Lire la présentation"
                    aria-label={`Présentation — ${step.title}`}
                  >
                    <Scroll className="w-4 h-4 text-[#FBF8F4]" strokeWidth={1.85} />
                  </button>
                </div>
              </div>
            );
          }}
        />
      </div>

      {/* Modale Papyrus largeur-carte */}
      <CardWidthModal
        isOpen={Boolean(papyrusStep)}
        onClose={() => setPapyrusStep(null)}
        ariaLabel={papyrusStep ? papyrusStep.title : 'Présentation'}
        className="p-4 sm:p-5 space-y-2.5 text-[#1C1917]"
      >
        {papyrusStep && (
          <>
            <div className="flex items-center gap-2 border-b border-stone-200/80 pb-2.5">
              <div className="w-7 h-7 rounded-xl bg-[#9C432A] text-white flex items-center justify-center shrink-0">
                <Scroll className="w-3.5 h-3.5 text-white" />
              </div>
              <h3 className="font-editorial text-xs sm:text-sm font-semibold text-[#1C1917] leading-tight flex-1 min-w-0 truncate">
                {renderBrandTitle(papyrusStep.title, 'light')}
              </h3>
              <button
                type="button"
                onClick={() => setPapyrusStep(null)}
                className="w-7 h-7 rounded-lg hover:bg-[#A2482B]/10 text-[#A2482B] hover:text-[#8A3B22] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Fermer"
                aria-label="Fermer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="text-[#44403C] text-xs sm:text-[13px] leading-relaxed pt-0.5">
              {papyrusStep.papyrusText}
            </p>
          </>
        )}
      </CardWidthModal>
    </div>
  );
};
