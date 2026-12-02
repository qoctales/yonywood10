import React, { useState } from 'react';
import { 
  Award, 
  BookOpen, 
  Sparkles, 
  Star,
  Check, 
  Pause, 
  Volume2, 
  VolumeX 
} from 'lucide-react';
import { TvPlayerIcon, ProfileSoloIcon, FilmReelIcon } from './YonywoodBrandIcons';
import { ShareIcon } from './ShareIcon';
import { VideoCardShareModal } from './VideoCardShareModal';
import { SequenceCreditsModal } from './SequenceCreditsModal';
import { SequenceCredits } from '../types';
import { blockVideo } from '../utils/blockedContent';
import { formatFirstLetterOnly } from '../utils/textFormatters';

export interface UnifiedVideoCardOverlayProps {
  // Identifiant optionnel pour le blocage effectif
  videoId?: string;

  // Haut gauche
  titleBadge: string;
  badgeIcon?: React.ReactNode;
  subBadgeText?: string;
  topLeftSlot?: React.ReactNode;

  // Bas gauche
  displayName: string;
  preserveFullName?: boolean;
  roleSubtitle?: string;

  // Video progress
  videoProgress?: number;

  // Lecteur vidéo en haut à droite
  isPlaying: boolean;
  onTogglePlay: (e?: React.MouseEvent) => void;
  isMuted?: boolean;
  onToggleMute?: () => void;

  // 1. Évaluation (Award - cartes vidéo du feed)
  isCastingPage?: boolean;
  resonanceScore?: number | null;
  onOpenResonance?: () => void;
  canEvaluateVideo?: boolean;
  watchRatio?: number;
  castingScore?: number | null;
  showCastingScore?: boolean;

  // 2. Question (BookOpen)
  questionText?: string;
  onOpenQuestionModal?: () => void; // Si géré en externe

  // 3. Fait (Sparkles)
  factText?: string;
  onOpenFactModal?: () => void; // Si géré en externe

  // 4. Profil (ProfileSoloIcon)
  onOpenProfile?: () => void;

  // 5. Partager (ShareIcon)
  onShare?: () => void;
  isShareCopied?: boolean;

  // 6. Options (...) Signaler & Bloquer
  onReportVideo?: () => void;
  onBlockVideo?: () => void;

  // 7. Générique (FilmReelIcon)
  credits?: SequenceCredits;
  creditsTitle?: string;
  creditsSeriesTitle?: string;
  duoPortraits?: SequenceCredits['duoPortraits'];
  onOpenCredits?: () => void;
  onNavigateToProfile?: (protagonistId: string) => void;
  hideCreditsButton?: boolean;

  // Colonne d'actions personnalisée (ex: boutons de navigation du profil)
  customActionButtons?: React.ReactNode;

  // Enfants optionnels (modales internes spécifiques, etc.)
  children?: React.ReactNode;
}

