import React, { useEffect } from 'react';
import { X } from 'lucide-react';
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
    casting: [{ name: 'Témoin intervenant' }],
    director: { name: 'Alain Kpatoukpa' },
    camera: { name: 'Armel Hounkpatin' },
    editing: { name: 'Sonia Dossou' },
    sound: { name: 'Mathieu Houndé' },
    postProduction: []
  };

  const editingFallback = activeCredits.postProduction?.find((p) => /montag|rythme/i.test(p.role));
  const soundFallback = activeCredits.postProduction?.find((p) => /son|mixag|audio/i.test(p.role));
  const musicFallback = activeCredits.postProduction?.find((p) => /musiq|compos/i.test(p.role));

  const rolesList: CreditRoleRow[] = [
    {
      roleLabel: 'Personnages',
      names:
        activeCredits.casting.length > 0
          ? activeCredits.casting.map((m) => m.name).filter(Boolean)
          : ['Témoin intervenant']
    },
    {
      roleLabel: 'Réalisation',
      names: [activeCredits.director?.name || 'Alain Kpatoukpa']
    },
    {
      roleLabel: 'Cadrage',
      names: [activeCredits.camera?.name || activeCredits.director?.name || 'Armel Hounkpatin']
    },
    {
      roleLabel: 'Montage',
      names: [activeCredits.editing?.name || editingFallback?.name || 'Sonia Dossou']
    },
    {
      roleLabel: 'Son',
      names: [activeCredits.sound?.name || soundFallback?.name || 'Mathieu Houndé']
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
        {/* En-tête compact dans la largeur de la carte vidéo */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4 sm:py-3 border-b border-[#2A1A14]/10 bg-[#FBF8F4] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6.5 h-6.5 rounded-lg bg-[#2A1A14] text-[#FBF8F4] flex items-center justify-center shrink-0">
              <DirectorChairIcon className="w-3.5 h-3.5" strokeWidth={1.85} title="Générique" />
            </div>
            <div className="min-w-0">
              <span
                className="text-[9px] font-bold tracking-[0.1em] text-[#9C432A] block uppercase leading-none"
                style={{ fontVariantCaps: 'small-caps' }}
              >
                Générique
              </span>
              <h3 className="font-editorial text-xs sm:text-[13px] font-bold text-[#2A1A14] leading-tight truncate mt-0.5">
                {title}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-6.5 h-6.5 rounded-lg bg-[#2A1A14]/8 hover:bg-[#9C432A] text-[#2A1A14] hover:text-[#FBF8F4] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Fermer"
            aria-label="Fermer"
          >
            <X className="w-3.5 h-3.5" strokeWidth={2.1} />
          </button>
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
