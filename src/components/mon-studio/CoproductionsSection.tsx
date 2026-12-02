import React from 'react';
import { StageBreadcrumb } from '../shared/StageBreadcrumb';
import { ViewScreen } from '../../types';
import { MyPortfolioView } from '../game/MyPortfolioView';

interface CoproductionsSectionProps {
  onOpenStudio: () => void;
  onNavigate?: (screen: ViewScreen) => void;
  onBack: () => void;
  onShowToast?: (msg: string) => void;
}

export const CoproductionsSection: React.FC<CoproductionsSectionProps> = ({
  onOpenStudio,
  onNavigate,
  onBack
}) => {
  const handleNavigate = (screen: ViewScreen) => {
    if (onNavigate) {
      onNavigate(screen);
    } else if (screen.type === 'submit_story') {
      onOpenStudio();
    }
  };

  return (
    <div className="w-full h-full max-h-full pb-20 sm:pb-24 pt-safe overflow-hidden flex flex-col text-[#1C1917] bg-transparent">
      <div className="shrink-0 w-full max-w-3xl mx-auto px-3 sm:px-6 pt-1 sm:pt-2">
        <StageBreadcrumb
          items={[
            { label: 'Profil', onClick: onBack },
            { label: 'Mon portefeuille' }
          ]}
        />
      </div>

      <MyPortfolioView onNavigate={handleNavigate} embedded />
    </div>
  );
};