export const UnifiedVideoCardOverlay: React.FC<UnifiedVideoCardOverlayProps> = ({
  videoId,
  titleBadge,
  badgeIcon,
  subBadgeText,
  topLeftSlot,
  displayName,
  preserveFullName = false,
  roleSubtitle,
  videoProgress = 0,
  isPlaying,
  onTogglePlay,
  isMuted = false,
  onToggleMute,
  isCastingPage = false,
  resonanceScore,
  onOpenResonance,
  canEvaluateVideo,
  watchRatio = 0,
  castingScore,
  showCastingScore = false,
  questionText,
  onOpenQuestionModal,
  factText,
  onOpenFactModal,
  onOpenProfile,
  onShare,
  isShareCopied = false,
  onReportVideo,
  onBlockVideo,
  credits,
  creditsTitle,
  creditsSeriesTitle,
  duoPortraits,
  onOpenCredits,
  onNavigateToProfile,
  hideCreditsButton = false,
  customActionButtons,
  children
}) => {
  const [internalQuestionOpen, setInternalQuestionOpen] = useState(false);
  const [internalFactOpen, setInternalFactOpen] = useState(false);
  const [internalCreditsOpen, setInternalCreditsOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  // Gestion du clic sur Question
  const handleQuestionClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onOpenQuestionModal) {
      onOpenQuestionModal();
    } else {
      setInternalFactOpen(false);
      setInternalQuestionOpen(prev => !prev);
    }
  };

  // Gestion du clic sur Fait
  const handleFactClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onOpenFactModal) {
      onOpenFactModal();
    } else {
      setInternalQuestionOpen(false);
      setInternalFactOpen(prev => !prev);
    }
  };

  // Clic sur l'icône Partager : ouvre la boîte complète Partager / Réseaux / Signaler / Enregistrer
  const handleShareButtonClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onShare) {
      onShare();
    }
    setIsShareModalOpen(true);
  };

  // Prénom ou nom épuré
  const cleanDisplayName = displayName ? displayName.split(' ')[0] : '';

  return (
    <>
      {/* =================================================================== */}
      {/* HAUT GAUCHE : TITRE / THÉMATIQUE / ENTREPRISE (BADGE ÉPURÉ)        */}
      {/* =================================================================== */}
      <div className="absolute top-3.5 left-3.5 z-20 pointer-events-auto max-w-[calc(100%-80px)] flex flex-col items-start gap-1">
        {topLeftSlot ? (
          topLeftSlot
        ) : (
          <>
            <div className="px-3 py-1.5 rounded-full bg-[#0C0A09]/70 backdrop-blur-sm border border-white/20 font-editorial text-xs font-semibold text-white tracking-wide shadow-md flex items-center gap-1.5 truncate max-w-full">
              {badgeIcon && <span className="shrink-0">{badgeIcon}</span>}
              <span className="truncate">{formatFirstLetterOnly(titleBadge)}</span>
            </div>
            {subBadgeText && (
              <div className="px-2.5 py-0.5 rounded-full bg-[#0C0A09]/65 backdrop-blur-sm border border-white/20 text-[10px] sm:text-[10.5px] font-semibold text-[#FFE7A3] tracking-wide shadow-xs flex items-center gap-1 truncate max-w-full">
                <span className="truncate">{subBadgeText}</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* =================================================================== */}
      {/* HAUT DROITE : LECTEUR VIDÉO TÉLÉ VINTAGE (SANS BOUTON MUET ICI)      */}
      {/* =================================================================== */}
      <div 
        className="absolute top-3 sm:top-3.5 right-3 sm:right-3.5 z-20 pointer-events-auto flex items-center"
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        {/* Déclencheur lecteur vidéo officiel TvPlayerIcon en haut à droite */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onTogglePlay(e);
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          className="w-8.5 h-8.5 sm:w-9 sm:h-9 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border border-[#FBF8F4]/25 hover:border-[#9C432A] text-[#FBF8F4] flex items-center justify-center transition-all duration-200 shadow-md cursor-pointer hover:scale-105 active:scale-95 shrink-0"
          title={isPlaying ? 'Mettre en pause' : 'Lire la vidéo'}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-[#FBF8F4] text-[#FBF8F4]" />
          ) : (
            <TvPlayerIcon className="w-5 h-5 text-[#FBF8F4] transition-transform" strokeWidth={1.85} />
          )}
        </button>
      </div>

      {/* =================================================================== */}
      {/* COLONNE D'ACTIONS VERTICALE : Muet, Générique, Question, Évaluation, Profil, Partage */}
      {/* =================================================================== */}
      <div 
        className="absolute right-2.5 sm:right-3.5 top-[56%] sm:top-[58%] -translate-y-1/2 z-30 flex flex-col items-center gap-1.5 sm:gap-2 pointer-events-auto"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        {/* 0. Bouton Muet dans la colonne de droite lorsque la vidéo est en lecture */}
        {isPlaying && onToggleMute && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleMute();
            }}
            className="w-8.5 h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border border-[#FBF8F4]/25 hover:border-[#9C432A] text-[#FBF8F4] flex items-center justify-center transition-all duration-200 shadow-md cursor-pointer hover:scale-105 active:scale-95"
            title={isMuted ? 'Activer le son' : 'Couper le son'}
            aria-label={isMuted ? 'Activer le son' : 'Couper le son'}
          >
            {isMuted ? <VolumeX className="w-4.5 h-4.5" /> : <Volume2 className="w-4.5 h-4.5" />}
          </button>
        )}

        {customActionButtons ? (
          <>
            {customActionButtons}
            {!hideCreditsButton && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onOpenCredits) {
                    onOpenCredits();
                  } else {
                    setInternalCreditsOpen(true);
                  }
                }}
                className="w-8.5 h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border border-[#FBF8F4]/25 hover:border-[#9C432A] text-[#FBF8F4] flex items-center justify-center transition-all duration-200 shadow-md cursor-pointer hover:scale-105 active:scale-95"
                title="Générique"
                aria-label="Générique"
              >
                <FilmReelIcon className="w-5 h-5 text-[#FBF8F4]" strokeWidth={1.85} title="Générique" />
              </button>
            )}
          </>
        ) : (
          <>
            {/* 1. LA QUESTION (BookOpen) */}
            <button
              type="button"
              onClick={handleQuestionClick}
              className={`w-8.5 h-8.5 rounded-xl border flex items-center justify-center transition-all duration-200 shadow-md cursor-pointer hover:scale-105 active:scale-95 ${
                internalQuestionOpen
                  ? 'bg-[#FBF8F4] text-[#9C432A] border-[#9C432A] shadow-md'
                  : 'bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border-[#FBF8F4]/25 hover:border-[#9C432A] text-[#FBF8F4]'
              }`}
              title="Découvrir la question"
            >
              <BookOpen className="w-4.5 h-4.5" strokeWidth={1.85} />
            </button>

            {/* 2. ÉVALUATION (Award - 4 curseurs) */}
            {onOpenResonance && (() => {
              const isEvaluated = resonanceScore !== null && resonanceScore !== undefined;
              const titleText = isEvaluated
                ? `Mon évaluation : ${resonanceScore}/100`
                : 'Évaluer cette histoire';
              return (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenResonance();
                  }}
                  className={`relative w-8.5 h-8.5 rounded-xl border flex items-center justify-center transition-all duration-200 shadow-md cursor-pointer hover:scale-105 active:scale-95 ${
                    isEvaluated
                      ? 'bg-[#9C432A] border-[#9C432A] text-[#FBF8F4] shadow-[0_0_10px_rgba(156,67,42,0.5)]'
                      : 'bg-[#2A1A14]/85 backdrop-blur-sm hover:bg-[#9C432A] border-[#FFE7A3]/60 hover:border-[#9C432A] text-[#FFE7A3]'
                  }`}
                  title={titleText}
                  aria-label={titleText}
                >
                  <Award className="w-4.5 h-4.5 text-current" strokeWidth={1.85} />
                </button>
              );
            })()}

            {/* 3. LE PROFIL (ProfileSoloIcon) */}
            {onOpenProfile && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenProfile();
                }}
                className="w-8.5 h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border border-[#FBF8F4]/25 hover:border-[#9C432A] text-[#FBF8F4] flex items-center justify-center transition-all duration-200 shadow-md cursor-pointer hover:scale-105 active:scale-95"
                title={`Voir le profil`}
              >
                <ProfileSoloIcon className="w-5 h-5 text-[#FBF8F4]" strokeWidth={1.85} />
              </button>
            )}

            {/* 4. GÉNÉRIQUE (Bobine de film) sous le profil, au-dessus du partage */}
            {!hideCreditsButton && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onOpenCredits) {
                    onOpenCredits();
                  } else {
                    setInternalCreditsOpen(true);
                  }
                }}
                className="w-8.5 h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border border-[#FBF8F4]/25 hover:border-[#9C432A] text-[#FBF8F4] flex items-center justify-center transition-all duration-200 shadow-md cursor-pointer hover:scale-105 active:scale-95"
                title="Générique"
                aria-label="Générique"
              >
                <FilmReelIcon className="w-5 h-5 text-[#FBF8F4]" strokeWidth={1.85} title="Générique" />
              </button>
            )}

            {/* 5. PARTAGER (ShareIcon) - Ouvre la modale complète de partage & signalement */}
            <button
              type="button"
              onClick={handleShareButtonClick}
              className={`w-8.5 h-8.5 rounded-xl border flex items-center justify-center transition-all duration-200 shadow-md cursor-pointer hover:scale-105 active:scale-95 ${
                isShareCopied
                  ? 'bg-[#9C432A] border-[#FBF8F4] text-[#FBF8F4]'
                  : 'bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border-[#FBF8F4]/25 hover:border-[#9C432A] text-[#FBF8F4]'
              }`}
              title="Partager ou signaler la vidéo"
            >
              {isShareCopied ? <Check className="w-4.5 h-4.5 text-[#FBF8F4]" strokeWidth={1.9} /> : <ShareIcon className="w-4.5 h-4.5 text-[#FBF8F4]" />}
            </button>
          </>
        )}
      </div>

      {/* =================================================================== */}
      {/* BAS GAUCHE : PRÉNOM / NOM POSITIONNÉ DE FAÇON UNIFORME               */}
      {/* =================================================================== */}
      <div className="absolute bottom-3.5 sm:bottom-4 left-3.5 sm:left-4 z-20 pointer-events-none flex flex-col items-start">
        {displayName ? (
          <h3 className="font-editorial text-base sm:text-lg font-bold text-white tracking-wide leading-tight drop-shadow-md truncate max-w-[170px] sm:max-w-[210px]">
            {preserveFullName ? displayName : cleanDisplayName}
          </h3>
        ) : null}
        {roleSubtitle && (
          <p className="text-[10px] sm:text-xs text-stone-300 font-medium tracking-wide drop-shadow-md truncate mt-0.5">
            {roleSubtitle}
          </p>
        )}
        {/* Hauteur réservée fixe : le nom ne bouge JAMAIS lorsque le curseur apparaît */}
        <div className="h-2 flex items-center mt-1">
          <div 
            className={`w-24 sm:w-28 h-1 bg-white/25 rounded-full overflow-hidden shadow-xs transition-opacity duration-200 ${
              isPlaying ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <div 
              className="h-full bg-white transition-all duration-100 rounded-full"
              style={{ width: `${Math.max(2, Math.min(100, videoProgress))}%` }}
            />
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* BAS DROITE : NOTE MOYENNE EN POURCENTAGE (SI DISPONIBLE)            */}
      {/* =================================================================== */}
      {(showCastingScore || (castingScore !== undefined && castingScore !== null)) &&
        (castingScore ?? resonanceScore) !== null &&
        (castingScore ?? resonanceScore) !== undefined && (
        <div className="absolute bottom-2.5 sm:bottom-3.5 right-2.5 sm:right-3.5 z-20 pointer-events-auto">
          <div 
            className="px-2 sm:px-2.5 py-1 rounded-full bg-[#0C0A09]/70 backdrop-blur-sm border border-white/20 shadow-md flex items-center gap-1 text-white"
            title="Moyenne d'évaluation"
          >
            <Star className="w-3 h-3 text-[#FFE7A3] fill-[#FFE7A3]" />
            <span className="text-[11px] sm:text-xs font-bold text-white tracking-tight">
              {castingScore ?? resonanceScore}%
            </span>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* VOLETS DÉPLIANTS INTERNES : LA QUESTION OU LE FAIT                  */}
      {/* =================================================================== */}
      {internalQuestionOpen && (
        <div 
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-x-3.5 sm:inset-x-4 bottom-14 sm:bottom-16 z-40 bg-[#0C0A09]/85 backdrop-blur-md p-3.5 rounded-2xl border border-white/20 text-white shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-200 pointer-events-auto"
        >
          <div className="flex items-center justify-between pb-1 mb-1.5 border-b border-white/15">
            <span className="text-[10px] sm:text-[11px] font-bold text-[#FFE7A3] uppercase tracking-wider flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              Question posée
            </span>
            <button 
              type="button"
              onClick={() => setInternalQuestionOpen(false)}
              className="text-white/75 hover:text-white text-xs px-1 cursor-pointer"
            >
              Fermer
            </button>
          </div>
          <p className="font-serif italic text-xs sm:text-sm text-white leading-relaxed">
            « {questionText || "Quelle vision singulière ce parcours apporte-t-il au monde ?"} »
          </p>
        </div>
      )}

      {internalFactOpen && (
        <div 
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-x-3.5 sm:inset-x-4 bottom-14 sm:bottom-16 z-40 bg-[#0C0A09]/85 backdrop-blur-md p-3.5 rounded-2xl border border-white/20 text-white shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-200 pointer-events-auto"
        >
          <div className="flex items-center justify-between pb-1 mb-1.5 border-b border-white/15">
            <span className="text-[10px] sm:text-[11px] font-bold text-[#FFE7A3] uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Le fait marquant
            </span>
            <button 
              type="button"
              onClick={() => setInternalFactOpen(false)}
              className="text-white/75 hover:text-white text-xs px-1 cursor-pointer"
            >
              Fermer
            </button>
          </div>
          <p className="text-xs sm:text-sm text-white leading-relaxed font-sans">
            {factText || "Ce passeur de savoir incarne une tradition vivante et une transmission concrète auprès de sa communauté."}
          </p>
        </div>
      )}

      {/* Feedback Toast (signalement / blocage) */}
      {feedbackToast && (
        <div className="absolute inset-x-4 top-16 z-40 bg-[#0C0A09]/90 backdrop-blur-md border border-white/20 text-white px-3 py-2 rounded-xl text-center text-xs shadow-xl animate-in fade-in pointer-events-none">
          {feedbackToast}
        </div>
      )}

      {/* Modale de partage & signalement façon YouTube */}
      <VideoCardShareModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        videoTitle={preserveFullName ? displayName : cleanDisplayName}
        videoId={videoId}
        onReport={() => {
          if (onReportVideo) onReportVideo();
          setFeedbackToast('Vidéo signalée à notre équipe de modération.');
          setTimeout(() => setFeedbackToast(null), 2500);
        }}
        onBlockPerson={() => {
          if (videoId) blockVideo(videoId);
          if (onBlockVideo) onBlockVideo();
          setFeedbackToast('Cette personne a été bloquée. Ses contenus ne vous seront plus proposés.');
          setTimeout(() => setFeedbackToast(null), 2500);
        }}
        onNotInterested={() => {
          if (videoId) blockVideo(videoId);
          if (onBlockVideo) onBlockVideo();
          setFeedbackToast('Cette personne a été bloquée. Ses contenus ne vous seront plus proposés.');
          setTimeout(() => setFeedbackToast(null), 2500);
        }}
        onSaveToList={(saved) => {
          setFeedbackToast(saved ? 'Ajouté à vos mémoires sauvegardées.' : 'Retiré de vos mémoires.');
          setTimeout(() => setFeedbackToast(null), 2500);
        }}
      />

      {/* Modale Générique interne si non gérée en externe */}
      <SequenceCreditsModal
        isOpen={internalCreditsOpen}
        onClose={() => setInternalCreditsOpen(false)}
        title={creditsTitle || formatFirstLetterOnly(titleBadge)}
        seriesTitle={creditsSeriesTitle}
        duoPortraits={duoPortraits}
        credits={
          credits || {
            casting: [
              {
                name: displayName || 'Titulaire du compte',
                roleOrCharacter: roleSubtitle || formatFirstLetterOnly(titleBadge)
              }
            ],
            director: { name: displayName || 'Titulaire du compte' },
            camera: { name: displayName || 'Titulaire du compte' },
            editing: { name: displayName || 'Titulaire du compte' },
            sound: { name: displayName || 'Titulaire du compte' },
            postProduction: []
          }
        }
        onNavigateToProfile={onNavigateToProfile || (onOpenProfile ? () => onOpenProfile() : undefined)}
      />

      {/* Enfants supplémentaires */}
      {children}
    </>
  );
};
