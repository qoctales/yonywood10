// Lecteur vocal naturel pour la lecture des synopsis (Niveau 1) et questions d'épisodes (Niveau 2) via /api/tts

export type VoiceReaderMode = 'episode' | 'synopsis' | 'trailer' | 'presentation';

export interface EpisodeVoicePayload {
  mode?: VoiceReaderMode;
  voiceName?: string;
  synopsis?: string;
  episodeLabel?: string;
  episodeTitle?: string;
  question?: string;
  onLoadStart?: () => void;
  onStart?: () => void;
  onProgress?: (overallProgress: number, questionProgress: number) => void;
  onEnd?: () => void;
  onError?: (message?: string) => void;
}

export type AudioPlaybackPath =
  | 'idle'
  | 'cache-webaudio'
  | 'cache-htmlaudio'
  | 'pcm-stream'
  | 'unary-fallback'
  | 'test-tone';

export interface AudioDiagnosticSnapshot {
  audioContextState: AudioContextState | 'uninitialized';
  sampleRate: number | null;
  currentTime: number;
  baseLatencyMs: number | null;
  activeSourcesCount: number;
  hasHtmlAudio: boolean;
  htmlAudioMuted: boolean;
  htmlAudioVolume: number;
  htmlAudioPaused: boolean;
  playbackPath: AudioPlaybackPath;
  streamFormat: string;
  rmsLevel: number;
  peakLevel: number;
  dbLevel: number;
  rawSignalPeak: number;
  chunksReceived: number;
  bytesReceived: number;
  statusText: string;
  lastError: string | null;
  updatedAt: number;
}

const PRONUNCIATION_HINT =
  'Prononcer « Gbadoo » / « Gbadou » avec le son consonantique africain lié « gb » comme au début du nom ivoirien « Gbagbo » (jamais « gué-ba-dou » ni « jé-ba-dou ») et la fin bien en « dou ». Prononcer « Vodoun » avec le son « ou », « Duocumentaires » comme « Duo-cumentaires », et le mot anglais « Rays » comme « Days » (/reɪz/).';

const NATURAL_DOCUMENTARY_MALE_STYLE =
  `Grosse voix d'homme noir africain francophone, timbre très grave de baryton-basse puissant, naturellement chaud, posé, profond et organique, narration documentaire intimiste au phrasé fluide, respiré et sans aucune intonation robotique ni accent occidental artificiel. Annoncer d'abord le numéro et le titre de l'épisode avec clarté, marquer une vraie pause silencieuse d'environ une seconde après le titre, puis lire la question avec calme et profondeur. ${PRONUNCIATION_HINT}`;

const NATURAL_SYNOPSIS_MALE_STYLE =
  `Grosse voix d'homme noir africain francophone, timbre très grave de baryton-basse puissant, naturellement chaud, posé, profond et organique, narration documentaire intimiste au phrasé fluide, respiré et sans aucune intonation robotique ni accent occidental artificiel. ${PRONUNCIATION_HINT}`;

const NATURAL_PRESENTATION_MALE_STYLE =
  `Grosse voix d'homme noir africain francophone, timbre très grave de baryton-basse puissant, naturellement chaud, posé, profond et organique, narration documentaire intimiste au phrasé fluide, respiré et sans aucune intonation robotique ni accent occidental artificiel. Annoncer d'abord le titre avec clarté et solennité, marquer une vraie pause silencieuse d'environ une seconde après le titre, puis lire le texte de présentation avec calme, chaleur et profondeur. ${PRONUNCIATION_HINT}`;

const STYLE_BY_MODE: Record<VoiceReaderMode, string> = {
  episode: NATURAL_DOCUMENTARY_MALE_STYLE,
  synopsis: NATURAL_SYNOPSIS_MALE_STYLE,
  trailer: NATURAL_SYNOPSIS_MALE_STYLE,
  presentation: NATURAL_PRESENTATION_MALE_STYLE,
};

const VOICE_BY_MODE: Record<VoiceReaderMode, string> = {
  episode: 'Algenib',
  synopsis: 'Algenib',
  trailer: 'Algenib',
  presentation: 'Algenib',
};

const MAX_CLIENT_AUDIO_CACHE = 64;

