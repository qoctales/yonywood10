import React, { useState, useEffect, useRef, useMemo } from 'react';
import { AtSign, X, Plus } from 'lucide-react';
import { useAuth } from '../../services/authContext';
import { getPublicProfiles, PUBLIC_PROFILES_UPDATED_EVENT } from '../../utils/publicProfileService';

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

export interface CollaboratorMentionInputProps {
  label: string;
  sublabel?: string;
  category: 'protagoniste' | 'realisation' | 'cadrage' | 'montage' | 'son';
  tagged: TaggedCollaborator[];
  onAdd: (collaborator: TaggedCollaborator) => void;
  onRemove: (id: string) => void;
  placeholder: string;
  compact?: boolean;
}

export const CollaboratorMentionInput: React.FC<CollaboratorMentionInputProps> = ({
  label,
  sublabel,
  category,
  tagged,
  onAdd,
  onRemove,
  placeholder,
  compact = false
}) => {
  const { currentUser } = useAuth();
  const [inputValue, setInputValue] = useState('');
  const [isFocused, setIsFocused] = useState(false);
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

  const [publicProfilesVersion, setPublicProfilesVersion] = useState(0);

  useEffect(() => {
    const refreshProfiles = () => setPublicProfilesVersion((v) => v + 1);
    window.addEventListener(PUBLIC_PROFILES_UPDATED_EVENT, refreshProfiles);
    return () => window.removeEventListener(PUBLIC_PROFILES_UPDATED_EVENT, refreshProfiles);
  }, []);

  const allMembers = useMemo<PlatformMember[]>(() => {
    const merged: PlatformMember[] = [];
    const seenNames = new Set<string>();
    const seenIds = new Set<string>();

    const pushUnique = (member: PlatformMember) => {
      const nameKey = member.name.trim().toLowerCase();
      if (!nameKey || seenNames.has(nameKey) || seenIds.has(member.id)) return;
      seenNames.add(nameKey);
      seenIds.add(member.id);
      merged.push(member);
    };

    if (currentUser?.name) {
      pushUnique({
        id: `self-${currentUser.id}`,
        name: currentUser.name,
        handle: currentUser.handle || `@${currentUser.name.split(' ')[0].toLowerCase()}`,
        role: 'Mon compte',
        avatarUrl: currentUser.avatarUrl,
        category: 'tous'
      });
    }

    getPublicProfiles().forEach((pub) => {
      if (currentUser?.id && pub.id === currentUser.id) return;
      pushUnique({
        id: pub.id,
        name: pub.name,
        handle: pub.handle,
        role: `${pub.accountType === 'ORGANIZATION' ? 'Organisation' : 'Membre'} • ${pub.territory}`,
        avatarUrl: pub.avatarUrl,
        category: 'tous'
      });
    });

    PLATFORM_MEMBERS.forEach(pushUnique);
    return merged;
  }, [currentUser, publicProfilesVersion]);

  const rawTyped = inputValue.replace(/^@/, '').trim();
  const query = rawTyped.toLowerCase();

  const suggestions = allMembers
    .filter((member) => {
      if (tagged.some((t) => t.id === member.id || t.name.toLowerCase() === member.name.toLowerCase())) {
        return false;
      }
      if (!query) {
        return member.category === category || member.category === 'tous';
      }
      return (
        member.name.toLowerCase().includes(query) ||
        member.handle.toLowerCase().includes(query) ||
        member.role.toLowerCase().includes(query)
      );
    })
    .slice(0, 5);

  const handleSelect = (member: PlatformMember) => {
    onAdd({
      id: member.id,
      name: member.name,
      handle: member.handle,
      role: member.role,
      avatarUrl: member.avatarUrl
    });
    setInputValue('');
    setIsFocused(false);
  };

  const handleAddCustom = () => {
    if (!rawTyped) return;
    const slug = rawTyped
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
    onAdd({
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: rawTyped,
      handle: `@${slug || 'credit'}`,
      role: label
    });
    setInputValue('');
    setIsFocused(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (suggestions.length > 0) {
        handleSelect(suggestions[0]);
      } else if (rawTyped) {
        handleAddCustom();
      }
    }
  };

  const canAddCustom =
    rawTyped.length >= 2 &&
    !tagged.some((t) => t.name.toLowerCase() === rawTyped.toLowerCase()) &&
    !suggestions.some((s) => s.name.toLowerCase() === rawTyped.toLowerCase());

  return (
    <div ref={containerRef} className="space-y-1 relative">
      <div className="flex items-center justify-between gap-2">
        <label className={compact ? 'text-[11px] font-semibold text-stone-700' : 'text-xs font-semibold text-stone-800'}>
          {label}
        </label>
        {sublabel && (
          <span className="text-[10.5px] text-stone-400 font-normal truncate">
            {sublabel}
          </span>
        )}
      </div>

      {tagged.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-1">
          {tagged.map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center gap-1 pl-2 pr-2 py-0.5 rounded-xl bg-stone-100 border border-stone-200 text-[11px] text-stone-800 shadow-xs"
            >
              {item.avatarUrl ? (
                <img
                  src={item.avatarUrl}
                  alt={item.name}
                  className="w-3.5 h-3.5 rounded-full object-cover shrink-0"
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <span className="w-3.5 h-3.5 rounded-full bg-[#A2482B]/15 text-[#A2482B] flex items-center justify-center text-[9px] font-bold shrink-0">
                  {item.name.charAt(0)}
                </span>
              )}
              <span className="text-stone-800 font-medium truncate max-w-[130px]">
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
        <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-stone-400">
          <AtSign className={compact ? 'w-3.5 h-3.5 text-stone-400' : 'w-4 h-4 text-stone-400'} />
        </div>
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={
            compact
              ? 'w-full pl-8 pr-2.5 py-1.5 rounded-xl bg-white border border-stone-300 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-[#A2482B] transition-all'
              : 'w-full pl-9 pr-3 py-2 sm:py-2.5 rounded-xl bg-white border border-stone-300 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-1.5 focus:ring-[#A2482B] focus:border-[#A2482B] transition-all shadow-xs'
          }
        />
      </div>

      {isFocused && (suggestions.length > 0 || canAddCustom) && (
        <div className="absolute top-full left-0 right-0 z-50 mt-1 bg-white rounded-xl shadow-xl border border-stone-200 py-1 max-h-48 overflow-y-auto">
          {suggestions.length > 0 && (
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400 border-b border-stone-100">
              Membres
            </div>
          )}
          {suggestions.map((member) => (
            <button
              key={member.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelect(member);
              }}
              className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-stone-50 cursor-pointer transition-colors"
            >
              {member.avatarUrl ? (
                <img
                  src={member.avatarUrl}
                  alt={member.name}
                  className="w-5 h-5 rounded-full object-cover shrink-0"
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <span className="w-5 h-5 rounded-full bg-[#A2482B]/15 text-[#A2482B] flex items-center justify-center text-[10px] font-bold shrink-0">
                  {member.name.charAt(0)}
                </span>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-xs text-stone-900 truncate">
                    {member.name}
                  </span>
                  <span className="text-[10.5px] font-medium text-[#A2482B]">
                    {member.handle}
                  </span>
                </div>
                <div className="text-[10px] text-stone-500 truncate">
                  {member.role}
                </div>
              </div>
            </button>
          ))}
          {canAddCustom && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleAddCustom();
              }}
              className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-[#A2482B]/5 text-[#A2482B] text-xs font-semibold cursor-pointer border-t border-stone-100"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Ajouter « {rawTyped} »</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
