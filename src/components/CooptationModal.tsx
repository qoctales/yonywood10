import React, { useState } from 'react';
import { UserCheck, X, Check, ArrowRight, ShieldCheck, AlertCircle, LogIn } from 'lucide-react';
import { DOCUMENTARIES } from '../data/mockData';
import { resolveCanonicalSeriesId } from '../data/seriesRegistry';
import { useAuth } from '../services/authContext';
import { submitCooptation, CooptationProposedRole } from '../utils/communityGovernanceService';

interface CooptationModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultSeriesId?: string;
  onSuccess?: () => void;
}

export const CooptationModal: React.FC<CooptationModalProps> = ({
  isOpen,
  onClose,
  defaultSeriesId,
  onSuccess
}) => {
  const { currentUser, isAuthenticated, loginWithGoogle } = useAuth();
  const initialSeriesId = (defaultSeriesId ? (resolveCanonicalSeriesId(defaultSeriesId) || defaultSeriesId) : null) || DOCUMENTARIES[0]?.id || 'modernite-tradition';
  const [selectedSeriesId, setSelectedSeriesId] = useState(initialSeriesId);
  const [candidateName, setCandidateName] = useState('');
  const [candidateEmail, setCandidateEmail] = useState('');
  const [proposedRole, setProposedRole] = useState<CooptationProposedRole>('membre_coopte');
  const [motivation, setMotivation] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const currentSeries = DOCUMENTARIES.find(d => d.id === selectedSeriesId) || DOCUMENTARIES[0];

  const handleCloseModal = () => {
    setSubmitted(false);
    setErrorMsg(null);
    setCandidateName('');
    setCandidateEmail('');
    setMotivation('');
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!candidateName.trim() || isSubmitting) return;

    if (!isAuthenticated || !currentUser) {
      setErrorMsg('Veuillez vous connecter avec Google pour soumettre une cooptation.');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await submitCooptation({
        seriesId: selectedSeriesId,
        seriesTitle: currentSeries?.title || 'Série Yonywood',
        referentName: currentUser.name,
        referentAvatar: currentUser.avatarUrl,
        recommendedPersonName: candidateName.trim(),
        recommendedPersonEmail: candidateEmail.trim() || undefined,
        proposedRole,
        motivation:
          motivation.trim() ||
          "Recommandation basée sur la transmission et l'authenticité du récit.",
      });
      setSubmitted(true);
      onSuccess?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Impossible d'enregistrer cette cooptation."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0C0A09]/85 animate-in fade-in duration-200"
      onClick={handleCloseModal}
    >
      <div 
        className="relative w-full max-w-lg bg-[#1C1917] text-white rounded-3xl border border-white/25 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête sobre */}
        <div className="flex items-center justify-between p-5 border-b border-white/15 bg-[#0C0A09]/72">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#A2482B]/25 border border-[#A2482B]/50 flex items-center justify-center text-[#A2482B]">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#FFE7A3]">
                Recommandation & Filiation 2%
              </span>
              <h3 className="font-editorial text-lg font-bold text-white">
                Coopter un membre pour une série
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCloseModal}
            className="w-8 h-8 rounded-full bg-[#1C1917] hover:bg-[#A2482B] text-white flex items-center justify-center transition-colors cursor-pointer border border-white/20"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corps */}
        <div className="p-5 sm:p-6 overflow-y-auto">
          {!isAuthenticated || !currentUser ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-12 h-12 mx-auto rounded-full bg-[#A2482B]/20 border border-[#A2482B]/40 text-[#FFE7A3] flex items-center justify-center">
                <UserCheck className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h4 className="font-editorial text-lg font-bold text-white">
                  Connexion requise pour coopter
                </h4>
                <p className="text-xs text-white/75 max-w-sm mx-auto leading-relaxed">
                  Connectez-vous à votre compte Yonywood pour enregistrer officiellement votre recommandation et activer votre filiation de 2 %.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => void loginWithGoogle()}
                  className="px-5 py-2.5 rounded-full bg-[#A2482B] hover:bg-[#8A3B22] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-all"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Se connecter avec Google</span>
                </button>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/15 text-white/85 text-xs font-medium cursor-pointer transition-all"
                >
                  Fermer
                </button>
              </div>
            </div>
          ) : submitted ? (
            <div className="text-center py-8 space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 flex items-center justify-center">
                <Check className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h4 className="font-editorial text-xl font-bold text-white">
                  Recommandation enregistrée
                </h4>
                <p className="text-xs text-white/80 max-w-sm mx-auto leading-relaxed">
                  Votre proposition d'intégrer <strong className="text-white">{candidateName}</strong> à la série <strong className="text-[#FFE7A3]">{currentSeries?.title || 'Yonywood'}</strong> a été transmise aux responsables éditoriaux.
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-[#0C0A09]/72 border border-white/15 text-left text-xs text-white/80 space-y-1">
                <div className="flex items-center gap-1.5 text-white font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#FFE7A3]" />
                  <span>Règle de filiation économique :</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Dès validation par l'équipe Yonywood, vous bénéficierez d'une commission de filiation de 2 % sur toutes les transactions admissibles générées par ce membre dans cette série.
                </p>
              </div>

              <div className="pt-4">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-6 py-2.5 rounded-full bg-[#A2482B] hover:bg-[#8A3B22] text-white text-xs font-semibold cursor-pointer transition-all"
                >
                  Fermer
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Sélecteur de série */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/85 block">
                  Série cible de rattachement
                </label>
                <select
                  value={selectedSeriesId}
                  onChange={(e) => setSelectedSeriesId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0A09]/75 border border-white/20 text-white text-xs focus:outline-none focus:border-[#FFE7A3]"
                >
                  {DOCUMENTARIES.map(doc => (
                    <option key={doc.id} value={doc.id}>
                      {doc.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Nom du candidat */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/85 block">
                  Prénom et nom de la personne recommandée
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Mireille Houndé"
                  value={candidateName}
                  onChange={(e) => setCandidateName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0A09]/75 border border-white/20 text-white text-xs focus:outline-none focus:border-[#FFE7A3] placeholder:text-white/50"
                />
              </div>

              {/* Email / Contact */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/85 block">
                  Email ou numéro de contact
                </label>
                <input
                  type="text"
                  placeholder="Ex: mireille@exemple.com"
                  value={candidateEmail}
                  onChange={(e) => setCandidateEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0A09]/75 border border-white/20 text-white text-xs focus:outline-none focus:border-[#FFE7A3] placeholder:text-white/50"
                />
              </div>

              {/* Rôle suggéré */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/85 block">
                  Rôle envisagé pour cette personne
                </label>
                <select
                  value={proposedRole}
                  onChange={(e) => setProposedRole(e.target.value as CooptationProposedRole)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0C0A09]/75 border border-white/20 text-white text-xs focus:outline-none focus:border-[#FFE7A3]"
                >
                  <option value="membre_coopte">Membre coopté (témoignage et transmission)</option>
                  <option value="acteur_documentaire">Acteur documentaire (intervenant filmé clé)</option>
                  <option value="egerie">Effigie référente de thématique</option>
                  <option value="distributeur_communautaire">Distributeur & relais communautaire</option>
                </select>
              </div>

              {/* Motif / Argumentaire */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/85 block">
                  Pourquoi cette personne doit-elle rejoindre la série ?
                </label>
                <textarea
                  rows={3}
                  placeholder="Décrivez brièvement son histoire, ses savoir-faire ou sa légitimité à porter la parole..."
                  value={motivation}
                  onChange={(e) => setMotivation(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#0C0A09]/75 border border-white/20 text-white text-xs focus:outline-none focus:border-[#FFE7A3] placeholder:text-white/50 resize-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 rounded-full bg-[#0C0A09]/70 text-white/85 hover:text-white text-xs font-medium cursor-pointer"
                >
                  Annuler
                </button>

                <button
                  type="submit"
                  disabled={!candidateName.trim() || isSubmitting}
                  className="px-6 py-2 rounded-full bg-[#A2482B] hover:bg-[#8A3B22] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
                >
                  <span>{isSubmitting ? 'Envoi...' : 'Soumettre la cooptation'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
