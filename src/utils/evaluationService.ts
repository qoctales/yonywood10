import {
  fetchUserEvaluationsBatch,
  StoryFamily,
  submitFourCriteriaEvaluation
} from '../services/gameApi';

export interface StoryEvaluationRecord {
  id: string;
  userId: string;
  storyId: string;
  topicId?: string;
  resonance: number;
  impact: number;
  authenticity: number;
  originality: number;
  percentage: number;
}

export const EVALUATIONS_UPDATED_EVENT = 'gbadoo:evaluations-updated';

let evalsByStoryId = new Map<string, StoryEvaluationRecord>();
let activeUid: string | null = null;

function notifyEvaluationsUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(EVALUATIONS_UPDATED_EVENT));
  }
}

export function stopEvaluationsSync(): void {
  activeUid = null;
  evalsByStoryId = new Map();
  notifyEvaluationsUpdated();
}

export function startEvaluationsSync(uid: string | null): void {
  if (!uid) {
    stopEvaluationsSync();
    return;
  }
  activeUid = uid;
}

export function getStoryEvaluation(storyId: string): StoryEvaluationRecord | undefined {
  return evalsByStoryId.get(storyId);
}

export async function refreshEvaluationsCache(storyIds: string[]): Promise<void> {
  if (!activeUid || storyIds.length === 0) return;
  try {
    const map = await fetchUserEvaluationsBatch(storyIds);
    for (const [vid, dto] of Object.entries(map)) {
      evalsByStoryId.set(vid, {
        id: `${activeUid}-${vid}`,
        userId: activeUid,
        storyId: vid,
        resonance: dto.resonance,
        impact: dto.impact,
        authenticity: dto.authenticity,
        originality: dto.originality,
        percentage: Math.round(dto.meanScore)
      });
    }
    notifyEvaluationsUpdated();
  } catch {
    // ignore
  }
}

export async function saveStoryEvaluation(params: {
  storyId: string;
  seriesId?: string;
  family?: StoryFamily;
  authorUserId?: string;
  resonance: number;
  impact: number;
  authenticity: number;
  originality: number;
}): Promise<void> {
  const safeStoryId = params.storyId.trim().slice(0, 128);
  if (!safeStoryId) return;

  const submitted = await submitFourCriteriaEvaluation({
    videoId: safeStoryId,
    seriesId: params.seriesId || 'portrait',
    family: params.family || 'PORTRAIT',
    authorUserId: params.authorUserId,
    resonance: params.resonance,
    impact: params.impact,
    authenticity: params.authenticity,
    originality: params.originality
  });

  evalsByStoryId.set(safeStoryId, {
    id: submitted.evaluationId,
    userId: activeUid || 'me',
    storyId: safeStoryId,
    seriesId: submitted.seriesId,
    resonance: submitted.resonance,
    impact: submitted.impact,
    authenticity: submitted.authenticity,
    originality: submitted.originality,
    percentage: Math.round(submitted.meanScore)
  } as StoryEvaluationRecord & { seriesId?: string });
  notifyEvaluationsUpdated();
}
