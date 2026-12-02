import React, { useState } from 'react';
import { Calendar, Lock, ArrowLeft, ShieldCheck } from 'lucide-react';
import { MARKET_NAME, GAME_DISCLAIMER, GAME_CONFIG } from '../../config/gameConfig';
import { submitGameBirthDate } from '../../services/gameApi';

interface AgeGatePromptProps {
  hasBirthDate: boolean;
  isAdult: boolean;
  isAuthenticated: boolean;
  onRequestAuth?: () => void;
  onOpenAuth?: () => void;
  onVerified?: (result: { hasBirthDate: true; isAdult: boolean }) => void;
  onUnlocked?: () => void;
  onExit?: () => void;
  onBackToStories?: () => void;
}

export const AgeGatePrompt: React.FC<AgeGatePromptProps> = ({
  hasBirthDate,
  isAdult,
  isAuthenticated,
  onRequestAuth,
  onOpenAuth,
  onVerified,
  onUnlocked,
  onExit,
  onBackToStories
}) => {
  const handleOpenAuth = onRequestAuth ?? onOpenAuth;
  const handleVerified = onVerified ?? onUnlocked;
  const handleExit = onExit ?? onBackToStories;
  const [birthDate, setBirthDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isAuthenticated) {
    return (
      <div className="w-full h-full flex items-center justify-center p-4 bg-[#FBF8F4] text-[#2A1A14]">
        <div className="w-full max-w-sm rounded-3xl bg-white border border-[#2A1A14]/15 shadow-lg p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#9C432A]/10 text-[#9C432A] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-editorial text-lg font-bold text-[#2A1A14]">{MARKET_NAME}</h2>
            <p className="text-xs text-[#2A1A14]/75 leading-relaxed">
              Connectez-vous pour accéder à votre solde de cauris et soutenir vos séries préférées.
            </p>
          </div>
          <p className="text-[10.5px] text-[#2A1A14]/60">{GAME_DISCLAIMER}</p>
          <div className="flex flex-col gap-2">
            {handleOpenAuth && (
              <button
                type="button"
                onClick={handleOpenAuth}
                className="w-full py-2.5 rounded-xl bg-[#A2482B] hover:bg-[#8A3B22] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Se connecter
              </button>
            )}
            <button
              type="button"
              onClick={handleExit}
              className="w-full py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold cursor-pointer transition-colors"
            >
              Retour aux histoires
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Mineur déjà déclaré (< 18 ans) : message court et retour aux histoires
  if (hasBirthDate && !isAdult) {
    return (
      <div className="w-full h-full flex items-center justify-center p-4 bg-[#FBF8F4] text-[#2A1A14]">
        <div className="w-full max-w-sm rounded-3xl bg-white border border-[#2A1A14]/15 shadow-lg p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-editorial text-lg font-bold text-[#2A1A14]">
              Accès réservé aux {GAME_CONFIG.MIN_ADULT_AGE} ans et plus
            </h2>
            <p className="text-xs text-[#2A1A14]/80 leading-relaxed">
              L&apos;espace {MARKET_NAME} est réservé aux personnes majeures ({GAME_CONFIG.MIN_ADULT_AGE} ans et plus). Vous pouvez continuer à regarder les vidéos, évaluer et raconter des histoires.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExit}
            className="w-full py-2.5 rounded-xl bg-[#2A1A14] hover:bg-[#9C432A] text-[#FBF8F4] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Retour aux histoires</span>
          </button>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!birthDate) {
      setError('Veuillez indiquer votre date de naissance.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitGameBirthDate(birthDate);
      handleVerified?.({ hasBirthDate: true, isAdult: res.isAdult });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de vérification.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full h-full flex items-center justify-center p-4 bg-[#FBF8F4] text-[#2A1A14]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-3xl bg-white border border-[#2A1A14]/15 shadow-lg p-6 space-y-4"
      >
        <div className="text-center space-y-1.5">
          <div className="w-11 h-11 rounded-2xl bg-[#9C432A]/10 text-[#9C432A] flex items-center justify-center mx-auto">
            <Calendar className="w-5 h-5" />
          </div>
          <h2 className="font-editorial text-lg font-bold text-[#2A1A14]">{MARKET_NAME}</h2>
          <p className="text-xs text-[#2A1A14]/75 leading-relaxed">
            L&apos;accès à {MARKET_NAME} et à votre portefeuille est réservé aux personnes majeures ({GAME_CONFIG.MIN_ADULT_AGE} ans et plus). Indiquez votre date de naissance pour continuer.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="game-birthdate-input" className="block text-xs font-semibold text-[#2A1A14]">
            Date de naissance
          </label>
          <input
            id="game-birthdate-input"
            type="date"
            required
            max={new Date().toISOString().split('T')[0]}
            min="1900-01-01"
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 text-xs font-medium text-[#2A1A14] focus:outline-none focus:border-[#A2482B]"
          />
          <p className="text-[10px] text-[#2A1A14]/60">
            Information strictement privée, jamais affichée publiquement.
          </p>
        </div>

        {error && (
          <p className="text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
            {error}
          </p>
        )}

        <p className="text-[10px] text-center text-[#2A1A14]/60">{GAME_DISCLAIMER}</p>

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-[#A2482B] hover:bg-[#8A3B22] disabled:opacity-50 text-white text-xs font-bold cursor-pointer transition-colors"
          >
            {submitting ? 'Vérification...' : 'Valider et accéder'}
          </button>
          <button
            type="button"
            onClick={handleExit}
            className="w-full py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold cursor-pointer transition-colors"
          >
            Retour aux histoires
          </button>
        </div>
      </form>
    </div>
  );
};
