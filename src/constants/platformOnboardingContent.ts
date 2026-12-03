import gbadooHeroImg from '../assets/images/hero_card1_gbadoo_1796047851742.jpg';
import portraitHeroImg from '../assets/images/hero_card2_portrait_1796047852604.jpg';
import duosHeroImg from '../assets/images/hero_card3_duos_1796047879237.jpg';
import focusHeroImg from '../assets/images/hero_card4_focus_1796047858441.jpg';
import sagasHeroImg from '../assets/images/hero_card5_sagas_1796047855187.jpg';
import studioHeroImg from '../assets/images/hero_card6_studio_1796047928572.jpg';
import coproductionHeroImg from '../assets/images/hero_card7_marche_cauris_1796166816900.jpg';
import reseauConscientHeroImg from '../assets/images/hero_card8_reseau_1796047863609.jpg';

export type PlatformOnboardingPageId =
  | 'gbadoo'
  | 'portrait'
  | 'duos'
  | 'focus'
  | 'sagas'
  | 'studio'
  | 'coproduction'
  | 'reseau_conscient';

export const PLATFORM_ONBOARDING_STORAGE_KEY = 'gbadoo_platform_onboarding_v2_seen';

export interface PlatformOnboardingStep {
  id: PlatformOnboardingPageId;
  title: string;
  tagline: string;
  papyrusText: string;
  posterUrl: string;
}

export const PLATFORM_ONBOARDING_STEPS: PlatformOnboardingStep[] = [
  {
    id: 'gbadoo',
    title: 'Storytelling collectif',
    tagline: 'Toutes nos histoires réunies ensemble.',
    papyrusText:
      "Yonywood est comme une calebasse sacrée : un lieu unique où nous rassemblons nos histoires pour les partager. Chacun y dépose la sienne en vidéo, et toutes forment ensemble un documentaire collaboratif, une médiathèque vivante qui s'enrichit à chaque nouveau récit, d'où qu'il vienne.",
    posterUrl: gbadooHeroImg,
  },
  {
    id: 'portrait',
    title: 'Portrait',
    tagline: 'Ton documentaire personnel.',
    papyrusText:
      'Ton Portrait rassemble au même endroit tes vidéos, ton parcours, ton métier, tes épreuves et tes projets. Il devient peu à peu une archive de toi-même, un documentaire personnel que tu construis à ton image et à ton rythme.',
    posterUrl: portraitHeroImg,
  },
  {
    id: 'duos',
    title: 'Duocumentaires',
    tagline: 'Une même thématique, deux regards.',
    papyrusText:
      "Deux personnes, deux communautés ou deux métiers différents reçoivent la même demande d'histoire sur une thématique. Leurs récits, placés face à face, font apparaître des points de rencontre et ouvrent un dialogue que rien d'autre n'aurait permis.",
    posterUrl: duosHeroImg,
  },
  {
    id: 'focus',
    title: 'Focus',
    tagline: 'Un thème au centre, des histoires autour.',
    papyrusText:
      "Un seul thème, un métier, une tradition, une réalité du pays, et autour de lui des récits qui l'explorent chacun sous un angle différent. Chaque anecdote éclaire un peu plus le sujet qui relie toutes ces voix.",
    posterUrl: focusHeroImg,
  },
  {
    id: 'sagas',
    title: 'Sagas',
    tagline: 'Les organisations racontent leur histoire.',
    papyrusText:
      "L'espace des entreprises, coopératives, associations et marques. Elles y partagent leur genèse, leurs valeurs, leurs créations et les personnes qui les font vivre, à travers de vrais récits, dans leurs propres mots, plutôt que des publicités.",
    posterUrl: sagasHeroImg,
  },
  {
    id: 'studio',
    title: 'Studio',
    tagline: 'Choisis une thématique, puis raconte.',
    papyrusText:
      "Choisis la série ou la question qui te parle, puis filme-toi ou fais-toi accompagner par un réseau de vidéastes. Veille à un son et une image irréprochables : chaque histoire mérite d'être bien écoutée. Après validation par les producteurs exécutifs de la série, elle rejoint la médiathèque.",
    posterUrl: studioHeroImg,
  },
  {
    id: 'coproduction',
    title: 'Productions',
    tagline: 'Repère et soutiens les histoires qui comptent.',
    papyrusText:
      "Tu acquiers des parts en yonits fictifs sur les séries qui te touchent, comme un producteur qui flaire les bonnes histoires. Quand le public regarde et évalue ces récits, la série prend de l'ampleur. Ici, aucune valeur réelle : on soutient d'abord les voix qui méritent d'être racontées.",
    posterUrl: coproductionHeroImg,
  },
  {
    id: 'reseau_conscient',
    title: 'Un réseau conscient',
    tagline: 'Un réseau pour construire demain.',
    papyrusText:
      "Yonywood bâtit un réseau social plus conscient : on n'est pas là seulement pour divertir, mais pour construire demain en partageant des histoires qui comptent. Chaque récit dure 256 secondes au maximum, le temps de raconter sans courir et d'écouter vraiment.",
    posterUrl: reseauConscientHeroImg,
  },
];
