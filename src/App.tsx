import React, { useState, useEffect, Suspense } from 'react';
import { ViewScreen } from './types';
import { DOCUMENTARIES } from './data/mockData';
import { BottomMenu } from './components/BottomMenu';
import { Navbar } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary';
import { BeninMotifWatermark } from './components/shared/BeninMotifWatermark';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { markPlatformOnboardingSeen } from './components/PlatformOnboardingScreen';
import { useAuth } from './services/authContext';
import { auth } from './services/firebase';
import { SHOW_FINANCIAL_SCREENS, SHOW_PORTRAIT_IN_BAR, REQUIRE_AUTH } from './config/flags';
import { MARKET_NAME } from './config/gameConfig';
import {
  normalizeSelectedSeriesList,
  migratePersistedScreenSeriesId
} from './data/legacySeriesIds';
import { io } from 'socket.io-client';

const loadPlatformOnboardingScreen = () => import('./components/PlatformOnboardingScreen').then(m => ({ default: m.PlatformOnboardingScreen }));

const loadMatrixExplorer = () => import('./components/MatrixExplorer').then(m => ({ default: m.MatrixExplorer }));
const loadDocumentariesListScreen = () => import('./components/DocumentariesListScreen').then(m => ({ default: m.DocumentariesListScreen }));
const loadDocumentaryDetailScreen = () => import('./components/DocumentaryDetailScreen').then(m => ({ default: m.DocumentaryDetailScreen }));
const loadDuoFeedScreen = () => import('./components/DuoFeedScreen').then(m => ({ default: m.DuoFeedScreen }));
const loadVideoPlayerScreen = () => import('./components/VideoPlayerScreen').then(m => ({ default: m.VideoPlayerScreen }));
const loadTransmissionScreen = () => import('./components/TransmissionScreen').then(m => ({ default: m.TransmissionScreen }));
const loadMyForestScreen = () => import('./components/MyForestScreen').then(m => ({ default: m.MyForestScreen }));
const loadProfileSettingsScreen = () => import('./components/ProfileSettingsScreen').then(m => ({ default: m.ProfileSettingsScreen }));
const loadSettingsScreen = () => import('./components/SettingsScreen').then(m => ({ default: m.SettingsScreen }));
const loadTransactionsScreen = () => import('./components/TransactionsScreen').then(m => ({ default: m.TransactionsScreen }));
const loadMessagingScreen = () => import('./components/MessagingScreen').then(m => ({ default: m.MessagingScreen }));
const loadMarketplaceScreen = () => import('./components/MarketplaceScreen').then(m => ({ default: m.MarketplaceScreen }));
const loadSubmitStoryScreen = () => import('./components/SubmitStoryScreen').then(m => ({ default: m.SubmitStoryScreen }));
const loadRequestVideographerScreen = () => import('./components/RequestVideographerScreen').then(m => ({ default: m.RequestVideographerScreen }));
const loadReviewSystemScreen = () => import('./components/ReviewSystemScreen').then(m => ({ default: m.ReviewSystemScreen }));
const loadEditorialBackOfficeScreen = () => import('./components/EditorialBackOfficeScreen').then(m => ({ default: m.EditorialBackOfficeScreen }));
const loadAdminDashboard = () => import('./components/AdminDashboard').then(m => ({ default: m.AdminDashboard }));
const loadNavigationScreen = () => import('./components/NavigationScreen').then(m => ({ default: m.NavigationScreen }));
const loadFocusScreen = () => import('./components/FocusScreen').then(m => ({ default: m.FocusScreen }));
const loadSagasScreen = () => import('./components/SagasScreen').then(m => ({ default: m.SagasScreen }));
const loadParticipateScreen = () => import('./components/ParticipateScreen').then(m => ({ default: m.ParticipateScreen }));
const loadMarketScreen = () => import('./components/MarketScreen').then(m => ({ default: m.MarketScreen }));
const loadMyPortfolioView = () => import('./components/game/MyPortfolioView').then(m => ({ default: m.MyPortfolioView }));
const loadLeaderboardsScreen = () => import('./components/LeaderboardsScreen').then(m => ({ default: m.LeaderboardsScreen }));

const PlatformOnboardingScreen = lazyWithRetry(loadPlatformOnboardingScreen);