function cleanSpokenSegment(text?: string): string {
  return (text || '')
    .trim()
    .replace(/[«»"]/g, '')
    .replace(/\bgbadoo\b/gi, 'Gbadou')
    .replace(/\bvodun\b/gi, 'Vodoun')
    .replace(/\bduocumentaires\b/gi, 'Duo-cumentaires')
    .replace(/\s+/g, ' ');
}

function buildSpokenParts(payload: EpisodeVoicePayload, mode: VoiceReaderMode): {
  text: string;
  questionStartRatio: number;
} {
  if (mode === 'presentation') {
    const title = cleanSpokenSegment(payload.episodeTitle);
    const body = cleanSpokenSegment(payload.synopsis || payload.question);
    const fullText = title && body
      ? `${title}.\n\n...\n\n${body}`
      : [title, body].filter(Boolean).join(' ');
    const prefixWeight = title ? title.length + 14 : 0;
    const totalWeight = prefixWeight + body.length;
    return {
      text: fullText,
      questionStartRatio: title && body ? Math.min(0.6, prefixWeight / Math.max(1, totalWeight)) : 0,
    };
  }

  if (mode === 'synopsis' || mode === 'trailer') {
    return {
      text: cleanSpokenSegment(payload.synopsis || payload.question),
      questionStartRatio: 0,
    };
  }

  const prefixParts: string[] = [];
  const epLabel = cleanSpokenSegment(payload.episodeLabel);
  const epTitle = cleanSpokenSegment(payload.episodeTitle);
  const epQuestion = cleanSpokenSegment(payload.question);

  if (epLabel && epTitle) {
    prefixParts.push(`${epLabel}, ${epTitle}.`);
  } else if (epLabel) {
    prefixParts.push(`${epLabel}.`);
  } else if (epTitle) {
    prefixParts.push(`${epTitle}.`);
  }

  const prefixText = prefixParts.join(' ');
  const fullText = prefixText && epQuestion
    ? `${prefixText}\n\n...\n\n${epQuestion}`
    : [prefixText, epQuestion].filter(Boolean).join(' ');

  if (!prefixText || !epQuestion) {
    return {
      text: fullText,
      questionStartRatio: 0,
    };
  }

  // Tenir compte de la pause d'environ 1 seconde après le titre avant d'animer le texte de la question
  const prefixWeight = prefixText.length + 14;
  const totalWeight = prefixWeight + epQuestion.length;
  return {
    text: fullText,
    questionStartRatio: Math.min(0.68, prefixWeight / Math.max(1, totalWeight)),
  };
}

interface ResolvedVoiceRequest {
  mode: VoiceReaderMode;
  voiceName: string;
  text: string;
  style: string;
  cacheKey: string;
  questionStartRatio: number;
}

class QuotaExhaustedError extends Error {
  constructor(message = 'Quota vocal Gemini saturé') {
    super(message);
    this.name = 'QuotaExhaustedError';
  }
}

function buildWavBlobFromPcmChunks(
  chunks: Uint8Array[],
  sampleRate = 24000,
  channels = 1,
  bitsPerSample = 16
): Blob {
  const totalBytes = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, totalBytes, true);

  return new Blob([header, ...chunks], { type: 'audio/wav' });
}

function isWavBuffer(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength > 44 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x41 && // A
    bytes[10] === 0x56 && // V
    bytes[11] === 0x45 // E
  );
}

function decodeTextSnippet(bytes: Uint8Array, maxBytes = 512): string {
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(
      bytes.subarray(0, Math.min(bytes.byteLength, maxBytes))
    );
  } catch {
    return '';
  }
}

type NormalizedAudioResult =
  | { kind: 'blob'; blob: Blob }
  | { kind: 'error'; message: string; canRetryUnary: boolean };

function normalizeAudioBuffer(
  buffer: ArrayBuffer,
  contentType = '',
  isRawPcm = false
): NormalizedAudioResult {
  const mime = contentType.split(';')[0].trim().toLowerCase();

  if (buffer.byteLength < 4) {
    return {
      kind: 'error',
      message: 'Flux audio vide reçu du service vocal.',
      canRetryUnary: true,
    };
  }

  const bytes = new Uint8Array(buffer);

  if (isWavBuffer(bytes)) {
    return { kind: 'blob', blob: new Blob([buffer], { type: 'audio/wav' }) };
  }

  if (
    mime === 'audio/mpeg' ||
    mime === 'audio/mp3' ||
    mime === 'audio/ogg' ||
    mime === 'audio/mp4' ||
    mime === 'audio/aac' ||
    mime === 'audio/webm' ||
    mime === 'audio/flac'
  ) {
    return { kind: 'blob', blob: new Blob([buffer], { type: mime }) };
  }

  // Détecter explicitement JSON ou HTML (en évitant les faux positifs sur du PCM brut)
  if (!isRawPcm || mime.includes('json') || mime.includes('html') || mime.includes('text/')) {
    const snippet = decodeTextSnippet(bytes).trimStart();
    if (mime.includes('application/json') || snippet.startsWith('{') || snippet.startsWith('[')) {
      try {
        const fullText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        const parsed = JSON.parse(fullText);
        const errMsg =
          typeof parsed?.error === 'string' && parsed.error.trim()
            ? parsed.error.trim()
            : typeof parsed?.message === 'string' && parsed.message.trim()
              ? parsed.message.trim()
              : 'La lecture vocale est momentanément indisponible.';
        return { kind: 'error', message: errMsg, canRetryUnary: false };
      } catch {
        // pas du JSON valide
      }
    }

    if (
      mime.includes('text/html') ||
      /^<!doctype\s+html/i.test(snippet) ||
      /^<html[\s>]/i.test(snippet) ||
      /^<head[\s>]/i.test(snippet)
    ) {
      return {
        kind: 'error',
        message: 'Le service vocal nécessite le serveur actif et une clé Gemini configurée.',
        canRetryUnary: true,
      };
    }
  }

  const evenLen = bytes.byteLength - (bytes.byteLength % 2);
  if (evenLen < 120) {
    return {
      kind: 'error',
      message: `Flux audio incomplet (${buffer.byteLength} octets).`,
      canRetryUnary: true,
    };
  }

  return {
    kind: 'blob',
    blob: buildWavBlobFromPcmChunks([bytes.subarray(0, evenLen)]),
  };
}

