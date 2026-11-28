import React, { useEffect, useState } from 'react';
import { Activity, ChevronDown, ChevronUp, Play, Volume2, X } from 'lucide-react';
import { AudioDiagnosticSnapshot, episodeVoiceReader } from '../../utils/episodeVoiceReader';

export const AudioDiagnosticOverlay: React.FC = () => {
  const [snap, setSnap] = useState<AudioDiagnosticSnapshot>(() =>
    episodeVoiceReader.getDiagnostics()
  );
  const [isMinimized, setIsMinimized] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    const unsubscribe = episodeVoiceReader.subscribeDiagnostics((next) => {
      setSnap(next);
    });
    return unsubscribe;
  }, []);

  if (isDismissed) {
    return (
      <button
        type="button"
        onClick={() => setIsDismissed(false)}
        className="fixed top-3 left-3 z-[90] px-2.5 py-1.5 rounded-xl bg-[#0C0A09]/85 text-[#F3C677] border border-white/15 backdrop-blur-md shadow-lg text-[11px] font-mono flex items-center gap-1.5 hover:bg-[#1C1917] transition-colors cursor-pointer"
        title="Ouvrir le moniteur audio"
      >
        <Activity className="w-3.5 h-3.5" />
        <span>Audio</span>
      </button>
    );
  }

  const stateBadgeClass =
    snap.audioContextState === 'running'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
      : snap.audioContextState === 'suspended' || snap.audioContextState === 'interrupted'
        ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
        : snap.audioContextState === 'closed'
          ? 'bg-red-500/20 text-red-300 border-red-400/40'
          : 'bg-stone-500/25 text-stone-300 border-white/15';

  const rmsPct = Math.min(100, Math.round(Math.min(1, snap.rmsLevel * 3.5) * 100));
  const peakPct = Math.min(100, Math.round(Math.min(1, snap.peakLevel * 1.4) * 100));
  const rawPeakPct = Math.min(100, Math.round(snap.rawSignalPeak * 100));

  if (isMinimized) {
    return (
      <div className="fixed top-3 left-3 z-[90] bg-[#0C0A09]/90 text-[#FAFAF9] border border-white/15 backdrop-blur-md rounded-xl shadow-xl px-2.5 py-1.5 flex items-center gap-2 font-mono text-[10.5px]">
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            snap.audioContextState === 'running'
              ? 'bg-emerald-400'
              : snap.audioContextState === 'suspended'
                ? 'bg-amber-400 animate-pulse'
                : 'bg-stone-400'
          }`}
        />
        <span className="text-[#F3C677] font-semibold">{snap.audioContextState}</span>
        <span className="text-stone-400">src:{snap.activeSourcesCount}</span>
        <span className="text-stone-300">{snap.dbLevel.toFixed(0)}dB</span>
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="p-0.5 text-stone-300 hover:text-white cursor-pointer"
          aria-label="Déplier le diagnostic audio"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed top-3 left-3 z-[90] w-[280px] sm:w-[310px] bg-[#0C0A09]/92 text-[#FAFAF9] border border-white/15 backdrop-blur-md rounded-2xl shadow-2xl p-3 font-mono text-[11px] leading-snug select-text">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
        <div className="flex items-center gap-1.5 min-w-0">
          <Activity className="w-3.5 h-3.5 text-[#F3C677] shrink-0" />
          <span className="font-semibold text-[#FAFAF9] truncate">Audio Diagnostic</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            className="p-1 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer"
            title="Réduire"
            aria-label="Réduire"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsDismissed(true)}
            className="p-1 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer"
            title="Fermer"
            aria-label="Fermer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* AudioContext + Active Sources */}
      <div className="grid grid-cols-2 gap-1.5 py-2 border-b border-white/10">
        <div className="bg-white/5 rounded-lg p-1.5">
          <div className="text-[9.5px] text-stone-400 uppercase">AudioContext</div>
          <div className="mt-0.5 flex items-center gap-1">
            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${stateBadgeClass}`}>
              {snap.audioContextState}
            </span>
          </div>
          <div className="mt-1 text-[9.5px] text-stone-400">
            {snap.sampleRate ? `${snap.sampleRate} Hz` : '—'} • t={snap.currentTime}s
          </div>
        </div>

        <div className="bg-white/5 rounded-lg p-1.5">
          <div className="text-[9.5px] text-stone-400 uppercase">Sources actives</div>
          <div className="mt-0.5 text-sm font-bold text-[#F3C677]">
            {snap.activeSourcesCount}
            <span className="ml-1.5 text-[10px] font-normal text-stone-300">
              ({snap.playbackPath})
            </span>
          </div>
          <div className="mt-0.5 text-[9.5px] text-stone-400 truncate">
            fmt: {snap.streamFormat}
          </div>
        </div>
      </div>

      {/* Volume & Signal Meters */}
      <div className="py-2 space-y-1.5 border-b border-white/10">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-stone-400 flex items-center gap-1">
            <Volume2 className="w-3 h-3 text-[#F3C677]" />
            Sortie (Analyser)
          </span>
          <span className="text-stone-200 tabular-nums">
            {snap.dbLevel <= -89 ? '-∞' : snap.dbLevel.toFixed(1)} dBFS
          </span>
        </div>

        <div className="relative h-2.5 w-full rounded-md bg-white/10 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 via-[#F3C677] to-[#A2482B] transition-[width] duration-75"
            style={{ width: `${rmsPct}%` }}
          />
          {peakPct > 0 && (
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white"
              style={{ left: `calc(${peakPct}% - 1px)` }}
            />
          )}
        </div>

        <div className="flex items-center justify-between text-[9.5px] text-stone-400 tabular-nums">
          <span>Entrée brute: {rawPeakPct}%</span>
          <span>
            {snap.chunksReceived} ch • {(snap.bytesReceived / 1024).toFixed(1)} KB
          </span>
        </div>
      </div>

      {/* Status + HTML Audio state + Errors */}
      <div className="pt-2 space-y-1">
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="text-stone-400">État:</span>
          <span className="text-stone-100 truncate">{snap.statusText}</span>
        </div>

        {snap.hasHtmlAudio && (
          <div className="text-[9.5px] text-amber-300">
            HTMLAudio: {snap.htmlAudioPaused ? 'paused' : 'playing'} • vol={snap.htmlAudioVolume} •{' '}
            {snap.htmlAudioMuted ? 'MUTED' : 'unmuted'}
          </div>
        )}

        {snap.lastError && (
          <div className="p-1.5 rounded-lg bg-red-500/15 border border-red-400/30 text-red-200 text-[10px] break-words">
            {snap.lastError}
          </div>
        )}

        {/* Quick diagnostic actions */}
        <div className="pt-1.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              episodeVoiceReader.resumeAudioContext();
            }}
            className="flex-1 py-1 px-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-semibold transition-colors cursor-pointer"
          >
            Resume Ctx
          </button>
          <button
            type="button"
            onClick={() => {
              episodeVoiceReader.playTestTone();
            }}
            className="flex-1 py-1 px-2 rounded-lg bg-[#A2482B] hover:bg-[#8A3B22] text-white text-[10px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
          >
            <Play className="w-2.5 h-2.5 fill-white" />
            <span>Test 440Hz</span>
          </button>
        </div>
      </div>
    </div>
  );
};
