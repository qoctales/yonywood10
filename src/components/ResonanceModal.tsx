import React, { useEffect, useState } from 'react';
import { FourCriteriaEvalPanel } from './game/FourCriteriaEvalPanel';
import { fetchWatchProgressBatch, StoryFamily } from '../services/gameApi';
import { getStoryEvaluation, refreshEvaluationsCache } from '../utils/evaluationService';
import { useAuth } from '../services/authContext';
import { QUOTED_SERIES_BY_ID } from '../config/gameConfig';
import { resolveSeriesById } from '../data/seriesRegistry';
import { getDimension, getSubcategory } from '../data/dimensionsData';

interface ResonanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  storyId: string;
  topicId?: string;
  seriesId?: string;
  seriesTitle?: string;
  family?: StoryFamily;
  authorUserId?: string;
  personName?: string;
  posterUrl?: string;
  initialPercentage?: number | null;
  canEvaluate?: boolean;
  watchRatio?: number;
  onRatingSubmitted?: (percentage: number) => void;
}

export const ResonanceModal: React.FC<ResonanceModalProps> = ({
  isOpen,
  onClose,
  storyId,
  topicId = 'portrait',
  seriesId,
  seriesTitle,
  family = 'PORTRAIT',
  authorUserId,
  posterUrl,
  canEvaluate,
  watchRatio,
  onRatingSubmitted
}) => {
  const { isAuthenticated } = useAuth();
  const [serverCanEval, setServerCanEval] = useState<boolean>(Boolean(canEvaluate));
  const [serverRatio, setServerRatio] = useState<number>(watchRatio ?? 0);

  useEffect(() => {
    if (typeof canEvaluate === 'boolean') {
      setServerCanEval(canEvaluate);
    }
    if (typeof watchRatio === 'number') {
      setServerRatio(watchRatio);
    }
  }, [canEvaluate, watchRatio]);

  useEffect(() => {
    if (!isOpen || !isAuthenticated || !storyId) return;
    if (typeof canEvaluate === 'boolean') return;

    let cancelled = false;
    void Promise.all([fetchWatchProgressBatch([storyId]), refreshEvaluationsCache([storyId])])
      .then(([progressMap]) => {
        if (cancelled) return;
        const entry = progressMap[storyId];
        setServerCanEval(Boolean(entry?.canEvaluate));
        setServerRatio(entry?.ratio ?? 0);
      })
      .catch(() => {
        if (!cancelled) {
          setServerCanEval(false);
          setServerRatio(0);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, isAuthenticated, storyId, canEvaluate]);

  const resolvedCanEval = typeof canEvaluate === 'boolean' ? canEvaluate : serverCanEval;
  const resolvedRatio = typeof watchRatio === 'number' ? watchRatio : serverRatio;
  const resolvedSeriesId = (seriesId || topicId || 'portrait').trim();

  const genericIds = new Set(['portrait', 'lumiere']);
  const cleanedTopic = topicId && !genericIds.has(topicId.toLowerCase()) ? topicId.trim() : '';

  const resolvedSeriesTitle =
    seriesTitle?.trim() ||
    QUOTED_SERIES_BY_ID[resolvedSeriesId]?.title ||
    resolveSeriesById(resolvedSeriesId)?.title ||
    getDimension(resolvedSeriesId)?.label ||
    getSubcategory(resolvedSeriesId)?.label ||
    (cleanedTopic
      ? QUOTED_SERIES_BY_ID[cleanedTopic]?.title ||
        resolveSeriesById(cleanedTopic)?.title ||
        getDimension(cleanedTopic)?.label ||
        getSubcategory(cleanedTopic)?.label ||
        cleanedTopic
      : '') ||
    'Portrait';

  return (
    <FourCriteriaEvalPanel
      isOpen={isOpen}
      onClose={onClose}
      videoId={storyId}
      seriesId={resolvedSeriesId}
      seriesTitle={resolvedSeriesTitle}
      family={family}
      authorUserId={authorUserId}
      posterUrl={posterUrl}
      canEvaluate={resolvedCanEval}
      watchRatio={resolvedRatio}
      onEvaluated={(res) => {
        void refreshEvaluationsCache([storyId]);
        const cached = getStoryEvaluation(storyId);
        onRatingSubmitted?.(cached ? cached.percentage : Math.round(res.meanScore));
      }}
    />
  );
};
