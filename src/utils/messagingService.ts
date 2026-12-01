import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../services/firebase';

export type InvitationMotif = 'coprod' | 'savoir_faire' | 'collab' | 'question';

export interface ExchangeInvitationRecord {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  recipientId: string;
  recipientName: string;
  recipientAvatar?: string;
  motif: InvitationMotif;
  motifLabel: string;
  message: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  threadId?: string;
  createdAtMs: number;
  timeLabel: string;
}

export interface MessageThreadRecord {
  id: string;
  participantAId: string;
  participantAName: string;
  participantAAvatar?: string;
  participantBId: string;
  participantBName: string;
  participantBAvatar?: string;
  lastMessage: string;
  badge?: string;
  invitationId?: string;
  updatedAtMs: number;
  timeLabel: string;
}

export interface ThreadMessageRecord {
  id: string;
  threadId: string;
  senderId: string;
  recipientId: string;
  text: string;
  createdAtMs: number;
  timeLabel: string;
}

export const MESSAGING_UPDATED_EVENT = 'yonywood:messaging-updated';

let incomingInvitationsMap = new Map<string, ExchangeInvitationRecord>();
let outgoingInvitationsMap = new Map<string, ExchangeInvitationRecord>();
let threadsAMap = new Map<string, MessageThreadRecord>();
let threadsBMap = new Map<string, MessageThreadRecord>();

let cachedIncomingInvitations: ExchangeInvitationRecord[] = [];
let cachedOutgoingInvitations: ExchangeInvitationRecord[] = [];
let cachedThreads: MessageThreadRecord[] = [];

let unsubInvIncoming: Unsubscribe | null = null;
let unsubInvOutgoing: Unsubscribe | null = null;
let unsubThreadsA: Unsubscribe | null = null;
let unsubThreadsB: Unsubscribe | null = null;
let activeUid: string | null = null;

function notifyMessagingUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(MESSAGING_UPDATED_EVENT));
  }
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 6) || 'm1x2y3';
  return `${prefix}-${Date.now()}-${rand}`;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : Date.now();
  }
  return Date.now();
}

function formatRelativeTime(ms: number): string {
  const date = new Date(ms);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

function sanitizeImageStr(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:')) {
    return trimmed.length <= 150000 ? trimmed : undefined;
  }
  return trimmed.slice(0, 2048);
}

function mapInvitation(id: string, raw: Record<string, unknown>): ExchangeInvitationRecord {
  const createdAtMs = toMillis(raw.createdAt);
  const motifRaw = raw.motif;
  const motif: InvitationMotif =
    motifRaw === 'coprod' || motifRaw === 'savoir_faire' || motifRaw === 'collab' || motifRaw === 'question'
      ? motifRaw
      : 'question';
  const statusRaw = raw.status;
  const status: ExchangeInvitationRecord['status'] =
    statusRaw === 'ACCEPTED' || statusRaw === 'DECLINED' ? statusRaw : 'PENDING';

  return {
    id,
    senderId: typeof raw.senderId === 'string' ? raw.senderId : '',
    senderName: typeof raw.senderName === 'string' ? raw.senderName : 'Membre Gbadoo',
    senderAvatar: typeof raw.senderAvatar === 'string' ? raw.senderAvatar : undefined,
    recipientId: typeof raw.recipientId === 'string' ? raw.recipientId : '',
    recipientName: typeof raw.recipientName === 'string' ? raw.recipientName : 'Membre Gbadoo',
    recipientAvatar: typeof raw.recipientAvatar === 'string' ? raw.recipientAvatar : undefined,
    motif,
    motifLabel: typeof raw.motifLabel === 'string' ? raw.motifLabel : 'Échange',
    message: typeof raw.message === 'string' ? raw.message : '',
    status,
    threadId: typeof raw.threadId === 'string' ? raw.threadId : undefined,
    createdAtMs,
    timeLabel: formatRelativeTime(createdAtMs),
  };
}

function mapThread(id: string, raw: Record<string, unknown>): MessageThreadRecord {
  const updatedAtMs = toMillis(raw.updatedAt || raw.createdAt);
  return {
    id,
    participantAId: typeof raw.participantAId === 'string' ? raw.participantAId : '',
    participantAName: typeof raw.participantAName === 'string' ? raw.participantAName : 'Membre Gbadoo',
    participantAAvatar: typeof raw.participantAAvatar === 'string' ? raw.participantAAvatar : undefined,
    participantBId: typeof raw.participantBId === 'string' ? raw.participantBId : '',
    participantBName: typeof raw.participantBName === 'string' ? raw.participantBName : 'Membre Gbadoo',
    participantBAvatar: typeof raw.participantBAvatar === 'string' ? raw.participantBAvatar : undefined,
    lastMessage: typeof raw.lastMessage === 'string' ? raw.lastMessage : '',
    badge: typeof raw.badge === 'string' ? raw.badge : undefined,
    invitationId: typeof raw.invitationId === 'string' ? raw.invitationId : undefined,
    updatedAtMs,
    timeLabel: formatRelativeTime(updatedAtMs),
  };
}

