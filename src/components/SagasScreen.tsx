import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  BookOpen,
  Loader2,
  Pause,
  Scroll,
  X
} from 'lucide-react';
import { ViewScreen } from '../types';
import { TvPlayerIcon, NavRetourIcon, NavSuivantIcon } from './YonywoodBrandIcons';
import { COMPANIES_DATA, CompanyEntity } from '../data/companyPortraitsData';
import { UnifiedVideoCardOverlay } from './UnifiedVideoCardOverlay';
import { StageCarousel3D } from './shared/StageCarousel3D';
import { CardWidthModal } from './shared/CardWidthModal';
import { celestialAudio } from '../utils/celestialAudio';
import { episodeVoiceReader } from '../utils/episodeVoiceReader';
import { SHOW_CAROUSEL_ARROWS } from '../config/flags';
import { STAGE_CARD_DIMENSIONS_CLASS, STAGE_CENTER_TRANSLATE_Z } from '../config/cardLayout';
import { getUserVideoSubmissions, USER_VIDEOS_UPDATED_EVENT } from '../utils/userVideoService';
import { FourCriteriaEvalPanel } from './game/FourCriteriaEvalPanel';
import { useActiveVideoWatch } from '../hooks/useActiveVideoWatch';
import { fetchUserEvaluationsBatch } from '../services/gameApi';
import { useAuth } from '../services/authContext';
import spotsEnterpriseCoverImg from '../assets/images/spots_enterprise_cover_1795958963829.jpg';
import sagaHistoireImg from '../assets/images/saga_histoire_v5_1795976514151.jpg';
import sagaFondationImg from '../assets/images/saga_fondation_v4_1795967907449.jpg';
import sagaVisionImg from '../assets/images/saga_vision_v4_1795967911006.jpg';
import sagaPhilosophieImg from '../assets/images/saga_philosophie_v4_1795967907400.jpg';
import sagaProduitsServicesImg from '../assets/images/saga_produits_v4_1795976514460.jpg';
import sagaInnovationImg from '../assets/images/saga_innovation_v4_1795976515818.jpg';
import sagaImpactImg from '../assets/images/saga_impact_v5_1795976516320.jpg';
import sagaEngagementImg from '../assets/images/saga_engagement_v4_1795967909859.jpg';
import sagaTerreFecondeCoverImg from '../assets/images/saga_terre_feconde_illus_1795980992450.jpg';
import sagaHeliosRayCoverImg from '../assets/images/bio_solaire_1792933744556.jpg';
import sagaAuraTechCoverImg from '../assets/images/saga_aura_tech_illus_1795980993886.jpg';
import sagaPureOlympeCoverImg from '../assets/images/saga_pure_olympe_illus_1795980994604.jpg';
import sagaOrbitalTelecomCoverImg from '../assets/images/saga_orbital_telecom_illus_1795980996321.jpg';
import sagaApexAthleticCoverImg from '../assets/images/saga_apex_athletic_illus_1795980997296.jpg';
import sagaHarmonieStudioCoverImg from '../assets/images/saga_harmonie_studio_illus_1795980997113.jpg';
import sagaMaisonOrfevreCoverImg from '../assets/images/kpedetin_joailliere_1792933718361.jpg';
import sagaExecutiveCoverImg from '../assets/images/amara_kouyate_illustration_1794991491805.jpg';
import sagaCinemaStudioCoverImg from '../assets/images/romeo_storyteller_1792933587573.jpg';
import sagaLagoonCoverImg from '../assets/images/kiki_passeur_1792933820505.jpg';
import sagaHeritageEldersCoverImg from '../assets/images/home_afro_storyteller_1792193575638.jpg';
import sagaCoutureCoverImg from '../assets/images/ps_mode_1792086355077.jpg';
import sagaBotaniqueCoverImg from '../assets/images/ayaba_nectar_1792933764727.jpg';
import sagaMobiliteCoverImg from '../assets/images/dossou_logistique_1792933781153.jpg';
import sagaEcologieCoverImg from '../assets/images/projets_ecologie_1792086393821.jpg';
import sagaJoaillerieCoverImg from '../assets/images/marques_luxe_1792086431681.jpg';
import sagaArchitectureCoverImg from '../assets/images/senami_architecte_1792933801804.jpg';
import sagaBeauteCoverImg from '../assets/images/ps_beaute_1792086353881.jpg';
import sagaTissageCoverImg from '../assets/images/sika_tisserande_1792933605542.jpg';
import sagaArtisanatCoverImg from '../assets/images/expertises_artisanat_1792085293909.jpg';
import sagaRythmesCoverImg from '../assets/images/territoires_traditions_1792085253556.jpg';
import sagaFinanceCoverImg from '../assets/images/marques_finance_1792086436922.jpg';
import sagaInnovatriceCoverImg from '../assets/images/senan_innovatrice_1792933679487.jpg';
import sagaAgronomieCoverImg from '../assets/images/fagnon_agronome_1792933698985.jpg';
import sagaLacustreCoverImg from '../assets/images/kiki_passeur_1792933820505.jpg';
import sagaDanxomeTechCoverImg from '../assets/images/marques_tech_1792086434196.jpg';
import sagaMetiersTissageCoverImg from '../assets/images/koffi_portonovo_1792933660999.jpg';

interface SagasScreenProps {
  onNavigate?: (screen: ViewScreen) => void;
  selectedCompanyId?: string;
}

export interface SagaVideoItem {
  id: string;
  companyId: string;
  title: string;
  topicText: string;
  authorName: string;
  authorAvatar: string;
  roleDetail?: string;
  posterUrl: string;
  videoUrl: string;
  credits?: {
    protagonistes?: string[];
    realisation?: string[];
    cadrage?: string[];
    montage?: string[];
    son?: string[];
  };
}

export interface SagaEnterpriseEntry {
  id: string;
  companyName: string;
  category: string;
  location?: string;
  foundedYear?: string;
  tagline: string;
  synopsis: string;
  brandColor: string;
  initials: string;
  coverUrl: string;
  customCoverUrl?: string;
  videos: SagaVideoItem[];
}