const MatrixExplorer = lazyWithRetry(loadMatrixExplorer);
const DocumentariesListScreen = lazyWithRetry(loadDocumentariesListScreen);
const DocumentaryDetailScreen = lazyWithRetry(loadDocumentaryDetailScreen);
const DuoFeedScreen = lazyWithRetry(loadDuoFeedScreen);
const VideoPlayerScreen = lazyWithRetry(loadVideoPlayerScreen);
const TransmissionScreen = lazyWithRetry(loadTransmissionScreen);
const MyForestScreen = lazyWithRetry(loadMyForestScreen);
const ProfileSettingsScreen = lazyWithRetry(loadProfileSettingsScreen);
const SettingsScreen = lazyWithRetry(loadSettingsScreen);
const TransactionsScreen = lazyWithRetry(loadTransactionsScreen);
const MessagingScreen = lazyWithRetry(loadMessagingScreen);
const MarketplaceScreen = lazyWithRetry(loadMarketplaceScreen);
const SubmitStoryScreen = lazyWithRetry(loadSubmitStoryScreen);
const RequestVideographerScreen = lazyWithRetry(loadRequestVideographerScreen);
const ReviewSystemScreen = lazyWithRetry(loadReviewSystemScreen);
const EditorialBackOfficeScreen = lazyWithRetry(loadEditorialBackOfficeScreen);
const AdminDashboard = lazyWithRetry(loadAdminDashboard);
const NavigationScreen = lazyWithRetry(loadNavigationScreen);
const FocusScreen = lazyWithRetry(loadFocusScreen);
const SagasScreen = lazyWithRetry(loadSagasScreen);
const ParticipateScreen = lazyWithRetry(loadParticipateScreen);
const MarketScreen = lazyWithRetry(loadMarketScreen);
const MyPortfolioView = lazyWithRetry(loadMyPortfolioView);
const LeaderboardsScreen = lazyWithRetry(loadLeaderboardsScreen);

// Capture d'un éventuel lien d'invitation (?ref=<uid>) pour association à l'inscription
if (typeof window !== 'undefined') {
  try {
    const initialParams = new URLSearchParams(window.location.search);
    const refUid = initialParams.get('ref')?.trim();
    if (refUid) {
      window.sessionStorage.setItem('gbadoo_invite_ref', refUid);
    }
  } catch {
    // ignore
  }
}

// Résolution et redirection permanente des routes d'adresses internes
const resolveScreenFromPath = (): { screen: ViewScreen | null; redirectFrom?: string; redirectTo?: string } => {
  if (typeof window === 'undefined') return { screen: null };
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  
  // Redirections permanentes des anciennes adresses vers les nouvelles
  if (path === '/portraits' || path === '/lumiere' || path === '/lumieres') {
    return { screen: { type: 'focus' }, redirectFrom: path, redirectTo: '/focus' };
  }
  if (path === '/entreprises' || path === '/entreprise' || path === '/spots') {
    return { screen: { type: 'sagas' }, redirectFrom: path, redirectTo: '/sagas' };
  }
  if (path === '/perspectives' || path === '/duo') {
    return { screen: { type: 'duo_feed' }, redirectFrom: path, redirectTo: '/duos' };
  }
  if (path === '/heritage') {
    return { screen: { type: 'home' }, redirectFrom: '/heritage', redirectTo: '/heritages' };
  }
  if (path === '/portfolio' || path === '/portefeuille') {
    return { screen: { type: 'portfolio' }, redirectFrom: path === '/portfolio' ? '/portfolio' : undefined, redirectTo: path === '/portfolio' ? '/portefeuille' : undefined };
  }
  if (path === '/transactions' || path === '/commandes' || path === '/contributions') {
    return { screen: { type: 'profile' }, redirectFrom: path, redirectTo: '/portrait' };
  }
  if (
    path === '/marche' ||
    path === '/marché' ||
    path === '/marche-des-histoires' ||
    path === '/action' ||
    path === '/actions' ||
    path === '/productions' ||
    path === '/coproductions'
  ) {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const serie = params?.get('serie') || undefined;
    return { screen: { type: 'market', initialSeriesId: serie }, redirectFrom: path, redirectTo: '/production' };
  }
  if (path === '/profil') {
    return { screen: { type: 'profile' }, redirectFrom: '/profil', redirectTo: '/portrait' };
  }

  // Nouvelles adresses officielles
  if (path === '/production') {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const serie = params?.get('serie') || undefined;
    return { screen: { type: 'market', initialSeriesId: serie } };
  }
  if (path === '/classements') {
    return { screen: { type: 'leaderboards' } };
  }
  if (path === '/focus') {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const topic = params?.get('topic') || params?.get('company') || undefined;
    return { screen: { type: 'focus', selectedTopicId: topic } };
  }
  if (path === '/sagas') {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const company = params?.get('company') || params?.get('topic') || undefined;
    return { screen: { type: 'sagas', selectedCompanyId: company } };
  }
  if (path === '/dialogue' || path === '/dialogues' || path === '/duos' || path === '/miroir' || path === '/miroirs') {
    return { screen: { type: 'duo_feed' } };
  }
  if (path === '/studio') {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const serie = params?.get('serie') || undefined;
    return { screen: { type: 'submit_story', preselectedDocumentaryId: serie } };
  }
  if (path === '/portrait') {
    return { screen: { type: 'profile' } };
  }
  if (path === '/bienvenue' || path === '/onboarding') {
    return { screen: { type: 'onboarding' } };
  }
  if (path === '/presentation' || path === '/co-construction' || path === '/participer') {
    return { screen: { type: 'participate' } };
  }

  return { screen: null };
};

