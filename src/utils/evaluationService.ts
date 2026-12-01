import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../services/firebase';

export interface StoryEvaluationRecord {
  id: string;
  userId: string;
  storyId: string;
  topicId?: string;
  authenticity: number;
  relevance: number;
  impact: number;
  percentage: number;
}

export const EVALUATIONS_UPDATED_EVENT = 'yonywood:evaluations-updated';

let evalsByStoryId = new Map<string, StoryEvaluationRecord>();
let evalUnsub: Unsubscribe | null = null;
let activeUid: string | null = null;

function notifyEvaluationsUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(EVALUATIONS_UPDATED_EVENT));
  }
}

function buildSafeEvalId(uid: string, storyId: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40);
  const safeStory = storyId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60) || 'story';
  return `eval-${safeUid}-${safeStory}`;
}

export function stopEvaluationsSync(): void {
  if (evalUnsub) {
    evalUnsub();
    evalUnsub = null;
  }
  activeUid = null;
  evalsByStoryId = new Map();
  notifyEvaluationsUpdated();
}

export function startEvaluationsSync(uid: string | null): void {
  if (!uid) {
    stopEvaluationsSync();
    return;
  }
  if (activeUid === uid && evalUnsub) {
    return;
  }
  stopEvaluationsSync();
  activeUid = uid;

  const q = query(collection(db, 'story_evaluations'), where('userId', '==', uid));
  evalUnsub = onSnapshot(
    q,
    (snap) => {
      const nextMap = new Map<string, StoryEvaluationRecord>();
      snap.forEach((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        const storyId = typeof data.storyId === 'string' ? data.storyId : '';
        if (!storyId) return;
        nextMap.set(storyId, {
          id: docSnap.id,
          userId: typeof data.userId === 'string' ? data.userId : uid,
          storyId,
          topicId: typeof data.topicId === 'string' ? data.topicId : undefined,
          authenticity: Math.max(0, Math.min(100, Number(data.authenticity ?? 50))),
          relevance: Math.max(0, Math.min(100, Number(data.relevance ?? 50))),
          impact: Math.max(0, Math.min(100, Number(data.impact ?? 50))),
          percentage: Math.max(0, Math.min(100, Number(data.percentage ?? 50))),
        });
      });
      evalsByStoryId = nextMap;
      notifyEvaluationsUpdated();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `story_evaluations?userId=${uid}`);
    }
  );
}

export function getStoryEvaluation(storyId: string): StoryEvaluationRecord | undefined {
  return evalsByStoryId.get(storyId);
}

export async function saveStoryEvaluation(params: {
  storyId: string;
  topicId?: string;
  authenticity: number;
  relevance: number;
  impact: number;
  percentage: number;
}): Promise<void> {
  const safeStoryId = params.storyId.trim().slice(0, 128);
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
  const authenticity = clamp(params.authenticity);
  const relevance = clamp(params.relevance);
  const impact = clamp(params.impact);
  const percentage = clamp(params.percentage);
  const topicId = params.topicId ? params.topicId.trim().slice(0, 100) : 'exploration';

  try {
    localStorage.setItem(`yonywood_resonance_${safeStoryId}`, percentage.toString());
    localStorage.setItem(
      `yonywood_resonance_detail_${safeStoryId}`,
      JSON.stringify({ authenticity, relevance, impact })
    );
  } catch {
    // ignore storage quota errors
  }

  const uid = auth.currentUser?.uid;
  if (!uid || !safeStoryId) return;

  const existing = evalsByStoryId.get(safeStoryId);
  const evalId = existing?.id || buildSafeEvalId(uid, safeStoryId);

  const optimistic: StoryEvaluationRecord = {
    id: evalId,
    userId: uid,
    storyId: safeStoryId,
    topicId,
    authenticity,
    relevance,
    impact,
    percentage,
  };
  evalsByStoryId.set(safeStoryId, optimistic);
  notifyEvaluationsUpdated();

  try {
    if (existing) {
      await updateDoc(doc(db, 'story_evaluations', evalId), {
        topicId,
        authenticity,
        relevance,
        impact,
        percentage,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'story_evaluations', evalId), {
        userId: uid,
        storyId: safeStoryId,
        topicId,
        authenticity,
        relevance,
        impact,
        percentage,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `story_evaluations/${evalId}`);
  }
}
