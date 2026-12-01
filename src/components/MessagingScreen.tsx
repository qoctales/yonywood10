import React, { useEffect, useState } from 'react';
import {
  Send,
  ChevronLeft,
  Check,
  X,
  MessageSquare,
  Sparkles,
  ShieldCheck,
  UserCheck,
  Clock,
  LogIn
} from 'lucide-react';
import { ViewScreen } from '../types';
import { useAuth } from '../services/authContext';
import {
  ExchangeInvitationRecord,
  MessageThreadRecord,
  MESSAGING_UPDATED_EVENT,
  ThreadMessageRecord,
  acceptExchangeInvitation,
  declineExchangeInvitation,
  getIncomingInvitations,
  getMessageThreads,
  getOutgoingInvitations,
  sendThreadMessage,
  subscribeToThreadMessages
} from '../utils/messagingService';

interface MessagingScreenProps {
  onNavigate: (screen: ViewScreen) => void;
}

const DEFAULT_AVATAR = '/assets/duos/paroles-armel.jpg';

export const MessagingScreen: React.FC<MessagingScreenProps> = ({ onNavigate }) => {
  const { currentUser, isAuthenticated, loginWithGoogle } = useAuth();
  const [activeTab, setActiveTab] = useState<'threads' | 'invitations'>('threads');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [threads, setThreads] = useState<MessageThreadRecord[]>(() => getMessageThreads());
  const [incomingRequests, setIncomingRequests] = useState<ExchangeInvitationRecord[]>(() =>
    getIncomingInvitations()
  );
  const [outgoingRequests, setOutgoingRequests] = useState<ExchangeInvitationRecord[]>(() =>
    getOutgoingInvitations()
  );

  const [activeThreadId, setActiveThreadId] = useState<string>(() => getMessageThreads()[0]?.id || '');
  const [selectedRequestId, setSelectedRequestId] = useState<string>(
    () => getIncomingInvitations()[0]?.id || ''
  );
  const [activeMessages, setActiveMessages] = useState<ThreadMessageRecord[]>([]);
  const [draftMessage, setDraftMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [processingInvitationId, setProcessingInvitationId] = useState<string | null>(null);
  const [isMobileChatOpen, setIsMobileChatOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  useEffect(() => {
    const syncLists = () => {
      const nextThreads = getMessageThreads();
      const nextIncoming = getIncomingInvitations();
      const nextOutgoing = getOutgoingInvitations();
      setThreads(nextThreads);
      setIncomingRequests(nextIncoming);
      setOutgoingRequests(nextOutgoing);
      setActiveThreadId((prev) =>
        prev && nextThreads.some((t) => t.id === prev) ? prev : nextThreads[0]?.id || ''
      );
      setSelectedRequestId((prev) =>
        prev && nextIncoming.some((r) => r.id === prev) ? prev : nextIncoming[0]?.id || ''
      );
    };

    syncLists();
    window.addEventListener(MESSAGING_UPDATED_EVENT, syncLists);
    return () => window.removeEventListener(MESSAGING_UPDATED_EVENT, syncLists);
  }, []);

  const activeThread = threads.find((t) => t.id === activeThreadId) || threads[0] || null;
  const selectedRequest =
    incomingRequests.find((r) => r.id === selectedRequestId) || incomingRequests[0] || null;

  useEffect(() => {
    if (!currentUser?.id || !activeThread?.id) {
      setActiveMessages([]);
      return;
    }
    const unsub = subscribeToThreadMessages(activeThread.id, currentUser.id, setActiveMessages);
    return () => unsub();
  }, [currentUser?.id, activeThread?.id]);

  const getThreadPeer = (thread: MessageThreadRecord) => {
    const isA = currentUser?.id && thread.participantAId === currentUser.id;
    return {
      peerId: isA ? thread.participantBId : thread.participantAId,
      peerName: (isA ? thread.participantBName : thread.participantAName) || 'Membre Gbadoo',
      peerAvatar: (isA ? thread.participantBAvatar : thread.participantAAvatar) || DEFAULT_AVATAR,
    };
  };

  const handleSelectThread = (threadId: string) => {
    setActiveThreadId(threadId);
    setIsMobileChatOpen(true);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !draftMessage.trim() || isSending) return;
    setIsSending(true);
    try {
      await sendThreadMessage(activeThread, draftMessage.trim());
      setDraftMessage('');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Impossible d'envoyer le message pour le moment."
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleAcceptRequest = async (req: ExchangeInvitationRecord) => {
    if (processingInvitationId) return;
    setProcessingInvitationId(req.id);
    try {
      const threadId = await acceptExchangeInvitation(req);
      setActiveThreadId(threadId);
      setActiveTab('threads');
      setIsMobileChatOpen(true);
      showToast(`Invitation acceptée ! La discussion avec ${req.senderName} est ouverte.`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Impossible d'accepter cette invitation."
      );
    } finally {
      setProcessingInvitationId(null);
    }
  };

  const handleDeclineRequest = async (reqId: string) => {
    if (processingInvitationId) return;
    setProcessingInvitationId(reqId);
    try {
      await declineExchangeInvitation(reqId);
      showToast("Demande d’échange déclinée.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Impossible de décliner cette invitation."
      );
    } finally {
      setProcessingInvitationId(null);
    }
  };

  const activePeer = activeThread ? getThreadPeer(activeThread) : null;

  return (
    <div className="min-h-screen pb-36 pt-4 px-3 sm:px-6 max-w-5xl mx-auto text-[#1C1917]">
      {/* Toast de notification */}
      {toastMessage && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 max-w-md w-full px-4 py-2.5 rounded-2xl bg-[#1C1917] text-white text-xs font-semibold flex items-center justify-between shadow-2xl animate-in fade-in">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[#FFE7A3] shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="p-1 text-white/70 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Header épuré avec bouton Retour vers Profil */}
      <div className="pb-3 border-b border-[#E7E5E4] mb-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate({ type: 'profile' })}
            className="w-8 h-8 rounded-full bg-white hover:bg-[#A2482B]/10 border border-stone-200 text-[#A2482B] flex items-center justify-center transition-all cursor-pointer shadow-xs active:scale-95 shrink-0"
            title="Retour au profil"
            id="btn-back-to-profile"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.2]" />
          </button>
          <div className="relative flex items-center h-full">
            <h1 className="font-editorial text-base sm:text-lg font-bold text-[#1C1917] tracking-tight leading-none">
              Messagerie
            </h1>
            <div className="absolute left-0 -bottom-1.5 w-8 h-0.5 bg-[#A2482B] rounded-full" />
          </div>
        </div>
      </div>

      {!isAuthenticated || !currentUser ? (
        <div className="bg-white rounded-3xl border border-[#E7E5E4] shadow-xs p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#A2482B]/10 border border-[#A2482B]/25 text-[#A2482B] flex items-center justify-center">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="font-editorial text-lg font-bold text-[#1C1917]">
              Messagerie privée sur invitation
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              Connectez-vous à votre compte Gbadoo pour recevoir des invitations d’échange et discuter en direct avec les créateurs et membres de la communauté.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void loginWithGoogle()}
              className="px-5 py-2.5 rounded-full bg-[#A2482B] hover:bg-[#8B3A20] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-all shadow-sm"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Se connecter avec Google</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ type: 'home' })}
              className="px-4 py-2.5 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold cursor-pointer transition-all"
            >
              Retour à l’accueil
            </button>
          </div>
        </div>
      ) : (
        /* Container de messagerie responsive */
        <div className="bg-[#FFFFFF] rounded-3xl border border-[#E7E5E4] shadow-xs overflow-hidden min-h-[580px] flex flex-col md:grid md:grid-cols-12">
          {/* Colonne latérale (Discussions & Demandes d'échange) */}
          <div
            className={`md:col-span-5 border-r border-[#E7E5E4] flex flex-col ${
              isMobileChatOpen ? 'hidden md:flex' : 'flex'
            }`}
          >
            {/* Onglets sélecteurs */}
            <div className="p-2 border-b border-[#E7E5E4] bg-[#F9F6EE]/60 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('threads')}
                className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeTab === 'threads'
                    ? 'bg-white text-[#1C1917] shadow-xs border border-stone-200'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Discussions</span>
                <span className="ml-1 px-1.5 py-0.2 rounded-full bg-stone-200/70 text-stone-700 text-[10px]">
                  {threads.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('invitations')}
                className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 relative ${
                  activeTab === 'invitations'
                    ? 'bg-[#A2482B] text-white shadow-xs'
                    : 'text-stone-500 hover:text-[#A2482B]'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Demandes</span>
                {incomingRequests.length > 0 && (
                  <span
                    className={`ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      activeTab === 'invitations'
                        ? 'bg-white text-[#A2482B]'
                        : 'bg-[#A2482B] text-white'
                    }`}
                  >
                    {incomingRequests.length}
                  </span>
                )}
              </button>
            </div>

            {/* Contenu selon onglet actif */}
            {activeTab === 'threads' ? (
              <div className="overflow-y-auto flex-1 divide-y divide-[#E7E5E4]/50">
                {threads.length === 0 ? (
                  <div className="p-8 text-center space-y-2.5 my-auto">
                    <div className="w-12 h-12 rounded-full bg-stone-100 text-stone-400 flex items-center justify-center mx-auto">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <h3 className="text-xs font-bold text-stone-700">
                      Aucune discussion active
                    </h3>
                    <p className="text-[11px] text-stone-500 max-w-xs mx-auto leading-relaxed">
                      Acceptez une invitation dans l’onglet Demandes ou invitez un créateur depuis son Portrait pour démarrer un échange.
                    </p>
                  </div>
                ) : (
                  threads.map((thread) => {
                    const peer = getThreadPeer(thread);
                    const isSelected = activeThread?.id === thread.id;
                    return (
                      <div
                        key={thread.id}
                        onClick={() => handleSelectThread(thread.id)}
                        className={`p-4 cursor-pointer transition-all flex items-start gap-3 ${
                          isSelected
                            ? 'bg-[#A2482B]/10 border-l-4 border-l-[#A2482B]'
                            : 'hover:bg-[#FAFAF9]'
                        }`}
                      >
                        <div className="relative shrink-0">
                          <img
                            src={peer.peerAvatar}
                            alt={peer.peerName}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = DEFAULT_AVATAR;
                            }}
                            className="w-11 h-11 rounded-full object-cover border border-[#C89B3C]/40"
                            loading="lazy"
                            decoding="async"
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-editorial text-sm font-bold text-[#1C1917] truncate">
                              {peer.peerName}
                            </h4>
                            <span className="text-[10px] text-[#8B6845] shrink-0 font-mono">
                              {thread.timeLabel}
                            </span>
                          </div>

                          <p className="text-xs text-[#68655D] truncate mt-1">
                            {thread.lastMessage || 'Salon ouvert'}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="overflow-y-auto flex-1 p-2 space-y-2">
                {incomingRequests.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <div className="w-12 h-12 rounded-full bg-stone-100 text-stone-400 flex items-center justify-center mx-auto">
                      <ShieldCheck className="w-6 h-6 text-stone-400" />
                    </div>
                    <h3 className="text-xs font-bold text-stone-700">
                      Aucune demande en attente
                    </h3>
                    <p className="text-[11px] text-stone-500 max-w-xs mx-auto">
                      Votre boîte d’invitations est à jour. Toute nouvelle demande d’échange apparaîtra ici en temps réel.
                    </p>
                  </div>
                ) : (
                  incomingRequests.map((req) => {
                    const isSelected = selectedRequest?.id === req.id;
                    const isBusy = processingInvitationId === req.id;
                    return (
                      <div
                        key={req.id}
                        onClick={() => setSelectedRequestId(req.id)}
                        className={`p-3.5 rounded-2xl cursor-pointer transition-all border ${
                          isSelected
                            ? 'bg-amber-50/70 border-[#A2482B]/40 shadow-xs'
                            : 'bg-white border-stone-200/70 hover:bg-stone-50'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <img
                            src={req.senderAvatar || DEFAULT_AVATAR}
                            alt={req.senderName}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = DEFAULT_AVATAR;
                            }}
                            className="w-10 h-10 rounded-full object-cover shrink-0 border border-stone-300"
                            loading="lazy"
                            decoding="async"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="font-editorial text-xs sm:text-sm font-bold text-stone-900 truncate">
                                {req.senderName}
                              </h4>
                              <span className="text-[10px] text-stone-400 font-mono shrink-0">
                                {req.timeLabel}
                              </span>
                            </div>
                            <span className="inline-block mt-0.5 text-[9.5px] font-semibold text-[#A2482B] bg-[#A2482B]/10 px-2 py-0.5 rounded-md">
                              {req.motifLabel}
                            </span>
                            <p className="text-[11px] text-stone-600 line-clamp-2 mt-1.5 italic">
                              "{req.message}"
                            </p>

                            {/* Actions mobiles rapides */}
                            <div className="flex md:hidden items-center gap-1.5 mt-2.5 pt-2 border-t border-stone-200/50">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleAcceptRequest(req);
                                }}
                                className="flex-1 py-1.5 px-2 bg-[#A2482B] hover:bg-[#8B3A20] disabled:opacity-50 text-white font-bold text-[10px] rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                <span>{isBusy ? '...' : 'Accepter'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDeclineRequest(req.id);
                                }}
                                className="py-1.5 px-3 bg-stone-100 hover:bg-stone-200 disabled:opacity-50 text-stone-600 font-medium text-[10px] rounded-lg transition-all cursor-pointer"
                              >
                                Décliner
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}

                {outgoingRequests.length > 0 && (
                  <div className="pt-3 mt-2 border-t border-stone-200/70 px-1 space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block px-1">
                      Invitations envoyées ({outgoingRequests.length})
                    </span>
                    {outgoingRequests.slice(0, 5).map((sent) => (
                      <div
                        key={sent.id}
                        className="px-3 py-2 rounded-xl bg-stone-50 border border-stone-200/60 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-stone-800 truncate block">
                            À {sent.recipientName}
                          </span>
                          <span className="text-[10px] text-stone-500 truncate block">
                            {sent.motifLabel}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold shrink-0 ${
                            sent.status === 'ACCEPTED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : sent.status === 'DECLINED'
                                ? 'bg-stone-200 text-stone-600'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {sent.status === 'ACCEPTED'
                            ? 'Acceptée'
                            : sent.status === 'DECLINED'
                              ? 'Déclinée'
                              : 'En attente'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Colonne principale droite */}
          {activeTab === 'threads' ? (
            <div
              className={`md:col-span-7 flex flex-col justify-between h-full bg-[#FFFFFF] ${
                !isMobileChatOpen ? 'hidden md:flex' : 'flex'
              }`}
            >
              {activeThread && activePeer ? (
                <>
                  {/* Header de la conversation active */}
                  <div className="p-3.5 sm:p-4 border-b border-[#E7E5E4] bg-[#F9F6EE]/40 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setIsMobileChatOpen(false)}
                        className="md:hidden p-1.5 -ml-1 text-[#8B6845] hover:text-[#1C1917] hover:bg-[#E7E5E4]/50 rounded-full transition-colors cursor-pointer"
                        title="Retour aux discussions"
                      >
                        <ChevronLeft className="w-5 h-5 stroke-[2.2]" />
                      </button>

                      <img
                        src={activePeer.peerAvatar}
                        alt={activePeer.peerName}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = DEFAULT_AVATAR;
                        }}
                        className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover border border-[#C89B3C]/40"
                        loading="lazy"
                        decoding="async"
                      />
                      <div>
                        <h3 className="font-editorial text-sm sm:text-base font-bold text-[#1C1917]">
                          {activePeer.peerName}
                        </h3>
                      </div>
                    </div>

                    {activeThread.badge && (
                      <span className="text-[9px] uppercase font-bold text-[#8B6845] bg-[#C89B3C]/15 px-2.5 py-0.5 rounded-full">
                        {activeThread.badge}
                      </span>
                    )}
                  </div>

                  {/* Flux des messages */}
                  <div className="p-4 sm:p-6 space-y-3.5 overflow-y-auto flex-1 min-h-[360px] max-h-[460px]">
                    {activeMessages.length === 0 && activeThread.lastMessage && (
                      <div
                        className={`flex flex-col ${
                          activeThread.participantAId === currentUser.id
                            ? 'items-end'
                            : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[85%] sm:max-w-md p-3 sm:p-3.5 rounded-2xl text-xs sm:text-sm leading-relaxed ${
                            activeThread.participantAId === currentUser.id
                              ? 'bg-[#1C1917] text-[#FFFFFF] rounded-br-xs shadow-xs'
                              : 'bg-[#FAFAF9] text-[#1C1917] rounded-bl-xs border border-[#E7E5E4]'
                          }`}
                        >
                          {activeThread.lastMessage}
                        </div>
                        <span className="text-[9px] text-[#8B6845] mt-1 px-1 font-mono">
                          Invitation d’origine • {activeThread.timeLabel}
                        </span>
                      </div>
                    )}

                    {activeMessages.map((msg) => {
                      const isMe = msg.senderId === currentUser.id;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[85%] sm:max-w-md p-3 sm:p-3.5 rounded-2xl text-xs sm:text-sm leading-relaxed ${
                              isMe
                                ? 'bg-[#1C1917] text-[#FFFFFF] rounded-br-xs shadow-xs'
                                : 'bg-[#FAFAF9] text-[#1C1917] rounded-bl-xs border border-[#E7E5E4]'
                            }`}
                          >
                            {msg.text}
                          </div>
                          <span className="text-[9px] text-[#8B6845] mt-1 px-1 font-mono">
                            {msg.timeLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Formulaire de saisie */}
                  <form
                    onSubmit={handleSendMessage}
                    className="p-3 sm:p-4 border-t border-[#E7E5E4] flex items-center gap-2 bg-[#F9F6EE]/30"
                  >
                    <input
                      type="text"
                      value={draftMessage}
                      onChange={(e) => setDraftMessage(e.target.value)}
                      placeholder="Écrire votre message..."
                      className="flex-1 bg-[#FFFFFF] border border-[#E7E5E4] rounded-full px-4 py-2 text-xs sm:text-sm text-[#1C1917] placeholder-[#9E9B90] outline-none focus:border-[#A2482B] transition-colors"
                    />
                    <button
                      type="submit"
                      disabled={!draftMessage.trim() || isSending}
                      className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#A2482B] hover:bg-[#8B3A20] disabled:opacity-40 text-[#FFFFFF] flex items-center justify-center transition-colors shrink-0 cursor-pointer shadow-xs"
                      title="Envoyer"
                    >
                      <Send className="w-4 h-4 ml-0.5" />
                    </button>
                  </form>
                </>
              ) : (
                <div className="my-auto text-center p-8 space-y-2.5">
                  <MessageSquare className="w-8 h-8 text-stone-300 mx-auto" />
                  <p className="text-xs text-stone-500 font-medium max-w-xs mx-auto">
                    Sélectionnez une discussion ou explorez les Portraits de la communauté pour initier un échange.
                  </p>
                </div>
              )}
            </div>
          ) : (
            /* Vue détaillée de la demande sélectionnée sur desktop */
            <div className="hidden md:flex md:col-span-7 flex-col justify-between h-full bg-[#FAFAF9]/40 p-6 sm:p-8">
              {selectedRequest ? (
                <div className="max-w-md mx-auto w-full space-y-6 bg-white p-6 rounded-3xl border border-stone-200/80 shadow-sm my-auto">
                  <div className="flex items-center gap-4 pb-4 border-b border-stone-100">
                    <img
                      src={selectedRequest.senderAvatar || DEFAULT_AVATAR}
                      alt={selectedRequest.senderName}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = DEFAULT_AVATAR;
                      }}
                      className="w-14 h-14 rounded-full object-cover border-2 border-[#A2482B]/30"
                      loading="lazy"
                      decoding="async"
                    />
                    <div>
                      <h3 className="font-editorial text-lg font-bold text-stone-900">
                        {selectedRequest.senderName}
                      </h3>
                      <span className="inline-block mt-1 text-[10px] font-bold text-[#A2482B] bg-[#A2482B]/10 px-2 py-0.5 rounded-full">
                        {selectedRequest.motifLabel}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 block">
                      Message d'introduction & Démarche :
                    </span>
                    <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/60 text-xs sm:text-sm text-stone-800 leading-relaxed font-serif italic">
                      "{selectedRequest.message}"
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-stone-400 font-mono pt-1">
                      <Clock className="w-3 h-3" />
                      <span>Reçu {selectedRequest.timeLabel}</span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/50 text-[11px] text-amber-900 flex items-start gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-[#A2482B] shrink-0 mt-0.5" />
                    <span>
                      En acceptant cette invitation, un salon privé et sécurisé s’ouvrira instantanément pour poursuivre l'échange.
                    </span>
                  </div>

                  <div className="flex gap-2.5 pt-2">
                    <button
                      type="button"
                      disabled={processingInvitationId === selectedRequest.id}
                      onClick={() => void handleAcceptRequest(selectedRequest)}
                      className="flex-1 h-11 bg-[#A2482B] hover:bg-[#8B3A20] disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-md active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {processingInvitationId === selectedRequest.id
                          ? 'Ouverture...'
                          : "Accepter l'échange"}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={processingInvitationId === selectedRequest.id}
                      onClick={() => void handleDeclineRequest(selectedRequest.id)}
                      className="h-11 px-4 bg-white hover:bg-stone-100 disabled:opacity-50 text-stone-600 font-semibold text-xs rounded-xl border border-stone-200 transition-all active:scale-[0.98] cursor-pointer"
                    >
                      Décliner
                    </button>
                  </div>
                </div>
              ) : (
                <div className="my-auto text-center p-8 space-y-2">
                  <ShieldCheck className="w-8 h-8 text-stone-300 mx-auto" />
                  <p className="text-xs text-stone-500 font-medium">
                    Sélectionnez une demande dans la liste pour consulter les détails.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
