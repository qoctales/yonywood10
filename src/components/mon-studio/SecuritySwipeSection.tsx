import React, { useState, useRef, useEffect } from 'react';
import {
  Camera,
  Check,
  Edit3,
  Lock,
  LogOut,
  MessageSquare,
  User,
  KeyRound,
  X
} from 'lucide-react';
import { UserAccount } from '../../types';
import { REQUIRE_AUTH } from '../../config/flags';
import { StageCarousel3D } from '../shared/StageCarousel3D';
import { StageBreadcrumb } from '../shared/StageBreadcrumb';

export type MessagePermissionOption = 'all' | 'invitation' | 'none';

interface SecuritySwipeSectionProps {
  profile: UserAccount;
  onUpdateProfile: (data: Partial<UserAccount>) => void;
  onChangePassword: (newPassword: string) => { success: boolean; message?: string };
  onLogout: () => void;
  onBack: () => void;
  onShowToast: (msg: string) => void;
}

const CARD_META = [
  { id: 'identity', title: 'Identité', icon: User },
  { id: 'account', title: 'Compte', icon: KeyRound },
  { id: 'messaging', title: 'Messagerie', icon: MessageSquare },
  { id: 'logout', title: 'Déconnexion', icon: LogOut }
] as const;

const MESSAGING_OPTIONS: Array<{
  id: MessagePermissionOption;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'all',
    title: 'Tous les membres',
    subtitle: 'Contacts directs ouverts'
  },
  {
    id: 'invitation',
    title: 'Sur invitation',
    subtitle: 'Motif validé requis'
  },
  {
    id: 'none',
    title: 'Désactivée',
    subtitle: 'Aucun message direct'
  }
];

function compressImageFileToDataUrl(file: File, maxDimension = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture image impossible'));
    reader.onload = () => {
      const rawResult = typeof reader.result === 'string' ? reader.result : '';
      if (!rawResult) {
        reject(new Error('Image vide'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawResult);
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round((img.width || maxDimension) * scale));
        const targetH = Math.max(1, Math.round((img.height || maxDimension) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawResult);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        } catch {
          resolve(rawResult);
        }
      };
      img.src = rawResult;
    };
    reader.readAsDataURL(file);
  });
}