// Visuels HD exclusifs aux cartes d'entreprises Sagas (cohérents avec chaque métier, aucun texte)
const COMPANY_SAGA_COVERS: Record<string, string> = {
  'terre-feconde': sagaTerreFecondeCoverImg,
  'helios-ray': sagaHeliosRayCoverImg,
  'aura-tech': sagaAuraTechCoverImg,
  'pure-olympe': sagaPureOlympeCoverImg,
  'orbital-telecom': sagaOrbitalTelecomCoverImg,
  'apex-athletic': sagaApexAthleticCoverImg,
  'soie-trame': sagaTissageCoverImg,
  'nova-banque': sagaExecutiveCoverImg,
  'kaicedrat-bio': sagaBotaniqueCoverImg,
  'vektor-mobilite': sagaMobiliteCoverImg,
  'cinema-solaris': sagaCinemaStudioCoverImg,
  'gaia-circulaire': sagaEcologieCoverImg,
  'maison-orfevre': sagaMaisonOrfevreCoverImg,
  'harmonie-studio': sagaHarmonieStudioCoverImg,
  'atelier-voute': sagaArchitectureCoverImg,
  'oasis-lacs': sagaLagoonCoverImg,
  'danxome-tech': sagaDanxomeTechCoverImg,
  'terres-rouges': sagaArtisanatCoverImg,
  'beaute-noire': sagaBeauteCoverImg,
  'ateliers-cuir': sagaArtisanatCoverImg,
  'clinique-espoir': sagaExecutiveCoverImg,
  'rythmes-sacres': sagaRythmesCoverImg,
  'cite-pecheurs': sagaLacustreCoverImg,
  'logistique-sahel': sagaMobiliteCoverImg,
  'eco-batisseurs': sagaArchitectureCoverImg,
  'saphir-finance': sagaFinanceCoverImg,
  'jardins-suspendus': sagaAgronomieCoverImg,
  'studio-ouidah': sagaCinemaStudioCoverImg,
  'editions-griot': sagaHeritageEldersCoverImg,
  'voix-feminines': sagaExecutiveCoverImg,
  'pepiniere-verte': sagaEcologieCoverImg,
  'savonnerie-royale': sagaBeauteCoverImg,
  'cinema-nomade': sagaCinemaStudioCoverImg,
  'fonderie-abomey': sagaMaisonOrfevreCoverImg,
  'graines-avenir': sagaTerreFecondeCoverImg,
  'ecrin-ivoire': sagaJoaillerieCoverImg,
  'vins-palme': sagaPureOlympeCoverImg,
  'archipel-ganvie': sagaLagoonCoverImg,
  'tresors-botaniques': sagaBotaniqueCoverImg,
  'ebenisterie-sacree': sagaArtisanatCoverImg,
  'vergers-du-sud': sagaAgronomieCoverImg,
  'perles-royales': sagaCoutureCoverImg,
  'horizons-solaires': sagaHeliosRayCoverImg,
  'toile-indigo': sagaMetiersTissageCoverImg,
  'conciergerie-terroir': sagaInnovatriceCoverImg,
  'harmonie-sante': sagaBotaniqueCoverImg,
  'voix-littoral': sagaOrbitalTelecomCoverImg,
  'memoire-vivante': sagaHeritageEldersCoverImg
};

// Accroches narratives (1 à 2 phrases sans question) pour donner envie de découvrir chaque saga
const COMPANY_STORY_HOOKS: Record<string, string> = {
  'terre-feconde': "Découvrez comment sept familles de cultivateurs ont réhabilité des terres épuisées pour bâtir une filière vivrière devenue référence.",
  'helios-ray': "Plongez dans l’épopée d’ingénieurs partis avec trois prototypes sous le bras pour éclairer des villages entiers à l’énergie du soleil.",
  'aura-tech': "Retracez le pari d’une poignée de développeurs qui ont choisi de bâtir des infrastructures souveraines depuis Cotonou plutôt que de s’expatrier.",
  'pure-olympe': "Découvrez le parcours d’une maison née d’une source familiale des collines, aujourd’hui reconnue pour ses infusions botaniques d’exception.",
  'orbital-telecom': "Explorez les coulisses de chantiers audacieux qui ont tiré la fibre optique à travers lagunes et pistes rurales pour relier chaque territoire.",
  'apex-athletic': "Suivez l’histoire d’anciens coureurs décidés à concevoir des équipements de pointe capables d’accompagner les champions d’ici vers les podiums.",
  'soie-trame': "Entrez dans l’intimité d’un atelier où le métier à tisser ancestral rencontre la haute couture contemporaine, fil après fil.",
  'nova-banque': "Découvrez comment une équipe partie d’un simple guichet de proximité a redonné le pouvoir d’entreprendre à des milliers de commerçants.",
  'kaicedrat-bio': "Parcourez le chemin exigeant d’un laboratoire qui a su traduire les savoirs d’herboristes anciens en formules cliniquement validées.",
  'vektor-mobilite': "Découvrez comment un réseau de navettes propres a transformé les trajets quotidiens tout en réinventant la logistique urbaine.",
  'cinema-solaris': "Vivez les débuts modestes d’un collectif équipé d’une seule caméra, devenu l’un des moteurs du grand écran documentaire régional.",
  'gaia-circulaire': "Plongez au cœur d’une aventure industrielle qui transforme chaque déchet plastique en matériau noble pour l’habitat et l’agriculture.",
  'maison-orfevre': "Découvrez comment le feu de la forge familiale a traversé les générations pour élever l’or et le bronze au rang de haute joaillerie.",
  'harmonie-studio': "Découvrez comment sa fondatrice est partie de rien, entre passion de l’ébénisterie acoustique et nuits d’écoute en studio, pour imposer cette signature sonore.",
  'atelier-voute': "Explorez l’itinéraire d’architectes convaincus que la terre crue et la ventilation naturelle surpassent le béton importé.",
  'oasis-lacs': "Laissez-vous porter par l’histoire d’un refuge bâti sur pilotis en symbiose avec les pêcheurs et la tranquillité de la lagune.",
  'danxome-tech': "Découvrez la genèse d’un laboratoire qui apprend aux algorithmes à comprendre les nuances de nos langues nationales.",
  'terres-rouges': "Suivez le parcours de potières qui ont hissé l’argile rouge des collines jusqu’aux tables gastronomiques les plus exigeantes.",
  'beaute-noire': "Découvrez comment une collecte solidaire d’amandes de karité est devenue une maison de soins botaniques plébiscitée.",
  'ateliers-cuir': "Entrez dans les coulisses d’un compagnonnage patient où chaque pièce est taillée et cousue à la main pour traverser les décennies.",
  'clinique-espoir': "Retracez l’engagement de soignants qui ont transformé un dispensaire de quartier en pôle de santé humaine et accessible.",
  'rythmes-sacres': "Découvrez le travail de passionnés qui sculptent, accordent et transmettent l’âme des percussions auprès des plus jeunes.",
  'cite-pecheurs': "Plongez dans le quotidien d’une coopérative lacustre qui réconcilie pêche artisanale, fumage solaire et préservation des eaux.",
  'logistique-sahel': "Découvrez comment des chambres froides solaires mobiles ont sauvé des tonnes de récoltes vivrières sur les routes du pays.",
  'eco-batisseurs': "Suivez la naissance d’un chantier école devenu un cabinet incontournable de la construction en brique de terre comprimée.",
  'saphir-finance': "Explorez les récits de femmes et d’artisans dont l’atelier a grandi grâce à un accompagnement financier fondé sur la confiance.",
  'jardins-suspendus': "Découvrez comment des friches urbaines ont laissé place à des fermes maraîchères fertiles au cœur de la ville.",
  'studio-ouidah': "Poussez la porte d’un studio où l’argentique et le numérique sauvegardent depuis des années la mémoire visuelle des familles.",
  'editions-griot': "Découvrez le pari audacieux d’éditeurs partis recueillir contes et proverbes de village en village pour en faire de beaux livres.",
  'voix-feminines': "Plongez dans la force d’un réseau d’entraide qui révèle les bâtisseuses de l’ombre et propulse leurs initiatives.",
  'pepiniere-verte': "Suivez la patience de botanistes qui font renaître irokos, baobabs et essences rares pour léguer des forêts aux générations futures.",
  'savonnerie-royale': "Découvrez comment une recette familiale transmise à mi-voix s’est muée en savonnerie artisanale reconnue pour sa pureté.",
  'cinema-nomade': "Vivez la magie de soirées de projection sous les étoiles qui rassemblent tout un village autour d’un écran alimenté au solaire.",
  'fonderie-abomey': "Explorez les secrets d’un atelier de cire perdue où la chaleur du métal perpétue la majesté des lignées royales.",
  'graines-avenir': "Découvrez l’histoire d’une banque de semences paysannes née de la ténacité de producteurs attachés à leur autonomie.",
  'ecrin-ivoire': "Entrez dans l’univers d’une maison née d’un premier établi modeste, qui grave aujourd’hui les symboles sacrés sur or recyclé.",
  'vins-palme': "Découvrez comment un savoir-faire de récolte en haut des palmiers s’est réinventé en distillerie fine et respectueuse.",
  'archipel-ganvie': "Suivez l’aventure d’habitants devenus passeurs d’histoire pour offrir une immersion authentique au fil de l’eau.",
  'tresors-botaniques': "Plongez dans l’alambic d’une unité artisanale qui capture chaque matin la fraîcheur des feuilles et racines locales.",
  'ebenisterie-sacree': "Découvrez le chemin de patience d’apprentis devenus maîtres sculpteurs au contact du bois noble et des anciens.",
  'vergers-du-sud': "Retracez la renaissance d’un domaine fruitier familial qui préserve des variétés anciennes gorgées de soleil.",
  'perles-royales': "Explorez la minutie d’un atelier où chaque collier raconte une histoire de couleur, d’équilibre et de transmission.",
  'horizons-solaires': "Découvrez comment l’arrivée de lampadaires autonomes a prolongé la vie des marchés, des études et des soirées de quartier.",
  'toile-indigo': "Plongez dans le mystère des cuves naturelles d’indigo où chaque bain révèle un bleu plus profond que le précédent.",
  'conciergerie-terroir': "Découvrez l’art d’accueillir imaginé par des hôtes passionnés qui ouvrent les portes de leurs terroirs sans artifice.",
  'harmonie-sante': "Suivez la naissance d’un sanctuaire de soin qui marie plantes apaisantes, gestes thérapeutiques et temps retrouvé.",
  'voix-littoral': "Explorez l’élan d’un collectif né sur la plage, déterminé à fixer les dunes et replanter les mangroves face à l’océan.",
  'memoire-vivante': "Découvrez la quête patiente de preneurs de son qui parcourent le pays pour graver la parole des doyens avant qu’elle ne s’efface."
};

