import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Lock,
  ShieldAlert,
  Trophy,
  Wallet
} from 'lucide-react';
import {
  GAME_DISCLAIMER,
  MARKET_NAME,
  formatCauris
} from '../../config/gameConfig';
import {
  fetchGameMe,
  fetchUserPortfolio,
  GameAccountDto,
  GameApiError,
  UserPortfolioDto
} from '../../services/gameApi';
import { useAuth } from '../../services/authContext';
import { ViewScreen } from '../../types';
import { AgeGatePrompt } from './AgeGatePrompt';

interface MyPortfolioViewProps {
  onNavigate: (screen: ViewScreen) => void;
  embedded?: boolean;
}

function formatShortDateFr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short'
  });
}

function formatDateTimeFr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export const MyPortfolioView: React.FC<MyPortfolioViewProps> = ({
  onNavigate,
  embedded = false
}) => {
  const { isAuthenticated } = useAuth();
  const [account, setAccount] = useState<GameAccountDto | null>(null);
  const [portfolio, setPortfolio] = useState<UserPortfolioDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ageBlockCode, setAgeBlockCode] = useState<'BIRTH_DATE_REQUIRED' | 'MINOR_RESTRICTED' | null>(
    null
  );

  const loadPortfolio = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      setAccount(null);
      setPortfolio(null);
      return;
    }

    setLoading(true);
    setError(null);
    setAgeBlockCode(null);

    try {
      const me = await fetchGameMe();
      setAccount(me.account);

      if (!me.account.hasBirthDate) {
        setAgeBlockCode('BIRTH_DATE_REQUIRED');
        setPortfolio(null);
        return;
      }
      if (!me.account.isAdult) {
        setAgeBlockCode('MINOR_RESTRICTED');
        setPortfolio(null);
        return;
      }

      const data = await fetchUserPortfolio();
      setPortfolio(data);
    } catch (err) {
      if (err instanceof GameApiError) {
        if (err.code === 'BIRTH_DATE_REQUIRED' || err.code === 'MINOR_RESTRICTED') {
          setAgeBlockCode(err.code);
          return;
        }
        setError(err.message);
      } else {
        setError('Impossible de charger votre portefeuille.');
      }
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void loadPortfolio();
  }, [loadPortfolio]);

  if (!isAuthenticated || ageBlockCode) {
    return (
      <div className="flex-1 min-h-0 flex flex-col justify-between overflow-y-auto pb-20">
        <AgeGatePrompt
          isAuthenticated={isAuthenticated}
          hasBirthDate={Boolean(account?.hasBirthDate)}
          isAdult={Boolean(account?.isAdult)}
          onBackToStories={() => onNavigate({ type: 'duo_feed' })}
          onOpenAuth={() => onNavigate({ type: 'onboarding' })}
          onUnlocked={() => {
            void loadPortfolio();
          }}
        />
        <div className="pb-4 text-center">
          <p className="text-[11px] font-medium text-[#7A6A63]">{GAME_DISCLAIMER}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex-1 min-h-0 overflow-y-auto ${
        embedded ? 'pb-4' : 'pb-24'
      } px-3 sm:px-5 pt-2 sm:pt-4`}
    >
      <div className="max-w-2xl mx-auto space-y-4">
        {/* En-tête allégé */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-serif text-lg sm:text-xl font-bold text-[#2A1A14]">
              Mon portefeuille
            </h1>
            <p className="text-[11px] font-medium text-[#7A6A63]">{GAME_DISCLAIMER}</p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate({ type: 'leaderboards' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-[#2A1A14] hover:border-[#9C432A]/40 text-xs font-semibold shadow-xs transition cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5 text-[#9C432A]" />
              <span>Classement</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ type: 'market' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#9C432A] hover:bg-[#2A1A14] text-white text-xs font-semibold shadow-xs transition cursor-pointer"
            >
              <span>{MARKET_NAME}</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2">
            <div className="w-8 h-8 rounded-full border-2 border-[#9C432A]/25 border-t-[#9C432A] animate-spin" />
            <p className="text-xs text-[#7A6A63]">Chargement du portefeuille...</p>
          </div>
        ) : error ? (
          <div className="rounded-2xl bg-white border border-stone-200 p-5 text-center space-y-3">
            <p className="text-sm text-[#2A1A14] font-medium">{error}</p>
            <button
              type="button"
              onClick={() => void loadPortfolio()}
              className="px-4 py-2 rounded-xl bg-[#9C432A] text-white text-xs font-semibold cursor-pointer"
            >
              Réessayer
            </button>
          </div>
        ) : portfolio ? (
          <>
            {(portfolio.isTeam || portfolio.excludedSeriesIds.length > 0) && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
                <ShieldAlert className="w-4 h-4 text-[#9C432A] shrink-0 mt-0.5" />
                <div>
                  {portfolio.isTeam ? (
                    <p>
                      Compte membre de l’équipe Yonywood : vos ordres sur {MARKET_NAME} sont
                      désactivés par règle d’équité.
                    </p>
                  ) : (
                    <p>
                      Rôle égérie ou équipe actif sur {portfolio.excludedSeriesIds.length} série
                      {portfolio.excludedSeriesIds.length > 1 ? 's' : ''} : les ordres sur ces
                      séries sont désactivés.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Solde disponible uniquement */}
            <div className="rounded-2xl bg-white border border-stone-200 px-4 py-3 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#2A1A14] text-[#E8C97A] flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#7A6A63]">Cauris disponibles</div>
                  <div className="text-base sm:text-lg font-bold text-[#2A1A14] tabular-nums">
                    {formatCauris(portfolio.balanceCauris)}
                  </div>
                </div>
              </div>

              <div className="text-right text-[11px] text-[#7A6A63] shrink-0 tabular-nums">
                +{portfolio.monthlyRefillCauris} le {formatShortDateFr(portfolio.nextRefillDate)}
              </div>
            </div>

            {/* Uniquement les séries dans lesquelles l'utilisateur a misé */}
            {portfolio.positions.length === 0 ? (
              <div className="rounded-2xl bg-white border border-stone-200 p-6 text-center space-y-3 shadow-xs">
                <p className="text-xs sm:text-sm text-[#6E6254]">
                  Vous n’avez encore acquis aucune part de série.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate({ type: 'market' })}
                  className="px-4 py-2 rounded-xl bg-[#9C432A] hover:bg-[#2A1A14] text-white text-xs font-semibold transition cursor-pointer"
                >
                  Découvrir {MARKET_NAME}
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-white border border-stone-200 divide-y divide-stone-100 shadow-xs overflow-hidden">
                {portfolio.positions.map((pos) => {
                  const isPositive = pos.unrealizedDiffCauris > 0;
                  const isNegative = pos.unrealizedDiffCauris < 0;
                  return (
                    <div
                      key={pos.seriesId}
                      onClick={() =>
                        onNavigate({ type: 'market', initialSeriesId: pos.seriesId })
                      }
                      className="p-3.5 flex items-center justify-between gap-3 hover:bg-[#FAF7F2]/80 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={pos.posterUrl}
                          alt={pos.seriesTitle}
                          className="w-11 h-14 rounded-lg object-cover shrink-0 border border-stone-200"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <h2 className="font-serif text-sm font-bold text-[#2A1A14] truncate">
                            {pos.seriesTitle}
                          </h2>
                          <div className="text-[11px] text-[#6E6254] tabular-nums">
                            {pos.sharesTotal} part{pos.sharesTotal > 1 ? 's' : ''}
                          </div>
                          {pos.sharesLocked > 0 && pos.nextUnlockAt && (
                            <div className="inline-flex items-center gap-1 text-[10.5px] text-[#9C432A] font-medium">
                              <Lock className="w-3 h-3" />
                              <span>
                                {pos.sharesLocked} bloquée{pos.sharesLocked > 1 ? 's' : ''} jusqu’au{' '}
                                {formatDateTimeFr(pos.nextUnlockAt)}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right tabular-nums">
                          <div className="text-sm font-bold text-[#2A1A14]">
                            {formatCauris(pos.currentValueCauris)}
                          </div>
                          <div
                            className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${
                              isPositive
                                ? 'text-emerald-700'
                                : isNegative
                                  ? 'text-rose-700'
                                  : 'text-[#7A6A63]'
                            }`}
                          >
                            {isPositive && <ArrowUpRight className="w-3.5 h-3.5" />}
                            {isNegative && <ArrowDownRight className="w-3.5 h-3.5" />}
                            <span>
                              {pos.unrealizedDiffPct > 0 ? '+' : ''}
                              {pos.unrealizedDiffPct.toFixed(1).replace('.', ',')} %
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigate({ type: 'market', initialSeriesId: pos.seriesId });
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#9C432A] hover:bg-[#2A1A14] text-white text-[11px] font-semibold transition cursor-pointer"
                        >
                          Acquérir
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
};