export const SecuritySwipeSection: React.FC<SecuritySwipeSectionProps> = ({
  profile,
  onUpdateProfile,
  onChangePassword,
  onLogout,
  onBack,
  onShowToast
}) => {
  const [cardIndex, setCardIndex] = useState<number>(0);
  const [isEditingCard, setIsEditingCard] = useState<boolean>(false);

  // Carte 1 : Identité
  const [name, setName] = useState<string>(profile.name || 'Membre Gbadoo');
  const [handle, setHandle] = useState<string>(profile.handle || '@membre');
  const [city, setCity] = useState<string>(profile.city || profile.territory || 'Cotonou');
  const [country, setCountry] = useState<string>(profile.country || 'Bénin');
  const [avatarUrl, setAvatarUrl] = useState<string>(
    profile.avatarUrl || '/assets/duos/paroles-armel.jpg'
  );
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Carte 2 : Compte
  const [email, setEmail] = useState<string>(profile.email || '');
  const [phone, setPhone] = useState<string>(profile.phone || '');

  // Carte 3 : Messagerie
  const [messagePermission, setMessagePermission] = useState<MessagePermissionOption>(
    profile.messagePermission || 'all'
  );

  useEffect(() => {
    if (!isEditingCard) {
      setName(profile.name || 'Membre Yonywood');
      setHandle(profile.handle || '@membre');
      setCity(profile.city || profile.territory || 'Cotonou');
      setCountry(profile.country || 'Bénin');
      setAvatarUrl(profile.avatarUrl || '/assets/duos/paroles-armel.jpg');
      setEmail(profile.email || '');
      setPhone(profile.phone || '');
      setMessagePermission(profile.messagePermission || 'all');
    }
  }, [profile, isEditingCard]);

  const resetFormFromProfile = () => {
    setName(profile.name || 'Membre Yonywood');
    setHandle(profile.handle || '@membre');
    setCity(profile.city || profile.territory || 'Cotonou');
    setCountry(profile.country || 'Bénin');
    setAvatarUrl(profile.avatarUrl || '/assets/duos/paroles-armel.jpg');
    setEmail(profile.email || '');
    setPhone(profile.phone || '');
    setMessagePermission(profile.messagePermission || 'all');
  };

  const goToCard = (targetIndex: number) => {
    if (targetIndex < 0 || targetIndex >= CARD_META.length) return;
    if (isEditingCard) {
      resetFormFromProfile();
      setIsEditingCard(false);
    }
    setCardIndex(targetIndex);
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setAvatarUrl(dataUrl);
    } catch {
      onShowToast("Impossible de lire l'image sélectionnée.");
    }
  };

  const handleValidateActiveCard = () => {
    if (cardIndex === 0) {
      const cleanName = name.trim() || profile.name || 'Membre Yonywood';
      const cleanHandle = handle.trim() || '@membre';
      const cleanCity = city.trim();
      const cleanCountry = country.trim();
      onUpdateProfile({
        name: cleanName,
        handle: cleanHandle,
        city: cleanCity,
        territory: cleanCity,
        country: cleanCountry,
        avatarUrl: avatarUrl.trim() || '/assets/duos/paroles-armel.jpg'
      });
      setIsEditingCard(false);
      onShowToast('Identité enregistrée.');
      return;
    }

    if (cardIndex === 1) {
      onUpdateProfile({
        phone: phone.trim()
      });
      setIsEditingCard(false);
      onShowToast('Compte mis à jour.');
      return;
    }

    if (cardIndex === 2) {
      onUpdateProfile({
        messagePermission
      });
      setIsEditingCard(false);
      onShowToast('Messagerie enregistrée.');
    }
  };

  const handleCancelEdit = () => {
    resetFormFromProfile();
    setIsEditingCard(false);
  };

  return (
    <div className="w-full h-full max-h-full pb-20 sm:pb-24 pt-safe overflow-hidden flex flex-col justify-between text-[#1C1917] select-none bg-transparent">
      <div className="flex-1 w-full max-w-3xl mx-auto px-3 sm:px-6 min-h-0 overflow-hidden flex flex-col justify-between pt-1 sm:pt-2">
        <StageBreadcrumb
          items={[
            { label: 'Profil', onClick: onBack },
            { label: 'Sécurité' }
          ]}
        />

        <StageCarousel3D
          items={[...CARD_META]}
          currentIndex={cardIndex}
          onIndexChange={goToCard}
          getKey={(meta) => meta.id}
          circular={true}
          dragDisabled={isEditingCard}
          showDesktopArrows={false}
          prevAriaLabel="Carte précédente"
          nextAriaLabel="Carte suivante"
          cardClassName={(_meta, _idx, isCenter) => {
            const isThisEditing = isCenter && isEditingCard;
            return `bg-white text-[#1C1917] ${
              isThisEditing
                ? 'border-[#A2482B] ring-1 ring-[#A2482B]/40 shadow-2xl'
                : isCenter
                  ? 'border-stone-200/95 shadow-2xl'
                  : 'border-stone-200/70 shadow-lg cursor-pointer hover:border-stone-300'
            }`;
          }}
          renderCard={(meta, _idx, { isCenter }) => {
            const Icon = meta.icon;
            const isThisCardEditing = isCenter && isEditingCard;

            return (
              <div className="w-full h-full flex flex-col overflow-hidden bg-white">
                {/* En-tête carte + Bouton explicite Modifier / Valider */}
                <div className="shrink-0 px-3.5 sm:px-4 py-2.5 sm:py-3 border-b border-stone-100 flex items-center justify-between gap-2 bg-white">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[#A2482B]/10 text-[#A2482B] flex items-center justify-center shrink-0">
                      <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[1.75]" />
                    </div>
                    <h2 className="text-xs sm:text-sm font-bold text-stone-900 truncate">
                      {meta.title}
                    </h2>
                  </div>

                  {isCenter && meta.id !== 'logout' && (
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onMouseDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                    >
                      {isThisCardEditing ? (
                        <>
                          <button
                            type="button"
                            onClick={handleCancelEdit}
                            className="w-7 h-7 rounded-xl border border-stone-200 text-[#A2482B] hover:text-[#8A3B22] hover:bg-[#A2482B]/10 flex items-center justify-center cursor-pointer transition-colors"
                            aria-label="Annuler les modifications"
                            title="Annuler"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={handleValidateActiveCard}
                            className="px-2.5 py-1 rounded-xl bg-[#A2482B] hover:bg-[#8A3B22] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors shadow-xs"
                          >
                            <Check className="w-3 h-3" />
                            <span>Valider</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setIsEditingCard(true)}
                          className="px-2.5 py-1 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Modifier</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Contenu scrollable interne de la carte */}
                <div
                  className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-3.5 sm:px-4 py-3 space-y-2.5"
                  onMouseDown={(e) => {
                    if (isThisCardEditing) e.stopPropagation();
                  }}
                  onTouchStart={(e) => {
                    if (isThisCardEditing) e.stopPropagation();
                  }}
                >
                  {/* CARTE 1 : IDENTITÉ */}
                  {meta.id === 'identity' && (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2.5 pb-2 border-b border-stone-100">
                        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl overflow-hidden bg-stone-100 border border-stone-200 shrink-0">
                          <img
                            src={avatarUrl}
                            alt={name}
                            onError={(e) => {
                              const target = e.currentTarget;
                              target.onerror = null;
                              target.src = '/assets/duos/paroles-armel.jpg';
                            }}
                            className="w-full h-full object-cover"
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <input
                            ref={photoInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handlePhotoFileChange}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={!isThisCardEditing}
                            onClick={() => photoInputRef.current?.click()}
                            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                              isThisCardEditing
                                ? 'border-stone-300 bg-white hover:bg-stone-50 text-stone-800 cursor-pointer'
                                : 'border-stone-200 bg-stone-50 text-stone-400 cursor-not-allowed'
                            }`}
                          >
                            <Camera className="w-3 h-3" />
                            <span>Changer la photo</span>
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                          Nom et prénom
                        </label>
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          readOnly={!isThisCardEditing}
                          disabled={!isThisCardEditing}
                          className={`w-full px-2.5 py-1.5 rounded-xl border text-xs sm:text-[13px] transition-colors ${
                            isThisCardEditing
                              ? 'bg-white border-stone-300 text-stone-900 focus:outline-none focus:border-[#A2482B]'
                              : 'bg-stone-50/70 border-stone-200/80 text-stone-800'
                          }`}
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                          Identifiant public
                        </label>
                        <input
                          type="text"
                          value={handle}
                          onChange={(e) => setHandle(e.target.value)}
                          readOnly={!isThisCardEditing}
                          disabled={!isThisCardEditing}
                          className={`w-full px-2.5 py-1.5 rounded-xl border text-xs sm:text-[13px] font-mono transition-colors ${
                            isThisCardEditing
                              ? 'bg-white border-stone-300 text-stone-900 focus:outline-none focus:border-[#A2482B]'
                              : 'bg-stone-50/70 border-stone-200/80 text-stone-800'
                          }`}
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                            Ville
                          </label>
                          <input
                            type="text"
                            value={city}
                            onChange={(e) => setCity(e.target.value)}
                            readOnly={!isThisCardEditing}
                            disabled={!isThisCardEditing}
                            className={`w-full px-2.5 py-1.5 rounded-xl border text-xs sm:text-[13px] transition-colors ${
                              isThisCardEditing
                                ? 'bg-white border-stone-300 text-stone-900 focus:outline-none focus:border-[#A2482B]'
                                : 'bg-stone-50/70 border-stone-200/80 text-stone-800'
                            }`}
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                            Pays
                          </label>
                          <input
                            type="text"
                            value={country}
                            onChange={(e) => setCountry(e.target.value)}
                            readOnly={!isThisCardEditing}
                            disabled={!isThisCardEditing}
                            className={`w-full px-2.5 py-1.5 rounded-xl border text-xs sm:text-[13px] transition-colors ${
                              isThisCardEditing
                                ? 'bg-white border-stone-300 text-stone-900 focus:outline-none focus:border-[#A2482B]'
                                : 'bg-stone-50/70 border-stone-200/80 text-stone-800'
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* CARTE 2 : COMPTE */}
                  {meta.id === 'account' && (
                    <div className="min-h-full flex flex-col justify-between gap-3">
                      <div className="space-y-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                            Email Google du compte
                          </label>
                          <input
                            type="email"
                            value={email}
                            readOnly
                            disabled
                            className="w-full px-2.5 py-1.5 rounded-xl border border-stone-200/80 bg-stone-50/70 text-xs font-mono text-stone-600"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                            Numéro de téléphone
                          </label>
                          <input
                            type="tel"
                            value={phone}
                            placeholder="+229 01 00 00 00 00"
                            onChange={(e) => setPhone(e.target.value)}
                            readOnly={!isThisCardEditing}
                            disabled={!isThisCardEditing}
                            className={`w-full px-2.5 py-1.5 rounded-xl border text-xs transition-colors ${
                              isThisCardEditing
                                ? 'bg-white border-stone-300 text-stone-900 focus:outline-none focus:border-[#A2482B]'
                                : 'bg-stone-50/70 border-stone-200/80 text-stone-800'
                            }`}
                          />
                        </div>

                        {REQUIRE_AUTH && (
                          <div className="pt-0.5">
                            <label className="block text-[10px] font-semibold text-stone-500 mb-0.5">
                              Sécurité du compte
                            </label>
                            <div className="w-full px-2.5 py-2 rounded-xl border border-stone-200/80 bg-stone-50/70 text-[11px] text-stone-600 flex items-center justify-between gap-2">
                              <span>Authentification sécurisée via Google</span>
                              <Lock className="w-3.5 h-3.5 text-[#A2482B]/80 shrink-0" />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* CARTE 3 : MESSAGERIE */}
                  {meta.id === 'messaging' && (
                    <div className="space-y-2">
                      {MESSAGING_OPTIONS.map((option) => {
                        const isSelected = messagePermission === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            disabled={!isThisCardEditing}
                            onClick={() => {
                              if (!isThisCardEditing) return;
                              setMessagePermission(option.id);
                            }}
                            className={`w-full text-left p-2.5 sm:p-3 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                              isSelected
                                ? 'border-[#A2482B] bg-[#A2482B]/5 ring-1 ring-[#A2482B]'
                                : 'border-stone-200 bg-stone-50/60'
                            } ${isThisCardEditing ? 'cursor-pointer hover:border-stone-300' : 'cursor-default'}`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-stone-900 truncate">
                                {option.title}
                              </p>
                              <p className="text-[10px] text-stone-500 mt-0.5 truncate">
                                {option.subtitle}
                              </p>
                            </div>

                            <div
                              className={`w-4.5 h-4.5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                isSelected
                                  ? 'border-[#A2482B] bg-[#A2482B] text-white'
                                  : 'border-stone-300 bg-white'
                              }`}
                            >
                              {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* CARTE 4 : DÉCONNEXION */}
                  {meta.id === 'logout' && (
                    <div
                      className="h-full min-h-full flex items-center justify-center"
                      onMouseDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onLogout();
                        }}
                        className="px-5 py-3 rounded-2xl bg-[#A2482B] hover:bg-[#8A3B22] active:scale-95 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 shrink-0" />
                        <span>Déconnexion</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          }}
        />
      </div>
    </div>
  );
};