const SAGA_FALLBACK_COVERS = [
  sagaTerreFecondeCoverImg,
  sagaHeliosRayCoverImg,
  sagaAuraTechCoverImg,
  sagaPureOlympeCoverImg,
  sagaOrbitalTelecomCoverImg,
  sagaApexAthleticCoverImg,
  sagaHarmonieStudioCoverImg,
  sagaMaisonOrfevreCoverImg,
  sagaExecutiveCoverImg,
  sagaCinemaStudioCoverImg,
  sagaLagoonCoverImg,
  sagaHeritageEldersCoverImg
];

// Palette éditoriale riche pour les maisons sans emblème SVG dédié
const SECTOR_PALETTES = [
  '#9C432A',
  '#B45309',
  '#0F766E',
  '#1D4ED8',
  '#4338CA',
  '#15803D',
  '#BE123C',
  '#6D28D9'
];

// Les 8 thématiques d'anecdotes d'une Saga d'entreprise avec visuels HD exclusifs à Sagas
const SAGAS_GUIDING_THEMES: Array<{ title: string; defaultTopic: string; posterUrl: string }> = [
  {
    title: 'Histoire',
    defaultTopic: "Les anecdotes qui racontent d'où vient l'entreprise et le chemin parcouru.",
    posterUrl: sagaHistoireImg
  },
  {
    title: 'Fondation',
    defaultTopic: "Le récit des débuts : les premiers pas, les premiers doutes, les premières victoires.",
    posterUrl: sagaFondationImg
  },
  {
    title: 'Philosophie',
    defaultTopic: "Des moments où nos convictions ont guidé un choix, petit ou grand.",
    posterUrl: sagaPhilosophieImg
  },
  {
    title: 'Produits et services',
    defaultTopic: "Des histoires nées de ce que nous créons, d'une idée de départ à un client qui s'en souvient.",
    posterUrl: sagaProduitsServicesImg
  },
  {
    title: 'Innovation',
    defaultTopic: "Les essais, les idées audacieuses et les surprises qui nous ont fait avancer.",
    posterUrl: sagaInnovationImg
  },
  {
    title: 'Engagement',
    defaultTopic: "Des gestes, des rencontres et des promesses tenues, vécus de l'intérieur.",
    posterUrl: sagaEngagementImg
  },
  {
    title: 'Impact',
    defaultTopic: "Les histoires de ceux et celles dont la vie ou le quotidien a changé grâce à nous.",
    posterUrl: sagaImpactImg
  },
  {
    title: 'Vision',
    defaultTopic: "Anecdotes et partage d'histoires autour de l'ambition de l'entreprise pour le futur.",
    posterUrl: sagaVisionImg
  }
];

