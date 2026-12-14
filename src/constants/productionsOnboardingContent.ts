import pourquoiCoproduireImg from '../assets/images/hero_card7_marche_cauris_1796166816900.jpg';
import dotation256Img from '../assets/images/prod_card_dotation_256_1796662209421.jpg';
import seizeSeriesImg from '../assets/images/prod_card_seize_series_1796662210451.jpg';
import intuitionImg from '../assets/images/prod_card_intuition_1796662211086.jpg';
import quatreNotesImg from '../assets/images/prod_card_quatre_notes_1796662210611.jpg';
import apprendreInvestirImg from '../assets/images/prod_card_jeu_investir_1796662210396.jpg';
import legitimiteNotorieteImg from '../assets/images/prod_card_notoriete_1796662211683.jpg';
import valoriserHistoiresImg from '../assets/images/hero_card8_reseau_1796047863609.jpg';

export type ProductionsOnboardingCardId =
  | 'pourquoi'
  | 'dotation'
  | 'seize_series'
  | 'intuition'
  | 'quatre_notes'
  | 'apprendre'
  | 'notoriete'
  | 'soutenir';

export interface ProductionsOnboardingCard {
  id: ProductionsOnboardingCardId;
  stepNumber: number;
  title: string;
  tagline: string;
  papyrusText: string;
  posterUrl: string;
  videoUrl?: string;
}

export const PRODUCTIONS_ONBOARDING_CARDS: readonly ProductionsOnboardingCard[] = [
  {
    id: 'pourquoi',
    stepNumber: 1,
    title: 'Pourquoi coproduire ?',
    tagline: 'Donnez de la valeur à nos histoires.',
    papyrusText:
      'Sur Yonywood, vous n’êtes pas un simple spectateur. En coproduisant une série, vous soutenez les voix qui racontent notre mémoire, nos réalités et nos élans. Symboliquement, votre engagement donne de la valeur à nos histoires.',
    posterUrl: pourquoiCoproduireImg,
  },
  {
    id: 'dotation',
    stepNumber: 2,
    title: '256 yonits offerts',
    tagline: '256 yonits offerts chaque mois.',
    papyrusText:
      'Vous démarrez avec 256 yonits, renouvelés chaque mois gratuitement. Les yonits sont une monnaie de jeu purement symbolique, sans aucun argent réel : vous pouvez découvrir, miser et apprendre sans risque.',
    posterUrl: dotation256Img,
  },
  {
    id: 'seize_series',
    stepNumber: 3,
    title: '16 séries à 16 yonits',
    tagline: '16 productions dès 16 yonits.',
    papyrusText:
      'Les 16 productions — 8 Duocumentaires et 8 Focus — ouvrent chacune à 16 yonits la part. Investissez le nombre de parts que vous voulez sur vos séries préférées pour composer votre propre sélection.',
    posterUrl: seizeSeriesImg,
  },
  {
    id: 'intuition',
    stepNumber: 4,
    title: 'Suivez votre intuition',
    tagline: 'Repérez les récits qui touchent vrai.',
    papyrusText:
      'Écoutez les témoignages, ressentez la sincérité d’un regard et fiez-vous à votre flair. Plus vous repérez tôt une production qui rassemble le public, plus votre choix prend de l’ampleur.',
    posterUrl: intuitionImg,
  },
  {
    id: 'quatre_notes',
    stepNumber: 5,
    title: 'Mesuré par 4 notes',
    tagline: '4 notes du public font la cote.',
    papyrusText:
      'Ici, la valeur ne dépend pas du hasard : elle évolue avec l’écoute active et les quatre notes attribuées par la communauté après chaque histoire — Résonance, Authenticité, Originalité et Impact.',
    posterUrl: quatreNotesImg,
  },
  {
    id: 'apprendre',
    stepNumber: 6,
    title: 'Apprendre en jouant',
    tagline: 'Apprendre à investir par le jeu.',
    papyrusText:
      'Coproduire ajoute une dimension de jeu réfléchi au visionnage. Au lieu de consommer des vidéos à la chaîne, vous observez, vous comparez, vous diversifiez vos parts et vous apprenez comment se construit la valeur.',
    posterUrl: apprendreInvestirImg,
  },
  {
    id: 'notoriete',
    stepNumber: 7,
    title: 'Légitimité et notoriété',
    tagline: 'Affirmez votre flair de producteur.',
    papyrusText:
      'Produire et soutenir les bonnes séries vous confère une vraie légitimité au sein de la communauté. Vos choix attestent de votre regard éditorial et montrent que vous avez su sentir les œuvres marquantes.',
    posterUrl: legitimiteNotorieteImg,
  },
  {
    id: 'soutenir',
    stepNumber: 8,
    title: 'Soutenir les histoires',
    tagline: 'Portez les voix qui comptent.',
    papyrusText:
      'Chaque yonit placé est un geste de confiance envers celles et ceux qui se livrent devant la caméra. Passez aux 16 séries pour explorer leur cours en yonits et acquérir vos premières parts de coproduction.',
    posterUrl: valoriserHistoiresImg,
  },
] as const;
