import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  fetchWatchProgressBatch,
  pingVideoWatchProgress,
  StoryFamily,
  WatchProgressDto
} from '../services/gameApi';
import { GAME_CONFIG } from '../config/gameConfig';
import { useAuth } from '../services/authContext';

interface UseActiveVideoWatchParams {
  videoId: string | undefined;
  seriesId: string | undefined;
  family: StoryFamily;
  videoRef: RefObject<HTMLVideoElement | null>;
  isPlaying: boolean;
}

export function useActiveVideoWatch({
  videoId,
  seriesId,
  family,
  videoRef,
  isPlaying
}: UseActiveVideoWatchParams) {
  const { isAuthenticated } = useAuth();
  const [progressByVideo, setProgressByVideo] = useState<Record<string, WatchProgressDto>>({});
  const pendingDeltaRef = useRef<number>(0);
  const lastDurationRef = useRef<number>(10);
  const activeVideoRef = useRef<string | undefined>(videoId);
  activeVideoRef.current = videoId;

  const flushWatchPing = useCallback(
    async (targetVideoId?: string) => {
      const vid = targetVideoId || activeVideoRef.current;
      const delta = pendingDeltaRef.current;
      if (!isAuthenticated || !vid || delta < 0.15) return;
      pendingDeltaRef.current = 0;

      try {
        const res = await pingVideoWatchProgress({
          videoId: vid,
          seriesId,
          family,
          deltaSeconds: delta,
          durationSeconds: lastDurationRef.current
        });
        setProgressByVideo((prev) => ({ ...prev, [vid]: res }));
      } catch {
        // ignore network hiccup
      }
    },
    [isAuthenticated, seriesId, family]
  );

  // Charger l'état initial depuis le serveur
  useEffect(() => {
    if (!isAuthenticated || !videoId) return;
    let cancelled = false;
    void fetchWatchProgressBatch([videoId])
      .then((map) => {
        if (!cancelled && map[videoId]) {
          setProgressByVideo((prev) => ({ ...prev, [videoId]: map[videoId] }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, videoId]);

  // Suivi du visionnage actif (!paused && !ended && document.visibilityState === 'visible')
  useEffect(() => {
    if (!isAuthenticated || !videoId || !isPlaying) {
      void flushWatchPing(videoId);
      return;
    }

    let lastTickMs = Date.now();
    let lastServerSyncMs = Date.now();

    const timer = window.setInterval(() => {
      const now = Date.now();
      const vidEl = videoRef.current;
      const isVisible =
        typeof document === 'undefined' || document.visibilityState === 'visible';
      const isActivelyPlaying =
        Boolean(vidEl) &&
        !vidEl!.paused &&
        !vidEl!.ended &&
        vidEl!.readyState >= 2 &&
        isVisible;

      if (vidEl && Number.isFinite(vidEl.duration) && vidEl.duration >= 1) {
        lastDurationRef.current = vidEl.duration;
      }

      if (isActivelyPlaying) {
        const dt = Math.min(0.6, Math.max(0, (now - lastTickMs) / 1000));
        if (dt > 0) {
          pendingDeltaRef.current += dt;
          const dur = lastDurationRef.current;
          setProgressByVideo((prev) => {
            const cur = prev[videoId] || {
              videoId,
              watchedSeconds: 0,
              durationSeconds: dur,
              ratio: 0,
              canEvaluate: false
            };
            const nextWatched = Math.min(dur, cur.watchedSeconds + dt);
            const nextRatio = Math.min(1, Math.max(cur.ratio, nextWatched / Math.max(1, dur)));
            const crossed80 = !cur.canEvaluate && nextRatio >= GAME_CONFIG.MIN_WATCH_RATIO;
            if (crossed80) {
              void flushWatchPing(videoId);
            }
            return {
              ...prev,
              [videoId]: {
                videoId,
                watchedSeconds: nextWatched,
                durationSeconds: dur,
                ratio: nextRatio,
                canEvaluate: cur.canEvaluate || nextRatio >= GAME_CONFIG.MIN_WATCH_RATIO
              }
            };
          });

          if (now - lastServerSyncMs >= 3000) {
            lastServerSyncMs = now;
            void flushWatchPing(videoId);
          }
        }
      }

      lastTickMs = now;
    }, 250);

    return () => {
      window.clearInterval(timer);
      void flushWatchPing(videoId);
    };
  }, [isAuthenticated, videoId, isPlaying, videoRef, flushWatchPing]);

  const current = videoId ? progressByVideo[videoId] : undefined;
  return {
    ratio: current?.ratio ?? 0,
    canEvaluate: Boolean(current?.canEvaluate),
    watchedSeconds: current?.watchedSeconds ?? 0,
    progressByVideo
  };
}
