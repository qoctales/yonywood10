import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Wallet } from 'lucide-react';
import {
  formatCauris,
  GAME_DISCLAIMER,
  MARKET_NAME
} from '../config/gameConfig';
import {
  fetchGameLeaderboards,
  fetchGameMe,
  GameAccountDto,
  GameApiError,
  LeaderboardsDto
} from '../services/gameApi';
import { useAuth } from '../services/authContext';
import { ViewScreen } from '../types';
import { AgeGatePrompt } from './game/AgeGatePrompt';

interface LeaderboardsScreenProps {
  onNavigate: (screen: ViewScreen) => void;
}

function formatPriceLabel(price: number): string {
  const isWhole = Math.abs(price - Math.round(price)) < 0.005;
  return formatCauris(price, isWhole ? 0 : 2);
}

function formatSignedPct(pct: number): string {
  const abs = Math.abs(pct).toFixed(1).replace('.', ',');
  if (pct > 0.05) return `+${abs} %`;
  if (pct < -0.05) return `-${abs} %`;
  return '0,0 %';
}

export const LeaderboardsScreen: React.FC<LeaderboardsScreenProps> = ({ onNavigate }) => {
  const { isAuthenticated } = useAuth();
  const [account, setAccount] = useState<GameAccountDto | null>(null);
  const [data, setData] = useState<LeaderboardsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ageBlockCode, setAgeBlockCode] = useState<'BIRTH_DATE_REQUIRED' | 'MINOR_RESTRICTED' | null>(
    null
  );

  const [seriesMode, setSeriesMode] = useState<'price' | 'gainers'>('price');

  const loadData = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      setAccount(null);
      setData(null);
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
        setData(null);
        return;
      }
      if (!me.account.isAdult) {
        setAgeBlockCode('MINOR_RESTRICTED');
        setData(null);
        return;
      }

      const res = await fetchGameLeaderboards('all');
      setData(res);
    } catch (err) {
      if (err instanceof GameApiError) {
        if (err.code === 'BIRTH_DATE_REQUIRED' || err.code === 'MINOR_RESTRICTED') {
          setAgeBlockCode(err.code);
          return;
        }
        setError(err.message);
      } else {
        setError('Impossible de charger le classement.');
      }
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (!isAuthenticated || ageBlockCode) {
    return (
      <div className="flex-1 min-h-0 flex flex-col justify-between overflow-y-auto pb-24">
        <AgeGatePrompt
          isAuthenticated={isAuthenticated}
          hasBirthDate={Boolean(account?.hasBirthDate)}
          isAdult={Boolean(account?.isAdult)}
          onBackToStories={() => onNavigate({ type: 'duo_feed' })}
          onOpenAuth={() => onNavigate({ type: 'onboarding' })}
          onUnlocked={() => {
            void loadData();
          }}
        />
        <div className="pb-4 text-center">
          <p className="text-[11px] font-medium text-[#7A6A63]">{GAME_DISCLAIMER}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto pb-24 px-3 sm:px-5 pt-2 sm:pt-4">
      <div className="max-w-2xl mx-auto space-y-4">
        {/* En-tête épuré */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate({ type: 'market' })}
              className="w-8 h-8 rounded-xl bg-white border border-stone-200 hover:border-[#9C432A]/40 text-[#2A1A14] flex items-center justify-center shrink-0 cursor-pointer transition"
              aria-label={`Retour à ${MARKET_NAME}`}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-serif text-lg sm:text-xl font-bold text-[#2A1A14] truncate">
                Classement des séries
              </h1>
              <p className="text-[11px] font-medium text-[#7A6A63] truncate">{GAME_DISCLAIMER}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate({ type: 'portfolio' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2A1A14] hover:bg-[#9C432A] text-[#FBF8F4] text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <Wallet className="w-3.5 h-3.5 text-[#E8C97A]" />
            <span>{account ? formatCauris(account.balanceCauris) : 'Mon portefeuille'}</span>
          </button>
        </div>

        {loading ? (
          <div className="py-14 flex flex-col items-center justify-center gap-2">
            <div className="w-8 h-8 rounded-full border-2 border-[#9C432A]/25 border-t-[#9C432A] animate-spin" />
            <p className="text-xs text-[#7A6A63]">Chargement du classement...</p>
          </div>
        ) : error ? (
          <div className="rounded-2xl bg-white border border-stone-200 p-5 text-center space-y-3">
            <p className="text-sm text-[#2A1A14] font-medium">{error}</p>
            <button
              type="button"
              onClick={() => void loadData()}
              className="px-4 py-2 rounded-xl bg-[#9C432A] text-white text-xs font-semibold cursor-pointer"
            >
              Réessayer
            </button>
          </div>
        ) : data ? (
          <div className="rounded-2xl bg-white border border-stone-200 p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#6E6254]">16 séries</span>

              <div className="inline-flex items-center p-0.5 rounded-xl bg-stone-100 border border-stone-200">
                <button
                  type="button"
                  onClick={() => setSeriesMode('price')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
                    seriesMode === 'price'
                      ? 'bg-[#2A1A14] text-white'
                      : 'text-[#6E6254] hover:text-[#2A1A14]'
                  }`}
                >
                  Par cours
                </button>
                <button
                  type="button"
                  onClick={() => setSeriesMode('gainers')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
                    seriesMode === 'gainers'
                      ? 'bg-[#9C432A] text-white'
                      : 'text-[#6E6254] hover:text-[#2A1A14]'
                  }`}
                >
                  Hausses 24 h
                </button>
              </div>
            </div>

            <div className="divide-y divide-stone-100">
              {(seriesMode === 'price' ? data.series.byPrice : data.series.topGainers24h).map(
                (item) => {
                  const pos24 = item.change24hPct > 0.05;
                  const neg24 = item.change24hPct < -0.05;
                  return (
                    <button
                      key={item.seriesId}
                      type="button"
                      onClick={() =>
                        onNavigate({ type: 'market', initialSeriesId: item.seriesId })
                      }
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF7F2]/80 rounded-xl px-1.5 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-lg text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                            item.rank <= 3
                              ? 'bg-[#2A1A14] text-[#E8C97A]'
                              : 'bg-stone-100 text-[#6E6254]'
                          }`}
                        >
                          {item.rank}
                        </span>
                        <img
                          src={item.posterUrl}
                          alt={item.title}
                          className="w-9 h-12 rounded-md object-cover border border-stone-200 shrink-0"
                        />
                        <div className="font-serif text-sm font-bold text-[#2A1A14] truncate">
                          {item.title}
                        </div>
                      </div>

                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-xs sm:text-sm font-bold text-[#2A1A14]">
                          {formatPriceLabel(item.currentPrice)}
                        </div>
                        <div
                          className={`text-[10.5px] font-semibold inline-flex items-center gap-0.5 ${
                            pos24
                              ? 'text-emerald-700'
                              : neg24
                                ? 'text-rose-700'
                                : 'text-[#7A6A63]'
                          }`}
                        >
                          {pos24 && <ArrowUpRight className="w-3 h-3" />}
                          <span>{formatSignedPct(item.change24hPct)}</span>
                        </div>
                      </div>
                    </button>
                  );
                }
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
