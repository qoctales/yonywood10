import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  AlertCircle,
  ShieldCheck
} from 'lucide-react';
import { useAuth } from '../services/authContext';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register';
  onSuccess?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  initialMode = 'login',
  onSuccess
}) => {
  const { loginWithGoogle } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [accountType, setAccountType] = useState<'INDIVIDUAL' | 'ORGANIZATION'>('INDIVIDUAL');
  const [orgType, setOrgType] = useState<'ENTERPRISE' | 'ASSOCIATION' | 'COOPERATIVE' | 'INSTITUTION'>('ENTERPRISE');
  const [sector, setSector] = useState('Culture & Patrimoine');
  const [legalRepresentative, setLegalRepresentative] = useState('');
  const [territory, setTerritory] = useState('Cotonou');
  const [country, setCountry] = useState('Bénin');
  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError(null);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const handleGoogleAuth = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const draft =
        mode === 'register'
          ? {
              name: name.trim() || undefined,
              accountType,
              orgType: accountType === 'ORGANIZATION' ? orgType : undefined,
              sector: accountType === 'ORGANIZATION' ? sector : undefined,
              legalRepresentative:
                accountType === 'ORGANIZATION' ? legalRepresentative : undefined,
              territory: territory.trim() || 'Cotonou',
              country: country.trim() || 'Bénin',
              birthDate: accountType === 'INDIVIDUAL' && birthDate ? birthDate : undefined
            }
          : undefined;

      const res = await loginWithGoogle(draft);
      if (res.success) {
        onSuccess?.();
        onClose();
      } else {
        setError(res.message || 'Impossible de finaliser la connexion Google.');
      }
    } catch {
      setError('Une erreur est survenue lors de la connexion.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0C0A09]/85 animate-in fade-in duration-200 overflow-y-auto"
      onClick={() => {
        if (!isLoading) onClose();
      }}
    >
      <div
        className="relative w-full max-w-md bg-white border border-stone-200 rounded-3xl shadow-2xl overflow-hidden text-stone-900 my-auto max-h-[90dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative px-6 pt-6 pb-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="absolute top-5 right-5 w-8 h-8 rounded-full bg-stone-100 hover:bg-[#A2482B]/10 text-[#A2482B] hover:text-[#8A3B22] flex items-center justify-center transition-all cursor-pointer disabled:opacity-50"
            title="Fermer"
          >
            <X className="w-4 h-4" />
          </button>

          <h3 className="text-2xl font-serif font-bold text-stone-900 tracking-tight">
            {mode === 'login' ? 'Connexion' : 'Créer un compte'}
          </h3>

          <div className="flex items-center p-1 bg-stone-100 rounded-xl mt-4 border border-stone-200">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-stone-900 shadow-xs border border-stone-200/60'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              Se connecter
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-stone-900 shadow-xs border border-stone-200/60'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              Créer un compte
            </button>
          </div>
        </div>

        <form onSubmit={handleGoogleAuth} className="px-6 pb-6 pt-2 space-y-3.5 overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'login' ? (
            <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200/80 flex items-start gap-2.5 text-xs text-stone-600 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-[#A2482B] shrink-0 mt-0.5" />
              <span>
                Connectez-vous en toute sécurité avec votre compte Google pour accéder à vos récits, vos favoris et votre Studio.
              </span>
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Type de profil
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAccountType('INDIVIDUAL')}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-0.5 ${
                      accountType === 'INDIVIDUAL'
                        ? 'border-[#A2482B] bg-[#A2482B]/5 shadow-xs'
                        : 'border-stone-200 hover:border-stone-300 bg-stone-50'
                    }`}
                  >
                    <span className="text-xs font-bold text-stone-900">Individu</span>
                    <span className="text-[10px] text-stone-500 leading-tight">
                      Conteur, artisan, artiste, coproducteur
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAccountType('ORGANIZATION')}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-0.5 ${
                      accountType === 'ORGANIZATION'
                        ? 'border-[#A2482B] bg-[#A2482B]/5 shadow-xs'
                        : 'border-stone-200 hover:border-stone-300 bg-stone-50'
                    }`}
                  >
                    <span className="text-xs font-bold text-stone-900">Organisation</span>
                    <span className="text-[10px] text-stone-500 leading-tight">
                      Entreprise, association, marque pour Sagas
                    </span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  {accountType === 'INDIVIDUAL'
                    ? 'Nom affiché (facultatif, issu de Google sinon)'
                    : 'Nom de l’organisation / Marque'}
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={
                      accountType === 'INDIVIDUAL'
                        ? 'Ex : Romeo Nonvide'
                        : 'Ex : Bio Solaire Bénin'
                    }
                    className="w-full h-11 pl-10 pr-4 rounded-xl bg-stone-50 border border-stone-300 focus:border-[#A2482B] focus:bg-white text-stone-900 text-xs placeholder:text-stone-400 outline-hidden transition-all"
                    required={accountType === 'ORGANIZATION'}
                  />
                </div>
              </div>

              {accountType === 'ORGANIZATION' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-stone-700 mb-1">
                        Forme juridique
                      </label>
                      <select
                        value={orgType}
                        onChange={(e) =>
                          setOrgType(
                            e.target.value as
                              | 'ENTERPRISE'
                              | 'ASSOCIATION'
                              | 'COOPERATIVE'
                              | 'INSTITUTION'
                          )
                        }
                        className="w-full h-10 px-2.5 rounded-xl bg-stone-50 border border-stone-300 text-stone-900 text-xs outline-hidden focus:border-[#A2482B]"
                      >
                        <option value="ENTERPRISE">Entreprise</option>
                        <option value="ASSOCIATION">Association</option>
                        <option value="COOPERATIVE">Coopérative</option>
                        <option value="INSTITUTION">Institution</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-stone-700 mb-1">
                        Secteur d’activité
                      </label>
                      <input
                        type="text"
                        value={sector}
                        onChange={(e) => setSector(e.target.value)}
                        placeholder="Ex: Énergie, Textile..."
                        className="w-full h-10 px-3 rounded-xl bg-stone-50 border border-stone-300 text-stone-900 text-xs outline-hidden focus:border-[#A2482B]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-stone-700 mb-1">
                      Représentant légal ou fondateur
                    </label>
                    <input
                      type="text"
                      value={legalRepresentative}
                      onChange={(e) => setLegalRepresentative(e.target.value)}
                      placeholder="Ex: Sénan Agossa (Directrice)"
                      className="w-full h-10 px-3 rounded-xl bg-stone-50 border border-stone-300 text-stone-900 text-xs outline-hidden focus:border-[#A2482B]"
                    />
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-stone-700 mb-1">
                    Ville
                  </label>
                  <input
                    type="text"
                    value={territory}
                    onChange={(e) => setTerritory(e.target.value)}
                    placeholder="Ex: Cotonou"
                    className="w-full h-10 px-3 rounded-xl bg-stone-50 border border-stone-300 text-stone-900 text-xs outline-hidden focus:border-[#A2482B]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-stone-700 mb-1">
                    Pays
                  </label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="Bénin"
                    className="w-full h-10 px-3 rounded-xl bg-stone-50 border border-stone-300 text-stone-900 text-xs outline-hidden focus:border-[#A2482B]"
                  />
                </div>
              </div>

              {accountType === 'INDIVIDUAL' && (
                <div>
                  <label htmlFor="register-birthdate-input" className="block text-[11px] font-medium text-stone-700 mb-1">
                    Date de naissance
                  </label>
                  <input
                    id="register-birthdate-input"
                    type="date"
                    max={new Date().toISOString().split('T')[0]}
                    min="1900-01-01"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-stone-50 border border-stone-300 text-stone-900 text-xs outline-hidden focus:border-[#A2482B]"
                  />
                </div>
              )}
            </>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full h-11 rounded-xl bg-[#A2482B] hover:bg-[#8A3B22] text-white text-xs font-bold shadow-md shadow-[#A2482B]/20 flex items-center justify-center gap-2.5 transition-all cursor-pointer active:scale-98 disabled:opacity-50 mt-2"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1H12.18V13.83H18.69C18.36 17.64 15.19 19.27 12.19 19.27C8.36 19.27 5 16.25 5 12C5 7.9 8.2 4.73 12.2 4.73C15.29 4.73 17.1 6.7 17.1 6.7L19 4.72C19 4.72 16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12C2.03 17.05 6.16 22 12.25 22C17.6 22 21.5 18.33 21.5 12.91C21.5 11.76 21.35 11.1 21.35 11.1Z"
              />
            </svg>
            <span>
              {isLoading
                ? 'Connexion en cours...'
                : mode === 'login'
                  ? 'Continuer avec Google'
                  : 'Créer mon compte avec Google'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
