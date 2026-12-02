import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, Volume2, VolumeX, X, ArrowRight, Sparkles, MapPin, Award } from 'lucide-react';
import { Protagonist } from '../types';
import { ResonanceModal } from './ResonanceModal';
import { ProfileSoloIcon, TvPlayerIcon } from './YonywoodBrandIcons';
import { UnifiedVideoCardOverlay } from './UnifiedVideoCardOverlay';
import { getStoryEvaluation, EVALUATIONS_UPDATED_EVENT } from '../utils/evaluationService';
import { useActiveVideoWatch } from '../hooks/useActiveVideoWatch';

interface ProtagonistTeaserModalProps {
  protagonist: Protagonist | null;
  storyId?: string;
  topicId?: string;
  onClose: () => void;
  onEnterUniverse: (protagonistId: string) => void;
}

export const ProtagonistTeaserModal: React.FC<ProtagonistTeaserModalProps> = ({
  protagonist,
  storyId,
  topicId,
  onClose,
  onEnterUniverse,
}) => {
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [isResonanceModalOpen, setIsResonanceModalOpen] = useState<boolean>(false);
  const [resonancePct, setResonancePct] = useState<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Fermeture par la touche Échap
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const activeStoryId = protagonist
    ? storyId || protagonist.stories?.[0]?.id || `story-${protagonist.id}`
    : undefined;

  const activeWatch = useActiveVideoWatch({
    videoId: activeStoryId,
    seriesId: topicId || protagonist?.documentaryId || 'portrait',
    family: 'PORTRAIT',
    videoRef,
    isPlaying
  });

  useEffect(() => {
    if (!protagonist || !activeStoryId) return;
    setIsResonanceModalOpen(false);

    const loadResonance = () => {
      const remote = getStoryEvaluation(activeStoryId);
      setResonancePct(remote ? remote.percentage : null);
    };

    loadResonance();
    window.addEventListener(EVALUATIONS_UPDATED_EVENT, loadResonance);
    return () => window.removeEventListener(EVALUATIONS_UPDATED_EVENT, loadResonance);
  }, [protagonist, activeStoryId]);

  if (!protagonist) return null;

  const togglePlay = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setIsPlaying(prev => !prev);
  };

  const toggleMute = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!videoRef.current) return;
    videoRef.current.muted = !videoRef.current.muted;
    setIsMuted(videoRef.current.muted);
  };

  // Video Teaser URL (prioritize story video or standard teaser)
  const teaserVideo = protagonist.stories?.[0]?.videoCoverUrl && protagonist.stories[0].videoCoverUrl.endsWith('.mp4')
    ? protagonist.stories[0].videoCoverUrl
    : '/sample.mp4';

  const posterImg = protagonist.photoUrl || '/assets/duos/chef-koffi.jpg';

  return (
    <div 
      className="fixed inset-0 z-50 bg-[#0C0A09]/85 flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      {/* Container vertical 9:16 standardisé (même gabarit que Matrice Héritage & Lumière) */}
      <div 
        className="group relative rounded-2xl sm:rounded-3xl overflow-hidden bg-[#0C0A09] text-white shadow-2xl border border-white/25 flex flex-col justify-between 
          aspect-[9/16] 
          w-[min(calc(100vw-32px),calc((100dvh-200px)*9/16))] 
          max-w-[280px] sm:max-w-[290px] 
          h-[min(500px,calc(100dvh-200px))] 
          mx-auto shrink-0 select-none animate-in zoom-in-95 duration-200"
      >
        {/* Fond vidéo ou poster */}
        <img
          src={posterImg}
          alt={protagonist.name}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          loading="lazy"
          decoding="async"
        />
        {isPlaying && (
          <video
            ref={videoRef}
            src={teaserVideo}
            autoPlay
            loop
            muted={isMuted}
            playsInline
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          preload="metadata"
          />
        )}

        {/* Voile d'ambiance cinématographique */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0C0A09]/80 via-transparent to-[#0C0A09]/26 pointer-events-none" />

        {/* Overlay standardisé : alignement vertical strict, 6 actions, pas de croix, titre en haut à gauche et prénom épuré en bas à gauche */}
        <UnifiedVideoCardOverlay
          titleBadge={protagonist.role || 'Studio'}
          displayName={protagonist.name}
          isPlaying={isPlaying}
          onTogglePlay={togglePlay}
          isMuted={isMuted}
          onToggleMute={toggleMute}
          resonanceScore={resonancePct}
          canEvaluateVideo={activeWatch.canEvaluate}
          watchRatio={activeWatch.ratio}
          onOpenResonance={() => {
            setIsPlaying(false);
            setIsResonanceModalOpen(true);
          }}
          questionText={protagonist.stories?.[0]?.question || "Quelle vision singulière ce parcours apporte-t-il au monde ?"}
          factText={protagonist.teaserPitch || protagonist.bio || "Passeur d'un savoir vivant transmis à sa communauté."}
          onOpenProfile={() => {
            onClose();
            onEnterUniverse(protagonist.id);
          }}
          onShare={() => {
            if (navigator.clipboard) {
              navigator.clipboard.writeText(window.location.href);
            }
          }}
        >
          {/* Modale d'évaluation 4 critères */}
          <ResonanceModal
            isOpen={isResonanceModalOpen}
            onClose={() => setIsResonanceModalOpen(false)}
            storyId={activeStoryId || `story-${protagonist.id}`}
            topicId={topicId || protagonist.documentaryId || 'portrait'}
            seriesId={topicId || protagonist.documentaryId || 'portrait'}
            family="PORTRAIT"
            personName={protagonist.name}
            posterUrl={protagonist.photoUrl}
            canEvaluate={activeWatch.canEvaluate}
            watchRatio={activeWatch.ratio}
            onRatingSubmitted={(pct) => setResonancePct(pct)}
          />
        </UnifiedVideoCardOverlay>
      </div>
    </div>
  );
};
