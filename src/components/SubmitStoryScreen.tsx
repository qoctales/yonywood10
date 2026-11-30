import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
  Pause,
  Volume2,
  VolumeX,
  Scroll,
  X,
  UploadCloud,
  CheckCircle2,
  Check,
  AtSign,
  Loader2,
  Minus,
  Plus
} from 'lucide-react';
import { ViewScreen } from '../types';
import { STUDIO_PILLARS, StudioPillar, StudioPillarItem } from '../data/studioPillarsData';
import { DOCUMENTARIES } from '../data/mockData';
import { SERIES_REGISTRY, resolveCanonicalSeriesId, resolveSeriesById, SeriesSide } from '../data/seriesRegistry';
import { TvPlayerIcon, CoproductionIrisIcon, NavRetourIcon, NavSuivantIcon } from './YonywoodBrandIcons';
import { LegbaArchButton } from './shared/LegbaArchButton';
import { CardWidthModal } from './shared/CardWidthModal';
import { StageCarousel3D } from './shared/StageCarousel3D';
import {
  addUserCoproduction,
  getUserCoproductions,
  COPRODUCTIONS_UPDATED_EVENT,
  getSeriesStats,
  formatFcfa,
  DEMO_SHARE_UNIT_FCFA
} from '../utils/coproductionService';
import { celestialAudio } from '../utils/celestialAudio';
import { episodeVoiceReader } from '../utils/episodeVoiceReader';
import { renderBrandTitle } from './shared/DuocumentairesTitle';
import { useAuth } from '../services/authContext';
import { trySaveUserVideoSubmission, resolveSubmissionProfileTab } from '../utils/userVideoService';
import { SHOW_CAROUSEL_ARROWS } from '../config/flags';
import { STAGE_CARD_DIMENSIONS_CLASS, STAGE_PERSPECTIVE, STAGE_CENTER_TRANSLATE_Z } from '../config/cardLayout';

const SHOW_TOP_STORIES_BANNER = false;
const SHOW_HIDDEN_STUDIO_PILLARS = false;
const VISIBLE_STUDIO_PILLAR_IDS: StudioPillar['id'][] = ['duos', 'focus', 'soi', 'sagas'];

const VISIBLE_STUDIO_PILLARS: StudioPillar[] = SHOW_HIDDEN_STUDIO_PILLARS
  ? STUDIO_PILLARS
  : VISIBLE_STUDIO_PILLAR_IDS
      .map((id) => STUDIO_PILLARS.find((p) => p.id === id))
      .filter((p): p is StudioPillar => Boolean(p));

export interface TaggedCollaborator {
  id: string;
  name: string;
  handle: string;
  role: string;
  avatarUrl?: string;
}

export interface PlatformMember {
  id: string;
  name: string;
  handle: string;
  role: string;
  avatarUrl?: string;
  category: 'protagoniste' | 'realisation' | 'cadrage' | 'montage' | 'son' | 'tous';
}

export const PLATFORM_MEMBERS: PlatformMember[] = [
  // Réalisation
  { id: 'usr-romeo', name: 'Romeo Nonvide', handle: '@romeo', role: 'Fondateur & Réalisateur', avatarUrl: '/assets/duos/kwame-mensah.jpg', category: 'realisation' },
  { id: 'v-kwame', name: 'Kwame Mensah', handle: '@kwame_m', role: 'Réalisateur & Chef opérateur', avatarUrl: '/assets/duos/kwame-mensah.jpg', category: 'realisation' },
  { id: 'v-amara', name: 'Amara Traoré', handle: '@amara_t', role: 'Documentariste & Réalisatrice', avatarUrl: '/assets/duos/horizons-awa.jpg', category: 'realisation' },
  { id: 'v-helene', name: 'Hélène Saint-Amand', handle: '@helene_sa', role: 'Réalisatrice de création', avatarUrl: '/assets/duos/eleonore-vance.jpg', category: 'realisation' },

  // Cadrage
  { id: 'v-armel', name: 'Armel Hounkpatin', handle: '@armel_h', role: 'Cadreur & Réalisateur documentaire', avatarUrl: '/assets/duos/paroles-armel.jpg', category: 'cadrage' },
  { id: 'v-koffi', name: 'Koffi Badou', handle: '@koffi_b', role: 'Chef opérateur & Cadreur', avatarUrl: '/assets/duos/chef-koffi.jpg', category: 'cadrage' },
  { id: 'v-sarah', name: 'Sarah Lawson', handle: '@sarah_l', role: 'Cadreuse & Documentariste nomade', avatarUrl: '/assets/duos/care-mireille.jpg', category: 'cadrage' },

  // Protagonistes inscrits
  { id: 'p-mahougnon', name: 'Mahougnon Zounon', handle: '@mahougnon_z', role: 'Gardien Legba', avatarUrl: '/assets/duos/mahougnon_esu_portrait_1791701582891.jpg', category: 'protagoniste' },
  { id: 'p-dieudonne', name: 'Dieudonné Dossou', handle: '@dieudonne_d', role: 'Prêtre & Théologien', avatarUrl: '/assets/duos/duo_pere_matthieu_1791655226601.jpg', category: 'protagoniste' },
  { id: 'p-tobi', name: 'Tobi Houndégla', handle: '@tobi_h', role: 'Pêcheur Toffinou (Ganvié)', avatarUrl: '/assets/duos/tobi-houndegla.jpg', category: 'protagoniste' },
  { id: 'p-sika', name: 'Sika Dossou', handle: '@sika_d', role: 'Maître tisserande d’Abomey', avatarUrl: '/assets/duos/care-mireille.jpg', category: 'protagoniste' },
  { id: 'p-senan', name: 'Sénan Agossa', handle: '@senan_a', role: 'Entrepreneure & Innovatrice Aura Tech', avatarUrl: '/assets/duos/horizons-awa.jpg', category: 'protagoniste' },
  { id: 'p-codjo', name: 'Pascal Cossy', handle: '@pascal_c', role: 'Président de « Voir Autrement » & Prêtre Fâ', avatarUrl: '/assets/duos/codjo-blind.jpg', category: 'protagoniste' },
  { id: 'p-malik', name: 'Malik Diop', handle: '@malik_d', role: 'Orateur & Leader d’émancipation', avatarUrl: '/assets/duos/malik-diop.jpg', category: 'protagoniste' },
  { id: 'p-eleonore', name: 'Éléonore Vance', handle: '@eleonore_v', role: 'Oratrice & Souveraineté des femmes', avatarUrl: '/assets/duos/eleonore-vance.jpg', category: 'protagoniste' },
  { id: 'p-mawuna', name: 'Mawuna Houénou', handle: '@mawuna_h', role: 'Passeuse de mémoire & Clairvoyante', avatarUrl: '/assets/duos/mawuna-medium.jpg', category: 'protagoniste' },
  { id: 'p-sayri', name: 'Sayri Quispe', handle: '@sayri_q', role: 'Tisseur des Andes (Pérou)', avatarUrl: '/assets/duos/sayri-quispe.jpg', category: 'protagoniste' },
  { id: 'p-koffi-m', name: 'Koffi Mensah', handle: '@koffi_m', role: 'Maître tisseur traditionnel de Porto-Novo', avatarUrl: '/assets/duos/chef-koffi.jpg', category: 'protagoniste' },
  { id: 'p-kpedetin', name: 'Kpèdétin Houndégla', handle: '@kpedetin_h', role: 'Maître joaillière d’art', avatarUrl: '/assets/duos/researcher-phd.jpg', category: 'protagoniste' },

  // Montage
  { id: 'post-sonia', name: 'Sonia Dossou', handle: '@sonia_d', role: 'Monteuse documentaire', avatarUrl: '/assets/duos/fatou-diallo.jpg', category: 'montage' },
  { id: 'post-malik-sy', name: 'Malik Sy', handle: '@malik_s', role: 'Monteur & Étalonneur', avatarUrl: '/assets/duos/photographer-focus.jpg', category: 'montage' },
  { id: 'post-fatou', name: 'Fatou Diallo', handle: '@fatou_d', role: 'Monteuse & Story Editor', avatarUrl: '/assets/duos/fatou-diallo.jpg', category: 'montage' },
  { id: 'post-senou', name: 'Ayaba Houénou', handle: '@ayaba_h', role: 'Monteuse chef', avatarUrl: '/assets/duos/performers-yede.jpg', category: 'montage' },

  // Son
  { id: 'post-mathieu', name: 'Mathieu Houndé', handle: '@mathieu_h', role: 'Ingénieur du son & Mixeur', avatarUrl: '/assets/duos/athlete-hurdle.jpg', category: 'son' },
  { id: 'post-christian', name: 'Christian Dossou', handle: '@christian_d', role: 'Ingénieur du son & Mixeur', avatarUrl: '/assets/duos/athlete-hurdle.jpg', category: 'son' },
  { id: 'post-dossou', name: 'Dossou Zounon', handle: '@dossou_z', role: 'Sound designer & Compositeur', avatarUrl: '/assets/duos/coach-office.jpg', category: 'son' }
];

export const getSeriesParts = (choice: StudioPillarItem | null): { 
  partA: { id: 'part-a'; name: string; description?: string; posterUrl?: string; number: string }; 
  partB: { id: 'part-b'; name: string; description?: string; posterUrl?: string; number: string };
} => {
  if (!choice) {
    return {
      partA: { id: 'part-a', name: 'Partie 1', description: 'Premier volet de la série', number: 'Partie 1' },
      partB: { id: 'part-b', name: 'Partie 2', description: 'Deuxième volet de la série', number: 'Partie 2' }
    };
  }

  // 1. Chercher d'abord dans le registre officiel des 8 séries (gère aussi <seriesId>__epN et anciens IDs)
  const lookupId = choice.seriesId || choice.id;
  const registrySeries = resolveSeriesById(lookupId);
  if (registrySeries) {
    return {
      partA: {
        id: 'part-a',
        name: registrySeries.partA.name,
        description: registrySeries.partA.description,
        posterUrl: registrySeries.partA.posterUrl,
        number: 'Partie 1'
      },
      partB: {
        id: 'part-b',
        name: registrySeries.partB.name,
        description: registrySeries.partB.description,
        posterUrl: registrySeries.partB.posterUrl,
        number: 'Partie 2'
      }
    };
  }

  // 1b. Utiliser les informations portées directement par l'élément si disponibles
  if (choice.partAName && choice.partBName) {
    return {
      partA: {
        id: 'part-a',
        name: choice.partAName,
        description: choice.partADescription || 'Premier volet de la série',
        posterUrl: choice.partAPosterUrl,
        number: 'Partie 1'
      },
      partB: {
        id: 'part-b',
        name: choice.partBName,
        description: choice.partBDescription || 'Deuxième volet de la série',
        posterUrl: choice.partBPosterUrl,
        number: 'Partie 2'
      }
    };
  }

  // 2. Chercher dans les documentaires officiels
  const canonicalLookupId = resolveCanonicalSeriesId(lookupId) || lookupId;
  const doc = DOCUMENTARIES.find((d) => d.id === canonicalLookupId || d.slug === canonicalLookupId);
  if (doc && doc.universes && doc.universes.length >= 2) {
    return {
      partA: {
        id: 'part-a',
        name: doc.universes[0].name,
        description: doc.universes[0].tagline || doc.universes[0].description,
        number: 'Partie 1'
      },
      partB: {
        id: 'part-b',
        name: doc.universes[1].name,
        description: doc.universes[1].tagline || doc.universes[1].description,
        number: 'Partie 2'
      }
    };
  }

  // 2. Découpage du titre s'il contient un séparateur de diptyque (‹ › ou < >)
  const title = choice.title;
  if (title.includes('‹ ›') || title.includes('< >')) {
    const rawParts = title.split(/‹ ›|< >/).map((s) => s.trim()).filter(Boolean);
    if (rawParts.length >= 2) {
      return {
        partA: {
          id: 'part-a',
          name: rawParts[0],
          description: 'Premier univers du diptyque',
          number: 'Partie 1'
        },
        partB: {
          id: 'part-b',
          name: rawParts[1],
          description: 'Deuxième univers en miroir',
          number: 'Partie 2'
        }
      };
    }
  }

  return {
    partA: {
      id: 'part-a',
      name: `${title} (Volet 1)`,
      description: 'Volet initial de la thématique',
      number: 'Partie 1'
    },
    partB: {
      id: 'part-b',
      name: `${title} (Volet 2)`,
      description: 'Volet miroir et dialogue',
      number: 'Partie 2'
    }
  };
};

export const getCardDurationLabel = (item: StudioPillar | StudioPillarItem | null, pillar?: StudioPillar | null): string => {
  if (!item) return '2 minutes 56 maximum';
  const id = item.id.toLowerCase();
  const pillarId = pillar?.id?.toLowerCase();

  if (id === 'focus' || pillarId === 'focus' || id.startsWith('topic-')) {
    return '2 minutes 56 maximum';
  }
  if (id === 'teaser' || id === 'teaser-libre' || pillarId === 'teaser') {
    return '16 secondes maximum';
  }
  if (id === 'duos' || pillarId === 'duos') {
    return '2 minutes 56 maximum';
  }
  if (id === 'soi' || pillarId === 'soi' || id.startsWith('soi-') || id.startsWith('portrait-') || id.startsWith('initiative-')) {
    return '2 minutes 56 maximum';
  }
  if (id === 'sagas' || id === 'spots' || pillarId === 'sagas' || pillarId === 'spots' || id.startsWith('saga-') || id.startsWith('spot-')) {
    return '2 minutes 56 maximum';
  }
  if (
    id === 'itinerant' || 
    pillarId === 'itinerant' || 
    id.startsWith('cat-') || 
    id.startsWith('sagesses-') || 
    id.startsWith('territoires-') || 
    id.startsWith('expertises-') || 
    id.startsWith('personnalites-') || 
    id.startsWith('epreuves-') || 
    id.startsWith('ps-') || 
    id.startsWith('projets-') || 
    id.startsWith('liens-')
  ) {
    return '32 secondes maximum';
  }
  if (id === 'organisations' || pillarId === 'organisations' || id.startsWith('lum-')) {
    return '8 secondes maximum';
  }

  const badge = ((item as any).durationBadge || '').toLowerCase();
  if (badge.includes('16')) return '16 secondes maximum';
  if (badge.includes('32')) return '32 secondes maximum';
  if (badge.includes('8')) return '8 secondes maximum';
  if (badge.includes('2 min') || badge.includes('2:56') || badge.includes('2 minutes')) return '2 minutes 56 maximum';

  return '2 minutes 56 maximum';
};

interface CollaboratorMentionInputProps {
  label: string;
  sublabel: string;
  category: 'protagoniste' | 'realisation' | 'cadrage' | 'montage' | 'son';
  tagged: TaggedCollaborator[];
  onAdd: (collaborator: TaggedCollaborator) => void;
  onRemove: (id: string) => void;
  placeholder: string;
}

