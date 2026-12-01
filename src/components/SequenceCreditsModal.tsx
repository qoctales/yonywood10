import React, { useEffect } from 'react';
import { SequenceCredits } from '../types';
import { DirectorChairIcon } from './YonywoodBrandIcons';
import { CARD_WIDTH_MODAL_CLASS } from './shared/CardWidthModal';

interface SequenceCreditsModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  seriesTitle?: string;
  credits?: SequenceCredits;
  duoPortraits?: SequenceCredits['duoPortraits'];
  onNavigateToProfile?: (protagonistId: string) => void;
}

interface CreditRoleRow {
  roleLabel: string;
  names: string[];
}

export const SequenceCreditsModal: React.FC<SequenceCreditsModalProps> = ({
  isOpen,
  onClose,
  title,
  credits
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeCredits: SequenceCredits = credits || {
    casting: [{ name: 'Titulaire du compte' }],
    director: { name: 'Titulaire du compte' },
    camera: { name: 'Titulaire du compte' },
    editing: { name: 'Titulaire du compte' },
    sound: { name: 'Titulaire du compte' },
    postProduction: []
  };

  const editingFallback = activeCredits.postProduction?.find((p) => /montag|rythme/i.test(p.role));
  const soundFallback = activeCredits.postProduction?.find((p) => /son|mixag|audio/i.test(p.role));
  const musicFallback = activeCredits.postProduction?.find((p) => /musiq|compos/i.test(p.role));

  const castingNames =
    activeCredits.casting.length > 0
      ? activeCredits.casting.map((m) => m.name).filter(Boolean)
      : ['Titulaire du compte'];

  const ownerFallback = castingNames[0] || 'Titulaire du compte';

  const rolesList: CreditRoleRow[] = [
    {
      roleLabel: castingNames.length > 1 ? 'Protagonistes' : 'Protagoniste',
      names: castingNames
    },
    {
      roleLabel: 'Réalisation',
      names: [activeCredits.director?.name || ownerFallback]
    },
    {
      roleLabel: 'Cadrage',
      names: [activeCredits.camera?.name || activeCredits.director?.name || ownerFallback]
    },
    {
      roleLabel: 'Montage',
      names: [activeCredits.editing?.name || editingFallback?.name || ownerFallback]
    },
    {
      roleLabel: 'Son',
      names: [activeCredits.sound?.name || soundFallback?.name || ownerFallback]
    }
  ];

  const musicName = activeCredits.music?.name || musicFallback?.name;
  if (musicName) {
    rolesList.push({
      roleLabel: 'Musique',
      names: [musicName]
    });
  }

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-4 bg-[#1E120D]/65 backdrop-blur-[2px] animate-in fade-in duration-150 select-none"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Générique — ${title}`}
        className={`relative ${CARD_WIDTH_MODAL_CLASS} max-h-[75dvh] bg-[#FBF8F4] text-[#2A1A14] rounded-2xl sm:rounded-3xl border border-[#2A1A14]/15 shadow-2xl overflow-hidden flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête minimal : icône active blanche sur fond terracotta centrée horizontalement */}
        <div className="flex items-center justify-center px-3.5 py-2.5 sm:px-4 sm:py-3 border-b border-[#2A1A14]/10 bg-[#FBF8F4] shrink-0">
          <div className="w-7 h-7 rounded-xl bg-[#9C432A] text-white flex items-center justify-center shrink-0">
            <DirectorChairIcon isActive={true} className="w-4 h-4 text-white" strokeWidth={1.85} title="Générique" />
          </div>
        </div>

        {/* Liste épurée : rôle en petites capitales terracotta & nom de la personne uniquement */}
        <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 overflow-y-auto no-scrollbar">
          <dl className="divide-y divide-[#2A1A14]/10">
            {rolesList.map((row) => (
              <div key={row.roleLabel} className="py-1.5 first:pt-0 last:pb-0 flex flex-col gap-0.5">
                <dt
                  className="text-[9px] sm:text-[9.5px] font-bold uppercase tracking-[0.1em] text-[#9C432A]"
                  style={{ fontVariantCaps: 'small-caps' }}
                >
                  {row.roleLabel}
                </dt>
                <dd className="space-y-0.5">
                  {row.names.map((personName, idx) => (
                    <span
                      key={`${row.roleLabel}-${personName}-${idx}`}
                      className="text-[11px] sm:text-xs font-medium text-[#2A1A14] block truncate"
                    >
                      {personName}
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
};
