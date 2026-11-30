import React from 'react';

interface DuocumentairesTitleProps {
  tone?: 'dark' | 'light' | 'terracotta';
  className?: string;
}

export const DuocumentairesTitle: React.FC<DuocumentairesTitleProps> = ({
  tone = 'dark',
  className = '',
}) => {
  const duoColorClass =
    tone === 'dark'
      ? 'text-[#E8BC5A]'
      : tone === 'terracotta'
        ? 'text-[#FFE39A]'
        : 'text-[#C89B3C]';

  return (
    <span className={`tracking-[0.025em] ${className}`}>
      <span className={`italic pr-[0.04em] ${duoColorClass}`}>Duo</span>
      cumentaires
    </span>
  );
};

export function renderBrandTitle(
  title: string,
  tone: 'dark' | 'light' | 'terracotta' = 'dark'
): React.ReactNode {
  if (title.trim().toLowerCase() === 'duocumentaires') {
    return <DuocumentairesTitle tone={tone} />;
  }
  return title;
}