const CollaboratorMentionInput: React.FC<CollaboratorMentionInputProps> = ({
  label,
  sublabel,
  category,
  tagged,
  onAdd,
  onRemove,
  placeholder,
}) => {
  const [inputValue, setInputValue] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const query = inputValue.replace(/^@/, '').toLowerCase().trim();

  const suggestions = PLATFORM_MEMBERS.filter((member) => {
    if (tagged.some((t) => t.id === member.id)) return false;
    if (!query) {
      return member.category === category || member.category === 'tous';
    }
    return (
      member.name.toLowerCase().includes(query) ||
      member.handle.toLowerCase().includes(query) ||
      member.role.toLowerCase().includes(query)
    );
  }).slice(0, 5);

  const handleSelect = (member: PlatformMember) => {
    onAdd({
      id: member.id,
      name: member.name,
      handle: member.handle,
      role: member.role,
      avatarUrl: member.avatarUrl,
    });
    setInputValue('');
    setWarningMessage(null);
    setIsFocused(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (suggestions.length > 0) {
        handleSelect(suggestions[0]);
      } else if (inputValue.trim()) {
        setWarningMessage('Seules les personnes inscrites sur la plateforme peuvent être identifiées avec le @.');
        setTimeout(() => setWarningMessage(null), 3500);
      }
    }
  };

  return (
    <div ref={containerRef} className="space-y-1.5 relative">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-stone-800">
          {label}
        </label>
        <span className="text-[11px] text-stone-400 font-normal">
          {sublabel}
        </span>
      </div>

      {tagged.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-1">
          {tagged.map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center gap-1.5 pl-2 pr-2.5 py-1 rounded-xl bg-stone-100 border border-stone-200 text-xs text-stone-800 shadow-xs"
            >
              {item.avatarUrl ? (
                <img
                  src={item.avatarUrl}
                  alt={item.name}
                  className="w-4 h-4 rounded-full object-cover shrink-0"
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <span className="w-4 h-4 rounded-full bg-[#A2482B]/15 text-[#A2482B] flex items-center justify-center text-[9px] font-bold shrink-0">
                  {item.name.charAt(0)}
                </span>
              )}
              <span className="font-semibold text-[#A2482B]">{item.handle}</span>
              <span className="text-stone-600 text-[11px] truncate max-w-[110px]">
                {item.name}
              </span>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                className="w-3.5 h-3.5 rounded-full hover:bg-stone-200 text-stone-400 hover:text-stone-700 flex items-center justify-center transition-colors cursor-pointer ml-0.5"
                title="Retirer"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-stone-400">
          <AtSign className="w-4 h-4 text-stone-400" />
        </div>
        <input
          type="text"
          value={inputValue}
          onChange={(e) => {
            setInputValue(e.target.value);
            if (warningMessage) setWarningMessage(null);
          }}
          onFocus={() => setIsFocused(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full pl-9 pr-3 py-2 sm:py-2.5 rounded-xl bg-white border border-stone-300 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-1.5 focus:ring-[#A2482B] focus:border-[#A2482B] transition-all shadow-xs"
        />
      </div>

      {warningMessage && (
        <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200/70 px-2.5 py-1 rounded-lg">
          ⚠️ {warningMessage}
        </p>
      )}

      {isFocused && suggestions.length > 0 && (
        <div className="absolute top-full left-0 right-0 z-50 mt-1 bg-white rounded-xl shadow-xl border border-stone-200 py-1 max-h-52 overflow-y-auto">
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400 border-b border-stone-100">
            Membres inscrits sur la plateforme
          </div>
          {suggestions.map((member) => (
            <button
              key={member.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelect(member);
              }}
              className="w-full px-2.5 py-1.5 text-left flex items-center gap-2.5 hover:bg-stone-50 cursor-pointer transition-colors"
            >
              {member.avatarUrl ? (
                <img
                  src={member.avatarUrl}
                  alt={member.name}
                  className="w-6 h-6 rounded-full object-cover shrink-0"
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <span className="w-6 h-6 rounded-full bg-[#A2482B]/15 text-[#A2482B] flex items-center justify-center text-xs font-bold shrink-0">
                  {member.name.charAt(0)}
                </span>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-xs text-stone-900 truncate">
                    {member.name}
                  </span>
                  <span className="text-[11px] font-medium text-[#A2482B]">
                    {member.handle}
                  </span>
                </div>
                <div className="text-[10px] text-stone-500 truncate">
                  {member.role}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

interface SubmitStoryScreenProps {
  preselectedDocumentaryId?: string;
  initialPillarId?: string;
  initialCastingCategoryId?: string;
  initialFinalChoiceId?: string;
  initialPartId?: 'part-a' | 'part-b';
  onNavigate: (screen: ViewScreen) => void;
}

export const SubmitStoryScreen: React.FC<SubmitStoryScreenProps> = ({
  preselectedDocumentaryId,
  initialPillarId,
  initialCastingCategoryId,
  initialFinalChoiceId,
  initialPartId,
  onNavigate
}) => {
  const { currentUser } = useAuth();

  // 1. Niveau 0 : Choix entre Duocumentaires et Focus
  const [selectedPillarIndex, setSelectedPillarIndex] = useState(0);
  const [activePillar, setActivePillar] = useState<StudioPillar | null>(null);

  // 2. Niveau 1 : Catégories au sein de la porte
  const [selectedCategoryIndex, setSelectedCategoryIndex] = useState(0);

  // 2b. Niveau intermédiaire (séries Duocumentaires) : choix du côté (A ou B) avant les questions
  const [activeCastingCategory, setActiveCastingCategory] = useState<StudioPillarItem | null>(null);
  const [selectedSeriesSide, setSelectedSeriesSide] = useState<'part-a' | 'part-b' | null>(null);
  const [selectedSideIndex, setSelectedSideIndex] = useState(0);

  // 3. Niveau 2 : les 4 questions de la série (ou sous-catégories Casting)
  const [selectedSubThemeIndex, setSelectedSubThemeIndex] = useState(0);

  // 4. Choix final sélectionné -> déclenche l'affichage du Duo de vidéos
  const [selectedFinalChoice, setSelectedFinalChoice] = useState<StudioPillarItem | null>(null);

  // 5. Média vidéo ou audio en arrière-plan
  const [playingCardId, setPlayingCardId] = useState<string | null>(null);
  const [isAudioLoading, setIsAudioLoading] = useState<boolean>(false);
  const [typingCardId, setTypingCardId] = useState<string | null>(null);
  const [typingQuestionProgress, setTypingQuestionProgress] = useState<number>(1);
  const [isMuted, setIsMuted] = useState(true);

  // 6. Modale Synopsis (Papyrus) - largeur ajustée à la carte vidéo
  const [synopsisModalItem, setSynopsisModalItem] = useState<StudioPillar | StudioPillarItem | null>(null);
  const [seriesReminderView, setSeriesReminderView] = useState<'series' | 'side'>('series');
  const [isSynopsisModalPlaying, setIsSynopsisModalPlaying] = useState(false);
  const [isSynopsisModalLoading, setIsSynopsisModalLoading] = useState(false);
  const [coproduceModalSeriesId, setCoproduceModalSeriesId] = useState<string | null>(null);
  const [coproduceShares, setCoproduceShares] = useState<number>(1);
  const [coproducedSeriesIds, setCoproducedSeriesIds] = useState<Set<string>>(() =>
    new Set(getUserCoproductions().map((c) => resolveCanonicalSeriesId(c.seriesId) || c.seriesId))
  );

  useEffect(() => {
    const syncCoproductions = () => {
      setCoproducedSeriesIds(
        new Set(getUserCoproductions().map((c) => resolveCanonicalSeriesId(c.seriesId) || c.seriesId))
      );
    };
    window.addEventListener('storage', syncCoproductions);
    window.addEventListener(COPRODUCTIONS_UPDATED_EVENT, syncCoproductions);
    return () => {
      window.removeEventListener('storage', syncCoproductions);
      window.removeEventListener(COPRODUCTIONS_UPDATED_EVENT, syncCoproductions);
    };
  }, []);

  // 7. Écran direct sur la plateforme : Télécharger sa vidéo (NON MODAL)
  const [isUploadScreenActive, setIsUploadScreenActive] = useState(false);
  const [uploadSuccessToast, setUploadSuccessToast] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [selectedPartId, setSelectedPartId] = useState<'part-a' | 'part-b'>('part-a');
  const [selectedFocusRole, setSelectedFocusRole] = useState<string>('');
  const [spotCompanyName, setSpotCompanyName] = useState<string>('');
  const [spotCardTitle, setSpotCardTitle] = useState<string>('');
  const [spotSubjectText, setSpotSubjectText] = useState<string>('');
  const [creditsProtagonistes, setCreditsProtagonistes] = useState<TaggedCollaborator[]>([]);
  const [creditsRealisation, setCreditsRealisation] = useState<TaggedCollaborator[]>([]);
  const [creditsCadrage, setCreditsCadrage] = useState<TaggedCollaborator[]>([]);
  const [creditsMontage, setCreditsMontage] = useState<TaggedCollaborator[]>([]);
  const [creditsSon, setCreditsSon] = useState<TaggedCollaborator[]>([]);
  const [duoPreviewVideo, setDuoPreviewVideo] = useState<'upload' | 'expert' | null>(null);

  // 8. Toast d'information
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // 9. Gestures tactiles rapides et fluides (Carrousel Niveau 1/2)
  const touchStartXRef = useRef<number>(0);
  const touchStartYRef = useRef<number>(0);
  const touchStartTimeRef = useRef<number>(0);
  const isDraggingRef = useRef<boolean>(false);
  const didDragRef = useRef<boolean>(false);
  const [dragOffset, setDragOffset] = useState<number>(0);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  };

  const stopVoicePlayback = useCallback(() => {
    episodeVoiceReader.stop();
    setIsAudioLoading(false);
    setPlayingCardId(null);
    setTypingCardId(null);
    setTypingQuestionProgress(1);
    setIsSynopsisModalPlaying(false);
    setIsSynopsisModalLoading(false);
  }, []);

  const closeSynopsisModal = useCallback(() => {
    stopVoicePlayback();
    setSynopsisModalItem(null);
    setSeriesReminderView('series');
  }, [stopVoicePlayback]);

  useEffect(() => {
    return () => {
      episodeVoiceReader.stop();
    };
  }, []);

  useEffect(() => {
    if (!playingCardId) return;
    if (
      !activePillar ||
      (activePillar.id !== 'duos' && activePillar.id !== 'focus' && activePillar.id !== 'soi' && activePillar.id !== 'sagas' && activePillar.id !== 'spots') ||
      selectedFinalChoice ||
      isUploadScreenActive
    ) {
      stopVoicePlayback();
    }
  }, [playingCardId, activePillar, selectedFinalChoice, isUploadScreenActive, stopVoicePlayback]);

  // Pré-sélection éventuelle venant d'une série documentaire externe
  useEffect(() => {
    if (preselectedDocumentaryId) {
      const duoPillar = VISIBLE_STUDIO_PILLARS.find(p => p.id === 'duos');
      if (duoPillar) {
        setActivePillar(duoPillar);
        setActiveCastingCategory(null);
        setSelectedSeriesSide(null);
        setSelectedSideIndex(0);
        setSelectedFinalChoice(null);
        const canonicalId = resolveCanonicalSeriesId(preselectedDocumentaryId) || preselectedDocumentaryId;
        const matchIdx = duoPillar.items.findIndex(
          it => it.id === canonicalId || it.seriesId === canonicalId
        );
        if (matchIdx >= 0) setSelectedCategoryIndex(matchIdx);
      }
    }
  }, [preselectedDocumentaryId]);

  // Restauration de l'état précédent après un retour depuis la sélection des vidéastes
  useEffect(() => {
    if (initialFinalChoiceId) {
      let foundPillar = VISIBLE_STUDIO_PILLARS.find(p => p.id === initialPillarId);
      let foundCastingCat: StudioPillarItem | undefined;
      let foundItem: StudioPillarItem | undefined;

      for (const pillar of VISIBLE_STUDIO_PILLARS) {
        for (const item of pillar.items) {
          if (item.id === initialFinalChoiceId) {
            foundItem = item;
            if (!foundPillar) foundPillar = pillar;
            break;
          }
          if (item.subCategories) {
            for (const sub of item.subCategories) {
              if (sub.id === initialFinalChoiceId) {
                foundItem = sub;
                foundCastingCat = item;
                if (!foundPillar) foundPillar = pillar;
                break;
              }
            }
          }
        }
        if (foundItem) break;
      }

      if (foundPillar) setActivePillar(foundPillar);
      if (foundCastingCat) setActiveCastingCategory(foundCastingCat);
      if (foundItem) setSelectedFinalChoice(foundItem);
      if (initialPartId) {
        setSelectedSeriesSide(initialPartId);
        setSelectedPartId(initialPartId);
      } else if (foundPillar?.id === 'duos' && foundCastingCat) {
        setSelectedSeriesSide('part-a');
      }
    }
  }, [initialFinalChoiceId, initialPillarId, initialCastingCategoryId, initialPartId]);

  // Détermination du niveau hiérarchique actif
  const activeRegistrySeries =
    activePillar?.id === 'duos' && activeCastingCategory
      ? resolveSeriesById(activeCastingCategory.seriesId || activeCastingCategory.id)
      : undefined;
  const isLevel0 = !activePillar && !selectedFinalChoice;
  const isLevel1 = activePillar !== null && !activeCastingCategory && !selectedFinalChoice;
  const isSideSelectionLevel = Boolean(
    activeRegistrySeries &&
    activeCastingCategory &&
    !selectedSeriesSide &&
    !selectedFinalChoice
  );
  const isLevel2 =
    (activePillar?.id === 'duos' || activePillar?.id === 'focus' || activePillar?.id === 'soi' || activePillar?.id === 'itinerant') &&
    activeCastingCategory !== null &&
    !isSideSelectionLevel &&
    !selectedFinalChoice;
  const isTrailerSynopsisModal = Boolean(
    synopsisModalItem &&
      ((isLevel1 && (activePillar?.id === 'focus' || activePillar?.id === 'duos' || activePillar?.id === 'soi' || activePillar?.id === 'sagas' || activePillar?.id === 'spots')) ||
        (isSideSelectionLevel && activePillar?.id === 'duos'))
  );
  const isEpisodeSeriesReminderModal = Boolean(
    synopsisModalItem &&
      isLevel2 &&
      (activePillar?.id === 'duos' || activePillar?.id === 'focus') &&
      activeCastingCategory
  );

  useEffect(() => {
    if (!isTrailerSynopsisModal || !synopsisModalItem?.subtitle) return;
    episodeVoiceReader.preload(
      {
        mode: 'trailer',
        synopsis: synopsisModalItem.subtitle,
      },
      { cacheOnly: true }
    );
  }, [isTrailerSynopsisModal, synopsisModalItem]);

  const handleToggleSynopsisModalVoice = useCallback(() => {
    if (!synopsisModalItem?.subtitle) return;
    if (isSynopsisModalPlaying || isSynopsisModalLoading) {
      stopVoicePlayback();
      return;
    }

    stopVoicePlayback();
    episodeVoiceReader.speak({
      mode: 'trailer',
      synopsis: synopsisModalItem.subtitle,
      onLoadStart: () => {
        setIsSynopsisModalLoading(true);
        setIsSynopsisModalPlaying(false);
      },
      onStart: () => {
        setIsSynopsisModalLoading(false);
        setIsSynopsisModalPlaying(true);
      },
      onEnd: () => {
        setIsSynopsisModalLoading(false);
        setIsSynopsisModalPlaying(false);
      },
      onError: (msg) => {
        setIsSynopsisModalLoading(false);
        setIsSynopsisModalPlaying(false);
        showToast(msg || "La lecture vocale n'est pas disponible.");
      },
    });
  }, [synopsisModalItem, isSynopsisModalPlaying, isSynopsisModalLoading, stopVoicePlayback]);

  const chosenSeriesSide: SeriesSide | null =
    activeRegistrySeries && selectedSeriesSide
      ? selectedSeriesSide === 'part-a'
        ? activeRegistrySeries.partA
        : activeRegistrySeries.partB
      : null;

  const sideSelectionItems: StudioPillarItem[] = useMemo(() => {
    if (!activeRegistrySeries || !activeCastingCategory) return [];
    return [activeRegistrySeries.partA, activeRegistrySeries.partB].map((side) => ({
      id: side.id,
      seriesId: activeRegistrySeries.id,
      title: side.name,
      subtitle: side.description,
      posterUrl: side.posterUrl,
      videoUrl: activeCastingCategory.videoUrl,
    }));
  }, [activeRegistrySeries, activeCastingCategory]);

  // Liste et index actifs selon le niveau
  const currentList: (StudioPillar | StudioPillarItem)[] = isSideSelectionLevel
    ? sideSelectionItems
    : isLevel2
      ? (activeCastingCategory?.subCategories || [])
      : isLevel1
        ? activePillar.items
        : VISIBLE_STUDIO_PILLARS;

  const currentIndex = isSideSelectionLevel
    ? selectedSideIndex
    : isLevel2
      ? selectedSubThemeIndex
      : isLevel1
        ? selectedCategoryIndex
        : selectedPillarIndex;

  const setCurrentIndex = isSideSelectionLevel
    ? setSelectedSideIndex
    : isLevel2
      ? setSelectedSubThemeIndex
      : isLevel1
        ? setSelectedCategoryIndex
        : setSelectedPillarIndex;

  const buildEpisodeVoiceConfig = useCallback(
    (item: StudioPillarItem, isPortraitItem: boolean) => {
      const cleanLabel =
        item.badge && !/^question\b/i.test(item.badge) ? item.badge : undefined;
      return {
        mode: 'episode' as const,
        episodeLabel: isPortraitItem ? undefined : cleanLabel,
        episodeTitle: isPortraitItem ? item.title : item.episodeTitle,
        question: item.question,
      };
    },
    []
  );

  // Préchargement léger (250 ms) sur la carte audio active centrée (série, côté, Focus, Portrait ou question)
  useEffect(() => {
    if (selectedFinalChoice || isUploadScreenActive) return;
    if (activePillar?.id !== 'duos' && activePillar?.id !== 'focus' && activePillar?.id !== 'soi' && activePillar?.id !== 'sagas' && activePillar?.id !== 'spots') return;
    const activeItem = currentList[currentIndex] as StudioPillarItem | undefined;
    if (!activeItem) return;

    const isPortraitQuestion = isLevel2 && activePillar?.id === 'soi';
    const isFocusQuestion = isLevel2 && activePillar?.id === 'focus';
    const timer = window.setTimeout(() => {
      if ((isLevel1 || isSideSelectionLevel) && !isPortraitQuestion && activeItem.subtitle) {
        episodeVoiceReader.preload(
          {
            mode: 'trailer',
            synopsis: activeItem.subtitle,
          },
          { cacheOnly: true }
        );
      } else if (((isLevel2 && !isFocusQuestion) || isPortraitQuestion) && activeItem.question) {
        episodeVoiceReader.preload(
          buildEpisodeVoiceConfig(activeItem, isPortraitQuestion),
          { cacheOnly: true }
        );
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [
    activePillar?.id,
    selectedFinalChoice,
    isUploadScreenActive,
    isLevel1,
    isSideSelectionLevel,
    isLevel2,
    currentList,
    currentIndex,
    buildEpisodeVoiceConfig,
  ]);

  // Actions de navigation hiérarchique
  const handleSelectPillar = (pillar: StudioPillar) => {
    stopVoicePlayback();
    setActivePillar(pillar);
    setSelectedCategoryIndex(0);
    setActiveCastingCategory(null);
    setSelectedSeriesSide(null);
    setSelectedSideIndex(0);
    setSelectedSubThemeIndex(0);
    setSelectedFinalChoice(null);
    setSelectedFocusRole('');
    celestialAudio?.playOrbSelect?.();
  };

  const handleSelectCastingCategory = (categoryItem: StudioPillarItem) => {
    stopVoicePlayback();
    if (categoryItem.subCategories && categoryItem.subCategories.length > 0) {
      setActiveCastingCategory(categoryItem);
      setSelectedSeriesSide(null);
      setSelectedSideIndex(0);
      setSelectedSubThemeIndex(0);
      setSelectedFinalChoice(null);
      setSelectedFocusRole('');
      celestialAudio?.playOrbSelect?.();
    } else {
      handleSelectFinalChoice(categoryItem);
    }
  };

  const handleSelectSeriesSide = (sideId: 'part-a' | 'part-b') => {
    stopVoicePlayback();
    setSelectedSeriesSide(sideId);
    setSelectedPartId(sideId);
    setSelectedSubThemeIndex(0);
    celestialAudio?.playOrbSelect?.();
  };

  const handleSelectFinalChoice = (item: StudioPillarItem) => {
    stopVoicePlayback();
    setSelectedFinalChoice(item);
    setSelectedFocusRole(item.roles?.[0] || '');
    setSpotCompanyName(currentUser?.orgDetails?.legalName || '');
    setSpotCardTitle(item.title || '');
    setSpotSubjectText(item.question || item.subtitle || '');
    setDuoPreviewVideo(null);
    celestialAudio?.playOrbSelect?.();
  };

  // Navigation directe entre les 5 propositions via les vignettes en haut
  const handleSelectPillarThumbnail = (pillar: StudioPillar, idx: number) => {
    setPlayingCardId(null);
    setDuoPreviewVideo(null);
    if (isLevel0 && !isUploadScreenActive) {
      setSelectedPillarIndex(idx);
    } else {
      setIsUploadScreenActive(false);
      setSelectedPillarIndex(idx);
      setActivePillar(pillar);
      setSelectedCategoryIndex(0);
      setActiveCastingCategory(null);
      setSelectedSubThemeIndex(0);
      setSelectedFinalChoice(null);
    }
    celestialAudio?.playOrbSelect?.();
  };

  const renderStudioPillarsHeader = () => (
    <div
      className="w-full shrink-0 z-30 border-none shadow-none rounded-none bg-[#1C1917]"
      style={{ backgroundColor: '#1C1917' }}
    >
      <div className="w-full mx-auto px-2 pt-1.5 pb-2 shrink-0 h-[68px] sm:h-[76px] flex items-center justify-center overflow-hidden">
        <div
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none', WebkitOverflowScrolling: 'auto' }}
          className="flex items-center justify-center gap-2 sm:gap-2.5 overflow-x-auto no-scrollbar py-1 px-2 w-full max-w-full overscroll-x-contain touch-pan-x"
        >
          {VISIBLE_STUDIO_PILLARS.map((pillar, idx) => {
            const isSelected = activePillar
              ? activePillar.id === pillar.id
              : selectedPillarIndex === idx;

            return (
              <div
                key={`studio-pillar-thumb-${pillar.id}`}
                onClick={() => handleSelectPillarThumbnail(pillar, idx)}
                className="flex flex-col items-center cursor-pointer group shrink-0"
                title={pillar.title}
              >
                <div
                  className={`w-[52px] h-[52px] sm:w-14 sm:h-14 rounded-2xl p-0.5 border transition-all group-hover:scale-105 bg-[#0C0A09] ${
                    isSelected
                      ? 'border-[#A2482B] ring-1 ring-[#A2482B]'
                      : 'border-white/25 group-hover:border-[#A2482B]'
                  }`}
                  style={{ boxShadow: 'var(--story-ring-shadow, 0 1px 8px rgba(28, 25, 23, 0.45))' }}
                >
                  <div className="w-full h-full rounded-xl overflow-hidden bg-[#0C0A09] relative">
                    <img
                      src={pillar.posterUrl}
                      alt={pillar.title}
                      className="w-full h-full object-cover pointer-events-none"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  // Navigation dans le Carrousel 3D
  const goToNext = useCallback(() => {
    stopVoicePlayback();
    setCurrentIndex((prev) => (prev + 1) % currentList.length);
    celestialAudio?.playOrbSelect?.();
  }, [currentList.length, setCurrentIndex, stopVoicePlayback]);

  const goToPrev = useCallback(() => {
    stopVoicePlayback();
    setCurrentIndex((prev) => (prev - 1 + currentList.length) % currentList.length);
    celestialAudio?.playOrbSelect?.();
  }, [currentList.length, setCurrentIndex, stopVoicePlayback]);

  // Navigation clavier flèches gauche / droite / Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (synopsisModalItem) {
        if (e.key === 'Escape') {
          closeSynopsisModal();
        }
        return;
      }

      if (isUploadScreenActive) {
        if (e.key === 'Escape') {
          setIsUploadScreenActive(false);
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        goToNext();
      } else if (e.key === 'ArrowLeft') {
        goToPrev();
      } else if (e.key === 'Escape') {
        if (selectedFinalChoice) {
          setSelectedFinalChoice(null);
          setDuoPreviewVideo(null);
        } else if (isLevel2 && activeRegistrySeries && selectedSeriesSide) {
          stopVoicePlayback();
          setSelectedSeriesSide(null);
        } else if (activeCastingCategory) {
          stopVoicePlayback();
          setActiveCastingCategory(null);
          setSelectedSeriesSide(null);
        } else if (activePillar) {
          stopVoicePlayback();
          setActivePillar(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goToNext, goToPrev, activePillar, activeCastingCategory, activeRegistrySeries, selectedSeriesSide, isLevel2, selectedFinalChoice, synopsisModalItem, isUploadScreenActive, closeSynopsisModal, stopVoicePlayback]);

  // Gestion des événements tactiles
  const onTouchStart = (e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest('button, input, a, [role="button"]')) return;
    didDragRef.current = false;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
    touchStartTimeRef.current = Date.now();
    isDraggingRef.current = true;
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (!isDraggingRef.current) return;
    const deltaX = e.touches[0].clientX - touchStartXRef.current;
    const deltaY = e.touches[0].clientY - touchStartYRef.current;

    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 6) {
      didDragRef.current = true;
      setDragOffset(Math.max(-75, Math.min(75, deltaX * 0.45)));
    }
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    const touchEndX = e.changedTouches[0].clientX;
    const deltaX = touchEndX - touchStartXRef.current;
    const elapsed = Date.now() - touchStartTimeRef.current;
    const velocity = Math.abs(deltaX) / Math.max(1, elapsed);

    if (Math.abs(deltaX) > 24 || velocity > 0.28) {
      didDragRef.current = true;
      if (deltaX < 0) {
        goToNext();
      } else {
        goToPrev();
      }
    }
    setDragOffset(0);
    setTimeout(() => {
      didDragRef.current = false;
    }, 60);
  };

  // Gestion souris (drag desktop)
  const onMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, input, a, [role="button"]')) return;
    didDragRef.current = false;
    touchStartXRef.current = e.clientX;
    touchStartYRef.current = e.clientY;
    touchStartTimeRef.current = Date.now();
    isDraggingRef.current = true;
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingRef.current) return;
    const deltaX = e.clientX - touchStartXRef.current;
    if (Math.abs(deltaX) > 6) {
      didDragRef.current = true;
      setDragOffset(Math.max(-75, Math.min(75, deltaX * 0.45)));
    }
  };

  const onMouseUp = (e: React.MouseEvent) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    const deltaX = e.clientX - touchStartXRef.current;
    const elapsed = Date.now() - touchStartTimeRef.current;
    const velocity = Math.abs(deltaX) / Math.max(1, elapsed);

    if (Math.abs(deltaX) > 24 || velocity > 0.28) {
      didDragRef.current = true;
      if (deltaX < 0) {
        goToNext();
      } else {
        goToPrev();
      }
    }
    setDragOffset(0);
    setTimeout(() => {
      didDragRef.current = false;
    }, 60);
  };

  const handleSubmitVideo = () => {
    if (!selectedFileName) {
      showToast('Veuillez sélectionner un fichier vidéo avant d’envoyer.');
      return;
    }
    const isMirrorTheme = activePillar?.id === 'duos' || (!activePillar && Boolean(selectedFinalChoice?.title.includes('‹ ›') || selectedFinalChoice?.title.includes('< >')));
    if (isMirrorTheme && !selectedPartId) {
      showToast('Veuillez choisir la partie de la série.');
      return;
    }

    const isPortraitSubmission = activePillar?.id === 'soi';
    const isSagasSubmission = activePillar?.id === 'sagas' || activePillar?.id === 'spots';
    const authorName = currentUser?.name || 'Créateur Gbadoo';
    const authorAvatar = currentUser?.avatarUrl || '/assets/duos/kwame-mensah.jpg';
    const finalSagaCompany = spotCompanyName.trim() || currentUser?.orgDetails?.legalName || authorName;
    const finalSagaTitle = spotCardTitle.trim() || selectedFinalChoice?.title || 'Histoire';
    const finalSagaSubject = spotSubjectText.trim() || selectedFinalChoice?.question || selectedFinalChoice?.subtitle || '';

    const titleClean = isSagasSubmission
      ? finalSagaTitle
      : isPortraitSubmission
        ? (selectedFinalChoice?.title || 'Mon Portrait')
        : (selectedFileName.replace(/\.[^/.]+$/, "") || selectedFinalChoice?.title || 'Récit Gbadoo');

    const resolvedProfileTab =
      activePillar?.id === 'soi'
        ? activeCastingCategory?.id === 'portrait-initiative' || selectedFinalChoice?.id?.startsWith('initiative-')
          ? 'projets'
          : 'parcours'
        : isSagasSubmission
          ? null
          : resolveSubmissionProfileTab({
              universe: selectedFinalChoice?.id || activePillar?.id || 'studio'
            });

    const contextSummary = isMirrorTheme
      ? selectedPartId === 'part-a'
        ? 'Volet 1'
        : 'Volet 2'
      : selectedFocusRole
        ? `Rôle : ${selectedFocusRole}`
        : activePillar?.title || 'Studio';

    // Enregistrement dans le service des vidéos utilisateur avec contrôle de limite par onglet Profil
    const saveResult = trySaveUserVideoSubmission({
      userId: currentUser?.id || 'usr-guest',
      userType: isSagasSubmission ? 'ORGANIZATION' : (currentUser?.accountType || 'INDIVIDUAL'),
      authorName,
      authorAvatarUrl: authorAvatar,
      title: titleClean,
      synopsis: isSagasSubmission
        ? (finalSagaSubject || `Saga entreprise : ${finalSagaTitle}`)
        : isPortraitSubmission
          ? (selectedFinalChoice?.question || selectedFinalChoice?.subtitle || `Réponse Portrait : ${titleClean}.`)
          : `Soumission pour ${selectedFinalChoice?.title || 'le Studio'} (${contextSummary}). En attente de validation éditoriale.`,
      ...(isSagasSubmission
        ? {
            companyName: finalSagaCompany,
            sagaThemeTitle: selectedFinalChoice?.title || finalSagaTitle,
            sagaSubject: finalSagaSubject,
            spotThemeTitle: selectedFinalChoice?.title || finalSagaTitle,
            spotSubject: finalSagaSubject,
            questionText: finalSagaSubject
          }
        : selectedFinalChoice?.question
          ? { questionText: selectedFinalChoice.question }
          : {}),
      universe: isSagasSubmission ? 'sagas' : (selectedFinalChoice?.id || activePillar?.id || 'studio'),
      ...(resolvedProfileTab ? { profileTab: resolvedProfileTab } : {}),
      videoUrl: '/sample.mp4',
      thumbnailUrl: selectedFinalChoice?.posterUrl || '/assets/duos/performers-yede.jpg',
      partId: selectedPartId,
      credits: {
        protagonistes: creditsProtagonistes.map(c => c.name),
        realisation: creditsRealisation.map(c => c.name),
        cadrage: creditsCadrage.map(c => c.name),
        montage: creditsMontage.map(c => c.name),
        son: creditsSon.map(c => c.name)
      }
    });

    if ('error' in saveResult) {
      showToast(saveResult.error);
      return;
    }

    // Remise à zéro et notification
    setSelectedFileName(null);
    setSelectedFocusRole('');
    setSpotCompanyName('');
    setSpotCardTitle('');
    setSpotSubjectText('');
    setCreditsProtagonistes([]);
    setCreditsRealisation([]);
    setCreditsCadrage([]);
    setCreditsMontage([]);
    setCreditsSon([]);
    setIsUploadScreenActive(false);
    setUploadSuccessToast(true);
    setTimeout(() => {
      setUploadSuccessToast(false);
    }, 4500);
  };

  // =========================================================================
  // ÉCRAN DIRECT SUR LA PLATEFORME : TÉLÉCHARGER SA VIDÉO (AUCUNE MODALE)
  // =========================================================================
  if (isUploadScreenActive && selectedFinalChoice) {
    const isMirrorTheme = activePillar?.id === 'duos' || (!activePillar && Boolean(selectedFinalChoice.title.includes('‹ ›') || selectedFinalChoice.title.includes('< >')));
    const parts = isMirrorTheme ? getSeriesParts(selectedFinalChoice) : null;

    return (
      <div className="w-full h-full max-h-full pb-20 sm:pb-24 pt-safe overflow-hidden flex flex-col justify-between text-[#1C1917] select-none bg-transparent">
        {/* EN-TÊTE STUDIO : FOND NOIR AVEC 5 VIGNETTES CENTRÉES SOUS LE LOGO (masqué) */}
        {SHOW_TOP_STORIES_BANNER && renderStudioPillarsHeader()}

        <div className="flex-1 w-full max-w-3xl mx-auto px-3 sm:px-6 pt-2 pb-24 sm:pb-28 min-h-0 overflow-hidden flex flex-col justify-between">
          {/* EN-TÊTE HARMONISÉ AVEC RETOUR VERS LE DUO DE CHOIX */}
          <div className="relative flex items-center justify-between h-9 sm:h-11 shrink-0 gap-2 mb-1.5 sm:mb-2">
          <div className="flex items-center gap-1.5 sm:gap-2 h-full min-w-0">
            <button
              onClick={() => setIsUploadScreenActive(false)}
              className="font-normal text-[#2A1A14]/70 hover:text-[#2A1A14] transition-colors cursor-pointer flex items-center gap-1.5 group py-1 shrink-0"
              title="Revenir au choix précédent"
              aria-label="Retour"
            >
              <span className="w-6 h-6 rounded-lg bg-[#2A1A14] group-hover:bg-[#9C432A] text-[#FBF8F4] flex items-center justify-center transition-colors shrink-0 shadow-xs">
                <NavRetourIcon className="w-3.5 h-3.5 text-[#FBF8F4]" strokeWidth={2.1} />
              </span>
            </button>

            {/* Titre intermédiaire : affiché sur grand écran uniquement pour éviter toute troncature sur mobile */}
            <span className="text-[#2A1A14]/35 font-light text-xs hidden sm:inline" aria-hidden="true">›</span>

            <span className="text-xs sm:text-sm text-[#2A1A14]/70 hidden sm:inline whitespace-nowrap" title={selectedFinalChoice.title}>
              {selectedFinalChoice.title}
            </span>

            <span className="text-[#2A1A14]/35 font-light text-xs" aria-hidden="true">›</span>

            <div className="relative flex items-center h-full overflow-visible">
              <span className="font-editorial text-xs sm:text-sm md:text-base font-semibold text-[#2A1A14] tracking-normal leading-none whitespace-nowrap pr-2 select-none">
                Télécharger sa vidéo
              </span>
              <div className="absolute left-0 -bottom-1.5 w-8 h-0.5 bg-[#9C432A] rounded-full" />
            </div>
          </div>
        </div>

        {/* CORPS DU FORMULAIRE : DIRECTEMENT SUR LA PLATEFORME (NON MODAL) */}
        <div className="flex-1 min-h-0 overflow-y-auto pr-1 sm:pr-2 py-1 sm:py-2 flex flex-col">
          <div className="space-y-3 sm:space-y-3.5">
            {/* 1A. CHOIX / RAPPEL DE LA PARTIE DE LA SÉRIE (UNIQUEMENT LORSQU'ON PASSE PAR LA CASE MIROIR) */}
            {isMirrorTheme && parts && (
              <div className="space-y-2">
                {(() => {
                  const activeSide = selectedPartId === 'part-a' ? parts.partA : parts.partB;
                  return (
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#A2482B]/25 bg-[#A2482B]/5 px-3 py-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {activeSide.posterUrl && (
                          <img
                            src={activeSide.posterUrl}
                            alt={activeSide.name}
                            className="w-7 h-10 rounded-lg object-cover border border-stone-200 shrink-0 shadow-2xs"
                          />
                        )}
                        <div className="min-w-0">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 block">
                            Côté choisi
                          </span>
                          <span className="font-editorial text-xs sm:text-sm font-semibold text-stone-900 leading-tight block">
                            {activeSide.name}
                          </span>
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-[#A2482B] shrink-0">
                        {selectedFinalChoice.title}
                      </span>
                    </div>
                  );
                })()}

                <p className="text-xs sm:text-sm font-semibold text-stone-700">
                  À quelle partie de la série se rattache votre vidéo ?
                </p>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                  {/* Bouton Partie A */}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPartId('part-a');
                      setSelectedSeriesSide('part-a');
                    }}
                    className={`px-3 sm:px-4 py-3 sm:py-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2 text-left shadow-xs hover:shadow-sm ${
                      selectedPartId === 'part-a'
                        ? 'bg-[#A2482B]/10 border-[#A2482B] text-stone-900 ring-1 ring-[#A2482B]'
                        : 'bg-white border-stone-200 hover:border-stone-300 text-stone-800'
                    }`}
                  >
                    <span className="font-editorial text-xs sm:text-sm font-semibold leading-tight">
                      {parts.partA.name}
                    </span>
                    <div className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                      selectedPartId === 'part-a' ? 'border-[#A2482B] bg-[#A2482B] text-white' : 'border-stone-300 bg-white'
                    }`}>
                      {selectedPartId === 'part-a' && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                  </button>

                  {/* Bouton Partie B */}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPartId('part-b');
                      setSelectedSeriesSide('part-b');
                    }}
                    className={`px-3 sm:px-4 py-3 sm:py-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2 text-left shadow-xs hover:shadow-sm ${
                      selectedPartId === 'part-b'
                        ? 'bg-[#A2482B]/10 border-[#A2482B] text-stone-900 ring-1 ring-[#A2482B]'
                        : 'bg-white border-stone-200 hover:border-stone-300 text-stone-800'
                    }`}
                  >
                    <span className="font-editorial text-xs sm:text-sm font-semibold leading-tight">
                      {parts.partB.name}
                    </span>
                    <div className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                      selectedPartId === 'part-b' ? 'border-[#A2482B] bg-[#A2482B] text-white' : 'border-stone-300 bg-white'
                    }`}>
                      {selectedPartId === 'part-b' && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                  </button>
                </div>
              </div>
            )}

            {/* 1B. RAPPEL DE LA DIRECTION & RÔLE ÉVENTUEL POUR FOCUS */}
            {!isMirrorTheme && (
              <div className="rounded-2xl border border-stone-200/90 bg-stone-50/70 p-3 sm:p-3.5 shadow-xs space-y-2.5">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Rappel de la direction
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {/* Direction principale (Focus) */}
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs sm:text-[13px] font-semibold text-stone-800 shadow-2xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#A2482B]" />
                    {activePillar?.title || 'Studio'}
                  </span>

                  {/* Catégorie intermédiaire si applicable */}
                  {activeCastingCategory && (
                    <>
                      <span className="text-stone-300 font-light text-xs" aria-hidden="true">›</span>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs sm:text-[13px] font-semibold text-stone-800 shadow-2xs">
                        <span className="w-1.5 h-1.5 rounded-full bg-stone-400" />
                        {activeCastingCategory.title}
                      </span>
                    </>
                  )}

                  {/* Thématique ou sujet sélectionné */}
                  <span className="text-stone-300 font-light text-xs" aria-hidden="true">›</span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#A2482B]/10 border border-[#A2482B]/30 text-xs sm:text-[13px] font-semibold text-[#A2482B] shadow-2xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#A2482B]" />
                    {selectedFinalChoice.title}
                  </span>
                </div>

                {selectedFinalChoice.question && (
                  <div className="bg-white border border-stone-200/80 rounded-xl px-3 py-2 space-y-1">
                    {((selectedFinalChoice.badge && !/^question\b/i.test(selectedFinalChoice.badge)) || (selectedFinalChoice.episodeTitle && selectedFinalChoice.episodeTitle !== selectedFinalChoice.title)) && (
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#A2482B]">
                        {[
                          selectedFinalChoice.badge && !/^question\b/i.test(selectedFinalChoice.badge)
                            ? selectedFinalChoice.badge
                            : null,
                          selectedFinalChoice.episodeTitle && selectedFinalChoice.episodeTitle !== selectedFinalChoice.title
                            ? selectedFinalChoice.episodeTitle
                            : null
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                    <p className="text-xs text-stone-700 leading-relaxed">
                      {selectedFinalChoice.question}
                    </p>
                  </div>
                )}

                {selectedFinalChoice.roles && selectedFinalChoice.roles.length > 0 && (
                  <div className="space-y-1.5 pt-0.5">
                    <span className="text-[11px] font-semibold text-stone-600 block">
                      Vous intervenez en tant que :
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedFinalChoice.roles.map((role) => {
                        const isSelected = selectedFocusRole === role;
                        return (
                          <button
                            key={role}
                            type="button"
                            onClick={() => setSelectedFocusRole(role)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-medium capitalize border transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-[#A2482B] border-[#A2482B] text-white shadow-xs'
                                : 'bg-white border-stone-200 text-stone-700 hover:border-stone-400'
                            }`}
                          >
                            {role}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 1C. INFORMATIONS LIBRES POUR SAGAS (ENTREPRISE, TITRE DE CARTE, SUJET ABORDÉ) */}
            {(activePillar?.id === 'sagas' || activePillar?.id === 'spots') && (
              <div className="rounded-2xl border border-stone-200/90 bg-white p-3 sm:p-4 shadow-xs space-y-3">
                <div className="space-y-1">
                  <label htmlFor="spot-company-input" className="text-xs font-semibold text-stone-800 block">
                    Nom de l&apos;entreprise
                  </label>
                  <input
                    id="spot-company-input"
                    type="text"
                    value={spotCompanyName}
                    onChange={(e) => setSpotCompanyName(e.target.value)}
                    placeholder="Ex : Terre Féconde, Atelier Voûte..."
                    className="w-full px-3 py-2 rounded-xl bg-white border border-stone-300 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-1.5 focus:ring-[#A2482B] focus:border-[#A2482B]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="spot-title-input" className="text-xs font-semibold text-stone-800">
                      Titre de la carte vidéo
                    </label>
                    <span className="text-[11px] text-stone-400">Libre ou inspiré du thème</span>
                  </div>
                  <input
                    id="spot-title-input"
                    type="text"
                    value={spotCardTitle}
                    onChange={(e) => setSpotCardTitle(e.target.value)}
                    placeholder="Ex : Histoire, Vision, Notre atelier..."
                    className="w-full px-3 py-2 rounded-xl bg-white border border-stone-300 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-1.5 focus:ring-[#A2482B] focus:border-[#A2482B]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="spot-subject-input" className="text-xs font-semibold text-stone-800">
                      Sujet abordé dans la vidéo
                    </label>
                    <span className="text-[11px] text-stone-400">Affiché dans le livre ouvert</span>
                  </div>
                  <textarea
                    id="spot-subject-input"
                    rows={3}
                    value={spotSubjectText}
                    onChange={(e) => setSpotSubjectText(e.target.value)}
                    placeholder="Expliquez librement ce sur quoi la personne s'exprime dans cette séquence..."
                    className="w-full px-3 py-2 rounded-xl bg-white border border-stone-300 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-1.5 focus:ring-[#A2482B] focus:border-[#A2482B] resize-none"
                  />
                </div>
              </div>
            )}

            {/* 2. SÉLECTION DU FICHIER VIDÉO (BARRE HORIZONTALE PLEINE LARGEUR HARMONIEUSE) */}
            <div className="relative border border-dashed border-stone-300 hover:border-[#A2482B] rounded-2xl px-4 sm:px-5 py-3 sm:py-3.5 bg-stone-50/70 hover:bg-stone-50 transition-all cursor-pointer group flex items-center justify-between gap-3.5 shadow-xs">
              <input 
                type="file" 
                accept="video/mp4,video/quicktime,video/webm"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    setSelectedFileName(e.target.files[0].name);
                  }
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
              />
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#A2482B]/10 text-[#A2482B] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <UploadCloud className="w-4.5 h-4.5" />
                </div>
                {selectedFileName ? (
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-stone-900 truncate">{selectedFileName}</p>
                    <p className="text-[11px] text-emerald-600 font-medium flex items-center gap-1 mt-0.5">
                      <Check className="w-3 h-3 stroke-[3]" />
                      Fichier prêt à être envoyé
                    </p>
                  </div>
                ) : (
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm text-stone-700 font-medium truncate">
                      Glissez votre vidéo ici ou <span className="text-[#A2482B] underline font-semibold">parcourez vos fichiers</span>
                    </p>
                    <p className="text-[11px] text-stone-400 mt-0.5">
                      MP4, MOV (9:16 recommandé jusqu'à 500 Mo)
                    </p>
                  </div>
                )}
              </div>
              <span className="text-xs font-semibold text-[#A2482B] bg-[#A2482B]/10 hover:bg-[#A2482B]/15 px-3.5 py-1.5 rounded-xl shrink-0 transition-colors">
                {selectedFileName ? 'Changer' : 'Sélectionner'}
              </span>
            </div>

            {/* 3. CRÉDITS D'ÉQUIPE (PROTAGONISTE, RÉALISATION, CADRAGE, MONTAGE, SON VIA @) */}
            <div className="space-y-2.5 sm:space-y-3 pt-1 sm:pt-2 border-t border-stone-200/80">

              {/* 1. Protagoniste */}
              <CollaboratorMentionInput
                label="Protagoniste"
                sublabel="Témoins, intervenants face caméra"
                category="protagoniste"
                tagged={creditsProtagonistes}
                onAdd={(collab) => setCreditsProtagonistes((prev) => [...prev, collab])}
                onRemove={(id) => setCreditsProtagonistes((prev) => prev.filter((c) => c.id !== id))}
                placeholder="Tapez @ pour mentionner le protagoniste..."
              />

              {/* 2. Réalisation */}
              <CollaboratorMentionInput
                label="Réalisation"
                sublabel="Réalisateur, direction"
                category="realisation"
                tagged={creditsRealisation}
                onAdd={(collab) => setCreditsRealisation((prev) => [...prev, collab])}
                onRemove={(id) => setCreditsRealisation((prev) => prev.filter((c) => c.id !== id))}
                placeholder="Tapez @ pour mentionner le réalisateur..."
              />

              {/* 3. Cadrage */}
              <CollaboratorMentionInput
                label="Cadrage"
                sublabel="Cadreur, prise de vue"
                category="cadrage"
                tagged={creditsCadrage}
                onAdd={(collab) => setCreditsCadrage((prev) => [...prev, collab])}
                onRemove={(id) => setCreditsCadrage((prev) => prev.filter((c) => c.id !== id))}
                placeholder="Tapez @ pour mentionner le cadreur..."
              />

              {/* 4. Montage */}
              <CollaboratorMentionInput
                label="Montage"
                sublabel="Monteur, étalonnage"
                category="montage"
                tagged={creditsMontage}
                onAdd={(collab) => setCreditsMontage((prev) => [...prev, collab])}
                onRemove={(id) => setCreditsMontage((prev) => prev.filter((c) => c.id !== id))}
                placeholder="Tapez @ pour mentionner le monteur..."
              />

              {/* 5. Son */}
              <CollaboratorMentionInput
                label="Son"
                sublabel="Ingénieur son, mixage"
                category="son"
                tagged={creditsSon}
                onAdd={(collab) => setCreditsSon((prev) => [...prev, collab])}
                onRemove={(id) => setCreditsSon((prev) => prev.filter((c) => c.id !== id))}
                placeholder="Tapez @ pour mentionner l’ingénieur son..."
              />
            </div>
          </div>

          {/* 4. ACTIONS EN BAS */}
          <div className="pt-2.5 sm:pt-3 flex items-center justify-between gap-3 border-t border-stone-200/80 mt-3 sm:mt-4 pb-1">
            <button
              type="button"
              onClick={() => setIsUploadScreenActive(false)}
              className="px-4.5 sm:px-5 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
            >
              Retour
            </button>
            <button
              type="button"
              onClick={handleSubmitVideo}
              className="px-5 sm:px-6 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl bg-[#A2482B] hover:bg-[#8A3B22] text-white text-xs sm:text-sm font-semibold cursor-pointer transition-all shadow-md hover:shadow-lg flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Envoyer ma vidéo</span>
            </button>
          </div>
        </div>

        {/* Toast d'information temporaire */}
        {toastMessage && (
          <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-[#A2482B] text-white text-xs font-semibold py-2 px-4 rounded-xl shadow-xl animate-in fade-in duration-150">
            {toastMessage}
          </div>
        )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full max-h-full pb-20 sm:pb-24 pt-safe overflow-hidden flex flex-col justify-between text-[#1C1917] select-none bg-transparent">
      
      {/* ========================================================================= */}
      {/* 1. EN-TÊTE STUDIO : FOND NOIR AVEC 5 VIGNETTES CENTRÉES (masqué)          */}
      {/* ========================================================================= */}
      {SHOW_TOP_STORIES_BANNER && renderStudioPillarsHeader()}

      {/* 2. ZONE CONTENU ET CARROUSEL 3D */}
      <div className={`flex-1 w-full max-w-3xl mx-auto px-3 sm:px-6 min-h-0 overflow-hidden flex flex-col justify-between ${(!isLevel0 || preselectedDocumentaryId) ? 'pt-1 sm:pt-2' : ''}`}>
        
        {/* EN-TÊTE HARMONISÉ AVEC FIL D'ARIANE SELON LE NIVEAU ACTIF (UNIQUEMENT HORS NIVEAU 0 OU SI QUITTER) */}
        {(!isLevel0 || preselectedDocumentaryId) && (
          <div className="relative flex items-center justify-between h-8 sm:h-10 shrink-0 gap-2 mb-0.5 sm:mb-1">
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1 h-full">

          {/* Niveau 1 : Retour › Nom de la Porte (Duocumentaires ou Focus) */}
          {isLevel1 && activePillar && (
            <div className="flex items-center gap-1.5 sm:gap-2 h-full min-w-0">
              <button
                onClick={() => {
                  stopVoicePlayback();
                  setActivePillar(null);
                  setActiveCastingCategory(null);
                  setSelectedSeriesSide(null);
                  setSelectedFinalChoice(null);
                }}
                className="font-normal text-[#2A1A14]/70 hover:text-[#2A1A14] transition-colors cursor-pointer flex items-center gap-1.5 group py-1 shrink-0"
                title="Revenir au choix Studio"
                aria-label="Retour"
              >
                <span className="w-6 h-6 rounded-lg bg-[#2A1A14] group-hover:bg-[#9C432A] text-[#FBF8F4] flex items-center justify-center transition-colors shrink-0 shadow-xs">
                  <NavRetourIcon className="w-3.5 h-3.5 text-[#FBF8F4]" strokeWidth={2.1} />
                </span>
              </button>

              <span className="text-[#2A1A14]/35 font-light text-xs" aria-hidden="true">›</span>

              <div className="relative flex items-center h-full overflow-visible">
                <span className="font-editorial text-xs sm:text-sm md:text-base font-semibold text-[#2A1A14] tracking-normal leading-none whitespace-nowrap pr-2 select-none">
                  {renderBrandTitle(activePillar.title, 'light')}
                </span>
                <div className="absolute left-0 -bottom-1.5 w-8 h-0.5 bg-[#9C432A] rounded-full" />
              </div>
            </div>
          )}

          {/* Niveau intermédiaire : Sélection du côté (A ou B) pour les séries Duocumentaires */}
          {isSideSelectionLevel && activePillar && activeCastingCategory && (
            <div className="flex items-center gap-1.5 sm:gap-2 h-full min-w-0">
              <button
                onClick={() => {
                  stopVoicePlayback();
                  setActiveCastingCategory(null);
                  setSelectedSeriesSide(null);
                  setSelectedFinalChoice(null);
                }}
                className="font-normal text-[#2A1A14]/70 hover:text-[#2A1A14] transition-colors cursor-pointer flex items-center gap-1.5 group py-1 shrink-0"
                title={`Revenir à ${activePillar?.title || 'Duocumentaires'}`}
              >
                <span className="w-6 h-6 rounded-lg bg-[#2A1A14] group-hover:bg-[#9C432A] text-[#FBF8F4] flex items-center justify-center transition-colors shrink-0 shadow-xs">
                  <NavRetourIcon className="w-3.5 h-3.5 text-[#FBF8F4]" strokeWidth={2.1} />
                </span>
                <span className="text-[11px] sm:text-sm font-medium whitespace-nowrap">
                  {renderBrandTitle(activePillar?.title || 'Duocumentaires', 'light')}
                </span>
              </button>

              <span className="text-[#2A1A14]/35 font-light text-xs shrink-0" aria-hidden="true">›</span>

              <div className="relative flex items-center h-full min-w-0">
                <span className="font-editorial text-[10px] sm:text-sm md:text-base font-semibold text-[#2A1A14] tracking-normal leading-tight sm:whitespace-nowrap pr-1 sm:pr-2 select-none">
                  {activeCastingCategory.title}
                </span>
                <div className="absolute left-0 -bottom-1.5 w-8 h-0.5 bg-[#9C432A] rounded-full" />
              </div>
            </div>
          )}

          {/* Niveau 2 : Porte/Côté › Série/Catégorie */}
          {isLevel2 && activePillar && activeCastingCategory && (
            <div className="flex items-center gap-1.5 sm:gap-2 h-full min-w-0">

              <button
                onClick={() => {
                  stopVoicePlayback();
                  if (activeRegistrySeries) {
                    setSelectedSeriesSide(null);
                  } else {
                    setActiveCastingCategory(null);
                  }
                  setSelectedFinalChoice(null);
                }}
                className="font-normal text-[#2A1A14]/70 hover:text-[#2A1A14] transition-colors cursor-pointer flex items-center gap-1.5 group py-1 shrink-0"
                title={activeRegistrySeries ? 'Revenir au choix du côté' : `Revenir à ${activePillar?.title || 'Rush'}`}
              >
                <span className="w-6 h-6 rounded-lg bg-[#2A1A14] group-hover:bg-[#9C432A] text-[#FBF8F4] flex items-center justify-center transition-colors shrink-0 shadow-xs">
                  <NavRetourIcon className="w-3.5 h-3.5 text-[#FBF8F4]" strokeWidth={2.1} />
                </span>
                <span className="text-[11px] sm:text-sm font-medium whitespace-nowrap">
                  {activeRegistrySeries ? 'Côtés' : (activePillar?.title || 'Rush')}
                </span>
              </button>

              <span className="text-[#2A1A14]/35 font-light text-xs shrink-0" aria-hidden="true">›</span>

              <div className="relative flex items-center h-full min-w-0">
                <span className="font-editorial text-[10px] sm:text-sm md:text-base font-semibold text-[#2A1A14] tracking-normal leading-tight sm:whitespace-nowrap pr-1 sm:pr-2 select-none">
                  {activeCastingCategory.title}
                </span>
                <div className="absolute left-0 -bottom-1.5 w-8 h-0.5 bg-[#9C432A] rounded-full" />
              </div>
            </div>
          )}

          {/* Niveau Duo de vidéos (Option finale choisie) */}
          {selectedFinalChoice && (
            <div className="flex items-center gap-1.5 sm:gap-2 h-full min-w-0">
              <button
                onClick={() => {
                  setSelectedFinalChoice(null);
                  setDuoPreviewVideo(null);
                }}
                className="font-normal text-[#2A1A14]/70 hover:text-[#2A1A14] transition-colors cursor-pointer flex items-center gap-1.5 group py-1 shrink-0"
                title="Changer de thématique"
                aria-label="Retour"
              >
                <span className="w-6 h-6 rounded-lg bg-[#2A1A14] group-hover:bg-[#9C432A] text-[#FBF8F4] flex items-center justify-center transition-colors shrink-0 shadow-xs">
                  <NavRetourIcon className="w-3.5 h-3.5 text-[#FBF8F4]" strokeWidth={2.1} />
                </span>
                <span className="hidden sm:inline text-sm font-medium whitespace-nowrap">
                  Changer de question
                </span>
              </button>

              <span className="text-[#2A1A14]/35 font-light text-xs shrink-0" aria-hidden="true">›</span>

              <div className="relative flex items-center h-full min-w-0">
                <span className="font-editorial text-[9.5px] sm:text-sm md:text-base font-semibold text-[#2A1A14] tracking-normal leading-tight sm:whitespace-nowrap pr-1 sm:pr-2 select-none">
                  {selectedFinalChoice.badge && !/^question\b/i.test(selectedFinalChoice.badge)
                    ? `${selectedFinalChoice.title} — ${selectedFinalChoice.badge}`
                    : selectedFinalChoice.episodeTitle && selectedFinalChoice.episodeTitle !== selectedFinalChoice.title
                      ? `${selectedFinalChoice.title} — ${selectedFinalChoice.episodeTitle}`
                      : selectedFinalChoice.title}
                </span>
                <div className="absolute left-0 -bottom-1.5 w-8 h-0.5 bg-[#9C432A] rounded-full" />
              </div>
            </div>
          )}
        </div>

        {/* Côté droit épuré : Quitter si préselection externe */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {preselectedDocumentaryId && (
            <button
              onClick={() => onNavigate({ type: 'duo_feed' })}
              className="text-[11px] sm:text-xs text-stone-500 hover:text-stone-900 font-medium underline cursor-pointer shrink-0"
              title="Revenir aux duos"
            >
              Quitter
            </button>
          )}
        </div>
      </div>
      )}



      {/* ========================================================================= */}
      {/* 2. ZONE CENTRALE : DUO DE VIDÉOS CENTRÉ OU CARROUSEL 3D (SÉRIES/CÔTÉS/Q) */}
      {/* ========================================================================= */}
      {selectedFinalChoice ? (
        <div className="relative flex-1 flex flex-col justify-center items-center w-full min-h-0 py-1 sm:py-3 animate-in fade-in duration-200">
          <div className="w-full max-w-4xl flex items-center justify-center h-full max-h-[560px]">
            {/* DUO DE VIDÉOS FACE-À-FACE CENTRÉ (STRICTEMENT CÔTE À CÔTE COMME SUR LE FEED MIROIR) */}
            <div className="flex items-center justify-center gap-2 sm:gap-5 md:gap-8 relative w-full px-1">
              
              {/* CARTE 1 : TÉLÉCHARGER SA VIDÉO */}
              <div 
                className="relative aspect-[9/16] w-[min(calc((100vw-28px)/2),calc((100dvh-230px)*9/16))] max-w-[185px] max-h-[min(480px,calc(100dvh-230px))] sm:max-w-none sm:max-h-none sm:w-[min(280px,calc((100dvh-210px)*9/16))] sm:h-[min(520px,calc(100dvh-210px))] lg:w-[min(310px,calc((100dvh-200px)*9/16))] lg:h-[min(550px,calc(100dvh-200px))] rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col justify-between p-2.5 sm:p-4 bg-[#0C0A09] text-white border border-stone-200/90 group shrink-0"
              >
                {/* Image selfie vidéo afro-futuriste OU Vidéo si lecture */}
                {duoPreviewVideo === 'upload' ? (
                  <video
                    src="/sample.mp4"
                    preload="metadata"
                    autoPlay
                    loop
                    playsInline
                    muted={isMuted}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src="/assets/duos/performers-yede.jpg"
                    alt="Télécharger sa vidéo"
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none group-hover:scale-105 transition-transform duration-500"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-b from-[#0C0A09]/26 via-transparent to-[#0C0A09]/78 pointer-events-none" />

                {/* Haut de carte : Titre à gauche + Lecteur & Mute à droite */}
                <div className="relative z-10 flex items-center justify-between w-full min-w-0">
                  <span className="inline-flex items-center px-2 sm:px-3 py-0.5 sm:py-1 rounded-full bg-[#0C0A09]/70 backdrop-blur-sm border border-white/20 text-[9px] sm:text-[11px] font-semibold text-white tracking-wide shadow-sm shrink-0 whitespace-nowrap leading-none select-none max-w-[calc(100%-60px)] truncate">
                    <span className="hidden sm:inline">Télécharger sa vidéo</span>
                    <span className="sm:hidden">Télécharger</span>
                  </span>
                  
                  <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                    {/* Icône mute si vidéo active */}
                    {duoPreviewVideo === 'upload' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsMuted(prev => !prev);
                        }}
                        className="w-7.5 h-7.5 sm:w-8.5 sm:h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border border-[#FBF8F4]/25 text-[#FBF8F4] flex items-center justify-center transition-all cursor-pointer shadow-md hover:scale-105 active:scale-95"
                        title={isMuted ? 'Activer le son' : 'Couper le son'}
                      >
                        {isMuted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#FBF8F4]" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#FBF8F4]" />}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setDuoPreviewVideo(prev => prev === 'upload' ? null : 'upload')}
                      className="w-7.5 h-7.5 sm:w-8.5 sm:h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] text-[#FBF8F4] border border-[#FBF8F4]/25 flex items-center justify-center transition-all duration-200 cursor-pointer shadow-md hover:scale-105 active:scale-95"
                      title={duoPreviewVideo === 'upload' ? "Arrêter la vidéo" : "Visionner l'exemple"}
                    >
                      {duoPreviewVideo === 'upload' ? (
                        <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-[#FBF8F4] text-[#FBF8F4]" />
                      ) : (
                        <TvPlayerIcon className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-[#FBF8F4]" strokeWidth={1.85} />
                      )}
                    </button>
                  </div>
                </div>

                {/* Bas de carte : Uniquement le bouton Choisir en bas à droite */}
                <div className="relative z-10 w-full flex items-end justify-end pointer-events-auto pt-1 sm:pt-2">
                  <LegbaArchButton
                    isCenterAction={true}
                    resetKey="studio-duo-upload"
                    onActivate={() => {
                      setIsUploadScreenActive(true);
                      setDuoPreviewVideo(null);
                    }}
                  />
                </div>
              </div>

              {/* CARTE 2 : CHOISIR UN EXPERT */}
              <div 
                className="relative aspect-[9/16] w-[min(calc((100vw-28px)/2),calc((100dvh-230px)*9/16))] max-w-[185px] max-h-[min(480px,calc(100dvh-230px))] sm:max-w-none sm:max-h-none sm:w-[min(280px,calc((100dvh-210px)*9/16))] sm:h-[min(520px,calc(100dvh-210px))] lg:w-[min(310px,calc((100dvh-200px)*9/16))] lg:h-[min(550px,calc(100dvh-200px))] rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col justify-between p-2.5 sm:p-4 bg-[#0C0A09] text-white border border-stone-200/90 group shrink-0"
              >
                {/* Image personne filmée par un pro OU Vidéo si lecture */}
                {duoPreviewVideo === 'expert' ? (
                  <video
                    src="/sample.mp4"
                    preload="metadata"
                    autoPlay
                    loop
                    playsInline
                    muted={isMuted}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src="/assets/duos/photographer-focus.jpg"
                    alt="Choisir un expert"
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none group-hover:scale-105 transition-transform duration-500"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-b from-[#0C0A09]/26 via-transparent to-[#0C0A09]/78 pointer-events-none" />

                {/* Haut de carte : Titre à gauche + Lecteur & Mute à droite */}
                <div className="relative z-10 flex items-center justify-between w-full min-w-0">
                  <span className="inline-flex items-center px-2 sm:px-3 py-0.5 sm:py-1 rounded-full bg-[#0C0A09]/70 backdrop-blur-sm border border-white/20 text-[9px] sm:text-[11px] font-semibold text-white tracking-wide shadow-sm shrink-0 whitespace-nowrap leading-none select-none max-w-[calc(100%-60px)] truncate">
                    <span className="hidden sm:inline">Choisir un expert</span>
                    <span className="sm:hidden">Un expert</span>
                  </span>
                  
                  <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                    {/* Icône mute si vidéo active */}
                    {duoPreviewVideo === 'expert' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsMuted(prev => !prev);
                        }}
                        className="w-7.5 h-7.5 sm:w-8.5 sm:h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border border-[#FBF8F4]/25 text-[#FBF8F4] flex items-center justify-center transition-all cursor-pointer shadow-md hover:scale-105 active:scale-95"
                        title={isMuted ? 'Activer le son' : 'Couper le son'}
                      >
                        {isMuted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#FBF8F4]" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#FBF8F4]" />}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setDuoPreviewVideo(prev => prev === 'expert' ? null : 'expert')}
                      className="w-7.5 h-7.5 sm:w-8.5 sm:h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] text-[#FBF8F4] border border-[#FBF8F4]/25 flex items-center justify-center transition-all duration-200 cursor-pointer shadow-md hover:scale-105 active:scale-95"
                      title={duoPreviewVideo === 'expert' ? "Arrêter la vidéo" : "Visionner l'exemple"}
                    >
                      {duoPreviewVideo === 'expert' ? (
                        <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-[#FBF8F4] text-[#FBF8F4]" />
                      ) : (
                        <TvPlayerIcon className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-[#FBF8F4]" strokeWidth={1.85} />
                      )}
                    </button>
                  </div>
                </div>

                {/* Bas de carte : Uniquement le bouton Choisir en bas à droite */}
                <div className="relative z-10 w-full flex items-end justify-end pointer-events-auto pt-1 sm:pt-2">
                  <LegbaArchButton
                    isCenterAction={true}
                    resetKey="studio-duo-expert"
                    onActivate={() => onNavigate({ 
                      type: 'request_videographer',
                      returnPillarId: activePillar?.id,
                      returnCastingCategoryId: activeCastingCategory?.id,
                      returnFinalChoiceId: selectedFinalChoice?.id,
                      returnPartId: selectedSeriesSide || selectedPartId
                    })}
                  />
                </div>
              </div>

            </div>
          </div>
        </div>
      ) : isLevel0 ? (
        /* ========================================================================= */
        /* 3A. NIVEAU 0 : CHOIX ENTRE DUOCUMENTAIRES ET FOCUS AVEC MINI-COMPILATIONS */
        /* ========================================================================= */
        <StageCarousel3D
          items={VISIBLE_STUDIO_PILLARS}
          currentIndex={selectedPillarIndex}
          onIndexChange={(nextIdx) => {
            setSelectedPillarIndex(nextIdx);
            setPlayingCardId(null);
            celestialAudio?.playOrbSelect?.();
          }}
          getKey={(pillar) => `studio-pillar-card-${pillar.id}`}
          circular={VISIBLE_STUDIO_PILLARS.length >= 3}
          dragDisabled={Boolean(synopsisModalItem || coproduceModalSeriesId)}
          showDesktopArrows={SHOW_CAROUSEL_ARROWS}
          prevAriaLabel="Direction précédente"
          nextAriaLabel="Direction suivante"
          renderCard={(pillar, idx, { isCenter }) => {
            const isPlaying = playingCardId === pillar.id && isCenter;

            return (
              <div className="relative w-full h-full flex flex-col justify-between p-2.5 sm:p-4 text-white bg-[#0C0A09]">
                {isPlaying ? (
                  <video
                    src={pillar.videoUrl}
                    poster={pillar.posterUrl}
                    preload="metadata"
                    autoPlay
                    loop
                    playsInline
                    muted={isMuted}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src={pillar.posterUrl}
                    alt={pillar.title}
                    loading={isCenter ? 'eager' : 'lazy'}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  />
                )}

                <div className="absolute inset-0 bg-gradient-to-b from-[#0C0A09]/26 via-transparent to-[#0C0A09]/78 pointer-events-none" />

                {/* HAUT : Pastille Titre à gauche + Lecteur & Mute à droite */}
                <div className="relative z-10 flex items-center justify-between gap-1.5 pointer-events-auto w-full min-w-0">
                  <div className="inline-flex w-fit max-w-[calc(100%-64px)] items-center px-2.5 sm:px-3 py-1 rounded-full bg-[#0C0A09]/70 backdrop-blur-sm border border-white/20 shadow-md">
                    <span
                      className="font-editorial text-[9.5px] sm:text-xs font-semibold text-white leading-none whitespace-nowrap tracking-wide select-none truncate"
                      title={pillar.title}
                    >
                      {renderBrandTitle(pillar.title, 'dark')}
                    </span>
                  </div>

                  <div
                    className="flex items-center gap-1.5 shrink-0"
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                  >
                    {isPlaying && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsMuted((prev) => !prev);
                        }}
                        className="w-8 h-8 sm:w-8.5 sm:h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border border-[#FBF8F4]/25 text-[#FBF8F4] flex items-center justify-center transition-all cursor-pointer shadow-md hover:scale-105 active:scale-95"
                        title={isMuted ? 'Activer le son' : 'Couper le son'}
                      >
                        {isMuted ? <VolumeX className="w-4 h-4 text-[#FBF8F4]" /> : <Volume2 className="w-4 h-4 text-[#FBF8F4]" />}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (!isCenter) {
                          setSelectedPillarIndex(idx);
                          setPlayingCardId(null);
                        } else {
                          setPlayingCardId(isPlaying ? null : pillar.id);
                        }
                      }}
                      className="w-8 h-8 sm:w-8.5 sm:h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] text-[#FBF8F4] border border-[#FBF8F4]/25 hover:border-[#9C432A] flex items-center justify-center transition-all duration-200 cursor-pointer shadow-md hover:scale-105 active:scale-95 shrink-0"
                      title={isPlaying ? 'Mettre en pause' : `Visionner ${pillar.title}`}
                    >
                      {isPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-[#FBF8F4] text-[#FBF8F4]" />
                      ) : (
                        <TvPlayerIcon className="w-5 h-5 text-[#FBF8F4] transition-transform" strokeWidth={1.85} />
                      )}
                    </button>
                  </div>
                </div>

                {/* BAS : Papyrus (synopsis) à gauche + Choisir à droite */}
                <div
                  className="relative z-10 w-full flex items-end justify-between pointer-events-auto pt-2"
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSynopsisModalItem(pillar);
                      celestialAudio?.playOrbSelect?.();
                    }}
                    className="w-8.5 h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] text-[#FBF8F4] border border-[#FBF8F4]/25 hover:border-[#9C432A] flex items-center justify-center transition-all duration-200 cursor-pointer shadow-md hover:scale-105 active:scale-95 shrink-0"
                    title="Lire le synopsis"
                  >
                    <Scroll className="w-4 h-4 text-[#FBF8F4]" strokeWidth={1.85} />
                  </button>

                  <LegbaArchButton
                    isCenterAction={isCenter}
                    resetKey={`studio-level0-${pillar.id}`}
                    onCenterCard={() => {
                      setSelectedPillarIndex(idx);
                      setPlayingCardId(null);
                    }}
                    onActivate={() => handleSelectPillar(pillar)}
                  />
                </div>
              </div>
            );
          }}
        />
      ) : (
        /* ========================================================================= */
        /* 3B. ZONE CENTRALE : CARROUSEL 3D DES THÉMATIQUES / CATÉGORIES             */
        /* ========================================================================= */
        <div 
          className="relative flex-1 flex flex-col items-center justify-center min-h-0 py-1 select-none overflow-hidden touch-pan-y"
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onTouchCancel={() => { isDraggingRef.current = false; setDragOffset(0); }}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseUp}
        >
          {/* Flèche Gauche */}
          {SHOW_CAROUSEL_ARROWS && (
          <button
            onClick={goToPrev}
            className="flex absolute left-1 sm:left-3 lg:left-6 z-40 w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#2A1A14] hover:bg-[#9C432A] text-[#FBF8F4] border border-[#FBF8F4]/20 shadow-lg items-center justify-center transition-all cursor-pointer transform hover:scale-105 active:scale-95"
            title="Précédent"
            aria-label="Précédent"
            id="prev-carousel-btn"
          >
            <NavRetourIcon className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-[#FBF8F4]" />
          </button>
          )}

          {/* SCÈNE 3D AVEC PERSPECTIVE JEU VIDÉO */}
          <div 
            className="relative w-full h-full flex items-center justify-center pointer-events-none"
            style={{ 
              perspective: STAGE_PERSPECTIVE,
              perspectiveOrigin: 'center center'
            }}
          >
            <div 
              className="relative w-full h-full flex items-center justify-center pointer-events-none"
              style={{
                transformStyle: 'preserve-3d'
              }}
            >
              {currentList.map((item, idx) => {
                const n = currentList.length;
                const rawDiff = (idx - currentIndex) % n;
                const diff = rawDiff > n / 2 ? rawDiff - n : rawDiff < -n / 2 ? rawDiff + n : rawDiff;
                if (Math.abs(diff) > 2) return null;
                const isCenter = diff === 0;

                let transformStyle = '';
                let zIndex = 10;
                let opacity = 0;
                let pointerEvents: 'auto' | 'none' = 'none';

                if (diff === 0) {
                  // Carte active au centre
                  transformStyle = `translateX(${dragOffset}px) translateZ(${STAGE_CENTER_TRANSLATE_Z}px) rotateY(${dragOffset * -0.15}deg) scale(1)`;
                  zIndex = 30;
                  opacity = 1;
                  pointerEvents = 'auto';
                } else if (diff === 1) {
                  // Carte voisine droite
                  transformStyle = `translateX(calc(55% + ${dragOffset}px)) translateZ(-60px) rotateY(-26deg) scale(0.86)`;
                  zIndex = 20;
                  opacity = 0.75;
                  pointerEvents = 'auto';
                } else if (diff === -1) {
                  // Carte voisine gauche
                  transformStyle = `translateX(calc(-55% + ${dragOffset}px)) translateZ(-60px) rotateY(26deg) scale(0.86)`;
                  zIndex = 20;
                  opacity = 0.75;
                  pointerEvents = 'auto';
                } else if (diff === 2) {
                  // Carte droite plus éloignée
                  transformStyle = `translateX(calc(100% + ${dragOffset}px)) translateZ(-140px) rotateY(-40deg) scale(0.72)`;
                  zIndex = 10;
                  opacity = 0.35;
                  pointerEvents = 'auto';
                } else if (diff === -2) {
                  // Carte gauche plus éloignée
                  transformStyle = `translateX(calc(-100% + ${dragOffset}px)) translateZ(-140px) rotateY(40deg) scale(0.72)`;
                  zIndex = 10;
                  opacity = 0.35;
                  pointerEvents = 'auto';
                }

                const isPlaying = playingCardId === item.id && isCenter;
                const castingItem = item as StudioPillarItem;
                const hasSubCategories = isLevel1 && Boolean(castingItem.subCategories && castingItem.subCategories.length > 0);
                const isSeriesAudioCard = isLevel1 && (activePillar?.id === 'duos' || activePillar?.id === 'focus');
                const isPortraitCategoryCard = isLevel1 && activePillar?.id === 'soi';
                const isSagasThemeCard = isLevel1 && (activePillar?.id === 'sagas' || activePillar?.id === 'spots');
                const isPortraitQuestionCard = isLevel2 && activePillar?.id === 'soi';
                const isFocusQuestionCard = isLevel2 && activePillar?.id === 'focus';
                const isSideAudioCard = isSideSelectionLevel && activePillar?.id === 'duos';
                const isQuestionCard = isPortraitQuestionCard || isFocusQuestionCard || isSagasThemeCard || (isLevel2 && activePillar?.id === 'duos');
                const isEpisodeAudioCard = isPortraitQuestionCard || (isLevel2 && activePillar?.id === 'duos');
                const isAudioCard = isSeriesAudioCard || isSideAudioCard || isPortraitCategoryCard || isSagasThemeCard || isEpisodeAudioCard;
                const isSynopsisAudioMode = isSeriesAudioCard || isSideAudioCard || isPortraitCategoryCard || isSagasThemeCard;
                const showTopRightPlayButton = !isLevel0 && !isFocusQuestionCard;
                const resolvedCardPosterUrl =
                  isLevel2 && activePillar?.id === 'duos' && selectedSeriesSide
                    ? selectedSeriesSide === 'part-a'
                      ? (castingItem.partAPosterUrl || item.posterUrl)
                      : (castingItem.partBPosterUrl || item.posterUrl)
                    : item.posterUrl;

                return (
                  <div
                    key={`carousel-card-${item.id}`}
                    onClick={() => {
                      if (didDragRef.current) {
                        didDragRef.current = false;
                        return;
                      }
                      if (!isCenter) {
                        // Clic sur une carte latérale : la faire pivoter immédiatement au centre
                        stopVoicePlayback();
                        setCurrentIndex(idx);
                        celestialAudio?.playOrbSelect?.();
                      }
                    }}
                    style={{
                      transform: transformStyle,
                      zIndex,
                      opacity,
                      pointerEvents,
                      transition: isDraggingRef.current ? 'none' : 'transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.24s ease'
                    }}
                    className={`absolute ${STAGE_CARD_DIMENSIONS_CLASS} rounded-2xl sm:rounded-3xl overflow-hidden flex flex-col justify-between p-2.5 sm:p-4 select-none bg-[#0C0A09] text-white border transition-colors ${
                      isCenter ? 'border-stone-200/90 ring-1 ring-white/30' : 'border-white/15 cursor-pointer [&_*]:!pointer-events-none'
                    }`}
                  >
                    {/* Image d'illustration cinéma OU Vidéo si lecture activée (affiche animée en zoom/dézoom pour cartes audio) */}
                    {isPlaying && !isAudioCard ? (
                      <video
                        src={item.videoUrl}
                        poster={resolvedCardPosterUrl}
                        preload="metadata"
                        autoPlay
                        loop
                        playsInline
                        muted={isMuted}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={resolvedCardPosterUrl}
                        alt={item.title}
                        loading={Math.abs(diff) <= 1 ? 'eager' : 'lazy'}
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.currentTarget;
                          target.onerror = null;
                          target.src =
                            isLevel2 && chosenSeriesSide?.posterUrl
                              ? chosenSeriesSide.posterUrl
                              : isLevel2 && activeCastingCategory?.posterUrl
                                ? activeCastingCategory.posterUrl
                                : isSideSelectionLevel && activeRegistrySeries?.posterUrl
                                  ? activeRegistrySeries.posterUrl
                                  : encodeURI('/Posters/Duos/Modernite\u0301 <> Tradition.png');
                        }}
                        className={`absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-300 ${
                          isPlaying && isAudioCard ? 'animate-poster-kenburns' : ''
                        }`}
                      />
                    )}

                    {/* Voile cinématographique : léger en haut pour laisser vivre l'illustration, puis dégradé sombre progressif en bas pour la lisibilité */}
                    <div
                      style={
                        isSagasThemeCard
                          ? {
                              background:
                                'linear-gradient(to bottom, rgba(12, 10, 9, 0.04) 0%, rgba(12, 10, 9, 0.02) 45%, rgba(12, 10, 9, 0.42) 60%, rgba(12, 10, 9, 0.78) 74%, rgba(12, 10, 9, 0.93) 86%, rgba(12, 10, 9, 0.98) 100%)'
                            }
                          : isQuestionCard
                            ? {
                                background:
                                  'linear-gradient(to bottom, rgba(12, 10, 9,0.06) 0%, rgba(12, 10, 9,0.04) 38%, rgba(12, 10, 9,0.56) 60%, rgba(12, 10, 9,0.85) 82%, rgba(12, 10, 9,0.96) 100%)'
                              }
                            : undefined
                      }
                      className={`absolute inset-0 pointer-events-none ${
                        isQuestionCard
                          ? ''
                          : 'bg-gradient-to-b from-[#0C0A09]/26 via-transparent to-[#0C0A09]/78'
                      }`}
                    />

                    {/* ========================================================= */}
                    {/* HAUT : Titre série/côté sur une seule ligne + Lecture à droite */}
                    {/* ========================================================= */}
                    <div className="relative z-10 flex items-center justify-between gap-1 pointer-events-auto w-full min-w-0">
                      <div className="inline-flex w-fit max-w-full min-w-0 items-center gap-1.5 rounded-full px-2 sm:px-2.5 py-1 bg-[#0C0A09]/70 backdrop-blur-sm border border-white/20 shadow-md">
                        <span
                          className="font-editorial text-[8px] sm:text-[9.5px] md:text-[10.5px] font-semibold text-white leading-tight tracking-wide select-none"
                          title={item.title}
                        >
                          {item.title}
                        </span>
                        {isPlaying && isEpisodeAudioCard && !(castingItem.badge && !/^question\b/i.test(castingItem.badge)) && (
                          <span className="inline-flex items-center gap-0.5 h-2.5 shrink-0" aria-hidden="true">
                            <span className="w-0.5 h-2 bg-[#F3C677] rounded-full animate-modern-wave" />
                            <span className="w-0.5 h-2.5 bg-[#F3C677] rounded-full animate-modern-wave [animation-delay:0.15s]" />
                            <span className="w-0.5 h-1.5 bg-[#F3C677] rounded-full animate-modern-wave [animation-delay:0.3s]" />
                          </span>
                        )}
                      </div>

                      {/* Déclencheur lecture vidéo (ou lecture vocale sur carte Série / Côté / Épisode) en haut à droite */}
                      {showTopRightPlayButton && (
                      <div 
                        className="flex items-center gap-1 shrink-0"
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                      >
                        {/* Bouton Muet discret (uniquement si vidéo en cours hors carte audio) */}
                        {isPlaying && !isAudioCard && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setIsMuted((prev) => !prev);
                            }}
                            onMouseDown={(e) => e.stopPropagation()}
                            onTouchStart={(e) => e.stopPropagation()}
                            className="w-8 h-8 sm:w-8.5 sm:h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border border-[#FBF8F4]/25 text-[#FBF8F4] flex items-center justify-center transition-all cursor-pointer shadow-md hover:scale-105 active:scale-95"
                            title={isMuted ? 'Activer le son' : 'Couper le son'}
                          >
                            {isMuted ? <VolumeX className="w-4 h-4 text-[#FBF8F4]" /> : <Volume2 className="w-4 h-4 text-[#FBF8F4]" />}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (!isCenter) {
                              stopVoicePlayback();
                              setCurrentIndex(idx);
                            } else if (isAudioCard) {
                              if (isPlaying) {
                                stopVoicePlayback();
                              } else {
                                setPlayingCardId(item.id);
                                setTypingCardId(null);
                                setTypingQuestionProgress(1);
                                episodeVoiceReader.speak(
                                  isSynopsisAudioMode
                                    ? {
                                        mode: 'trailer',
                                        synopsis: castingItem.subtitle,
                                        onLoadStart: () => setIsAudioLoading(true),
                                        onStart: () => setIsAudioLoading(false),
                                        onEnd: () => {
                                          setIsAudioLoading(false);
                                          setPlayingCardId((prev) => (prev === item.id ? null : prev));
                                        },
                                        onError: (msg) => {
                                          setIsAudioLoading(false);
                                          setPlayingCardId((prev) => (prev === item.id ? null : prev));
                                          showToast(msg || "La lecture vocale n'est pas disponible.");
                                        }
                                      }
                                    : {
                                        ...buildEpisodeVoiceConfig(castingItem, isPortraitQuestionCard),
                                        onLoadStart: () => setIsAudioLoading(true),
                                        onStart: () => {
                                          setIsAudioLoading(false);
                                          setTypingCardId(item.id);
                                          setTypingQuestionProgress(0);
                                        },
                                        onProgress: (_overall, qProgress) => {
                                          setTypingQuestionProgress(qProgress);
                                        },
                                        onEnd: () => {
                                          setIsAudioLoading(false);
                                          setTypingQuestionProgress(1);
                                          setTypingCardId((prev) => (prev === item.id ? null : prev));
                                          setPlayingCardId((prev) => (prev === item.id ? null : prev));
                                        },
                                        onError: (msg) => {
                                          setIsAudioLoading(false);
                                          setTypingQuestionProgress(1);
                                          setTypingCardId((prev) => (prev === item.id ? null : prev));
                                          setPlayingCardId((prev) => (prev === item.id ? null : prev));
                                          showToast(msg || "La lecture vocale n'est pas disponible.");
                                        }
                                      }
                                );
                              }
                            } else {
                              setPlayingCardId(isPlaying ? null : item.id);
                            }
                          }}
                          onMouseDown={(e) => e.stopPropagation()}
                          onTouchStart={(e) => e.stopPropagation()}
                          className={`w-8 h-8 sm:w-8.5 sm:h-8.5 rounded-xl text-[#FBF8F4] border flex items-center justify-center transition-all duration-200 cursor-pointer shadow-md hover:scale-105 active:scale-95 shrink-0 ${
                            isPlaying && isAudioCard
                              ? 'bg-[#9C432A] border-[#FBF8F4]/40 hover:bg-[#9C432A]'
                              : 'bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border-[#FBF8F4]/25 hover:border-[#9C432A]'
                          }`}
                          title={
                            isSynopsisAudioMode
                              ? isPlaying
                                ? 'Arrêter la lecture du synopsis'
                                : 'Écouter le synopsis'
                              : isEpisodeAudioCard
                                ? isPlaying
                                  ? 'Arrêter la lecture audio'
                                  : 'Écouter la question'
                                : isPlaying
                                  ? 'Mettre en pause'
                                  : `Visionner ${item.title}`
                          }
                        >
                          {isPlaying && isAudioCard && isAudioLoading ? (
                            <Loader2 className="w-4 h-4 text-[#FBF8F4] animate-spin" />
                          ) : isPlaying ? (
                            <Pause className="w-4 h-4 fill-[#FBF8F4] text-[#FBF8F4]" />
                          ) : (
                            <TvPlayerIcon className="w-5 h-5 text-[#FBF8F4] transition-transform" strokeWidth={1.85} />
                          )}
                        </button>
                      </div>
                      )}
                    </div>

                    {/* ========================================================= */}
                    {/* BAS DU VISUEL : Question positionnée en bas + effet dactylo */}
                    {/* ========================================================= */}
                    {isQuestionCard && castingItem.question && (() => {
                      const visibleBadge =
                        castingItem.badge && !/^question\b/i.test(castingItem.badge)
                          ? castingItem.badge
                          : null;
                      const visibleEpisodeTitle =
                        castingItem.episodeTitle && castingItem.episodeTitle !== item.title
                          ? castingItem.episodeTitle
                          : null;
                      const isTypingThisCard = isPlaying && !isAudioLoading && typingCardId === item.id;
                      const fullQuestion = castingItem.question;
                      const totalChars = fullQuestion.length;
                      const revealedCount = isTypingThisCard
                        ? Math.min(totalChars, Math.max(0, Math.round(totalChars * typingQuestionProgress)))
                        : totalChars;
                      const revealedText = fullQuestion.slice(0, revealedCount);
                      const hiddenText = fullQuestion.slice(revealedCount);

                      const isFocusEpisodeCard = activePillar?.id === 'focus';
                      const combinedHeaderText =
                        visibleBadge && visibleEpisodeTitle
                          ? `${visibleBadge} : ${visibleEpisodeTitle}`
                          : visibleBadge || visibleEpisodeTitle;

                      return (
                        <div className="relative z-10 flex-1 flex flex-col justify-end min-h-0 px-1 sm:px-2 pb-2 sm:pb-3.5 pt-4 pointer-events-none">
                          {combinedHeaderText && (
                            <div className="w-full text-left mb-1.5 sm:mb-2 flex items-center gap-1.5">
                              <p
                                className={`font-editorial text-xs sm:text-[13.5px] font-bold text-left leading-snug drop-shadow-[0_2px_6px_rgba(0,0,0,0.92)] ${
                                  isFocusEpisodeCard ? 'text-[#F9AC8E]' : 'text-[#F3C677]'
                                }`}
                              >
                                {combinedHeaderText}
                              </p>
                              {isPlaying && visibleBadge && (
                                <span className="inline-flex items-center gap-0.5 h-3 shrink-0" aria-hidden="true">
                                  <span className="w-0.5 h-2.5 bg-[#F3C677] rounded-full animate-modern-wave" />
                                  <span className="w-0.5 h-3 bg-[#F3C677] rounded-full animate-modern-wave [animation-delay:0.15s]" />
                                  <span className="w-0.5 h-2 bg-[#F3C677] rounded-full animate-modern-wave [animation-delay:0.3s]" />
                                </span>
                              )}
                            </div>
                          )}

                          <p
                            className={`${
                              isSagasThemeCard ? 'text-left' : 'text-justify'
                            } text-[11.5px] sm:text-[13px] font-medium text-white leading-relaxed drop-shadow-[0_2px_8px_rgba(0,0,0,0.92)]`}
                          >
                            {isTypingThisCard ? (
                              <>
                                <span>{revealedText}</span>
                                {revealedCount < totalChars && (
                                  <span
                                    className="inline-block relative w-0 h-[0.95em] align-middle"
                                    aria-hidden="true"
                                  >
                                    <span className="absolute left-0 top-0 w-[1.5px] h-full bg-[#F3C677] animate-pulse" />
                                  </span>
                                )}
                                <span className="opacity-0 select-none" aria-hidden="true">
                                  {hiddenText}
                                </span>
                              </>
                            ) : (
                              fullQuestion
                            )}
                          </p>
                        </div>
                      );
                    })()}

                    {/* ========================================================= */}
                    {/* BAS : ÉPURÉ (Pas de texte encombrant)                      */}
                    {/* À gauche : Papyrus (synopsis)                             */}
                    {/* À droite : Bouton discret « Choisir » avec icône de porte */}
                    {/* ========================================================= */}
                    <div 
                      className="relative z-10 w-full flex items-end justify-between pointer-events-auto pt-2"
                      onMouseDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                    >
                      {/* GROUPE GAUCHE : Papyrus pour le synopsis (+ Coproduire sur les cartes séries) */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setSeriesReminderView('series');
                            setSynopsisModalItem(item);
                            celestialAudio?.playOrbSelect?.();
                          }}
                          className="w-8.5 h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] text-[#FBF8F4] border border-[#FBF8F4]/25 hover:border-[#9C432A] flex items-center justify-center transition-all duration-200 cursor-pointer shadow-md hover:scale-105 active:scale-95"
                          title={
                            isLevel2 && (activePillar?.id === 'duos' || activePillar?.id === 'focus')
                              ? 'Rappel de la série'
                              : 'Lire le synopsis'
                          }
                        >
                          <Scroll className="w-4 h-4 text-[#FBF8F4]" strokeWidth={1.85} />
                        </button>

                        {isSeriesAudioCard && (() => {
                          const seriesKey = resolveCanonicalSeriesId(castingItem.seriesId || castingItem.id) || castingItem.seriesId || castingItem.id;
                          const isCoproduced = coproducedSeriesIds.has(seriesKey);
                          return (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (!isCenter) {
                                  setCurrentIndex(idx);
                                  return;
                                }
                                setCoproduceShares(1);
                                setCoproduceModalSeriesId(castingItem.seriesId || castingItem.id);
                                celestialAudio?.playOrbSelect?.();
                              }}
                              className={`w-8.5 h-8.5 rounded-xl border flex items-center justify-center transition-all duration-200 cursor-pointer shadow-md hover:scale-105 active:scale-95 ${
                                isCoproduced
                                  ? 'bg-[#FBF8F4] border-[#9C432A] text-[#9C432A]'
                                  : 'bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border-[#FBF8F4]/25 hover:border-[#9C432A] text-[#FBF8F4]'
                              }`}
                              title="Coproduire"
                              aria-label={`Coproduire ${item.title}`}
                            >
                              <CoproductionIrisIcon className="w-5 h-5" active={isCoproduced} />
                            </button>
                          );
                        })()}
                      </div>

                      {/* GROUPE DROIT : Bouton discret « Choisir » avec icône porte */}
                      <div>
                        {/* 1. Niveau 0 : Choisir */}
                        {isLevel0 && (
                          <LegbaArchButton
                            isCenterAction={isCenter}
                            resetKey={`studio-c-l0-${item.id}`}
                            onCenterCard={() => setCurrentIndex(idx)}
                            onActivate={() => handleSelectPillar(item as StudioPillar)}
                          />
                        )}

                        {/* 1b. Sélection du côté (A ou B) : Choisir */}
                        {isSideSelectionLevel && (
                          <LegbaArchButton
                            isCenterAction={isCenter}
                            resetKey={`studio-c-side-${activeCastingCategory?.id || ''}-${item.id}`}
                            onCenterCard={() => setCurrentIndex(idx)}
                            onActivate={() => handleSelectSeriesSide(item.id as 'part-a' | 'part-b')}
                          />
                        )}

                        {/* 2. Niveau 1 (Séries / Casting avec sous-catégories) : Choisir */}
                        {hasSubCategories && (
                          <LegbaArchButton
                            isCenterAction={isCenter}
                            resetKey={`studio-c-sub-${activePillar?.id || ''}-${item.id}`}
                            onCenterCard={() => setCurrentIndex(idx)}
                            onActivate={() => handleSelectCastingCategory(item as StudioPillarItem)}
                          />
                        )}

                        {/* 3. Choix final (Questions de série, Lumière, Portrait ou sous-thématiques Casting) */}
                        {(!isLevel0 && !isSideSelectionLevel && !hasSubCategories) && (
                          <LegbaArchButton
                            isCenterAction={isCenter}
                            resetKey={`studio-c-final-${activePillar?.id || ''}-${activeCastingCategory?.id || ''}-${item.id}`}
                            onCenterCard={() => setCurrentIndex(idx)}
                            onActivate={() =>
                              handleSelectFinalChoice({
                                ...(item as StudioPillarItem),
                                posterUrl: resolvedCardPosterUrl
                              })
                            }
                          />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Flèche Droite */}
          {SHOW_CAROUSEL_ARROWS && (
          <button
            onClick={goToNext}
            className="flex absolute right-1 sm:right-3 lg:right-6 z-40 w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#2A1A14] hover:bg-[#9C432A] text-[#FBF8F4] border border-[#FBF8F4]/20 shadow-lg items-center justify-center transition-all cursor-pointer transform hover:scale-105 active:scale-95"
            title="Suivant"
            aria-label="Suivant"
            id="next-carousel-btn"
          >
            <NavSuivantIcon className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-[#FBF8F4]" />
          </button>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. MODALE SYNOPSIS OU RAPPEL DE SÉRIE (LARGEUR CALQUÉE SUR LA CARTE)      */}
      {/* ========================================================================= */}
      {synopsisModalItem && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0C0A09]/45 backdrop-blur-[2px] animate-modal-backdrop"
          onClick={closeSynopsisModal}
        >
          {/* Largeur strictement égale à la largeur d'une carte vidéo */}
          <div 
            className="w-[min(calc(100vw-64px),calc((100dvh-230px)*9/16))] max-w-[228px] sm:max-w-[270px] md:max-w-[290px] max-h-[78dvh] bg-[#FAF7F2] rounded-3xl p-4 sm:p-5 shadow-2xl border border-stone-200 flex flex-col gap-3 animate-modal-sheet text-stone-800"
            onClick={(e) => e.stopPropagation()}
          >
            {isEpisodeSeriesReminderModal && activeCastingCategory ? (
              <>
                <div className="flex items-center gap-2 border-b border-stone-200/80 pb-2.5 shrink-0">
                  <div className="w-7 h-7 rounded-xl bg-[#9C432A] text-white flex items-center justify-center shrink-0">
                    <Scroll className="w-3.5 h-3.5 text-white" />
                  </div>
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className="text-[9.5px] font-bold uppercase tracking-wider text-stone-400 leading-none mb-0.5">
                      Rappel de la série
                    </span>
                    <h3 className="font-editorial text-[11px] sm:text-sm font-semibold text-stone-900 leading-tight truncate">
                      {activeCastingCategory.title}
                    </h3>
                    {chosenSeriesSide && (
                      <span className="text-[10.5px] font-medium text-[#A2482B] leading-snug mt-0.5 truncate">
                        Côté {chosenSeriesSide.name}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={closeSynopsisModal}
                    className="w-6.5 h-6.5 rounded-lg hover:bg-[#A2482B]/10 text-[#A2482B] hover:text-[#8A3B22] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    title="Fermer"
                    aria-label="Fermer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {chosenSeriesSide && (
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-200/70 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSeriesReminderView('series')}
                      className={`py-1 px-2 rounded-lg text-[10px] sm:text-[11px] font-semibold transition-all cursor-pointer truncate ${
                        seriesReminderView === 'series'
                          ? 'bg-white text-stone-900 shadow-xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Série
                    </button>
                    <button
                      type="button"
                      onClick={() => setSeriesReminderView('side')}
                      className={`py-1 px-2 rounded-lg text-[10px] sm:text-[11px] font-semibold transition-all cursor-pointer truncate ${
                        seriesReminderView === 'side'
                          ? 'bg-white text-[#A2482B] shadow-xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {chosenSeriesSide.name}
                    </button>
                  </div>
                )}

                <div className="flex-1 min-h-0 flex items-center justify-center py-0.5">
                  <div className="h-[min(44dvh,305px)] max-w-full aspect-[9/16] rounded-2xl overflow-hidden border border-stone-200 shadow-md bg-[#1C1917] relative">
                    <img
                      src={
                        chosenSeriesSide && seriesReminderView === 'side'
                          ? chosenSeriesSide.posterUrl
                          : activeCastingCategory.posterUrl
                      }
                      alt={
                        chosenSeriesSide && seriesReminderView === 'side'
                          ? `${activeCastingCategory.title} — ${chosenSeriesSide.name}`
                          : activeCastingCategory.title
                      }
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Header épuré : Papyrus + Nom de la carte + Lecture bande-annonce / Fermer */}
                <div className="flex items-center gap-2 border-b border-stone-200/80 pb-2.5 shrink-0">
                  <div className="w-7 h-7 rounded-xl bg-[#9C432A] text-white flex items-center justify-center shrink-0">
                    <Scroll className="w-3.5 h-3.5 text-white" />
                  </div>
                  <div className="flex flex-col min-w-0 flex-1">
                    <h3 className="font-editorial text-[11px] sm:text-sm font-semibold text-stone-900 leading-tight">
                      {renderBrandTitle(synopsisModalItem.title, 'light')}
                    </h3>
                    {'sousTitre' in synopsisModalItem && synopsisModalItem.sousTitre && (
                      <span className="text-[10.5px] font-medium text-stone-500 leading-snug mt-0.5">
                        {synopsisModalItem.sousTitre}
                      </span>
                    )}
                  </div>
                  {isTrailerSynopsisModal ? (
                    <button
                      type="button"
                      onClick={handleToggleSynopsisModalVoice}
                      className={`w-7.5 h-7.5 rounded-xl border flex items-center justify-center transition-all duration-200 cursor-pointer shrink-0 shadow-xs hover:scale-105 active:scale-95 ${
                        isSynopsisModalPlaying || isSynopsisModalLoading
                          ? 'bg-[#A2482B] border-[#A2482B] text-white'
                          : 'bg-[#1C1917] hover:bg-[#A2482B] border-[#1C1917]/20 hover:border-[#A2482B] text-white'
                      }`}
                      title={
                        isSynopsisModalLoading
                          ? 'Chargement de la voix...'
                          : isSynopsisModalPlaying
                            ? 'Arrêter la lecture du synopsis'
                            : 'Écouter le synopsis'
                      }
                      aria-label={isSynopsisModalPlaying ? 'Arrêter la lecture du synopsis' : 'Écouter le synopsis'}
                    >
                      {isSynopsisModalLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isSynopsisModalPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <TvPlayerIcon className="w-4 h-4" strokeWidth={1.75} />
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={closeSynopsisModal}
                      className="w-6.5 h-6.5 rounded-lg hover:bg-[#A2482B]/10 text-[#A2482B] hover:text-[#8A3B22] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                      title="Fermer"
                      aria-label="Fermer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Corps de la présentation textuelle : uniquement le synopsis */}
                <div className="py-1 overflow-y-auto pr-1 min-h-0">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block mb-1">
                      Synopsis
                    </span>
                    <p className="text-stone-700 text-xs sm:text-[13px] leading-relaxed">
                      {synopsisModalItem.subtitle}
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4b. MODALE PARTICIPATION SÉRIE                                            */}
      {/* ========================================================================= */}
      <CardWidthModal
        isOpen={Boolean(coproduceModalSeriesId)}
        onClose={() => setCoproduceModalSeriesId(null)}
        ariaLabel="Soutenir cette série"
        className="p-4 sm:p-5 space-y-3 text-stone-800"
      >
        {coproduceModalSeriesId && (() => {
          const stats = getSeriesStats(coproduceModalSeriesId);
          const totalAmount = coproduceShares * DEMO_SHARE_UNIT_FCFA;

          return (
            <>
              <div className="flex items-center gap-2 border-b border-stone-200/80 pb-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#9C432A] text-white flex items-center justify-center shrink-0">
                  <CoproductionIrisIcon className="w-5 h-5" active={true} color="#FFFFFF" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-editorial text-xs sm:text-sm font-semibold text-[#2A1A14] leading-tight truncate">
                    {stats.seriesTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCoproduceModalSeriesId(null)}
                  className="w-7 h-7 rounded-lg bg-[#2A1A14]/5 hover:bg-[#9C432A] text-[#2A1A14] hover:text-[#FBF8F4] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  title="Fermer"
                  aria-label="Fermer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="rounded-xl bg-[#FBF8F4] border border-[#2A1A14]/15 p-3 text-center space-y-1.5">
                <p className="text-xs sm:text-[12.5px] text-[#2A1A14] leading-relaxed font-medium">
                  Devenez coproducteur de cette série et participez au partage d&apos;histoires importantes.
                </p>
                <p className="text-[10.5px] text-[#2A1A14]/70 leading-relaxed">
                  Chaque lame de l&apos;objectif représente une part de coproduction, et l&apos;ensemble forme un tout.
                </p>
              </div>

              <div className="rounded-xl bg-white border border-stone-200 p-2.5 sm:p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-stone-600">
                  <span>Prix de la part</span>
                  <span className="font-semibold text-stone-900">{formatFcfa(DEMO_SHARE_UNIT_FCFA)}</span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="coproduce-shares-input"
                    className="text-[11px] text-stone-600 shrink-0"
                  >
                    Parts
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setCoproduceShares((prev) => Math.max(1, prev - 1))}
                      disabled={coproduceShares <= 1}
                      aria-label="Diminuer le nombre de parts"
                      className="w-6 h-6 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-100 disabled:opacity-40 disabled:cursor-not-allowed text-stone-700 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      id="coproduce-shares-input"
                      type="text"
                      inputMode="numeric"
                      aria-label="Nombre de parts"
                      value={coproduceShares}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '');
                        if (!digits) {
                          setCoproduceShares(1);
                          return;
                        }
                        const parsed = parseInt(digits, 10);
                        setCoproduceShares(Math.min(999, Math.max(1, parsed)));
                      }}
                      className="w-10 h-6 text-center text-xs font-bold text-stone-900 bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#A2482B]"
                    />
                    <button
                      type="button"
                      onClick={() => setCoproduceShares((prev) => Math.min(999, prev + 1))}
                      aria-label="Augmenter le nombre de parts"
                      className="w-6 h-6 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-700 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="border-t border-stone-100 pt-2 flex items-center justify-between">
                  <span className="text-[11px] font-medium text-stone-600">Total</span>
                  <span className="text-xs sm:text-sm font-bold text-stone-900">{formatFcfa(totalAmount)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  addUserCoproduction(stats.seriesId, coproduceShares);
                  setCoproduceModalSeriesId(null);
                  celestialAudio?.playOrbSelect?.();
                  showToast(`Participation enregistrée : ${stats.seriesTitle}`);
                }}
                className="w-full py-2.5 rounded-xl bg-[#A2482B] hover:bg-[#8A3B22] active:bg-[#7A321B] text-white text-xs font-semibold shadow-md transition-all cursor-pointer active:scale-[0.98]"
              >
                Acquérir
              </button>
            </>
          );
        })()}
      </CardWidthModal>

      {/* Toast de succès téléversement */}
      {uploadSuccessToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-[#1C1917] text-white text-xs font-semibold py-2.5 px-4 rounded-xl shadow-2xl border border-white/20 flex items-center gap-2 animate-in fade-in duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>Votre vidéo sera vérifiée par le comité de validation avant sa publication officielle.</span>
        </div>
      )}

      {/* Toast d'information temporaire */}
      {toastMessage && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-[#A2482B] text-white text-xs font-semibold py-2 px-4 rounded-xl shadow-xl animate-in fade-in duration-150">
          {toastMessage}
        </div>
      )}

      </div>
    </div>
  );
};