function rebuildCaches(): void {
  cachedIncomingInvitations = Array.from(incomingInvitationsMap.values())
    .filter((i) => i.status === 'PENDING')
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  cachedOutgoingInvitations = Array.from(outgoingInvitationsMap.values()).sort(
    (a, b) => b.createdAtMs - a.createdAtMs
  );

  const mergedThreads = new Map<string, MessageThreadRecord>();
  threadsAMap.forEach((t, k) => mergedThreads.set(k, t));
  threadsBMap.forEach((t, k) => mergedThreads.set(k, t));
  cachedThreads = Array.from(mergedThreads.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);

  notifyMessagingUpdated();
}

export function stopMessagingSync(): void {
  if (unsubInvIncoming) {
    unsubInvIncoming();
    unsubInvIncoming = null;
  }
  if (unsubInvOutgoing) {
    unsubInvOutgoing();
    unsubInvOutgoing = null;
  }
  if (unsubThreadsA) {
    unsubThreadsA();
    unsubThreadsA = null;
  }
  if (unsubThreadsB) {
    unsubThreadsB();
    unsubThreadsB = null;
  }
  activeUid = null;
  incomingInvitationsMap = new Map();
  outgoingInvitationsMap = new Map();
  threadsAMap = new Map();
  threadsBMap = new Map();
  cachedIncomingInvitations = [];
  cachedOutgoingInvitations = [];
  cachedThreads = [];
  notifyMessagingUpdated();
}

export function startMessagingSync(uid: string | null): void {
  if (!uid) {
    stopMessagingSync();
    return;
  }
  if (activeUid === uid && unsubInvIncoming && unsubThreadsA) {
    return;
  }
  stopMessagingSync();
  activeUid = uid;

  unsubInvIncoming = onSnapshot(
    query(collection(db, 'exchange_invitations'), where('recipientId', '==', uid)),
    (snap) => {
      incomingInvitationsMap = new Map();
      snap.forEach((d) => {
        incomingInvitationsMap.set(d.id, mapInvitation(d.id, d.data() as Record<string, unknown>));
      });
      rebuildCaches();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `exchange_invitations?recipientId=${uid}`);
    }
  );

  unsubInvOutgoing = onSnapshot(
    query(collection(db, 'exchange_invitations'), where('senderId', '==', uid)),
    (snap) => {
      outgoingInvitationsMap = new Map();
      snap.forEach((d) => {
        outgoingInvitationsMap.set(d.id, mapInvitation(d.id, d.data() as Record<string, unknown>));
      });
      rebuildCaches();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `exchange_invitations?senderId=${uid}`);
    }
  );

  unsubThreadsA = onSnapshot(
    query(collection(db, 'message_threads'), where('participantAId', '==', uid)),
    (snap) => {
      threadsAMap = new Map();
      snap.forEach((d) => {
        threadsAMap.set(d.id, mapThread(d.id, d.data() as Record<string, unknown>));
      });
      rebuildCaches();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `message_threads?participantAId=${uid}`);
    }
  );

  unsubThreadsB = onSnapshot(
    query(collection(db, 'message_threads'), where('participantBId', '==', uid)),
    (snap) => {
      threadsBMap = new Map();
      snap.forEach((d) => {
        threadsBMap.set(d.id, mapThread(d.id, d.data() as Record<string, unknown>));
      });
      rebuildCaches();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `message_threads?participantBId=${uid}`);
    }
  );
}

export function getIncomingInvitations(): ExchangeInvitationRecord[] {
  return cachedIncomingInvitations;
}

export function getOutgoingInvitations(): ExchangeInvitationRecord[] {
  return cachedOutgoingInvitations;
}

export function getMessageThreads(): MessageThreadRecord[] {
  return cachedThreads;
}

export function subscribeToThreadMessages(
  threadId: string,
  uid: string,
  onMessages: (messages: ThreadMessageRecord[]) => void
): () => void {
  if (!threadId || !uid) {
    onMessages([]);
    return () => {};
  }

  const sentMap = new Map<string, ThreadMessageRecord>();
  const recvMap = new Map<string, ThreadMessageRecord>();

  const emit = () => {
    const merged = new Map<string, ThreadMessageRecord>();
    sentMap.forEach((m, k) => merged.set(k, m));
    recvMap.forEach((m, k) => merged.set(k, m));
    const sorted = Array.from(merged.values()).sort((a, b) => a.createdAtMs - b.createdAtMs);
    onMessages(sorted);
  };

  const mapMsg = (id: string, raw: Record<string, unknown>): ThreadMessageRecord => {
    const createdAtMs = toMillis(raw.createdAt);
    return {
      id,
      threadId: typeof raw.threadId === 'string' ? raw.threadId : threadId,
      senderId: typeof raw.senderId === 'string' ? raw.senderId : '',
      recipientId: typeof raw.recipientId === 'string' ? raw.recipientId : '',
      text: typeof raw.text === 'string' ? raw.text : '',
      createdAtMs,
      timeLabel: formatRelativeTime(createdAtMs),
    };
  };

  const messagesCol = collection(db, 'message_threads', threadId, 'messages');

  const unsubSent = onSnapshot(
    query(messagesCol, where('senderId', '==', uid)),
    (snap) => {
      sentMap.clear();
      snap.forEach((d) => sentMap.set(d.id, mapMsg(d.id, d.data() as Record<string, unknown>)));
      emit();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `message_threads/${threadId}/messages?senderId=${uid}`);
    }
  );

  const unsubRecv = onSnapshot(
    query(messagesCol, where('recipientId', '==', uid)),
    (snap) => {
      recvMap.clear();
      snap.forEach((d) => recvMap.set(d.id, mapMsg(d.id, d.data() as Record<string, unknown>)));
      emit();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `message_threads/${threadId}/messages?recipientId=${uid}`);
    }
  );

  return () => {
    unsubSent();
    unsubRecv();
  };
}