const getScreenRouteInfo = (screen: ViewScreen): { path: string; title: string } => {
  switch (screen.type) {
    case 'onboarding':
      return { path: '/bienvenue', title: 'Bienvenue — Yonywood' };
    case 'duo_feed':
    case 'duo_detail':
    case 'landing':
    case 'home':
    case 'matrix_view':
    case 'documentaries':
    case 'documentary_detail':
      return { path: '/dialogue', title: 'Duocumentaires — Yonywood' };
    case 'focus':
    case 'marketplace':
      return { path: '/focus', title: 'Focus — Yonywood' };
    case 'market':
      return { path: '/production', title: `${MARKET_NAME} — Yonywood` };
    case 'leaderboards':
      return { path: '/classements', title: `Classements — ${MARKET_NAME} — Yonywood` };
    case 'sagas':
    case 'spots':
    case 'enterprise':
      return { path: '/sagas', title: 'Sagas — Yonywood' };
    case 'submit_story':
    case 'request_videographer':
      return { path: '/studio', title: 'Studio — Yonywood' };
    case 'portfolio':
      return { path: '/portefeuille', title: `Mon portefeuille — ${MARKET_NAME} — Yonywood` };
    case 'profile':
    case 'settings':
    case 'transactions':
    case 'protagonist_profile':
    case 'my_forest':
    case 'messaging':
    case 'editorial_backoffice':
      return { path: '/portrait', title: 'Portrait — Yonywood' };
    case 'participate':
      return { path: '/presentation', title: 'Présentation — Yonywood' };
    default:
      return { path: '/dialogue', title: 'Duocumentaires — Yonywood' };
  }
};