function measureAudioBufferPeak(audioBuffer: AudioBuffer): number {
  let maxPeak = 0;
  for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    const step = Math.max(1, Math.floor(data.length / 4096));
    for (let i = 0; i < data.length; i += step) {
      const abs = Math.abs(data[i]);
      if (abs > maxPeak) maxPeak = abs;
    }
  }
  return maxPeak;
}

class EpisodeVoiceReader {
  private sessionId = 0;
  private activeAudio: HTMLAudioElement | null = null;
  private activeStreamReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private activeSources: AudioBufferSourceNode[] = [];
  private activeOscillators: OscillatorNode[] = [];
  private activeRafId: number | null = null;
  private diagRafId: number | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private meterSamples: Float32Array<ArrayBuffer> | null = null;
  private urlCache = new Map<string, string>();
  private inFlightRequests = new Map<string, Promise<string>>();
  private quotaCooldownUntil = 0;

  private getEndpointUrl(path: '/api/tts' | '/api/tts-stream'): string {
    const rawBase =
      typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_BASE_URL
        ? String((import.meta as any).env.VITE_API_BASE_URL).trim().replace(/\/+$/, '')
        : '';
    return rawBase ? `${rawBase}${path}` : path;
  }

  private diagListeners = new Set<(snap: AudioDiagnosticSnapshot) => void>();
  private playbackPath: AudioPlaybackPath = 'idle';
  private streamFormat = '—';
  private rmsLevel = 0;
  private peakLevel = 0;
  private dbLevel = -90;
  private rawSignalPeak = 0;
  private chunksReceived = 0;
  private bytesReceived = 0;
  private statusText = 'Prêt';
  private lastError: string | null = null;

  isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      (typeof Audio !== 'undefined' ||
        typeof window.AudioContext !== 'undefined' ||
        typeof (window as any).webkitAudioContext !== 'undefined')
    );
  }

  getDiagnostics(): AudioDiagnosticSnapshot {
    const ctx = this.audioCtx;
    const htmlAudio = this.activeAudio;
    const activeSourcesCount =
      this.activeSources.length +
      this.activeOscillators.length +
      (htmlAudio && !htmlAudio.paused && !htmlAudio.ended ? 1 : 0);

    return {
      audioContextState: ctx ? ctx.state : 'uninitialized',
      sampleRate: ctx ? ctx.sampleRate : null,
      currentTime: ctx ? Number(ctx.currentTime.toFixed(2)) : 0,
      baseLatencyMs:
        ctx && typeof (ctx as any).baseLatency === 'number'
          ? Math.round((ctx as any).baseLatency * 1000)
          : null,
      activeSourcesCount,
      hasHtmlAudio: Boolean(htmlAudio),
      htmlAudioMuted: htmlAudio ? htmlAudio.muted : false,
      htmlAudioVolume: htmlAudio ? htmlAudio.volume : 1,
      htmlAudioPaused: htmlAudio ? htmlAudio.paused : true,
      playbackPath: this.playbackPath,
      streamFormat: this.streamFormat,
      rmsLevel: this.rmsLevel,
      peakLevel: this.peakLevel,
      dbLevel: this.dbLevel,
      rawSignalPeak: this.rawSignalPeak,
      chunksReceived: this.chunksReceived,
      bytesReceived: this.bytesReceived,
      statusText: this.statusText,
      lastError: this.lastError,
      updatedAt: Date.now(),
    };
  }

  subscribeDiagnostics(listener: (snap: AudioDiagnosticSnapshot) => void): () => void {
    this.diagListeners.add(listener);
    listener(this.getDiagnostics());
    this.ensureDiagLoop();
    return () => {
      this.diagListeners.delete(listener);
      if (this.diagListeners.size === 0 && this.diagRafId !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(this.diagRafId);
        this.diagRafId = null;
      }
    };
  }

  private emitDiagnostics() {
    if (this.diagListeners.size === 0) return;
    const snap = this.getDiagnostics();
    for (const listener of this.diagListeners) {
      listener(snap);
    }
  }

  private sampleMeterLevels() {
    const analyser = this.analyser;
    const ctx = this.audioCtx;
    if (!analyser || !ctx || ctx.state !== 'running') {
      this.rmsLevel = Math.max(0, this.rmsLevel * 0.8);
      this.peakLevel = Math.max(0, this.peakLevel * 0.85);
      this.dbLevel = this.rmsLevel > 0.0001 ? 20 * Math.log10(this.rmsLevel) : -90;
      return;
    }

    if (!this.meterSamples || this.meterSamples.length !== analyser.fftSize) {
      this.meterSamples = new Float32Array(analyser.fftSize);
    }
    analyser.getFloatTimeDomainData(this.meterSamples);

    let sumSq = 0;
    let instantPeak = 0;
    for (let i = 0; i < this.meterSamples.length; i++) {
      const s = this.meterSamples[i];
      sumSq += s * s;
      const abs = Math.abs(s);
      if (abs > instantPeak) instantPeak = abs;
    }

    const rms = Math.sqrt(sumSq / Math.max(1, this.meterSamples.length));
    this.rmsLevel = rms;
    this.peakLevel = Math.max(instantPeak, this.peakLevel * 0.92);
    this.dbLevel = rms > 0.00005 ? Math.max(-90, Math.min(0, 20 * Math.log10(rms))) : -90;
  }

  private ensureDiagLoop() {
    if (typeof window === 'undefined' || this.diagListeners.size === 0) return;
    if (this.diagRafId !== null) return;

    let lastTick = 0;
    const loop = (now: number) => {
      if (this.diagListeners.size === 0) {
        this.diagRafId = null;
        return;
      }
      if (now - lastTick >= 60) {
        lastTick = now;
        this.sampleMeterLevels();
        this.emitDiagnostics();
      }
      this.diagRafId = window.requestAnimationFrame(loop);
    };
    this.diagRafId = window.requestAnimationFrame(loop);
  }

  private attachAudioContextListeners(ctx: AudioContext) {
    ctx.onstatechange = () => {
      this.emitDiagnostics();
    };
  }

  private ensureAnalyser(ctx: AudioContext): AnalyserNode {
    if (!this.analyser || this.analyser.context !== ctx) {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.72;
      analyser.connect(ctx.destination);
      this.analyser = analyser;
      this.meterSamples = new Float32Array(analyser.fftSize);
    }
    return this.analyser;
  }

  private getOrUnlockAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      this.audioCtx = new AudioCtx();
      this.analyser = null;
      this.attachAudioContextListeners(this.audioCtx);
    }
    this.ensureAnalyser(this.audioCtx);
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx
        .resume()
        .then(() => this.emitDiagnostics())
        .catch(() => {
          // ignore resume errors
        });
    }
    this.emitDiagnostics();
    return this.audioCtx;
  }

  async resumeAudioContext(): Promise<AudioContextState | 'uninitialized'> {
    const ctx = this.getOrUnlockAudioContext();
    if (!ctx) return 'uninitialized';
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    this.emitDiagnostics();
    return ctx.state;
  }

  async playTestTone(): Promise<void> {
    const ctx = this.getOrUnlockAudioContext();
    if (!ctx) {
      this.lastError = 'AudioContext indisponible sur cet appareil.';
      this.emitDiagnostics();
      return;
    }
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    const dest = this.ensureAnalyser(ctx);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, ctx.currentTime);

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.38);

    osc.connect(gain);
    gain.connect(dest);

    this.playbackPath = 'test-tone';
    this.streamFormat = '440Hz sine';
    this.rawSignalPeak = 0.18;
    this.statusText = 'Signal test 440Hz actif...';
    this.lastError = null;
    this.activeOscillators.push(osc);
    this.emitDiagnostics();

    osc.onended = () => {
      this.activeOscillators = this.activeOscillators.filter((o) => o !== osc);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // ignore disconnect errors
      }
      if (this.playbackPath === 'test-tone') {
        this.playbackPath = 'idle';
        this.statusText = 'Test 440Hz terminé';
      }
      this.emitDiagnostics();
    };

    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.4);
  }

  private resolveRequest(payload: EpisodeVoicePayload): ResolvedVoiceRequest | null {
    const mode: VoiceReaderMode = payload.mode ?? 'episode';
    const { text, questionStartRatio } = buildSpokenParts(payload, mode);
    if (!text) return null;

    const voiceName = payload.voiceName || VOICE_BY_MODE[mode];
    const style = STYLE_BY_MODE[mode];
    const cacheKey = `v4::${voiceName}::${text}`;
    return { mode, voiceName, text, style, cacheKey, questionStartRatio };
  }

  private toQuestionProgress(overall: number, questionStartRatio: number): number {
    const clamped = Math.min(1, Math.max(0, overall));
    if (questionStartRatio <= 0) return clamped;
    if (clamped <= questionStartRatio) return 0;
    return Math.min(1, Math.max(0, (clamped - questionStartRatio) / (1 - questionStartRatio)));
  }

  private stopProgressLoop() {
    if (this.activeRafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.activeRafId);
      this.activeRafId = null;
    }
  }

  hasCached(payload: EpisodeVoicePayload): boolean {
    const resolved = this.resolveRequest(payload);
    return resolved ? this.urlCache.has(resolved.cacheKey) : false;
  }

  private setCachedUrl(key: string, objectUrl: string) {
    const prev = this.urlCache.get(key);
    if (prev && prev !== objectUrl) {
      URL.revokeObjectURL(prev);
    }
    if (this.urlCache.size >= MAX_CLIENT_AUDIO_CACHE) {
      const oldestKey = this.urlCache.keys().next().value;
      if (oldestKey) {
        const oldUrl = this.urlCache.get(oldestKey);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        this.urlCache.delete(oldestKey);
      }
    }
    this.urlCache.set(key, objectUrl);
  }

  private evictCachedUrl(key: string) {
    const existing = this.urlCache.get(key);
    if (existing) {
      URL.revokeObjectURL(existing);
      this.urlCache.delete(key);
    }
  }

  private async extractErrorMessage(response: Response): Promise<string> {
    let errorMessage = `La lecture vocale est momentanément indisponible (HTTP ${response.status}).`;
    try {
      const errorBody = await response.json();
      if (errorBody?.code === 'QUOTA_EXHAUSTED') {
        this.quotaCooldownUntil = Date.now() + 5 * 60 * 1000;
        return errorBody?.error || 'Quota vocal Gemini temporairement saturé.';
      }
      if (typeof errorBody?.error === 'string' && errorBody.error.trim()) {
        errorMessage = errorBody.error.trim();
      }
    } catch {
      // ignore non-JSON error responses
    }
    return errorMessage;
  }

  private fetchAndCacheAudio(
    text: string,
    style: string,
    voiceName: string,
    cacheKey: string,
    cacheOnly = false
  ): Promise<string> {
    const cachedUrl = this.urlCache.get(cacheKey);
    if (cachedUrl) {
      return Promise.resolve(cachedUrl);
    }

    const existing = this.inFlightRequests.get(cacheKey);
    if (existing) {
      return existing;
    }

    const promise = (async () => {
      const response = await fetch(this.getEndpointUrl('/api/tts'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          style,
          voiceName,
          cacheOnly,
        }),
      });

      if (response.status === 204 || response.status === 429) {
        if (response.status === 429) {
          this.quotaCooldownUntil = Date.now() + 5 * 60 * 1000;
        }
        throw new QuotaExhaustedError();
      }

      if (!response.ok) {
        const message = await this.extractErrorMessage(response);
        throw new Error(message);
      }

      const contentType = response.headers.get('Content-Type') || '';
      const rawBuffer = await response.arrayBuffer();
      const normalized = normalizeAudioBuffer(rawBuffer, contentType, false);
      if (normalized.kind === 'error') {
        throw new Error(normalized.message);
      }

      const objectUrl = URL.createObjectURL(normalized.blob);
      this.setCachedUrl(cacheKey, objectUrl);
      return objectUrl;
    })().finally(() => {
      this.inFlightRequests.delete(cacheKey);
    });

    this.inFlightRequests.set(cacheKey, promise);
    return promise;
  }

  preload(payload: EpisodeVoicePayload, options?: { cacheOnly?: boolean }) {
    const cacheOnly = Boolean(options?.cacheOnly);
    if (!this.isSupported() || typeof fetch === 'undefined') return;
    if (!cacheOnly && Date.now() < this.quotaCooldownUntil) return;

    const resolved = this.resolveRequest(payload);
    if (!resolved) return;

    if (this.urlCache.has(resolved.cacheKey) || this.inFlightRequests.has(resolved.cacheKey)) {
      return;
    }

    this.fetchAndCacheAudio(
      resolved.text,
      resolved.style,
      resolved.voiceName,
      resolved.cacheKey,
      cacheOnly
    ).catch(() => {
      // Préchargement silencieux : erreur gérée uniquement sur action utilisateur
    });
  }

  private cleanupPlayback() {
    this.stopProgressLoop();
    if (this.activeStreamReader) {
      try {
        this.activeStreamReader.cancel().catch(() => {});
      } catch {
        // ignore cancel errors
      }
      this.activeStreamReader = null;
    }

    if (this.activeSources.length > 0) {
      for (const src of this.activeSources) {
        try {
          src.onended = null;
          src.stop();
          src.disconnect();
        } catch {
          // ignore node teardown errors
        }
      }
      this.activeSources = [];
    }

    if (this.activeAudio) {
      try {
        this.activeAudio.onplay = null;
        this.activeAudio.onended = null;
        this.activeAudio.onerror = null;
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
      } catch {
        // ignore audio teardown errors
      }
      this.activeAudio = null;
    }
    this.emitDiagnostics();
  }

  stop() {
    this.sessionId += 1;
    this.cleanupPlayback();
    this.playbackPath = 'idle';
    this.statusText = 'Arrêté';
    this.emitDiagnostics();
  }

  private async playDecodedBuffer(
    audioBuffer: AudioBuffer,
    ctx: AudioContext,
    questionStartRatio: number,
    activeSession: number,
    payload: EpisodeVoicePayload
  ) {
    if (this.sessionId !== activeSession) return;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (this.sessionId !== activeSession) return;

    const dest = this.ensureAnalyser(ctx);
    const peak = measureAudioBufferPeak(audioBuffer);
    this.rawSignalPeak = Math.max(this.rawSignalPeak, peak);
    this.playbackPath = 'cache-webaudio';
    this.statusText = `Lecture WebAudio (${audioBuffer.duration.toFixed(1)}s)`;

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(dest);
    this.activeSources.push(source);

    const duration = Math.max(0.15, audioBuffer.duration);
    const originTime = ctx.currentTime + 0.015;
    let lastOverall = 0;

    const startLoop = () => {
      this.stopProgressLoop();
      const tick = () => {
        if (this.sessionId !== activeSession) return;
        const elapsed = Math.max(0, ctx.currentTime - originTime);
        const nextOverall = Math.min(1, Math.max(lastOverall, elapsed / duration));
        lastOverall = nextOverall;
        payload.onProgress?.(nextOverall, this.toQuestionProgress(nextOverall, questionStartRatio));
        if (elapsed < duration) {
          this.activeRafId = window.requestAnimationFrame(tick);
        }
      };
      this.activeRafId = window.requestAnimationFrame(tick);
    };

    source.onended = () => {
      if (this.sessionId !== activeSession) return;
      this.stopProgressLoop();
      payload.onProgress?.(1, 1);
      this.cleanupPlayback();
      this.playbackPath = 'idle';
      this.statusText = 'Lecture terminée';
      this.emitDiagnostics();
      payload.onEnd?.();
    };

    source.start(originTime);
    this.emitDiagnostics();
    payload.onStart?.();
    startLoop();
  }

  private async playAudioUrl(
    audioUrl: string,
    questionStartRatio: number,
    activeSession: number,
    payload: EpisodeVoicePayload,
    ctx: AudioContext | null
  ): Promise<void> {
    if (ctx) {
      try {
        const res = await fetch(audioUrl);
        const rawBuf = await res.arrayBuffer();
        this.bytesReceived = rawBuf.byteLength;
        this.chunksReceived = Math.max(1, this.chunksReceived);
        if (this.sessionId !== activeSession) return;
        const decoded = await ctx.decodeAudioData(rawBuf);
        if (this.sessionId !== activeSession) return;
        await this.playDecodedBuffer(decoded, ctx, questionStartRatio, activeSession, payload);
        return;
      } catch {
        if (this.sessionId !== activeSession) return;
      }
    }

    await new Promise<void>((resolve, reject) => {
      const audio = new Audio(audioUrl);
      audio.preload = 'auto';
      this.activeAudio = audio;
      this.playbackPath = 'cache-htmlaudio';
      this.statusText = 'Lecture HTMLAudio...';
      this.emitDiagnostics();

      let didNotifyStart = false;
      let lastOverall = 0;
      let settled = false;

      const startLoop = () => {
        this.stopProgressLoop();
        const tick = () => {
          if (this.sessionId !== activeSession || this.activeAudio !== audio) return;
          const dur = audio.duration;
          if (Number.isFinite(dur) && dur > 0) {
            const nextOverall = Math.min(1, Math.max(lastOverall, audio.currentTime / dur));
            lastOverall = nextOverall;
            payload.onProgress?.(nextOverall, this.toQuestionProgress(nextOverall, questionStartRatio));
          }
          if (!audio.paused && !audio.ended) {
            this.activeRafId = window.requestAnimationFrame(tick);
          }
        };
        this.activeRafId = window.requestAnimationFrame(tick);
      };

      const notifyStart = () => {
        if (!didNotifyStart && this.sessionId === activeSession) {
          didNotifyStart = true;
          this.emitDiagnostics();
          payload.onStart?.();
          startLoop();
        }
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      audio.onplay = notifyStart;

      audio.onended = () => {
        if (this.sessionId !== activeSession) return;
        this.stopProgressLoop();
        payload.onProgress?.(1, 1);
        this.cleanupPlayback();
        this.playbackPath = 'idle';
        this.statusText = 'Lecture terminée';
        this.emitDiagnostics();
        payload.onEnd?.();
      };

      audio.onerror = () => {
        if (this.sessionId !== activeSession) {
          if (!settled) {
            settled = true;
            resolve();
          }
          return;
        }
        this.cleanupPlayback();
        if (!settled) {
          settled = true;
          reject(new Error('Impossible de lire le fichier audio.'));
        } else {
          payload.onError?.('Impossible de lire le fichier audio.');
        }
      };

      audio
        .play()
        .then(() => {
          notifyStart();
        })
        .catch((err) => {
          this.cleanupPlayback();
          if (!settled) {
            settled = true;
            reject(err);
          }
        });
    });
  }

  private async playStreamingPcm(
    response: Response,
    resolved: ResolvedVoiceRequest,
    activeSession: number,
    payload: EpisodeVoicePayload,
    ctx: AudioContext
  ): Promise<boolean> {
    if (!response.body) return false;

    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    const dest = this.ensureAnalyser(ctx);
    const reader = response.body.getReader();
    this.activeStreamReader = reader;
    this.playbackPath = 'pcm-stream';
    this.statusText = 'Réception flux PCM...';
    this.emitDiagnostics();

    const collectedChunks: Uint8Array[] = [];
    let carryByte: number | null = null;
    let nextStartTime = ctx.currentTime + 0.025;
    let playbackOriginTime = 0;
    let didNotifyStart = false;
    let streamEnded = false;
    let finalDuration = 0;
    let lastOverall = 0;
    let lastSource: AudioBufferSourceNode | null = null;
    const estimatedDurationSec = Math.max(2.0, resolved.text.length / 13.5);

    const startLoop = () => {
      this.stopProgressLoop();
      const tick = () => {
        if (this.sessionId !== activeSession) return;
        const elapsed = Math.max(0, ctx.currentTime - playbackOriginTime);
        let rawOverall = 0;
        if (streamEnded && finalDuration > 0) {
          rawOverall = Math.min(1, elapsed / finalDuration);
        } else {
          const dynamicHorizon = Math.max(
            estimatedDurationSec,
            nextStartTime - playbackOriginTime + 0.35
          );
          rawOverall = Math.min(0.92, elapsed / dynamicHorizon);
        }
        lastOverall = Math.max(lastOverall, rawOverall);
        payload.onProgress?.(
          lastOverall,
          this.toQuestionProgress(lastOverall, resolved.questionStartRatio)
        );
        this.activeRafId = window.requestAnimationFrame(tick);
      };
      this.activeRafId = window.requestAnimationFrame(tick);
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (this.sessionId !== activeSession) {
          return true;
        }
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        this.chunksReceived += 1;
        this.bytesReceived += value.byteLength;
        collectedChunks.push(value);

        // Aligner sur un nombre pair d'octets (PCM 16 bits = 2 octets/échantillon)
        let bytesToDecode: Uint8Array;
        if (carryByte !== null) {
          bytesToDecode = new Uint8Array(value.byteLength + 1);
          bytesToDecode[0] = carryByte;
          bytesToDecode.set(value, 1);
          carryByte = null;
        } else {
          bytesToDecode = value;
        }

        if (bytesToDecode.byteLength % 2 !== 0) {
          carryByte = bytesToDecode[bytesToDecode.byteLength - 1];
          bytesToDecode = bytesToDecode.subarray(0, bytesToDecode.byteLength - 1);
        }

        const sampleCount = bytesToDecode.byteLength / 2;
        if (sampleCount === 0) continue;

        const float32 = new Float32Array(sampleCount);
        const view = new DataView(
          bytesToDecode.buffer,
          bytesToDecode.byteOffset,
          bytesToDecode.byteLength
        );
        let chunkPeak = 0;
        for (let i = 0; i < sampleCount; i++) {
          const s = view.getInt16(i * 2, true) / 32768;
          float32[i] = s;
          const abs = Math.abs(s);
          if (abs > chunkPeak) chunkPeak = abs;
        }
        if (chunkPeak > this.rawSignalPeak) {
          this.rawSignalPeak = chunkPeak;
        }

        const audioBuffer = ctx.createBuffer(1, sampleCount, 24000);
        audioBuffer.copyToChannel(float32, 0);

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(dest);

        const startAt = Math.max(ctx.currentTime + 0.015, nextStartTime);
        if (!didNotifyStart) {
          playbackOriginTime = startAt;
        }
        source.start(startAt);
        nextStartTime = startAt + audioBuffer.duration;

        this.activeSources.push(source);
        lastSource = source;

        if (!didNotifyStart && this.sessionId === activeSession) {
          didNotifyStart = true;
          this.statusText = 'Lecture streaming PCM';
          this.emitDiagnostics();
          payload.onStart?.();
          startLoop();
        }
      }

      if (this.sessionId !== activeSession) {
        return true;
      }

      if (collectedChunks.length > 0) {
        const wavBlob = buildWavBlobFromPcmChunks(collectedChunks);
        const wavUrl = URL.createObjectURL(wavBlob);
        this.setCachedUrl(resolved.cacheKey, wavUrl);
      }

      streamEnded = true;
      finalDuration = Math.max(0.25, nextStartTime - playbackOriginTime);
      this.emitDiagnostics();

      if (lastSource) {
        const tailSource = lastSource;
        tailSource.onended = () => {
          if (this.sessionId !== activeSession) return;
          this.stopProgressLoop();
          payload.onProgress?.(1, 1);
          this.cleanupPlayback();
          this.playbackPath = 'idle';
          this.statusText = 'Lecture terminée';
          this.emitDiagnostics();
          payload.onEnd?.();
        };
      } else {
        this.stopProgressLoop();
        payload.onProgress?.(1, 1);
        this.cleanupPlayback();
        this.playbackPath = 'idle';
        this.statusText = 'Flux vide terminé';
        this.emitDiagnostics();
        payload.onEnd?.();
      }

      return didNotifyStart;
    } finally {
      if (this.activeStreamReader === reader) {
        this.activeStreamReader = null;
      }
    }
  }

  async speak(payload: EpisodeVoicePayload) {
    this.stop();
    this.rawSignalPeak = 0;
    this.chunksReceived = 0;
    this.bytesReceived = 0;
    this.lastError = null;
    this.streamFormat = '—';

    if (!this.isSupported()) {
      this.lastError = "La lecture audio n'est pas disponible sur cet appareil.";
      this.statusText = 'Non supporté';
      this.emitDiagnostics();
      payload.onError?.(this.lastError);
      return;
    }

    const resolved = this.resolveRequest(payload);
    if (!resolved) {
      this.statusText = 'Texte vide';
      this.emitDiagnostics();
      payload.onEnd?.();
      return;
    }

    const activeSession = this.sessionId;
    // Déverrouiller AudioContext de façon synchrone dans le geste utilisateur
    const unlockedCtx = this.getOrUnlockAudioContext();

    try {
      const cachedUrl = this.urlCache.get(resolved.cacheKey);
      if (cachedUrl) {
        this.streamFormat = 'cache-wav';
        this.statusText = 'Lecture depuis le cache...';
        this.emitDiagnostics();
        try {
          await this.playAudioUrl(
            cachedUrl,
            resolved.questionStartRatio,
            activeSession,
            payload,
            unlockedCtx
          );
          return;
        } catch (cacheErr: any) {
          if (cacheErr?.name === 'NotAllowedError') throw cacheErr;
          this.evictCachedUrl(resolved.cacheKey);
        }
      }

      this.statusText = 'Requête /api/tts-stream...';
      this.emitDiagnostics();
      payload.onLoadStart?.();

      const inFlight = this.inFlightRequests.get(resolved.cacheKey);
      if (inFlight) {
        this.statusText = 'Attente préchargement...';
        this.emitDiagnostics();
        try {
          const url = await inFlight;
          if (this.sessionId !== activeSession) return;
          this.streamFormat = 'preloaded-wav';
          await this.playAudioUrl(
            url,
            resolved.questionStartRatio,
            activeSession,
            payload,
            unlockedCtx
          );
          return;
        } catch (inFlightErr: any) {
          if (inFlightErr?.name === 'NotAllowedError') throw inFlightErr;
          this.evictCachedUrl(resolved.cacheKey);
        }
      }

      const cacheOnly = Date.now() < this.quotaCooldownUntil;
      const response = await fetch(this.getEndpointUrl('/api/tts-stream'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: resolved.text,
          style: resolved.style,
          voiceName: resolved.voiceName,
          cacheOnly,
        }),
      });

      if (this.sessionId !== activeSession) return;

      if (response.status === 204) {
        throw new Error('Quota vocal Gemini temporairement saturé. Réessayez dans un instant.');
      }

      if (!response.ok) {
        const serverErr = await this.extractErrorMessage(response);
        throw new Error(serverErr);
      }

      const format = (response.headers.get('X-TTS-Format') || '').toLowerCase();
      const contentType = (response.headers.get('Content-Type') || '').toLowerCase();
      this.streamFormat = format || contentType.split(';')[0] || 'unknown';
      this.emitDiagnostics();

      const isPcmStream =
        format === 'pcm-24000' ||
        contentType.includes('application/octet-stream') ||
        contentType.includes('audio/l16') ||
        contentType.includes('audio/pcm');

      if (isPcmStream && unlockedCtx && response.body) {
        const started = await this.playStreamingPcm(
          response,
          resolved,
          activeSession,
          payload,
          unlockedCtx
        );
        if (started || this.sessionId !== activeSession) return;
      } else {
        const rawBuffer = await response.arrayBuffer();
        this.bytesReceived = rawBuffer.byteLength;
        this.chunksReceived = 1;
        this.emitDiagnostics();
        if (this.sessionId !== activeSession) return;

        const normalized = normalizeAudioBuffer(rawBuffer, contentType, isPcmStream);
        if (normalized.kind === 'blob') {
          const audioUrl = URL.createObjectURL(normalized.blob);
          this.setCachedUrl(resolved.cacheKey, audioUrl);
          await this.playAudioUrl(
            audioUrl,
            resolved.questionStartRatio,
            activeSession,
            payload,
            unlockedCtx
          );
          return;
        }

        if (!normalized.canRetryUnary) {
          throw new Error(normalized.message);
        }
      }

      // Repli propre sur l'endpoint unitaire /api/tts si le flux streamé était vide ou non décodable
      this.playbackPath = 'unary-fallback';
      this.statusText = 'Repli /api/tts (WAV)...';
      this.emitDiagnostics();
      const unaryUrl = await this.fetchAndCacheAudio(
        resolved.text,
        resolved.style,
        resolved.voiceName,
        resolved.cacheKey,
        cacheOnly
      );
      if (this.sessionId !== activeSession) return;
      this.streamFormat = 'unary-wav';
      await this.playAudioUrl(
        unaryUrl,
        resolved.questionStartRatio,
        activeSession,
        payload,
        unlockedCtx
      );
    } catch (err: any) {
      if (this.sessionId !== activeSession) {
        return;
      }

      const errorMsg =
        err?.name === 'NotAllowedError'
          ? 'Touchez à nouveau pour autoriser la lecture audio.'
          : err?.message || 'Impossible de lancer la lecture vocale.';
      this.lastError = errorMsg;
      this.playbackPath = 'idle';
      this.statusText = 'Erreur';
      this.cleanupPlayback();
      this.emitDiagnostics();
      payload.onError?.(errorMsg);
    }
  }
}

export const episodeVoiceReader = new EpisodeVoiceReader();