export async function sendExchangeInvitation(params: {
  recipientId: string;
  recipientName: string;
  recipientAvatar?: string;
  motif: InvitationMotif;
  motifLabel: string;
  message: string;
  senderName?: string;
  senderAvatar?: string;
}): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Connexion requise pour envoyer une invitation.');
  }
  const safeRecipientId = params.recipientId.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  if (!safeRecipientId || safeRecipientId === uid) {
    throw new Error('Destinataire invalide pour cette invitation.');
  }
  const cleanMsg = params.message.trim().slice(0, 2000);
  if (!cleanMsg) {
    throw new Error('Veuillez rédiger un message d’invitation.');
  }

  const id = makeSafeId('inv');
  const payload: Record<string, unknown> = {
    senderId: uid,
    senderName: (params.senderName || auth.currentUser?.displayName || 'Membre Gbadoo').trim().slice(0, 120),
    recipientId: safeRecipientId,
    recipientName: (params.recipientName || 'Membre Gbadoo').trim().slice(0, 120),
    motif: params.motif,
    motifLabel: (params.motifLabel || 'Échange').trim().slice(0, 100),
    message: cleanMsg,
    status: 'PENDING',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const sAvatar = sanitizeImageStr(params.senderAvatar || auth.currentUser?.photoURL);
  if (sAvatar) payload.senderAvatar = sAvatar;
  const rAvatar = sanitizeImageStr(params.recipientAvatar);
  if (rAvatar) payload.recipientAvatar = rAvatar;

  try {
    await setDoc(doc(db, 'exchange_invitations', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `exchange_invitations/${id}`);
  }
}

export async function acceptExchangeInvitation(inv: ExchangeInvitationRecord): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid || uid !== inv.recipientId) {
    throw new Error('Seul le destinataire peut accepter cette invitation.');
  }
  if (inv.senderId === inv.recipientId) {
    throw new Error('Participants invalides.');
  }

  const threadId = makeSafeId('thr');
  const threadPayload: Record<string, unknown> = {
    participantAId: inv.senderId,
    participantAName: inv.senderName.trim().slice(0, 120) || 'Membre Gbadoo',
    participantBId: inv.recipientId,
    participantBName: inv.recipientName.trim().slice(0, 120) || 'Membre Gbadoo',
    lastMessage: inv.message.trim().slice(0, 2000),
    badge: inv.motifLabel.trim().slice(0, 80) || 'Dialogue ouvert',
    invitationId: inv.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const avatarA = sanitizeImageStr(inv.senderAvatar);
  if (avatarA) threadPayload.participantAAvatar = avatarA;
  const avatarB = sanitizeImageStr(inv.recipientAvatar);
  if (avatarB) threadPayload.participantBAvatar = avatarB;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'message_threads', threadId), threadPayload);
    batch.update(doc(db, 'exchange_invitations', inv.id), {
      status: 'ACCEPTED',
      threadId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return threadId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `exchange_invitations/${inv.id}`);
  }
}

export async function declineExchangeInvitation(invitationId: string): Promise<void> {
  if (!auth.currentUser?.uid) {
    throw new Error('Connexion requise.');
  }
  try {
    await updateDoc(doc(db, 'exchange_invitations', invitationId), {
      status: 'DECLINED',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `exchange_invitations/${invitationId}`);
  }
}

export async function sendThreadMessage(thread: MessageThreadRecord, rawText: string): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Connexion requise pour envoyer un message.');
  }
  const cleanText = rawText.trim().slice(0, 2000);
  if (!cleanText) {
    throw new Error('Le message ne peut pas être vide.');
  }

  const recipientId = thread.participantAId === uid ? thread.participantBId : thread.participantAId;
  if (!recipientId || recipientId === uid) {
    throw new Error('Destinataire invalide.');
  }

  const msgId = makeSafeId('msg');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'message_threads', thread.id, 'messages', msgId), {
      threadId: thread.id,
      senderId: uid,
      recipientId,
      text: cleanText,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'message_threads', thread.id), {
      lastMessage: cleanText,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return msgId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `message_threads/${thread.id}/messages/${msgId}`);
  }
}
