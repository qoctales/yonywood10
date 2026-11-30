import React from 'react';
import { ViewScreen } from '../types';
import { SHOW_PORTRAIT_IN_BAR } from '../config/flags';
import { 
  CameraLensFocusIcon,
  DuocumentairesTvIcon,
  ActionClapperboardIcon,
  ProfileSoloIcon,
  SagasFilmFrameIcon
} from './YonywoodBrandIcons';
import { renderBrandTitle } from './shared/DuocumentairesTitle';

interface BottomMenuProps {
  currentScreen: ViewScreen;
  onNavigate: (screen: ViewScreen) => void;
}

export const BottomMenu: React.FC<BottomMenuProps> = ({ currentScreen, onNavigate }) => {
  // Déterminer l'élément actif selon l'écran en cours
  const isStudioActive = currentScreen.type === 'submit_story' || currentScreen.type === 'request_videographer';
  const isFocusActive = currentScreen.type === 'focus';
  const isSagasActive = currentScreen.type === 'sagas' || currentScreen.type === 'spots' || currentScreen.type === 'enterprise';
  const isDialogueActive = currentScreen.type === 'duo_feed' || currentScreen.type === 'duo_detail' || currentScreen.type === 'landing' || currentScreen.type === 'home';
  const isPortraitActive = 
    currentScreen.type === 'profile' || 
    currentScreen.type === 'settings' || 
    currentScreen.type === 'portfolio' || 
    currentScreen.type === 'transactions' ||
    currentScreen.type === 'protagonist_profile' || 
    currentScreen.type === 'my_forest' || 
    currentScreen.type === 'messaging' ||
    currentScreen.type === 'editorial_backoffice';

  // Ne pas afficher le menu pendant le lecteur vidéo plein écran
  if (currentScreen.type === 'video_player') {
    return null;
  }

  // Rubriques principales de la barre : Studio · Duocumentaires · Focus · Sagas (Portrait est dans le header)
  const allMenuItems = [
    {
      id: 'studio',
      label: 'Studio',
      icon: ActionClapperboardIcon, // Clap cinéma
      isActive: isStudioActive,
      onClick: () => onNavigate({ type: 'submit_story' }),
      screenId: 'menu-item-studio',
      iconClassName: 'w-5 h-5 sm:w-[22px] sm:h-[22px] shrink-0',
      strokeWidth: 1.85
    },
    {
      id: 'dialogue',
      label: 'Duocumentaires',
      icon: DuocumentairesTvIcon, // Télé double carré avec pupilles et pieds courts
      isActive: isDialogueActive,
      onClick: () => onNavigate({ type: 'duo_feed' }),
      screenId: 'menu-item-dialogue',
      iconClassName: 'w-[25px] h-[25px] sm:w-[27px] sm:h-[27px] shrink-0',
      strokeWidth: 1.5
    },
    {
      id: 'portrait',
      label: 'Portrait',
      icon: ProfileSoloIcon, // Tête télé vintage
      isActive: isPortraitActive,
      onClick: () => onNavigate({ type: 'profile' }),
      screenId: 'menu-item-portrait',
      iconClassName: 'w-5 h-5 sm:w-[22px] sm:h-[22px] shrink-0',
      strokeWidth: 1.85
    },
    {
      id: 'focus',
      label: 'Focus',
      icon: CameraLensFocusIcon, // Viseur optique
      isActive: isFocusActive,
      onClick: () => onNavigate({ type: 'focus' }),
      screenId: 'menu-item-focus',
      iconClassName: 'w-5 h-5 sm:w-[22px] sm:h-[22px] shrink-0',
      strokeWidth: 1.85
    },
    {
      id: 'sagas',
      label: 'Sagas',
      icon: SagasFilmFrameIcon,
      isActive: isSagasActive,
      onClick: () => onNavigate({ type: 'sagas' }),
      screenId: 'menu-item-sagas',
      iconClassName: 'w-5 h-5 sm:w-[22px] sm:h-[22px] shrink-0',
      strokeWidth: 1.7
    }
  ];

  const menuItems = allMenuItems.filter((item) => {
    if (!SHOW_PORTRAIT_IN_BAR && item.id === 'portrait') return false;
    return true;
  });

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 pointer-events-none pb-3 sm:pb-5 px-2 sm:px-6">
      <nav 
        id="yonywood-main-menu"
        aria-label="Navigation principale"
        className="pointer-events-auto max-w-[440px] sm:max-w-[500px] mx-auto bg-white border border-stone-200/90 rounded-full shadow-2xl shadow-[#2A1A14]/10 px-1.5 sm:px-3 py-1 sm:py-1.5 flex items-center justify-between gap-0.5"
        style={{ backgroundColor: '#FFFFFF' }}
      >
        {menuItems.map((item) => {
          const Icon = item.icon as any;

          return (
            <button
              key={item.id}
              onClick={item.onClick}
              id={item.screenId}
              title={item.label}
              className={`relative flex-1 min-w-0 flex flex-col items-center justify-center px-0.5 sm:px-1.5 py-0.5 sm:py-1 rounded-2xl transition-colors duration-200 group cursor-pointer ${
                item.isActive
                  ? 'text-[#1C1917]'
                  : 'text-[#7A6A63] hover:text-[#1C1917]'
              }`}
            >
              {/* Capsule rectangle arrondi : icône blanche sur fond terracotta (#9C432A) lorsque active */}
              <div 
                className={`w-12 h-8 sm:w-14 sm:h-9 shrink-0 rounded-xl flex items-center justify-center transition-all duration-200 ${
                  item.isActive 
                    ? 'bg-[#9C432A] text-white shadow-sm' 
                    : 'bg-transparent text-[#7A6A63] group-hover:text-[#1C1917] group-hover:bg-[#1C1917]/6'
                }`}
              >
                <Icon 
                  className={`${item.iconClassName} transition-transform duration-200`} 
                  strokeWidth={item.strokeWidth || 1.85} 
                  isActive={item.isActive}
                  {...(item.id === 'studio' || item.id === 'action' ? { title: item.label } : {})}
                />
              </div>

              {/* Libellé textuel en noms communs uniformes, toujours affiché en entier sans troncature */}
              <span className={`text-[8.5px] min-[380px]:text-[9.5px] sm:text-[10.5px] leading-tight tracking-[0.015em] mt-0.5 sm:mt-1 transition-colors duration-200 whitespace-nowrap text-center ${
                item.isActive 
                  ? 'text-[#9C432A] font-semibold' 
                  : 'text-[#7A6A63] group-hover:text-[#1C1917] font-normal'
              }`}>
                {renderBrandTitle(item.label, 'light')}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

