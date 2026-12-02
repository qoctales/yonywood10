import React, { useState, useRef, useEffect } from 'react';
import { AnimatedClapperValidateIcon } from '../YonywoodBrandIcons';

export function playLegbaKnock(): void {
  // Son désactivé
}

export interface LegbaArchButtonProps {
  /** Déclenché juste après le claquement du clap (400 ms). */
  onActivate: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** Si la carte n'est pas centrée, exécute l'action immédiatement sans passer par l'état actif. */
  onCenterCard?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  isCenterAction?: boolean;
  /** État contrôlé optionnel : si false après avoir été true, réinitialise. */
  active?: boolean;
  /** Clé de réinitialisation lors d'un changement d'étape. */
  resetKey?: string;
  className?: string;
}

export const LegbaArchButton: React.FC<LegbaArchButtonProps> = ({
  onActivate,
  onCenterCard,
  isCenterAction = true,
  active,
  resetKey,
  className = ''
}) => {
  const [internalOn, setInternalOn] = useState(false);
  const actionTimerRef = useRef<number | null>(null);
  const hapticTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (actionTimerRef.current !== null) {
      window.clearTimeout(actionTimerRef.current);
      actionTimerRef.current = null;
    }
    if (hapticTimerRef.current !== null) {
      window.clearTimeout(hapticTimerRef.current);
      hapticTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (active === false) {
      clearTimers();
      setInternalOn(false);
    }
  }, [active]);

  useEffect(() => {
    clearTimers();
    setInternalOn(false);
  }, [resetKey]);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, []);

  const isOn = active !== undefined ? active || internalOn : internalOn;

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    if (!isCenterAction && onCenterCard) {
      onCenterCard(e);
      return;
    }

    if (active === true) {
      clearTimers();
      setInternalOn(false);
      onActivate(e);
      return;
    }

    if (internalOn) return;

    clearTimers();
    setInternalOn(true);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!prefersReducedMotion && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      hapticTimerRef.current = window.setTimeout(() => {
        hapticTimerRef.current = null;
        try {
          navigator.vibrate(12);
        } catch {
          // ignore unsupported vibration errors
        }
      }, 205);
    }

    actionTimerRef.current = window.setTimeout(
      () => {
        actionTimerRef.current = null;
        onActivate(e);
      },
      prefersReducedMotion ? 70 : 400
    );
  };

  return (
    <button
      type="button"
      aria-label="Valider"
      title="Valider"
      aria-pressed={isOn}
      onClick={handleClick}
      className={`legba-arch-btn ${isOn ? 'on' : ''} relative w-8.5 h-8.5 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer shadow-md hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FBF8F4]/75 before:content-[''] before:absolute before:-inset-1.5 ${className}`}
    >
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {isOn ? 'Choix validé' : ''}
      </span>
      <AnimatedClapperValidateIcon
        className="w-5 h-5 text-[#FBF8F4]"
        strokeWidth={1.85}
        isClapping={isOn}
        title="Valider"
      />
    </button>
  );
};