export default function App() {
  const { currentUser, authReady, isAuthenticated, updateProfile } = useAuth();

  // Immersion directe : accès bloqué sur l'onboarding uniquement si REQUIRE_AUTH est actif
  const [currentScreen, setCurrentScreen] = useState<ViewScreen>(() => {
    if (!REQUIRE_AUTH) {
      const fromPath = resolveScreenFromPath();
      if (fromPath.screen) return fromPath.screen;
      return { type: 'duo_feed' };
    }
    return { type: 'onboarding' };
  });
  const initialAuthHandledRef = React.useRef(false);

  // Synchronisation automatique à l'initialisation Firebase Auth et lors d'une déconnexion
  useEffect(() => {
    if (!authReady) return;

    if (REQUIRE_AUTH && !isAuthenticated) {
      initialAuthHandledRef.current = true;
      setCurrentScreen({ type: 'onboarding' });
      return;
    }

    if (!initialAuthHandledRef.current) {
      initialAuthHandledRef.current = true;
      const fromPath = resolveScreenFromPath();
      if (fromPath.redirectFrom && fromPath.redirectTo && typeof window !== 'undefined') {
        window.history.replaceState({ screen: fromPath.screen }, '', fromPath.redirectTo + window.location.search);
      }
      if (fromPath.screen && fromPath.screen.type !== 'onboarding') {
        setCurrentScreen(fromPath.screen);
        return;
      }
      try {
        const savedScreen = localStorage.getItem('yonywood_last_screen');
        if (savedScreen) {
          const rawParsed = JSON.parse(savedScreen);
          const { screen: parsed, changed } = migratePersistedScreenSeriesId(rawParsed);
          if (changed) {
            localStorage.setItem('yonywood_last_screen', JSON.stringify(parsed));
          }
          if (parsed && parsed.type && parsed.type !== 'landing') {
            if (parsed.type === 'marketplace') {
              setCurrentScreen({ type: 'focus' });
              return;
            }
            if (!SHOW_FINANCIAL_SCREENS) {
              if (parsed.type === 'transactions') {
                setCurrentScreen({ type: 'profile' });
                return;
              }
              if (parsed.type === 'profile') {
                const { initialModal: _im, ...restProfile } = parsed;
                setCurrentScreen(restProfile as ViewScreen);
                return;
              }
            }
            setCurrentScreen(parsed);
            return;
          }
        }
      } catch {
        // fallback
      }
      setCurrentScreen({ type: 'duo_feed' });
    }
  }, [authReady, isAuthenticated]);

  // Gestion de la modale d'authentification
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  // User preferences & series filter state synced with Firestore + localStorage cache
  const [selectedSeriesFilter, setSelectedSeriesFilter] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('yonywood_selected_series');
      if (saved) {
        const parsed = JSON.parse(saved);
        const { ids, changed } = normalizeSelectedSeriesList(parsed);
        if (changed) {
          localStorage.setItem('yonywood_selected_series', JSON.stringify(ids));
        }
        return ids;
      }
      const { ids } = normalizeSelectedSeriesList(null);
      localStorage.setItem('yonywood_selected_series', JSON.stringify(ids));
      return ids;
    } catch {
      const { ids } = normalizeSelectedSeriesList(null);
      return ids;
    }
  });

  useEffect(() => {
    if (currentUser?.selectedSeriesFilter && currentUser.selectedSeriesFilter.length > 0) {
      const { ids } = normalizeSelectedSeriesList(currentUser.selectedSeriesFilter);
      if (ids.length > 0) {
        setSelectedSeriesFilter(ids);
        try {
          localStorage.setItem('yonywood_selected_series', JSON.stringify(ids));
        } catch {
          // ignore
        }
      }
    }
  }, [currentUser?.selectedSeriesFilter]);

  const [language, setLanguage] = useState<string>('fr');
  const [hideQuestionByDefault, setHideQuestionByDefault] = useState<boolean>(true);

  const handleUpdateDocFilter = (docIds: string[]) => {
    if (docIds.length === 0) return;
    setSelectedSeriesFilter(docIds);
    try {
      localStorage.setItem('yonywood_selected_series', JSON.stringify(docIds));
    } catch {
      // ignore
    }
    if (isAuthenticated) {
      updateProfile({ selectedSeriesFilter: docIds });
    }
  };

  // Écoute de l'historique du navigateur (boutons Précédent / Suivant) avec redirections permanentes
  useEffect(() => {
    const handlePopState = () => {
      const { screen, redirectFrom, redirectTo } = resolveScreenFromPath();
      if (redirectFrom && redirectTo) {
        window.history.replaceState({ screen }, '', redirectTo + window.location.search);
      }
      if (screen) {
        setCurrentScreen(screen);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Synchronisation permanente de l'URL, de la balise title et du défilement
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });

    const { path, title } = getScreenRouteInfo(currentScreen);
    document.title = title;

    if (typeof window !== 'undefined') {
      const currentPath = window.location.pathname.toLowerCase().replace(/\/+$/, '');
      const { redirectFrom, redirectTo } = resolveScreenFromPath();
      if (redirectFrom && redirectTo) {
        window.history.replaceState({ screen: currentScreen }, '', redirectTo + window.location.search);
      } else if (currentPath !== path && currentPath !== '') {
        window.history.pushState({ screen: currentScreen }, '', path + window.location.search);
      }
    }

    try {
      if (currentScreen.type !== 'video_player' && currentScreen.type !== 'onboarding') {
        localStorage.setItem('yonywood_last_screen', JSON.stringify(currentScreen));
      }
    } catch {
      // ignore
    }
  }, [currentScreen]);

  // Initialize Socket.IO
  useEffect(() => {
    const socketEndpoint = import.meta.env.VITE_API_BASE_URL || (typeof window !== 'undefined' ? window.location.origin : '');
    const socket = io(socketEndpoint, {
      path: '/socket.io',
      auth: { uid: auth.currentUser?.uid || undefined },
      reconnectionAttempts: 3,
      timeout: 5000,
    });
    socket.on('connect', () => console.log('Socket.IO connected'));
    socket.on('connect_error', (err) => console.debug('Socket.IO:', err.message));
    socket.on('message', (msg) => console.log('New message:', msg));
    return () => {
      socket.disconnect();
    };
  }, []);

  // Préchargement discret des écrans principaux au repos (Studio, Duocumentaires, Portrait, Coproductions)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const navConn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (navConn?.saveData) return;

    const preloadMainScreens = () => {
      void loadSubmitStoryScreen().catch(() => {});
      void loadDuoFeedScreen().catch(() => {});
      void loadProfileSettingsScreen().catch(() => {});
      void loadFocusScreen().catch(() => {});
      void loadSagasScreen().catch(() => {});
      void loadMarketScreen().catch(() => {});
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(preloadMainScreens, { timeout: 2500 });
      return () => {
        if (typeof win.cancelIdleCallback === 'function') {
          win.cancelIdleCallback(idleId);
        }
      };
    }

    const timerId = window.setTimeout(preloadMainScreens, 1200);
    return () => window.clearTimeout(timerId);
  }, []);

  // Swipe horizontal entre les rubriques principales de la barre (Studio ⇄ Duocumentaires ⇄ Focus)
  const appTouchStartRef = React.useRef<{ x: number; y: number } | null>(null);

  const PRIMARY_TABS: ViewScreen[] = [
    { type: 'submit_story' },
    { type: 'focus' },
    { type: 'duo_feed' },
    ...(SHOW_PORTRAIT_IN_BAR ? [{ type: 'profile' } as ViewScreen] : []),
    { type: 'sagas' },
    { type: 'market' },
  ];

  const getPrimaryTabIndex = (screen: ViewScreen): number => {
    if (screen.type === 'submit_story' || screen.type === 'request_videographer') {
      return PRIMARY_TABS.findIndex(t => t.type === 'submit_story');
    }
    if (screen.type === 'duo_feed' || screen.type === 'landing' || screen.type === 'home' || screen.type === 'matrix_view') {
      return PRIMARY_TABS.findIndex(t => t.type === 'duo_feed');
    }
    if (
      SHOW_PORTRAIT_IN_BAR &&
      (screen.type === 'profile' ||
        screen.type === 'settings' ||
        screen.type === 'portfolio' ||
        screen.type === 'transactions' ||
        screen.type === 'protagonist_profile' ||
        screen.type === 'my_forest' ||
        screen.type === 'messaging')
    ) {
      return PRIMARY_TABS.findIndex(t => t.type === 'profile');
    }
    if (screen.type === 'focus') {
      return PRIMARY_TABS.findIndex(t => t.type === 'focus');
    }
    if (screen.type === 'sagas' || screen.type === 'spots' || screen.type === 'enterprise') {
      return PRIMARY_TABS.findIndex(t => t.type === 'sagas');
    }
    if (screen.type === 'market' || screen.type === 'leaderboards') {
      return PRIMARY_TABS.findIndex(t => t.type === 'market');
    }
    return -1;
  };

  // Verrouillage d'accès : un visiteur non connecté reste sur la présentation uniquement si REQUIRE_AUTH est actif
  useEffect(() => {
    if (REQUIRE_AUTH && !isAuthenticated && currentScreen.type !== 'onboarding') {
      setCurrentScreen({ type: 'onboarding' });
    }
  }, [isAuthenticated, currentScreen.type]);

  // Redirection si un écran financier ou legacy marketplace est demandé
  useEffect(() => {
    if (currentScreen.type === 'marketplace') {
      setCurrentScreen({ type: 'focus' });
      return;
    }
    if (!SHOW_FINANCIAL_SCREENS) {
      if (currentScreen.type === 'transactions') {
        setCurrentScreen({ type: 'profile' });
      } else if (
        currentScreen.type === 'profile' &&
        (currentScreen.initialModal === 'orders' || currentScreen.initialModal === 'contributions')
      ) {
        const { initialModal: _im, ...rest } = currentScreen;
        setCurrentScreen(rest);
      }
    }
  }, [currentScreen]);

  const handleGlobalTouchStart = (e: React.TouchEvent) => {
    // Ne pas intercepter les gestes sur les écrans possédant leur propre carrousel / swipe 3D
    if (
      currentScreen.type === 'onboarding' ||
      currentScreen.type === 'submit_story' ||
      currentScreen.type === 'duo_feed' ||
      currentScreen.type === 'focus' ||
      currentScreen.type === 'sagas' ||
      currentScreen.type === 'spots' ||
      currentScreen.type === 'enterprise' ||
      currentScreen.type === 'market' ||
      currentScreen.type === 'marketplace' ||
      currentScreen.type === 'settings' ||
      currentScreen.type === 'profile' ||
      currentScreen.type === 'protagonist_profile'
    ) return;
    if ((e.target as HTMLElement).closest('input[type="range"]')) return;
    appTouchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY
    };
  };

  const handleGlobalTouchEnd = (e: React.TouchEvent) => {
    if (
      currentScreen.type === 'onboarding' ||
      currentScreen.type === 'submit_story' ||
      currentScreen.type === 'duo_feed' ||
      currentScreen.type === 'focus' ||
      currentScreen.type === 'sagas' ||
      currentScreen.type === 'spots' ||
      currentScreen.type === 'enterprise' ||
      currentScreen.type === 'market' ||
      currentScreen.type === 'marketplace' ||
      currentScreen.type === 'settings' ||
      currentScreen.type === 'profile' ||
      currentScreen.type === 'protagonist_profile'
    ) return;
    if (!appTouchStartRef.current) return;
    const deltaX = e.changedTouches[0].clientX - appTouchStartRef.current.x;
    const deltaY = e.changedTouches[0].clientY - appTouchStartRef.current.y;
    appTouchStartRef.current = null;

    // Déplacement horizontal marqué (> 85px) avec faible déplacement vertical (< 50px)
    if (Math.abs(deltaX) > 85 && Math.abs(deltaY) < 50) {
      const currentIdx = getPrimaryTabIndex(currentScreen);
      if (currentIdx !== -1) {
        if (deltaX < 0 && currentIdx < PRIMARY_TABS.length - 1) {
          // Swipe gauche -> rubrique suivante
          setCurrentScreen(PRIMARY_TABS[currentIdx + 1]);
        } else if (deltaX > 0 && currentIdx > 0) {
          // Swipe droite -> rubrique précédente
          setCurrentScreen(PRIMARY_TABS[currentIdx - 1]);
        }
      }
    }
  };

  const isVideoPlayer = currentScreen.type === 'video_player';
  const isDarkScreen = currentScreen.type === 'video_player';
  const isFixedViewportScreen = 
    currentScreen.type === 'duo_feed' || 
    currentScreen.type === 'landing' || 
    currentScreen.type === 'home' || 
    currentScreen.type === 'matrix_view' || 
    currentScreen.type === 'focus' ||
    currentScreen.type === 'sagas' ||
    currentScreen.type === 'spots' ||
    currentScreen.type === 'enterprise' ||
    currentScreen.type === 'market' ||
    currentScreen.type === 'marketplace' ||
    currentScreen.type === 'submit_story' ||
    currentScreen.type === 'settings' ||
    currentScreen.type === 'profile' ||
    currentScreen.type === 'protagonist_profile';

  return (
    <div className={`h-[100dvh] max-h-[100dvh] w-full overflow-hidden flex flex-col font-sans antialiased selection:bg-[#C89B3C]/20 selection:text-[#1C1917] relative ${
      isDarkScreen ? 'bg-[#1C1917] text-white' : 'bg-white text-[#1C1917]'
    }`}>
      
      {/* Header universel Yonywood avec Logo et Nom de marque */}
      {!isVideoPlayer && (
        <Navbar 
          currentScreen={currentScreen} 
          onNavigate={setCurrentScreen} 
          selectedSeriesFilter={selectedSeriesFilter}
          onUpdateDocFilter={handleUpdateDocFilter}
          onOpenAuth={(mode) => {
            setAuthMode(mode);
            setAuthModalOpen(true);
          }}
        />
      )}

      {/* Main Content Area avec swipe gestuel entre les pages */}
      <main 
        onTouchStart={handleGlobalTouchStart}
        onTouchEnd={handleGlobalTouchEnd}
        className="flex-1 min-h-0 relative overflow-hidden flex flex-col"
      >
        {!isDarkScreen && <BeninMotifWatermark />}
        <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
        <ChunkErrorBoundary resetKey={currentScreen.type}>
        <Suspense fallback={<div className={`w-full h-full ${isDarkScreen ? 'bg-[#1C1917]' : 'bg-transparent'}`} />}>
        {currentScreen.type === 'onboarding' && (
          <PlatformOnboardingScreen />
        )}

        {currentScreen.type === 'landing' && (
          <DuoFeedScreen 
            onNavigate={setCurrentScreen} 
            allowedSeriesIds={selectedSeriesFilter}
          />
        )}

        {(currentScreen.type === 'home' || currentScreen.type === 'matrix_view') && (
          <MatrixExplorer onNavigate={setCurrentScreen} />
        )}

        {currentScreen.type === 'duo_feed' && (
          <DuoFeedScreen 
            onNavigate={setCurrentScreen} 
            initialDocId={currentScreen.selectedDocId} 
            initialDuoId={currentScreen.initialDuoId}
            initialDuoIndex={currentScreen.currentDuoIndex}
            allowedSeriesIds={selectedSeriesFilter}
          />
        )}

        {currentScreen.type === 'focus' && (
          <FocusScreen 
            onNavigate={setCurrentScreen} 
            initialTopicId={currentScreen.selectedTopicId}
          />
        )}

        {(currentScreen.type === 'sagas' || currentScreen.type === 'spots' || currentScreen.type === 'enterprise') && (
          <SagasScreen 
            onNavigate={setCurrentScreen} 
            selectedCompanyId={currentScreen.selectedCompanyId}
          />
        )}

        {currentScreen.type === 'market' && (
          <MarketScreen
            onNavigate={setCurrentScreen}
            initialSeriesId={currentScreen.initialSeriesId}
          />
        )}

        {currentScreen.type === 'leaderboards' && (
          <LeaderboardsScreen onNavigate={setCurrentScreen} />
        )}

        {currentScreen.type === 'marketplace' && (
          <MarketplaceScreen 
            onNavigate={setCurrentScreen} 
            initialPeerOfferId={currentScreen.initialPeerOfferId}
            initialPeerIndex={currentScreen.initialPeerIndex}
            initialTab={currentScreen.initialTab}
            restoreContext={currentScreen.restoreContext}
          />
        )}

        {currentScreen.type === 'profile' && (
          <ProfileSettingsScreen 
            key={currentScreen.protagonistId || 'own-profile'}
            onNavigate={setCurrentScreen}
            protagonistId={currentScreen.protagonistId}
            selectedDocFilter={selectedSeriesFilter}
            onUpdateDocFilter={handleUpdateDocFilter}
            language={language}
            onUpdateLanguage={setLanguage}
            hideQuestionByDefault={hideQuestionByDefault}
            onToggleHideQuestion={setHideQuestionByDefault}
            returnToDuoId={currentScreen.returnToDuoId}
            returnToDuoIndex={currentScreen.returnToDuoIndex}
            returnToDocId={currentScreen.returnToDocId}
            returnToProtagonistId={currentScreen.returnToProtagonistId}
            initialModal={currentScreen.initialModal}
          />
        )}

        {currentScreen.type === 'settings' && (
          <SettingsScreen 
            onNavigate={setCurrentScreen}
            returnTo={currentScreen.returnTo}
            selectedDocFilter={selectedSeriesFilter}
            onUpdateDocFilter={handleUpdateDocFilter}
            language={language}
            onUpdateLanguage={setLanguage}
          />
        )}

        {currentScreen.type === 'portfolio' && (
          <MyPortfolioView onNavigate={setCurrentScreen} />
        )}

        {SHOW_FINANCIAL_SCREENS && currentScreen.type === 'transactions' && (
          <TransactionsScreen 
            onNavigate={setCurrentScreen}
            initialTab={currentScreen.initialTab}
            returnToDuoId={currentScreen.returnToDuoId}
            returnToDuoIndex={currentScreen.returnToDuoIndex}
            returnToDocId={currentScreen.returnToDocId}
          />
        )}

        {currentScreen.type === 'messaging' && (
          <MessagingScreen onNavigate={setCurrentScreen} />
        )}

        {currentScreen.type === 'documentaries' && (
          <DocumentariesListScreen onNavigate={setCurrentScreen} />
        )}

        {currentScreen.type === 'documentary_detail' && (
          <DocumentaryDetailScreen 
            documentaryId={currentScreen.documentaryId} 
            onNavigate={setCurrentScreen} 
          />
        )}

        {currentScreen.type === 'duo_detail' && (
          <DuoFeedScreen 
            initialDuoId={currentScreen.duoId} 
            allowedSeriesIds={selectedSeriesFilter}
            onNavigate={setCurrentScreen} 
          />
        )}

        {currentScreen.type === 'video_player' && (
          <VideoPlayerScreen
            story={currentScreen.story}
            protagonist={currentScreen.protagonist}
            duoId={currentScreen.duoId}
            documentaryTitle={currentScreen.documentaryTitle}
            onNavigate={setCurrentScreen}
          />
        )}

        {currentScreen.type === 'protagonist_profile' && (
          <ProfileSettingsScreen 
            key={currentScreen.protagonistId || 'default-protagonist'}
            protagonistId={currentScreen.protagonistId} 
            onNavigate={setCurrentScreen} 
            selectedDocFilter={selectedSeriesFilter}
            onUpdateDocFilter={handleUpdateDocFilter}
            language={language}
            onUpdateLanguage={setLanguage}
            hideQuestionByDefault={hideQuestionByDefault}
            onToggleHideQuestion={setHideQuestionByDefault}
            returnToDuoId={currentScreen.returnToDuoId}
            returnToDuoIndex={currentScreen.returnToDuoIndex}
            returnToDocId={currentScreen.returnToDocId}
            returnToProtagonistId={currentScreen.returnToProtagonistId}
            returnToMarketplace={currentScreen.returnToMarketplace}
            marketplaceContext={currentScreen.marketplaceContext}
          />
        )}

        {currentScreen.type === 'transmission_detail' && (
          <TransmissionScreen 
            protagonistId={currentScreen.protagonistId} 
            transmissionId={currentScreen.transmissionId} 
            onNavigate={setCurrentScreen} 
          />
        )}

        {currentScreen.type === 'my_forest' && (
          <MyForestScreen onNavigate={setCurrentScreen} />
        )}

        {currentScreen.type === 'submit_story' && (
          <SubmitStoryScreen 
            preselectedDocumentaryId={currentScreen.preselectedDocumentaryId}
            initialPillarId={currentScreen.initialPillarId}
            initialCastingCategoryId={currentScreen.initialCastingCategoryId}
            initialFinalChoiceId={currentScreen.initialFinalChoiceId}
            initialPartId={currentScreen.initialPartId}
            onNavigate={setCurrentScreen} 
          />
        )}

        {currentScreen.type === 'request_videographer' && (
          <RequestVideographerScreen 
            returnPillarId={currentScreen.returnPillarId}
            returnCastingCategoryId={currentScreen.returnCastingCategoryId}
            returnFinalChoiceId={currentScreen.returnFinalChoiceId}
            returnPartId={currentScreen.returnPartId}
            onNavigate={setCurrentScreen} 
          />
        )}

        {(currentScreen.type === 'review_system' || currentScreen.type === 'forest_reviews') && (
          <ReviewSystemScreen onNavigate={setCurrentScreen} />
        )}

        {currentScreen.type === 'editorial_backoffice' && (
          <EditorialBackOfficeScreen onNavigate={setCurrentScreen} />
        )}

        {currentScreen.type === 'admin_dashboard' && (
          <AdminDashboard 
            onNavigate={setCurrentScreen} 
            initialTab={currentScreen.tab} 
          />
        )}

        {currentScreen.type === 'site_map' && (
          <NavigationScreen onNavigate={setCurrentScreen} />
        )}

        {currentScreen.type === 'participate' && (
          <ParticipateScreen 
            onNavigate={setCurrentScreen} 
            initialRole={currentScreen.initialRole}
            preselectedSeriesId={currentScreen.preselectedSeriesId}
          />
        )}
        </Suspense>
        </ChunkErrorBoundary>
        </div>
      </main>

      {/* Menu de navigation principal (masqué pendant le lecteur plein écran et l'onboarding) */}
      {!isVideoPlayer && currentScreen.type !== 'onboarding' && (
        <BottomMenu 
          currentScreen={currentScreen} 
          onNavigate={setCurrentScreen} 
        />
      )}

      {/* Modale d'authentification épurée (Connexion / Inscription) */}
      {REQUIRE_AUTH && (
        <AuthModal 
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          initialMode={authMode}
          onSuccess={() => {
            setAuthModalOpen(false);
            if (currentScreen.type === 'onboarding') {
              markPlatformOnboardingSeen();
              setCurrentScreen({ type: 'duo_feed' });
            }
          }}
        />
      )}

    </div>
  );
}
