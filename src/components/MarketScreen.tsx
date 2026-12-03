import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Minus, Plus, ShieldAlert, Wallet, X } from 'lucide-react';
import { GAME_CONFIG, MARKET_NAME, formatCauris } from '../config/gameConfig';
import {
  fetchGameMe,
  fetchQuotedSeries,
  fetchUserPortfolio,
  GameAccountDto,
  GameApiError,
  placeMarketOrder,
  PortfolioPositionDto,
  QuotedSeriesStatsDto,
  UserPortfolioDto
} from '../services/gameApi';
import { useAuth } from '../services/authContext';
import { ViewScreen } from '../types';
import { AgeGatePrompt } from './game/AgeGatePrompt';
import { StageCarousel3D } from './shared/StageCarousel3D';
import { CardWidthModal } from './shared/CardWidthModal';

interface MarketScreenProps {
  onNavigate: (screen: ViewScreen) => void;
  initialSeriesId?: string;
}

function formatPriceLabel(price: number): string {
  const isWhole = Math.abs(price - Math.round(price)) < 0.005;
  return formatCauris(price, isWhole ? 0 : 2);
}

export const MarketScreen: React.FC<MarketScreenProps> = ({ onNavigate, initialSeriesId }) => {
  const { isAuthenticated } = useAuth();
  const [account, setAccount] = useState<GameAccountDto | null>(null);
  const [portfolio, setPortfolio] = useState<UserPortfolioDto | null>(null);
  const [seriesList, setSeriesList] = useState<QuotedSeriesStatsDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [ageBlockCode, setAgeBlockCode] = useState<'BIRTH_DATE_REQUIRED' | 'MINOR_RESTRICTED' | null>(null);

  const [currentIndex, setCurrentIndex] = useState<number>(0);

  // Modale simplifiée d'acquisition pour la série sélectionnée
  const [activeOrderSeriesId, setActiveOrderSeriesId] = useState<string | null>(null);
  const [orderShares, setOrderShares] = useState<number>(1);
  const [orderSubmitting, setOrderSubmitting] = useState<boolean>(false);
  const [orderFeedback, setOrderFeedback] = useState<{ type: 'ok' | 'err'; message: string } | null>(
    null
  );

  const loadMarketData = useCallback(async () => {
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

      if (me.account.hasBirthDate && !me.account.isAdult) {
        setAgeBlockCode('MINOR_RESTRICTED');
        setSeriesList([]);
        setPortfolio(null);
        return;
      }

      const [marketRes, portfolioRes] = await Promise.all([
        fetchQuotedSeries(),
        fetchUserPortfolio()
      ]);
      setSeriesList(marketRes.series || []);
      setPortfolio(portfolioRes);
    } catch (err) {
      if (err instanceof GameApiError) {
        if (err.code === 'MINOR_RESTRICTED') {
          setAgeBlockCode(err.code);
          return;
        }
        setError(err.message);
      } else {
        setError(`Impossible de charger ${MARKET_NAME}.`);
      }
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void loadMarketData();
  }, [loadMarketData]);

  const positionsBySeries = useMemo(() => {
    const map = new Map<string, PortfolioPositionDto>();
    if (portfolio) {
      for (const pos of portfolio.positions) {
        map.set(pos.seriesId, pos);
      }
    }
    return map;
  }, [portfolio]);

  useEffect(() => {
    if (!initialSeriesId || seriesList.length === 0) return;
    const idx = seriesList.findIndex((s) => s.seriesId === initialSeriesId);
    if (idx >= 0) {
      setCurrentIndex(idx);
    }
  }, [initialSeriesId, seriesList]);

  useEffect(() => {
    if (currentIndex >= seriesList.length && seriesList.length > 0) {
      setCurrentIndex(0);
    }
  }, [seriesList.length, currentIndex]);

  const activeOrderSeries = useMemo(() => {
    if (!activeOrderSeriesId) return null;
    return seriesList.find((s) => s.seriesId === activeOrderSeriesId) ?? null;
  }, [activeOrderSeriesId, seriesList]);

  const openOrderModal = useCallback((seriesId: string) => {
    setActiveOrderSeriesId(seriesId);
    setOrderShares(1);
    setOrderFeedback(null);
  }, []);

  const closeOrderModal = useCallback(() => {
    if (orderSubmitting) return;
    setActiveOrderSeriesId(null);
    setOrderFeedback(null);
  }, [orderSubmitting]);

  const handleAcquireOrder = useCallback(
    async (seriesId: string, shares: number) => {
      if (orderSubmitting) return;
      setOrderSubmitting(true);
      setOrderFeedback(null);
      try {
        const placed = await placeMarketOrder({ seriesId, side: 'BUY', shares });
        const [me, marketRes, portfolioRes] = await Promise.all([
          fetchGameMe(),
          fetchQuotedSeries(),
          fetchUserPortfolio()
        ]);
        setAccount(me.account);
        setSeriesList(marketRes.series || []);
        setPortfolio(portfolioRes);
        setOrderShares(1);
        setOrderFeedback({
          type: 'ok',
          message: `Acquisition confirmée : ${placed.shares} part${placed.shares > 1 ? 's' : ''}.`
        });
      } catch (err) {
        const message =
          err instanceof GameApiError ? err.message : 'Impossible d’enregistrer cette acquisition.';
        setOrderFeedback({ type: 'err', message });
      } finally {
        setOrderSubmitting(false);
      }
    },
    [orderSubmitting]
  );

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
            void loadMarketData();
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-20 sm:pb-24">
      {/* Barre supérieure épurée : uniquement le solde / portefeuille à droite */}
      <div className="shrink-0 max-w-4xl w-full mx-auto px-3 sm:px-5 pt-2 sm:pt-3 pb-1 flex items-center justify-end">
        <button
          type="button"
          onClick={() => onNavigate({ type: 'portfolio' })}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#2A1A14] text-[#FBF8F4] hover:bg-[#9C432A] text-xs font-semibold shadow-xs transition cursor-pointer"
          title="Mon portefeuille"
        >
          <Wallet className="w-3.5 h-3.5 text-[#E8C97A]" />
          <span>{account ? formatCauris(account.balanceCauris) : 'Portefeuille'}</span>
        </button>
      </div>

      {/* Carrousel 3D aligné sur les codes visuels des autres pages */}
      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center space-y-2">
            <div className="w-9 h-9 mx-auto rounded-full border-2 border-[#9C432A]/25 border-t-[#9C432A] animate-spin" />
            <p className="text-xs font-medium text-[#7A6A63]">Chargement des séries...</p>
          </div>
        </div>
      ) : error ? (
        <div className="flex-1 flex items-center justify-center px-4">
          <div className="max-w-sm w-full bg-white border border-stone-200 rounded-2xl p-5 text-center space-y-3 shadow-sm">
            <p className="text-sm text-[#2A1A14] font-medium">{error}</p>
            <button
              type="button"
              onClick={() => void loadMarketData()}
              className="px-4 py-2 rounded-xl bg-[#9C432A] text-white text-xs font-semibold cursor-pointer"
            >
              Réessayer
            </button>
          </div>
        </div>
      ) : (
        <StageCarousel3D<QuotedSeriesStatsDto>
          items={seriesList}
          currentIndex={currentIndex}
          onIndexChange={setCurrentIndex}
          getKey={(item: QuotedSeriesStatsDto) => item.seriesId}
          dragDisabled={Boolean(activeOrderSeries)}
          showDesktopArrows={false}
          showMobileArrows={false}
          prevAriaLabel="Série précédente"
          nextAriaLabel="Série suivante"
          renderCard={(serie: QuotedSeriesStatsDto, _idx, state) => (
            <div className="relative w-full h-full flex flex-col justify-between p-2.5 sm:p-4 text-white bg-[#0C0A09] overflow-hidden">
              <img
                src={serie.posterUrl}
                alt={serie.title}
                className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                loading={state.isCenter ? 'eager' : 'lazy'}
                decoding="async"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#0C0A09]/26 via-transparent to-[#0C0A09]/80 pointer-events-none" />

              {/* HAUT GAUCHE : Badge titre série identique aux autres pages */}
              <div className="relative z-10 flex items-center justify-between gap-1.5 w-full min-w-0">
                <div
                  className="inline-flex w-fit max-w-full min-w-0 items-center rounded-full px-2.5 sm:px-3 py-1 bg-[#0C0A09]/70 backdrop-blur-sm border border-white/20 shadow-md"
                  title={serie.title}
                >
                  <span className="font-editorial text-[8.5px] sm:text-[11px] font-semibold text-white whitespace-nowrap leading-tight tracking-wide select-none truncate">
                    {serie.title}
                  </span>
                </div>
              </div>

              {/* BAS : Nombre de cauris discret à gauche + bouton Acquérir affiné à droite */}
              <div
                className="relative z-10 w-full flex items-center justify-between gap-2 pt-2 pointer-events-auto"
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
              >
                <span className="text-xs sm:text-[13px] font-semibold text-[#FFE7A3] tabular-nums drop-shadow-sm">
                  {formatPriceLabel(serie.currentPrice)}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (state.isCenter && !state.wasDragged()) {
                      openOrderModal(serie.seriesId);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-[#9C432A] hover:bg-[#B25034] border border-[#FBF8F4]/20 text-white text-xs font-semibold tracking-wide shadow-md transition cursor-pointer active:scale-95"
                >
                  Acquérir
                </button>
              </div>
            </div>
          )}
        />
      )}

      {/* Modale Acquérir alignée sur la largeur de la carte vidéo */}
      <CardWidthModal
        isOpen={Boolean(activeOrderSeries)}
        onClose={closeOrderModal}
        ariaLabel={activeOrderSeries ? `Acquérir ${activeOrderSeries.title}` : 'Acquérir'}
        backdropClassName="bg-[#0C0A09]/65 backdrop-blur-[2px]"
        className="bg-white p-3.5 sm:p-4 space-y-3"
      >
        {activeOrderSeries &&
          (() => {
            const position = positionsBySeries.get(activeOrderSeries.seriesId);
            const isTeam = Boolean(account?.isTeam);
            const isStaffOnSeries = Boolean(
              account?.seriesRoles?.some((r) => r.seriesId === activeOrderSeries.seriesId)
            );
            const isRoleBlocked = isTeam || isStaffOnSeries;

            const unitPrice = activeOrderSeries.currentPrice;
            const grossCauris = Math.max(1, Math.round(orderShares * unitPrice));
            const feeCauris = Math.max(
              GAME_CONFIG.MIN_ORDER_FEE_CAURIS,
              Math.round(grossCauris * GAME_CONFIG.ORDER_FEE_RATE)
            );
            const netCauris = grossCauris + feeCauris;

            const totalPreOrderPortfolio =
              portfolio?.totalPortfolioValueCauris ?? account?.balanceCauris ?? 0;
            const maxSeriesValue =
              totalPreOrderPortfolio * GAME_CONFIG.MAX_PORTFOLIO_SERIES_SHARE;
            const currentSeriesValue = position?.currentValueCauris ?? 0;
            const capReached = currentSeriesValue >= maxSeriesValue - 0.5;
            const exceedsCap = currentSeriesValue + grossCauris > maxSeriesValue + 1e-6;
            const insufficientBalance = (account?.balanceCauris ?? 0) < netCauris;

            return (
              <>
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-200/80">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={activeOrderSeries.posterUrl}
                      alt={activeOrderSeries.title}
                      className="w-8 h-11 sm:w-9 sm:h-12 rounded-lg object-cover shrink-0 border border-stone-200"
                    />
                    <div className="min-w-0">
                      <h3 className="font-serif text-[13px] sm:text-sm font-bold text-[#2A1A14] leading-tight truncate">
                        {activeOrderSeries.title}
                      </h3>
                      <div className="text-[11px] font-semibold text-[#9C432A] tabular-nums mt-0.5">
                        {formatPriceLabel(activeOrderSeries.currentPrice)} / part
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={closeOrderModal}
                    aria-label="Fermer"
                    className="w-7 h-7 rounded-lg bg-stone-100 hover:bg-[#9C432A]/10 text-[#9C432A] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {isRoleBlocked ? (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 flex items-start gap-2 text-xs text-amber-950">
                    <ShieldAlert className="w-4 h-4 text-[#9C432A] shrink-0 mt-0.5" />
                    <span>
                      {isTeam
                        ? 'Compte équipe Yonywood : acquisitions désactivées.'
                        : 'Rôle actif sur cette série : acquisitions désactivées.'}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#6E6254]">Parts</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={orderShares <= 1 || orderSubmitting}
                          onClick={() => setOrderShares((prev) => Math.max(1, prev - 1))}
                          aria-label="Diminuer les parts"
                          className="w-7 h-7 rounded-lg bg-[#FBF8F4] border border-stone-200 hover:bg-stone-100 disabled:opacity-40 text-[#2A1A14] flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          step={1}
                          value={orderShares}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            setOrderShares(Number.isFinite(v) && v >= 1 ? Math.min(999, v) : 1);
                          }}
                          aria-label="Nombre de parts"
                          className="w-12 h-7 text-center rounded-lg bg-[#FBF8F4] border border-stone-200 text-xs font-bold text-[#2A1A14] tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={orderSubmitting}
                          onClick={() => setOrderShares((prev) => Math.min(999, prev + 1))}
                          aria-label="Augmenter les parts"
                          className="w-7 h-7 rounded-lg bg-[#FBF8F4] border border-stone-200 hover:bg-stone-100 disabled:opacity-40 text-[#2A1A14] flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1 pt-0.5 text-xs tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="text-[#6E6254]">Disponible</span>
                        <span className="font-semibold text-[#6E6254]">
                          {formatCauris(account?.balanceCauris ?? 0)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#6E6254]">Total</span>
                        <span className="font-bold text-[#2A1A14]">{formatCauris(netCauris)}</span>
                      </div>
                    </div>

                    {(exceedsCap || capReached) && (
                      <p className="text-[11px] text-[#9C432A]">
                        Plafond de 40 % atteint sur cette série.
                      </p>
                    )}

                    <div className="flex justify-center pt-0.5">
                      <button
                        type="button"
                        disabled={orderSubmitting || exceedsCap || insufficientBalance}
                        onClick={() =>
                          void handleAcquireOrder(activeOrderSeries.seriesId, orderShares)
                        }
                        className="w-full py-2 px-4 rounded-xl bg-[#9C432A] hover:bg-[#2A1A14] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold transition cursor-pointer shadow-xs"
                      >
                        {orderSubmitting
                          ? 'Validation...'
                          : insufficientBalance
                            ? 'Solde insuffisant'
                            : exceedsCap
                              ? 'Plafond atteint'
                              : `Acquérir ${orderShares} part${orderShares > 1 ? 's' : ''}`}
                      </button>
                    </div>

                    {orderFeedback && (
                      <p
                        className={`text-[11px] leading-snug rounded-xl px-2.5 py-1.5 ${
                          orderFeedback.type === 'ok'
                            ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                            : 'bg-rose-50 border border-rose-200 text-rose-900'
                        }`}
                      >
                        {orderFeedback.message}
                      </p>
                    )}
                  </>
                )}
              </>
            );
          })()}
      </CardWidthModal>
    </div>
  );
};