function computeInitials(name: string): string {
  const words = name
    .replace(/['’&-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !['de', 'du', 'des', 'la', 'le', 'les', 'd', 'l'].includes(w.toLowerCase()));
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function isExclusiveSagaImage(url?: string): boolean {
  if (!url) return false;
  // Exclure les anciens PNG flous et toute image déjà utilisée ailleurs dans Duos / Focus / Portrait
  if (
    url.startsWith('/Posters/') ||
    url.startsWith('/assets/duos/') ||
    (url.startsWith('/assets/brand-logos/') && url.endsWith('.png'))
  ) {
    return false;
  }
  return true;
}

function resolveThemePosterByTitle(title: string, fallbackIdx: number): string {
  const normalized = title.toLowerCase().trim();
  const matched = SAGAS_GUIDING_THEMES.find((t) => normalized.includes(t.title.toLowerCase()));
  if (matched) return matched.posterUrl;
  return SAGAS_GUIDING_THEMES[fallbackIdx % SAGAS_GUIDING_THEMES.length].posterUrl;
}

function buildSagaEnterprises(): SagaEnterpriseEntry[] {
  const userSagas = getUserVideoSubmissions().filter((sub) => {
    const u = (sub.universe || '').toLowerCase().trim();
    return u === 'sagas' || u === 'spots' || u.startsWith('saga-') || u.startsWith('spot-');
  });

  const baseEntries: SagaEnterpriseEntry[] = COMPANIES_DATA.map((company: CompanyEntity, cIdx: number) => {
    const baseDescription = (company.description || company.tagline || '').trim();
    const storyHook = (COMPANY_STORY_HOOKS[company.id] || '').trim();
    const presentationText = [baseDescription, storyHook].filter(Boolean).join(' ');

    const brandColor = company.brandColor || SECTOR_PALETTES[cIdx % SECTOR_PALETTES.length];
    const initials = company.initials || computeInitials(company.companyName);
    const coverUrl =
      COMPANY_SAGA_COVERS[company.id] ||
      SAGA_FALLBACK_COVERS[cIdx % SAGA_FALLBACK_COVERS.length];

    const stakeholderVideos: SagaVideoItem[] = company.stakeholders.slice(0, 8).map((person, idx) => {
      const guidingTheme = SAGAS_GUIDING_THEMES[idx % SAGAS_GUIDING_THEMES.length];
      return {
        id: `${company.id}-${person.id}`,
        companyId: company.id,
        title: guidingTheme.title,
        topicText: person.question || guidingTheme.defaultTopic,
        authorName: person.name,
        authorAvatar: guidingTheme.posterUrl,
        roleDetail: person.roleDetail || person.roleCategory,
        posterUrl: guidingTheme.posterUrl,
        videoUrl: person.videoUrl || company.videoUrl || '/sample.mp4'
      };
    });

    return {
      id: company.id,
      companyName: company.companyName,
      category: company.category,
      location: company.location,
      foundedYear: company.foundedYear,
      tagline: company.tagline,
      synopsis: presentationText,
      brandColor,
      initials,
      coverUrl,
      videos: stakeholderVideos
    };
  });

  // Intégrer les Sagas soumises via Studio (en tête d'entreprise existante ou en nouvelle carte entreprise)
  userSagas.forEach((sub, sIdx) => {
    const targetCompanyName = (sub.companyName || sub.authorName || 'Entreprise partenaire').trim();
    const normalizedTarget = targetCompanyName.toLowerCase();
    const existing = baseEntries.find(
      (entry) => entry.companyName.toLowerCase() === normalizedTarget || entry.id === normalizedTarget
    );

    const cardTitle = (sub.title || sub.sagaThemeTitle || sub.spotThemeTitle || 'Histoire').trim();
    const topicText = (
      sub.sagaSubject ||
      sub.spotSubject ||
      sub.questionText ||
      sub.synopsis ||
      "Prise de parole libre autour de l'entreprise, de ses métiers et de son engagement."
    ).trim();

    const exclusiveThumb = isExclusiveSagaImage(sub.thumbnailUrl)
      ? sub.thumbnailUrl!
      : resolveThemePosterByTitle(cardTitle, sIdx);

    const newVideo: SagaVideoItem = {
      id: sub.id,
      companyId: existing?.id || `saga-company-${sub.id}`,
      title: cardTitle,
      topicText,
      authorName: sub.credits?.protagonistes?.[0] || sub.authorName || targetCompanyName,
      authorAvatar: exclusiveThumb,
      roleDetail: targetCompanyName,
      posterUrl: exclusiveThumb,
      videoUrl: sub.videoUrl || '/sample.mp4',
      credits: {
        protagonistes: sub.credits?.protagonistes,
        realisation: sub.credits?.realisation,
        cadrage: sub.credits?.cadrage,
        montage: sub.credits?.montage,
        son: sub.credits?.son
      }
    };

    if (existing) {
      existing.videos = [newVideo, ...existing.videos];
    } else {
      baseEntries.unshift({
        id: newVideo.companyId,
        companyName: targetCompanyName,
        category: 'Entreprise',
        tagline: cardTitle,
        synopsis: topicText,
        brandColor: SECTOR_PALETTES[sIdx % SECTOR_PALETTES.length],
        initials: computeInitials(targetCompanyName),
        coverUrl: SAGA_FALLBACK_COVERS[sIdx % SAGA_FALLBACK_COVERS.length],
        customCoverUrl: isExclusiveSagaImage(sub.thumbnailUrl) ? sub.thumbnailUrl : undefined,
        videos: [newVideo]
      });
    }
  });

  return baseEntries;
}

function buildEnterpriseSpeechText(enterprise: Pick<SagaEnterpriseEntry, 'companyName' | 'synopsis'>): string {
  const name = (enterprise.companyName || '').trim();
  const body = (enterprise.synopsis || '').trim();
  if (name && body) {
    return `${name}. ${body}`;
  }
  return name || body;
}

export const SagasScreen: React.FC<SagasScreenProps> = ({
  onNavigate,
  selectedCompanyId
}) => {
  const [sagaVersion, setSagaVersion] = useState(0);

  useEffect(() => {
    const handleUpdate = () => setSagaVersion((v) => v + 1);
    window.addEventListener(USER_VIDEOS_UPDATED_EVENT, handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener(USER_VIDEOS_UPDATED_EVENT, handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  const enterprises = useMemo(() => buildSagaEnterprises(), [sagaVersion]);

  const [companyIndex, setCompanyIndex] = useState<number>(() => {
    if (selectedCompanyId) {
      const idx = enterprises.findIndex(
        (c) => c.id === selectedCompanyId || c.companyName.toLowerCase() === selectedCompanyId.toLowerCase()
      );
      if (idx !== -1) return idx;
    }
    return 0;
  });

  const safeCompanyIndex = companyIndex < enterprises.length ? companyIndex : 0;
  const currentEnterprise: SagaEnterpriseEntry = enterprises[safeCompanyIndex] || enterprises[0];

  const [isEnterpriseOpened, setIsEnterpriseOpened] = useState<boolean>(false);
  const [papyrusEnterprise, setPapyrusEnterprise] = useState<SagaEnterpriseEntry | null>(null);
  const [activeVoiceCompanyId, setActiveVoiceCompanyId] = useState<string | null>(null);
  const [isSynopsisPlaying, setIsSynopsisPlaying] = useState<boolean>(false);
  const [isSynopsisLoading, setIsSynopsisLoading] = useState<boolean>(false);
  const [synopsisAudioError, setSynopsisAudioError] = useState<string | null>(null);
  const [videoIndices, setVideoIndices] = useState<Record<string, number>>({});

  const currentVideoIndex = videoIndices[currentEnterprise.id] || 0;
  const currentVideo: SagaVideoItem =
    currentEnterprise.videos[currentVideoIndex % Math.max(1, currentEnterprise.videos.length)] ||
    currentEnterprise.videos[0];

  const { isAuthenticated } = useAuth();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [videoProgress, setVideoProgress] = useState<number>(0);
  const [isTopicModalOpen, setIsTopicModalOpen] = useState<boolean>(false);
  const [isEvalOpen, setIsEvalOpen] = useState<boolean>(false);
  const [userEvalScores, setUserEvalScores] = useState<Record<string, number>>({});

  const activeWatch = useActiveVideoWatch({
    videoId: isEnterpriseOpened ? currentVideo?.id : undefined,
    seriesId: currentEnterprise.id,
    family: 'SAGAS',
    videoRef,
    isPlaying: isEnterpriseOpened && isPlaying
  });

  useEffect(() => {
    if (!isAuthenticated || !isEnterpriseOpened || !currentVideo?.id) return;
    let cancelled = false;
    void fetchUserEvaluationsBatch([currentVideo.id])
      .then((map) => {
        if (cancelled) return;
        const entry = map[currentVideo.id];
        if (entry) {
          setUserEvalScores((prev) => ({
            ...prev,
            [currentVideo.id]: Math.round(entry.meanScore)
          }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isEnterpriseOpened, currentVideo?.id]);

  // Swipe vertical (navigation entre les vidéos liées à l'entreprise)
  const touchStartPosRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const isMouseDownRef = useRef<boolean>(false);
  const lastScrollTimeRef = useRef<number>(0);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);
  const [isDraggingY, setIsDraggingY] = useState<boolean>(false);

  const stopSynopsisVoice = useCallback(() => {
    episodeVoiceReader.stop();
    setActiveVoiceCompanyId(null);
    setIsSynopsisPlaying(false);
    setIsSynopsisLoading(false);
  }, []);

  const closePapyrusModal = useCallback(() => {
    setSynopsisAudioError(null);
    setPapyrusEnterprise(null);
  }, []);

  useEffect(() => {
    return () => {
      episodeVoiceReader.stop();
    };
  }, []);

  useEffect(() => {
    if (isEnterpriseOpened || !currentEnterprise) return;
    const speechText = buildEnterpriseSpeechText(currentEnterprise);
    if (!speechText) return;
    const timer = window.setTimeout(() => {
      episodeVoiceReader.preload(
        {
          mode: 'trailer',
          synopsis: speechText
        },
        { cacheOnly: true }
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [isEnterpriseOpened, currentEnterprise]);

  useEffect(() => {
    if (!papyrusEnterprise) return;
    const speechText = buildEnterpriseSpeechText(papyrusEnterprise);
    if (!speechText) return;
    episodeVoiceReader.preload(
      {
        mode: 'trailer',
        synopsis: speechText
      },
      { cacheOnly: true }
    );
  }, [papyrusEnterprise]);

  const handleToggleEnterpriseVoice = useCallback(
    (targetEnterprise: SagaEnterpriseEntry | null) => {
      if (!targetEnterprise) return;
      const speechText = buildEnterpriseSpeechText(targetEnterprise);
      if (!speechText) return;
      setSynopsisAudioError(null);

      const isSameActive =
        activeVoiceCompanyId === targetEnterprise.id && (isSynopsisPlaying || isSynopsisLoading);
      if (isSameActive) {
        stopSynopsisVoice();
        return;
      }

      setActiveVoiceCompanyId(targetEnterprise.id);
      episodeVoiceReader.speak({
        mode: 'trailer',
        synopsis: speechText,
        onLoadStart: () => {
          setActiveVoiceCompanyId(targetEnterprise.id);
          setIsSynopsisLoading(true);
          setIsSynopsisPlaying(false);
        },
        onStart: () => {
          setActiveVoiceCompanyId(targetEnterprise.id);
          setIsSynopsisLoading(false);
          setIsSynopsisPlaying(true);
        },
        onEnd: () => {
          setActiveVoiceCompanyId(null);
          setIsSynopsisLoading(false);
          setIsSynopsisPlaying(false);
        },
        onError: (msg) => {
          setActiveVoiceCompanyId(null);
          setIsSynopsisLoading(false);
          setIsSynopsisPlaying(false);
          setSynopsisAudioError(msg || "La lecture vocale n'est pas disponible.");
        }
      });
    },
    [activeVoiceCompanyId, isSynopsisPlaying, isSynopsisLoading, stopSynopsisVoice]
  );

  const handleBackToCarousel = useCallback(() => {
    setIsEnterpriseOpened(false);
    setIsPlaying(false);
    setIsTopicModalOpen(false);
    setVideoProgress(0);
    celestialAudio.playOrbSelect();
  }, []);

  const handleNextVideo = useCallback(() => {
    const total = currentEnterprise.videos.length;
    if (total <= 1) return;
    setVideoIndices((prev) => ({
      ...prev,
      [currentEnterprise.id]: ((prev[currentEnterprise.id] || 0) + 1) % total
    }));
    setVideoProgress(0);
    setIsTopicModalOpen(false);
    setIsPlaying(true);
    celestialAudio.playOrbSelect();
  }, [currentEnterprise]);

  const handlePrevVideo = useCallback(() => {
    const total = currentEnterprise.videos.length;
    if (total <= 1) return;
    setVideoIndices((prev) => ({
      ...prev,
      [currentEnterprise.id]: ((prev[currentEnterprise.id] || 0) - 1 + total) % total
    }));
    setVideoProgress(0);
    setIsTopicModalOpen(false);
    setIsPlaying(true);
    celestialAudio.playOrbSelect();
  }, [currentEnterprise]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isEnterpriseOpened && isPlaying) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [isEnterpriseOpened, isPlaying, currentVideo?.id]);

  useEffect(() => {
    if (!isEnterpriseOpened || !isPlaying) return;
    const interval = window.setInterval(() => {
      if (videoRef.current && videoRef.current.duration) {
        setVideoProgress((videoRef.current.currentTime / videoRef.current.duration) * 100);
      }
    }, 100);
    return () => window.clearInterval(interval);
  }, [isEnterpriseOpened, isPlaying, currentVideo?.id]);

  useEffect(() => {
    if (!isEnterpriseOpened) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Escape') {
        if (isTopicModalOpen) {
          setIsTopicModalOpen(false);
        } else {
          handleBackToCarousel();
        }
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextVideo();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrevVideo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEnterpriseOpened, isTopicModalOpen, handleBackToCarousel, handleNextVideo, handlePrevVideo]);

  const handleWheel = (e: React.WheelEvent) => {
    if (!isEnterpriseOpened) return;
    const now = Date.now();
    if (now - lastScrollTimeRef.current < 450) return;
    if (Math.abs(e.deltaY) > 30) {
      lastScrollTimeRef.current = now;
      if (e.deltaY > 0) {
        handleNextVideo();
      } else {
        handlePrevVideo();
      }
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest('button, input, a, [role="button"]')) return;
    touchStartPosRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now()
    };
    setIsDraggingY(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartPosRef.current) return;
    const deltaX = e.touches[0].clientX - touchStartPosRef.current.x;
    const deltaY = e.touches[0].clientY - touchStartPosRef.current.y;
    if (Math.abs(deltaY) >= Math.abs(deltaX)) {
      setDragOffsetY(Math.max(-130, Math.min(130, deltaY * 0.75)));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartPosRef.current) return;
    const deltaX = e.changedTouches[0].clientX - touchStartPosRef.current.x;
    const deltaY = e.changedTouches[0].clientY - touchStartPosRef.current.y;
    const elapsed = Math.max(1, Date.now() - touchStartPosRef.current.time);
    touchStartPosRef.current = null;
    setIsDraggingY(false);
    setDragOffsetY(0);

    const velocityY = Math.abs(deltaY) / elapsed;
    if (Math.abs(deltaY) > Math.abs(deltaX) && (Math.abs(deltaY) > 35 || velocityY > 0.22)) {
      if (deltaY < 0) {
        handleNextVideo();
      } else {
        handlePrevVideo();
      }
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, input, a, [role="button"]')) return;
    touchStartPosRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: Date.now()
    };
    isMouseDownRef.current = true;
    setIsDraggingY(true);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isMouseDownRef.current || !touchStartPosRef.current) return;
    const deltaY = e.clientY - touchStartPosRef.current.y;
    setDragOffsetY(Math.max(-130, Math.min(130, deltaY * 0.75)));
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (!isMouseDownRef.current || !touchStartPosRef.current) return;
    const deltaX = e.clientX - touchStartPosRef.current.x;
    const deltaY = e.clientY - touchStartPosRef.current.y;
    const elapsed = Math.max(1, Date.now() - touchStartPosRef.current.time);
    isMouseDownRef.current = false;
    touchStartPosRef.current = null;
    setIsDraggingY(false);
    setDragOffsetY(0);

    const velocityY = Math.abs(deltaY) / elapsed;
    if (Math.abs(deltaY) > Math.abs(deltaX) && (Math.abs(deltaY) > 35 || velocityY > 0.22)) {
      if (deltaY < 0) {
        handleNextVideo();
      } else {
        handlePrevVideo();
      }
    }
  };

  return (
    <div className="w-full h-full max-h-full pb-20 sm:pb-24 pt-safe overflow-hidden flex flex-col justify-between text-[#1C1917] select-none bg-transparent relative">
      {!isEnterpriseOpened ? (
        <div className="flex-1 w-full max-w-3xl mx-auto px-3 sm:px-6 min-h-0 overflow-hidden flex flex-col justify-between pt-1 sm:pt-2">
          <StageCarousel3D<SagaEnterpriseEntry>
            items={enterprises}
            currentIndex={safeCompanyIndex}
            onIndexChange={(nextIdx) => {
              stopSynopsisVoice();
              setCompanyIndex(nextIdx);
              celestialAudio.playOrbSelect();
            }}
            getKey={(item) => item.id}
            circular={enterprises.length >= 3}
            dragDisabled={Boolean(papyrusEnterprise)}
            showDesktopArrows={SHOW_CAROUSEL_ARROWS}
            prevAriaLabel="Entreprise précédente"
            nextAriaLabel="Entreprise suivante"
            renderCard={(company, idx, { isCenter }) => {
              const isThisVoiceLoading = activeVoiceCompanyId === company.id && isSynopsisLoading;
              const isThisVoicePlaying = activeVoiceCompanyId === company.id && isSynopsisPlaying;

              return (
                <div className="relative w-full h-full flex flex-col justify-between p-2.5 sm:p-4 text-white overflow-hidden bg-[#0C0A09]">
                  <img
                    src={company.customCoverUrl || company.coverUrl}
                    alt={company.companyName}
                    loading={isCenter ? 'eager' : 'lazy'}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const target = e.currentTarget;
                      target.onerror = null;
                      target.src = company.coverUrl || sagaExecutiveCoverImg;
                    }}
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  />

                  <div className="absolute inset-0 bg-gradient-to-b from-[#0C0A09]/26 via-transparent to-[#0C0A09]/80 pointer-events-none" />

                  {/* HAUT : Nom de l'entreprise à gauche + Bouton lecture vocale du synopsis en haut à droite */}
                  <div className="relative z-10 flex items-center justify-between gap-1.5 w-full min-w-0">
                    <div
                      className="inline-flex w-fit max-w-[calc(100%-44px)] min-w-0 items-center rounded-full px-2.5 sm:px-3 py-1 bg-[#0C0A09]/70 backdrop-blur-sm border border-white/20 shadow-md"
                      title={company.companyName}
                    >
                      <span className="font-editorial text-[8.5px] sm:text-[11px] font-semibold text-white whitespace-nowrap leading-tight tracking-wide select-none truncate">
                        {company.companyName}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (!isCenter) {
                          setCompanyIndex(idx);
                        }
                        handleToggleEnterpriseVoice(company);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      className={`w-8.5 h-8.5 rounded-xl backdrop-blur-sm border flex items-center justify-center transition-all duration-200 cursor-pointer shadow-md hover:scale-105 active:scale-95 shrink-0 pointer-events-auto ${
                        isThisVoicePlaying || isThisVoiceLoading
                          ? 'bg-[#9C432A] border-[#FBF8F4]/40 text-[#FBF8F4]'
                          : 'bg-[#2A1A14]/75 hover:bg-[#9C432A] active:bg-[#9C432A] text-[#FBF8F4] border-[#FBF8F4]/25 hover:border-[#9C432A]'
                      }`}
                      title={
                        isThisVoiceLoading
                          ? 'Chargement de la voix...'
                          : isThisVoicePlaying
                            ? 'Arrêter la lecture'
                            : `Écouter la présentation de ${company.companyName}`
                      }
                      aria-label={
                        isThisVoicePlaying
                          ? `Arrêter la lecture de ${company.companyName}`
                          : `Écouter la présentation de ${company.companyName}`
                      }
                    >
                      {isThisVoiceLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#FBF8F4]" />
                      ) : isThisVoicePlaying ? (
                        <Pause className="w-4 h-4 fill-[#FBF8F4] text-[#FBF8F4]" />
                      ) : (
                        <TvPlayerIcon className="w-5 h-5 text-[#FBF8F4] transition-transform" strokeWidth={1.85} />
                      )}
                    </button>
                  </div>

                  {/* BAS : Papyrus (gauche) uniquement (bouton Avancer retiré pour l'instant) */}
                  <div
                    className="relative z-10 w-full flex items-end justify-start pointer-events-auto pt-2"
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setPapyrusEnterprise(company);
                        celestialAudio.playOrbSelect();
                      }}
                      className="w-8.5 h-8.5 rounded-xl bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] active:bg-[#9C432A] text-[#FBF8F4] border border-[#FBF8F4]/25 hover:border-[#9C432A] flex items-center justify-center transition-all duration-200 cursor-pointer shadow-md hover:scale-105 active:scale-95"
                      title="Découvrir l'entreprise"
                      aria-label={`Présentation de ${company.companyName}`}
                    >
                      <Scroll className="w-5 h-5 text-[#FBF8F4]" strokeWidth={1.85} />
                    </button>
                  </div>
                </div>
              );
            }}
          />
        </div>
      ) : (
        /* MODE LECTURE VIDÉO DES SÉQUENCES DE LA SAGA (SWIPE VERTICAL) */
        <div
          onWheel={handleWheel}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            if (isMouseDownRef.current) {
              isMouseDownRef.current = false;
              touchStartPosRef.current = null;
              setIsDraggingY(false);
              setDragOffsetY(0);
            }
          }}
          className="relative flex-1 flex flex-col items-center justify-center min-h-0 py-1 sm:py-2 select-none overflow-hidden touch-none"
        >
          {SHOW_CAROUSEL_ARROWS && currentEnterprise.videos.length > 1 && (
            <>
              <button
                type="button"
                onClick={handlePrevVideo}
                className="hidden md:flex absolute left-4 lg:left-8 z-30 w-10 h-10 rounded-xl bg-[#2A1A14] hover:bg-[#9C432A] text-[#FBF8F4] border border-[#FBF8F4]/15 shadow-lg items-center justify-center transition-all cursor-pointer transform hover:scale-105 active:scale-95"
                title="Saga précédente"
              >
                <NavRetourIcon className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={handleNextVideo}
                className="hidden md:flex absolute right-4 lg:right-8 z-30 w-10 h-10 rounded-xl bg-[#2A1A14] hover:bg-[#9C432A] text-[#FBF8F4] border border-[#FBF8F4]/15 shadow-lg items-center justify-center transition-all cursor-pointer transform hover:scale-105 active:scale-95"
                title="Saga suivante"
              >
                <NavSuivantIcon className="w-5 h-5" />
              </button>
            </>
          )}

          <div
            className="relative w-full h-full flex items-center justify-center"
            style={{
              perspective: '1200px',
              perspectiveOrigin: 'center center'
            }}
          >
            <div
              className={`relative ${STAGE_CARD_DIMENSIONS_CLASS} rounded-2xl sm:rounded-3xl overflow-hidden border border-stone-200/90 bg-[#0C0A09] text-white flex flex-col justify-between select-none shadow-2xl ring-1 ring-white/20`}
              style={{
                transform: `translateY(${dragOffsetY}px) translateZ(${STAGE_CENTER_TRANSLATE_Z}px)`,
                transition: isDraggingY ? 'none' : 'transform 0.24s cubic-bezier(0.16, 1, 0.3, 1)'
              }}
            >
              {/* Fond visuel HD exclusif Sagas + lecture vidéo */}
              <div
                onClick={() => setIsPlaying((prev) => !prev)}
                className="absolute inset-0 overflow-hidden cursor-pointer"
              >
                <img
                  src={currentVideo.posterUrl || spotsEnterpriseCoverImg}
                  alt={currentVideo.title}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const target = e.currentTarget;
                    target.onerror = null;
                    target.src = spotsEnterpriseCoverImg;
                  }}
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                />
                <video
                  ref={videoRef}
                  key={currentVideo.id}
                  src={currentVideo.videoUrl || '/sample.mp4'}
                  poster={currentVideo.posterUrl}
                  preload="metadata"
                  playsInline
                  autoPlay={isPlaying}
                  muted={isMuted}
                  onEnded={handleNextVideo}
                  className="relative z-0 w-full h-full object-cover pointer-events-none"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0C0A09]/80 via-transparent to-[#0C0A09]/30 pointer-events-none" />
              </div>

              <UnifiedVideoCardOverlay
                videoId={currentVideo.id}
                titleBadge={currentEnterprise.companyName}
                topLeftSlot={
                  <div className="flex flex-col items-start gap-1 max-w-full">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBackToCarousel();
                      }}
                      className="px-2.5 py-1.5 rounded-full bg-[#2A1A14]/75 backdrop-blur-sm hover:bg-[#9C432A] border border-[#FBF8F4]/25 font-editorial text-xs font-semibold text-[#FBF8F4] tracking-wide shadow-md flex items-center gap-1.5 truncate max-w-full transition-colors cursor-pointer"
                      title="Revenir aux sagas d'entreprises"
                    >
                      <NavRetourIcon className="w-4 h-4 shrink-0 text-[#FBF8F4]" strokeWidth={2.1} />
                      <span className="truncate">{currentEnterprise.companyName}</span>
                    </button>
                  </div>
                }
                displayName={currentVideo.authorName}
                roleSubtitle={currentVideo.roleDetail}
                videoProgress={videoProgress}
                isPlaying={isPlaying}
                onTogglePlay={(e) => {
                  e?.stopPropagation();
                  setIsPlaying((prev) => !prev);
                }}
                isMuted={isMuted}
                onToggleMute={() => setIsMuted((prev) => !prev)}
                resonanceScore={userEvalScores[currentVideo.id] ?? null}
                canEvaluateVideo={activeWatch.canEvaluate}
                watchRatio={activeWatch.ratio}
                onOpenResonance={() => {
                  setIsPlaying(false);
                  setIsEvalOpen(true);
                }}
                questionText={currentVideo.topicText}
                onOpenQuestionModal={() => {
                  setIsTopicModalOpen((prev) => !prev);
                  celestialAudio.playOrbSelect();
                }}
                onOpenProfile={() =>
                  onNavigate?.({
                    type: 'profile',
                    protagonistId: 'senan-agossa'
                  })
                }
                creditsTitle={currentVideo.title}
                creditsSeriesTitle={currentEnterprise.companyName}
                credits={{
                  casting: (currentVideo.credits?.protagonistes && currentVideo.credits.protagonistes.length > 0
                    ? currentVideo.credits.protagonistes
                    : [currentVideo.authorName]
                  ).map((name) => ({
                    name,
                    roleOrCharacter: currentVideo.roleDetail || currentEnterprise.companyName,
                    avatarUrl: currentVideo.authorAvatar
                  })),
                  director: {
                    name: currentVideo.credits?.realisation?.filter(Boolean).join(', ') || currentVideo.authorName || currentEnterprise.companyName
                  },
                  camera: {
                    name: currentVideo.credits?.cadrage?.filter(Boolean).join(', ') || currentVideo.authorName || currentEnterprise.companyName
                  },
                  editing: {
                    name: currentVideo.credits?.montage?.filter(Boolean).join(', ') || currentVideo.authorName || currentEnterprise.companyName
                  },
                  sound: {
                    name: currentVideo.credits?.son?.filter(Boolean).join(', ') || currentVideo.authorName || currentEnterprise.companyName
                  },
                  postProduction: []
                }}
                onNavigateToProfile={(id) =>
                  onNavigate?.({
                    type: 'profile',
                    protagonistId: id
                  })
                }
              >
                {/* Volet Livre Ouvert : Titre de la carte vidéo + texte expliquant ce sur quoi la personne s'exprime */}
                {isTopicModalOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute inset-x-3.5 sm:inset-x-4 bottom-14 sm:bottom-16 z-40 max-h-[58%] overflow-y-auto no-scrollbar bg-white text-stone-900 rounded-2xl p-3.5 sm:p-4 shadow-2xl border border-white/40 animate-in fade-in slide-in-from-bottom-2 duration-200 pointer-events-auto"
                  >
                    <div className="flex items-start justify-between gap-2 pb-2 mb-2.5 border-b border-stone-100">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="p-1 rounded-full bg-[#A2482B] text-white flex items-center justify-center shrink-0">
                          <BookOpen className="w-3 h-3" />
                        </span>
                        <span className="font-editorial text-xs sm:text-[13px] font-bold text-stone-900 leading-snug break-words">
                          {currentVideo.title}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsTopicModalOpen(false)}
                        className="w-6 h-6 rounded-full hover:bg-stone-100 text-stone-400 hover:text-stone-700 flex items-center justify-center cursor-pointer shrink-0"
                        aria-label="Fermer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="font-ui text-xs sm:text-[13px] leading-[1.75] text-stone-700 font-normal">
                      {currentVideo.topicText}
                    </p>
                  </div>
                )}
              </UnifiedVideoCardOverlay>
            </div>
          </div>
        </div>
      )}

      {/* MODALE PAPYRUS (PRÉSENTATION DE L'ENTREPRISE + LECTURE VOCALE) */}
      <CardWidthModal
        isOpen={Boolean(papyrusEnterprise)}
        onClose={closePapyrusModal}
        ariaLabel={papyrusEnterprise ? papyrusEnterprise.companyName : 'Présentation entreprise'}
        className="p-4 sm:p-5 space-y-3 text-stone-800 max-h-[78dvh] flex flex-col"
      >
        {papyrusEnterprise && (
          <>
            <div className="flex items-center gap-2 border-b border-stone-200/80 pb-2.5 shrink-0">
              <div className="w-7 h-7 rounded-xl bg-[#9C432A] text-white flex items-center justify-center shrink-0">
                <Scroll className="w-3.5 h-3.5 text-white" />
              </div>
              <h3 className="font-editorial text-xs sm:text-sm font-semibold text-stone-900 leading-snug break-words flex-1 min-w-0">
                {papyrusEnterprise.companyName}
              </h3>
              <button
                type="button"
                onClick={() => handleToggleEnterpriseVoice(papyrusEnterprise)}
                className={`w-7.5 h-7.5 rounded-xl border flex items-center justify-center transition-all duration-200 cursor-pointer shrink-0 shadow-xs hover:scale-105 active:scale-95 ${
                  activeVoiceCompanyId === papyrusEnterprise.id && (isSynopsisPlaying || isSynopsisLoading)
                    ? 'bg-[#A2482B] border-[#A2482B] text-white'
                    : 'bg-[#1C1917] hover:bg-[#A2482B] border-[#1C1917]/20 hover:border-[#A2482B] text-white'
                }`}
                title={
                  activeVoiceCompanyId === papyrusEnterprise.id && isSynopsisLoading
                    ? 'Chargement de la voix...'
                    : activeVoiceCompanyId === papyrusEnterprise.id && isSynopsisPlaying
                      ? 'Arrêter la lecture'
                      : 'Écouter la présentation'
                }
                aria-label={
                  activeVoiceCompanyId === papyrusEnterprise.id && isSynopsisPlaying
                    ? 'Arrêter la lecture'
                    : 'Écouter la présentation'
                }
              >
                {activeVoiceCompanyId === papyrusEnterprise.id && isSynopsisLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : activeVoiceCompanyId === papyrusEnterprise.id && isSynopsisPlaying ? (
                  <Pause className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <TvPlayerIcon className="w-4 h-4" strokeWidth={1.75} />
                )}
              </button>
            </div>

            <div className="py-0.5 overflow-y-auto pr-1 min-h-0 space-y-2">
              <p className="text-stone-700 text-xs sm:text-[13px] leading-relaxed">
                {papyrusEnterprise.synopsis}
              </p>
              {synopsisAudioError && (
                <p className="text-[11px] text-[#A2482B] font-medium">{synopsisAudioError}</p>
              )}
            </div>
          </>
        )}
      </CardWidthModal>

      <FourCriteriaEvalPanel
        isOpen={isEvalOpen}
        onClose={() => setIsEvalOpen(false)}
        videoId={currentVideo.id}
        seriesId={currentEnterprise.id}
        seriesTitle={currentEnterprise.companyName}
        family="SAGAS"
        storyTitle={`${currentVideo.authorName} — ${currentEnterprise.companyName}`}
        posterUrl={currentVideo.posterUrl || currentVideo.authorAvatar}
        canEvaluate={activeWatch.canEvaluate}
        watchRatio={activeWatch.ratio}
        onEvaluated={(res) => {
          setUserEvalScores((prev) => ({
            ...prev,
            [res.videoId]: Math.round(res.meanScore)
          }));
        }}
      />
    </div>
  );
};
