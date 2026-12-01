import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { register as registerTsx } from 'tsx/esm/api';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = createServer(app);

// Parse CLI arguments (--port 3000 --host 0.0.0.0) passed by AI Studio runner
const args = process.argv.slice(2);
function resolvePort(): number {
  const portIdx = args.indexOf('--port');
  if (portIdx !== -1 && args[portIdx + 1]) {
    const parsed = parseInt(args[portIdx + 1], 10);
    if (!isNaN(parsed) && parsed !== 8080) return parsed;
  }
  // Port 8080 is reserved for nginx reverse proxy in AI Studio.
  // The app dev server must always listen on port 3000.
  if (process.env.PORT && process.env.PORT !== '8080') {
    const parsed = parseInt(process.env.PORT, 10);
    if (!isNaN(parsed)) return parsed;
  }
  return 3000;
}

function resolveHost(): string {
  const hostIdx = args.indexOf('--host');
  if (hostIdx !== -1 && args[hostIdx + 1]) {
    return args[hostIdx + 1];
  }
  return process.env.HOST || '0.0.0.0';
}

const PORT = resolvePort();
const HOST = resolveHost();
const isProd = process.env.NODE_ENV === 'production';

// In-memory data store for live collaboration and state
const inMemoryPledges: any[] = [];
const inMemoryMessages: any[] = [];
const inMemoryThreads: any[] = [];
const inMemoryUsers: Map<string, any> = new Map([
  ['romeoeshe@gmail.com', {
    id: 'usr-admin-romeo',
    email: 'romeoeshe@gmail.com',
    name: 'Romeo Nonvide',
    firstName: 'Romeo',
    lastName: 'Nonvide',
    role: 'ADMIN',
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80',
    bio: 'Fondateur & Directeur éditorial de YonyWood.',
    territory: 'Cotonou & Paris',
    country: 'Bénin',
    messagePermission: 'all',
    pushNewMessage: true,
    messagePreview: true,
    language: 'fr',
    sharesCount: 125,
    createdAt: '2026-01-15'
  }]
]);

// Socket.IO
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

const connectedUsers = new Map<string, string>();

io.on('connection', (socket) => {
  socket.on('authenticate', (token: string) => {
    connectedUsers.set(token, socket.id);
    socket.emit('authenticated', { token });
  });

  socket.on('join_thread', (threadId: string) => {
    socket.join(`thread:${threadId}`);
  });

  socket.on('leave_thread', (threadId: string) => {
    socket.leave(`thread:${threadId}`);
  });

  socket.on('typing', (data: { threadId: string; isTyping: boolean; userId?: string }) => {
    socket.to(`thread:${data.threadId}`).emit('user_typing', data);
  });

  socket.on('message', (msg: any) => {
    if (msg?.threadId) {
      socket.to(`thread:${msg.threadId}`).emit('message', msg);
    }
  });

  socket.on('disconnect', () => {
    for (const [userId, sId] of connectedUsers.entries()) {
      if (sId === socket.id) {
        connectedUsers.delete(userId);
        break;
      }
    }
  });
});

app.use(cors());
app.use((_req: Request, res: Response, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// =============================================
// API ROUTES
// =============================================

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'Yonywood API',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Stockage et diffusion des vidéos et couvertures déposées par les utilisateurs (jusqu'à 500 Mo)
const VIDEO_UPLOADS_DIR = path.resolve(__dirname, '.uploads', 'videos');
const VIDEO_CHUNKS_DIR = path.resolve(__dirname, '.uploads', 'chunks');
const IMAGE_UPLOADS_DIR = path.resolve(__dirname, '.uploads', 'images');
const MAX_VIDEO_UPLOAD_BYTES = 500 * 1024 * 1024;
const MAX_CHUNK_UPLOAD_BYTES = 16 * 1024 * 1024;
const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.webm', '.m4v']);
const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

try {
  fs.mkdirSync(VIDEO_UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(VIDEO_CHUNKS_DIR, { recursive: true });
  fs.mkdirSync(IMAGE_UPLOADS_DIR, { recursive: true });
} catch {
  // Ignorer les erreurs d'initialisation de dossier
}

function resolveVideoExtension(rawName?: string, contentType?: string): string {
  const decoded = (() => {
    try {
      return decodeURIComponent(rawName || '');
    } catch {
      return rawName || '';
    }
  })();
  const ext = path.extname(decoded).toLowerCase();
  if (ALLOWED_VIDEO_EXTENSIONS.has(ext)) {
    return ext;
  }
  const mime = (contentType || '').toLowerCase();
  if (mime.includes('webm')) return '.webm';
  if (mime.includes('quicktime')) return '.mov';
  return '.mp4';
}

function resolveImageExtension(rawName?: string, contentType?: string): string {
  const decoded = (() => {
    try {
      return decodeURIComponent(rawName || '');
    } catch {
      return rawName || '';
    }
  })();
  const ext = path.extname(decoded).toLowerCase();
  if (ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
    return ext;
  }
  const mime = (contentType || '').toLowerCase();
  if (mime.includes('png')) return '.png';
  if (mime.includes('webp')) return '.webp';
  return '.jpg';
}

app.post('/api/uploads/video/init', async (req: Request, res: Response) => {
  const { totalSize } = (req.body || {}) as {
    filename?: string;
    contentType?: string;
    totalSize?: number;
  };
  if (typeof totalSize === 'number' && totalSize > MAX_VIDEO_UPLOAD_BYTES) {
    res.status(413).json({ error: 'La vidéo dépasse la taille maximale autorisée (500 Mo).' });
    return;
  }
  const uploadId = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}`;
  try {
    await fs.promises.mkdir(path.join(VIDEO_CHUNKS_DIR, uploadId), { recursive: true });
    res.json({ uploadId, chunkSize: 4 * 1024 * 1024 });
  } catch {
    res.status(500).json({ error: 'Impossible d’initialiser le transfert vidéo.' });
  }
});

app.post('/api/uploads/video/chunk', (req: Request, res: Response) => {
  const uploadId = typeof req.query.uploadId === 'string' ? req.query.uploadId : '';
  const indexRaw = typeof req.query.index === 'string' ? req.query.index : '';
  if (!/^[a-z0-9-]+$/i.test(uploadId) || !/^\d+$/.test(indexRaw)) {
    res.status(400).json({ error: 'Paramètres de fragment invalides.' });
    return;
  }
  const chunkDir = path.join(VIDEO_CHUNKS_DIR, uploadId);
  if (!fs.existsSync(chunkDir)) {
    res.status(404).json({ error: 'Session de transfert introuvable.' });
    return;
  }

  const chunkPath = path.join(chunkDir, `${indexRaw}.part`);
  let receivedBytes = 0;
  let aborted = false;
  const writeStream = fs.createWriteStream(chunkPath);

  const cleanupChunk = () => {
    fs.promises.unlink(chunkPath).catch(() => {});
  };

  req.on('data', (chunk: Buffer) => {
    if (aborted) return;
    receivedBytes += chunk.length;
    if (receivedBytes > MAX_CHUNK_UPLOAD_BYTES) {
      aborted = true;
      writeStream.destroy();
      cleanupChunk();
      if (!res.headersSent) {
        res.status(413).json({ error: 'Fragment vidéo trop volumineux.' });
      }
      req.resume();
      return;
    }
    if (!writeStream.write(chunk)) {
      req.pause();
    }
  });

  writeStream.on('drain', () => {
    if (!aborted) req.resume();
  });

  req.on('end', () => {
    if (!aborted) writeStream.end();
  });

  req.on('error', () => {
    aborted = true;
    writeStream.destroy();
    cleanupChunk();
    if (!res.headersSent) {
      res.status(500).json({ error: 'Erreur lors du transfert du fragment.' });
    }
  });

  writeStream.on('error', () => {
    aborted = true;
    cleanupChunk();
    if (!res.headersSent) {
      res.status(500).json({ error: 'Erreur d’écriture du fragment.' });
    }
  });

  writeStream.on('finish', () => {
    if (!aborted && !res.headersSent) {
      res.status(200).json({ ok: true, index: Number(indexRaw), bytes: receivedBytes });
    }
  });
});

app.post('/api/uploads/video/complete', async (req: Request, res: Response) => {
  const { uploadId, totalChunks, filename: rawName, contentType } = (req.body || {}) as {
    uploadId?: string;
    totalChunks?: number;
    filename?: string;
    contentType?: string;
  };
  if (
    typeof uploadId !== 'string' ||
    !/^[a-z0-9-]+$/i.test(uploadId) ||
    typeof totalChunks !== 'number' ||
    !Number.isInteger(totalChunks) ||
    totalChunks < 1 ||
    totalChunks > 512
  ) {
    res.status(400).json({ error: 'Paramètres de finalisation invalides.' });
    return;
  }

  const chunkDir = path.join(VIDEO_CHUNKS_DIR, uploadId);
  if (!fs.existsSync(chunkDir)) {
    res.status(404).json({ error: 'Session de transfert introuvable.' });
    return;
  }

  const ext = resolveVideoExtension(rawName, contentType);
  const rand = crypto.randomBytes(6).toString('hex');
  const finalFilename = `vid-${Date.now()}-${rand}${ext}`;
  const finalPath = path.join(VIDEO_UPLOADS_DIR, finalFilename);
  const tempPath = `${finalPath}.part`;

  try {
    let totalSize = 0;
    const outStream = fs.createWriteStream(tempPath);
    for (let i = 0; i < totalChunks; i += 1) {
      const partPath = path.join(chunkDir, `${i}.part`);
      if (!fs.existsSync(partPath)) {
        outStream.destroy();
        await fs.promises.unlink(tempPath).catch(() => {});
        res.status(400).json({ error: `Fragment manquant (${i}).` });
        return;
      }
      const stat = await fs.promises.stat(partPath);
      totalSize += stat.size;
      if (totalSize > MAX_VIDEO_UPLOAD_BYTES) {
        outStream.destroy();
        await fs.promises.unlink(tempPath).catch(() => {});
        res.status(413).json({ error: 'La vidéo dépasse 500 Mo.' });
        return;
      }
      await new Promise<void>((resolve, reject) => {
        const rs = fs.createReadStream(partPath);
        rs.on('error', reject);
        rs.on('end', resolve);
        rs.pipe(outStream, { end: false });
      });
    }
    await new Promise<void>((resolve, reject) => {
      outStream.on('error', reject);
      outStream.on('finish', resolve);
      outStream.end();
    });
    await fs.promises.rename(tempPath, finalPath);
    await fs.promises.rm(chunkDir, { recursive: true, force: true }).catch(() => {});
    res.status(201).json({
      url: `/api/uploads/videos/${finalFilename}`,
      filename: finalFilename,
      size: totalSize
    });
  } catch {
    await fs.promises.unlink(tempPath).catch(() => {});
    res.status(500).json({ error: 'Erreur lors de l’assemblage de la vidéo.' });
  }
});

app.post('/api/uploads/video', (req: Request, res: Response) => {
  const rawNameHeader = typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : '';
  const contentTypeHeader = typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : '';
  const ext = resolveVideoExtension(rawNameHeader, contentTypeHeader);
  const rand = crypto.randomBytes(6).toString('hex');
  const filename = `vid-${Date.now()}-${rand}${ext}`;
  const finalPath = path.join(VIDEO_UPLOADS_DIR, filename);
  const tempPath = `${finalPath}.part`;

  let receivedBytes = 0;
  let aborted = false;
  const writeStream = fs.createWriteStream(tempPath);

  const cleanupTemp = () => {
    fs.promises.unlink(tempPath).catch(() => {});
  };

  req.on('data', (chunk: Buffer) => {
    if (aborted) return;
    receivedBytes += chunk.length;
    if (receivedBytes > MAX_VIDEO_UPLOAD_BYTES) {
      aborted = true;
      writeStream.destroy();
      cleanupTemp();
      if (!res.headersSent) {
        res.status(413).json({ error: 'La vidéo dépasse la taille maximale autorisée (500 Mo).' });
      }
      req.resume();
      return;
    }
    if (!writeStream.write(chunk)) {
      req.pause();
    }
  });

  writeStream.on('drain', () => {
    if (!aborted) {
      req.resume();
    }
  });

  req.on('end', () => {
    if (aborted) return;
    writeStream.end();
  });

  req.on('error', () => {
    aborted = true;
    writeStream.destroy();
    cleanupTemp();
    if (!res.headersSent) {
      res.status(500).json({ error: 'Erreur lors du transfert de la vidéo.' });
    }
  });

  writeStream.on('error', () => {
    aborted = true;
    cleanupTemp();
    if (!res.headersSent) {
      res.status(500).json({ error: 'Impossible d’enregistrer la vidéo sur le serveur.' });
    }
  });

  writeStream.on('finish', async () => {
    if (aborted) return;
    if (receivedBytes === 0) {
      cleanupTemp();
      if (!res.headersSent) {
        res.status(400).json({ error: 'Fichier vidéo vide.' });
      }
      return;
    }
    try {
      await fs.promises.rename(tempPath, finalPath);
      res.status(201).json({
        url: `/api/uploads/videos/${filename}`,
        filename,
        size: receivedBytes,
      });
    } catch {
      cleanupTemp();
      if (!res.headersSent) {
        res.status(500).json({ error: 'Erreur lors de la finalisation de la vidéo.' });
      }
    }
  });
});

app.get('/api/uploads/videos/:filename', (req: Request, res: Response) => {
  const safeName = path.basename(req.params.filename || '');
  if (!/^[a-zA-Z0-9_-]+\.(mp4|mov|webm|m4v)$/i.test(safeName)) {
    res.status(400).json({ error: 'Nom de fichier invalide.' });
    return;
  }
  const filePath = path.resolve(VIDEO_UPLOADS_DIR, safeName);
  if (!filePath.startsWith(`${VIDEO_UPLOADS_DIR}${path.sep}`) || !fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

app.post('/api/uploads/image', (req: Request, res: Response) => {
  const rawNameHeader = typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : '';
  const contentTypeHeader = typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : '';
  const ext = resolveImageExtension(rawNameHeader, contentTypeHeader);
  const rand = crypto.randomBytes(6).toString('hex');
  const filename = `cov-${Date.now()}-${rand}${ext}`;
  const finalPath = path.join(IMAGE_UPLOADS_DIR, filename);
  const tempPath = `${finalPath}.part`;

  let receivedBytes = 0;
  let aborted = false;
  const writeStream = fs.createWriteStream(tempPath);

  const cleanupTemp = () => {
    fs.promises.unlink(tempPath).catch(() => {});
  };

  req.on('data', (chunk: Buffer) => {
    if (aborted) return;
    receivedBytes += chunk.length;
    if (receivedBytes > MAX_IMAGE_UPLOAD_BYTES) {
      aborted = true;
      writeStream.destroy();
      cleanupTemp();
      if (!res.headersSent) {
        res.status(413).json({ error: 'L’image dépasse 10 Mo.' });
      }
      req.resume();
      return;
    }
    if (!writeStream.write(chunk)) {
      req.pause();
    }
  });

  writeStream.on('drain', () => {
    if (!aborted) req.resume();
  });

  req.on('end', () => {
    if (!aborted) writeStream.end();
  });

  req.on('error', () => {
    aborted = true;
    writeStream.destroy();
    cleanupTemp();
    if (!res.headersSent) {
      res.status(500).json({ error: 'Erreur lors du transfert de l’image.' });
    }
  });

  writeStream.on('error', () => {
    aborted = true;
    cleanupTemp();
    if (!res.headersSent) {
      res.status(500).json({ error: 'Impossible d’enregistrer l’image.' });
    }
  });

  writeStream.on('finish', async () => {
    if (aborted) return;
    if (receivedBytes === 0) {
      cleanupTemp();
      if (!res.headersSent) {
        res.status(400).json({ error: 'Fichier image vide.' });
      }
      return;
    }
    try {
      await fs.promises.rename(tempPath, finalPath);
      res.status(201).json({
        url: `/api/uploads/images/${filename}`,
        filename,
        size: receivedBytes
      });
    } catch {
      cleanupTemp();
      if (!res.headersSent) {
        res.status(500).json({ error: 'Erreur lors de la finalisation de l’image.' });
      }
    }
  });
});

app.get('/api/uploads/images/:filename', (req: Request, res: Response) => {
  const safeName = path.basename(req.params.filename || '');
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(safeName)) {
    res.status(400).json({ error: 'Nom de fichier invalide.' });
    return;
  }
  const filePath = path.resolve(IMAGE_UPLOADS_DIR, safeName);
  if (!filePath.startsWith(`${IMAGE_UPLOADS_DIR}${path.sep}`) || !fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=604800');
  res.sendFile(filePath);
});

// Server-side Text-to-Speech via Gemini TTS (avec cache mémoire + disque et streaming PCM)
const ttsAudioCache = new Map<string, Buffer>();
const ttsInFlight = new Map<string, Promise<Buffer>>();
const ttsModelCooldownUntil = new Map<string, number>();
const MAX_TTS_CACHE_ITEMS = 160;
const TTS_CACHE_DIR = path.resolve(__dirname, '.cache', 'tts');
const TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;

try {
  fs.mkdirSync(TTS_CACHE_DIR, { recursive: true });
} catch {
  // ignore cache directory initialization errors
}

function getTtsDiskPath(key: string): string {
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  return path.join(TTS_CACHE_DIR, `${hash}.wav`);
}

function getCachedTtsWav(key: string): Buffer | null {
  const mem = ttsAudioCache.get(key);
  if (mem) return mem;

  try {
    const filePath = getTtsDiskPath(key);
    if (fs.existsSync(filePath)) {
      const diskBuf = fs.readFileSync(filePath);
      if (diskBuf.length > 44) {
        if (ttsAudioCache.size >= MAX_TTS_CACHE_ITEMS) {
          const oldestKey = ttsAudioCache.keys().next().value;
          if (oldestKey) ttsAudioCache.delete(oldestKey);
        }
        ttsAudioCache.set(key, diskBuf);
        return diskBuf;
      }
    }
  } catch {
    // ignore disk cache read errors
  }
  return null;
}

function setTtsCache(key: string, wavBuffer: Buffer) {
  if (wavBuffer.length <= 44) return;
  if (ttsAudioCache.size >= MAX_TTS_CACHE_ITEMS) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(key, wavBuffer);
  fs.promises.writeFile(getTtsDiskPath(key), wavBuffer).catch(() => {
    // ignore disk cache write errors
  });
}

function buildWavHeader(pcmDataLength: number, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmDataLength, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // Subchunk1Size (PCM)
  header.writeUInt16LE(1, 20); // AudioFormat (1 = PCM)
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmDataLength, 40);
  return header;
}

const PCM_SILENCE_THRESHOLD = 180;
const PCM_LEAD_IN_SAMPLES = 240; // 10 ms à 24 kHz
const PCM_TAIL_SAMPLES = 2880; // 120 ms à 24 kHz

function trimSilenceFromPcm(pcm: Buffer): Buffer {
  const totalSamples = Math.floor(pcm.length / 2);
  if (totalSamples <= PCM_LEAD_IN_SAMPLES + 120) return pcm;

  let firstActive = -1;
  for (let i = 0; i < totalSamples; i++) {
    if (Math.abs(pcm.readInt16LE(i * 2)) >= PCM_SILENCE_THRESHOLD) {
      firstActive = i;
      break;
    }
  }
  if (firstActive === -1) return pcm;

  let lastActive = firstActive;
  for (let i = totalSamples - 1; i >= firstActive; i--) {
    if (Math.abs(pcm.readInt16LE(i * 2)) >= PCM_SILENCE_THRESHOLD) {
      lastActive = i;
      break;
    }
  }

  const startSample = Math.max(0, firstActive - PCM_LEAD_IN_SAMPLES);
  const endSample = Math.min(totalSamples, lastActive + PCM_TAIL_SAMPLES);
  if (startSample === 0 && endSample === totalSamples) return pcm;

  const trimmed = Buffer.from(pcm.subarray(startSample * 2, endSample * 2));
  const trimmedSamples = Math.floor(trimmed.length / 2);

  // Micro fondu d'entrée (6 ms) pour éviter tout clic
  const fadeInSamples = Math.min(144, trimmedSamples);
  for (let i = 0; i < fadeInSamples; i++) {
    const sample = trimmed.readInt16LE(i * 2);
    trimmed.writeInt16LE(Math.round(sample * (i / fadeInSamples)), i * 2);
  }

  return trimmed;
}

function findWavDataOffset(wavBuffer: Buffer): { dataOffset: number; dataSize: number } | null {
  if (wavBuffer.length < 44) return null;
  if (wavBuffer.toString('ascii', 0, 4) !== 'RIFF' || wavBuffer.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }
  let offset = 12;
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    if (chunkId === 'data') {
      return {
        dataOffset: offset + 8,
        dataSize: Math.min(chunkSize, wavBuffer.length - (offset + 8)),
      };
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  return null;
}

function trimSilenceFromWav(wavBuffer: Buffer): Buffer {
  const info = findWavDataOffset(wavBuffer);
  if (!info || info.dataSize <= 0) return wavBuffer;

  const pcm = wavBuffer.subarray(info.dataOffset, info.dataOffset + info.dataSize);
  const trimmedPcm = trimSilenceFromPcm(pcm);
  if (trimmedPcm.length === pcm.length) return wavBuffer;

  const header = Buffer.from(wavBuffer.subarray(0, 44));
  header.writeUInt32LE(36 + trimmedPcm.length, 4);
  header.write('data', 36);
  header.writeUInt32LE(trimmedPcm.length, 40);
  return Buffer.concat([header, trimmedPcm]);
}

function ensureWavBuffer(rawAudio: Buffer): Buffer {
  const info = findWavDataOffset(rawAudio);
  if (info && info.dataSize > 0) {
    return trimSilenceFromWav(rawAudio);
  }
  const evenLength = rawAudio.length - (rawAudio.length % 2);
  const pcm = evenLength < rawAudio.length ? rawAudio.subarray(0, evenLength) : rawAudio;
  const trimmedPcm = trimSilenceFromPcm(pcm);
  return Buffer.concat([buildWavHeader(trimmedPcm.length), trimmedPcm]);
}

function isQuotaOrRateLimitError(err: any): boolean {
  const status = err?.status || err?.statusCode;
  const raw = typeof err?.message === 'string' ? err.message : '';
  return status === 429 || raw.includes('RESOURCE_EXHAUSTED') || raw.includes('Quota exceeded');
}

function markModelCooldown(model: string, err: any) {
  const raw = typeof err?.message === 'string' ? err.message : '';
  const isDailyQuota = raw.includes('PerDay') || raw.includes('free_tier_requests');
  const cooldownMs = isDailyQuota ? 30 * 60 * 1000 : 60 * 1000;
  ttsModelCooldownUntil.set(model, Date.now() + cooldownMs);
}

function getAvailableTtsModels(): string[] {
  const now = Date.now();
  return TTS_MODELS.filter((model) => (ttsModelCooldownUntil.get(model) ?? 0) <= now);
}

function createTtsClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('Clé API Gemini absente côté serveur.');
    (err as any).statusCode = 503;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function prepareTtsParams(body: any): { spokenText: string; style: string; voiceName: string; cacheKey: string } | { error: string } {
  const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!rawText) {
    return { error: 'Texte requis pour la lecture vocale.' };
  }
  if (rawText.length > 2500) {
    return { error: 'Le texte dépasse la longueur maximale autorisée.' };
  }

  const spokenText = rawText
    .replace(/\bgbadoo\b/gi, 'Gbadou')
    .replace(/\bvodun\b/gi, 'Vodoun')
    .replace(/\bduocumentaires\b/gi, 'Duo-cumentaires');
  const baseStyle =
    typeof body?.style === 'string' && body.style.trim()
      ? body.style.trim()
      : "Grosse voix d'homme noir africain francophone, timbre très grave de baryton-basse puissant, naturellement chaud, posé, profond et humain, narration documentaire intimiste au phrasé fluide et respiré, sans aucune intonation robotique ni accent occidental artificiel.";
  const hasGbadou = /\bgbadou\b/i.test(spokenText);
  const phoneticParts: string[] = [];
  if (hasGbadou && !baseStyle.includes('Gbagbo')) {
    phoneticParts.push('Prononcer « Gbadou » avec le son consonantique africain lié « gb » comme dans le nom ivoirien « Gbagbo », en disant « gba-dou ».');
  }
  if (/\b(vodoun|rays)\b/i.test(spokenText) && !baseStyle.includes('Days')) {
    phoneticParts.push('Prononcer « Vodoun » avec le son « ou » et prononcer le mot anglais « Rays » en anglais comme « Days » (/reɪz/).');
  }
  const style = phoneticParts.length > 0 ? `${baseStyle} ${phoneticParts.join(' ')}` : baseStyle;
  const voiceName =
    typeof body?.voiceName === 'string' && body.voiceName.trim()
      ? body.voiceName.trim()
      : 'Algenib';

  const cacheKey = `${voiceName}::${style}::${spokenText}`;
  return { spokenText, style, voiceName, cacheKey };
}

function extractInlineAudioData(candidate: any): { data: string; mimeType: string } | undefined {
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts)) return undefined;
  for (const part of parts) {
    if (typeof part?.inlineData?.data === 'string' && part.inlineData.data.length > 0) {
      return {
        data: part.inlineData.data,
        mimeType: typeof part.inlineData.mimeType === 'string' ? part.inlineData.mimeType : '',
      };
    }
  }
  return undefined;
}

function isInvalidVoiceError(err: any): boolean {
  const raw = typeof err?.message === 'string' ? err.message : '';
  return (
    (err?.status === 400 || err?.statusCode === 400 || raw.includes('INVALID_ARGUMENT')) &&
    /voice|prebuiltVoiceConfig|voiceName/i.test(raw)
  );
}

let speechMetadataUnsupported = false;

function isSpeechMetadataError(err: any): boolean {
  const raw = typeof err?.message === 'string' ? err.message : '';
  return raw.includes('speechMetadata') && (raw.includes('Unknown name') || raw.includes('Cannot find field'));
}

function buildTtsParts(text: string, style: string, withSpeechMetadata: boolean) {
  if (withSpeechMetadata && !speechMetadataUnsupported) {
    return [{ text, speechMetadata: { style } }];
  }
  const cleanDirective = style
    .replace(/\s+/g, ' ')
    .trim();
  const promptText = cleanDirective
    ? `Say in this style (${cleanDirective}): ${text}`
    : text;
  return [{ text: promptText }];
}

async function synthesizeSpeechWav(text: string, style: string, voiceName: string): Promise<Buffer> {
  const ai = createTtsClient();
  const modelsToTry = getAvailableTtsModels();

  if (modelsToTry.length === 0) {
    const err = new Error('Quota vocal Gemini temporairement épuisé.');
    (err as any).statusCode = 429;
    throw err;
  }

  const candidateVoices = Array.from(new Set([voiceName, 'Charon', 'Fenrir']));
  let lastError: any;

  for (const model of modelsToTry) {
    for (const activeVoice of candidateVoices) {
      let useMetadata = !speechMetadataUnsupported;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: buildTtsParts(text, style, useMetadata),
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: activeVoice },
                },
              },
            },
          });

          const inlineAudio = extractInlineAudioData(response.candidates?.[0]);
          if (!inlineAudio?.data) {
            throw new Error('Réponse audio vide reçue du service TTS.');
          }

          const rawBytes = Buffer.from(inlineAudio.data, 'base64');
          const mime = inlineAudio.mimeType.toLowerCase();
          if (mime && !mime.includes('wav') && !mime.includes('pcm') && !mime.includes('l16')) {
            return rawBytes;
          }
          return ensureWavBuffer(rawBytes);
        } catch (err: any) {
          lastError = err;
          if (useMetadata && isSpeechMetadataError(err)) {
            speechMetadataUnsupported = true;
            useMetadata = false;
            continue;
          }
          if (isInvalidVoiceError(err) && activeVoice !== candidateVoices[candidateVoices.length - 1]) {
            break;
          }
          if (isQuotaOrRateLimitError(err)) {
            markModelCooldown(model, err);
            attempt = 2;
            break;
          }
          const status = err?.status || err?.statusCode;
          if (status === 401 || status === 403) {
            throw err;
          }
          attempt = 2;
          break;
        }
      }
      if (lastError && (isQuotaOrRateLimitError(lastError) || !isInvalidVoiceError(lastError))) {
        break;
      }
    }
  }

  throw lastError;
}

function formatTtsErrorMessage(err: any, status: number): string {
  const raw = typeof err?.message === 'string' ? err.message : '';
  if (status === 403 || status === 401 || raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return 'Service vocal indisponible : vérifiez la configuration de la clé API.';
  }
  if (status === 429 || raw.includes('RESOURCE_EXHAUSTED') || raw.includes('Quota')) {
    return 'Quota vocal Gemini temporairement saturé — bascule automatique active.';
  }
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      const nestedMsg = parsed?.error?.message;
      if (typeof nestedMsg === 'string' && nestedMsg.trim()) {
        if (nestedMsg.trim().startsWith('{')) {
          try {
            const inner = JSON.parse(nestedMsg.trim());
            const innerMsg = inner?.error?.message;
            if (typeof innerMsg === 'string' && innerMsg.trim()) {
              return `Erreur lecture vocale : ${innerMsg.trim().split('\n')[0]}`;
            }
          } catch {
            // ignore inner JSON parse error
          }
        }
        return `Erreur lecture vocale : ${nestedMsg.trim().split('\n')[0]}`;
      }
    } catch {
      // ignore JSON parse errors
    }
    return 'La lecture vocale est momentanément indisponible.';
  }
  return raw || 'Erreur lors de la synthèse vocale.';
}

app.post('/api/tts', async (req: Request, res: Response) => {
  try {
    const prepared = prepareTtsParams(req.body);
    if ('error' in prepared) {
      res.status(400).json({ error: prepared.error });
      return;
    }

    const { spokenText, style, voiceName, cacheKey } = prepared;
    const cached = getCachedTtsWav(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached);
      return;
    }

    if (req.body?.cacheOnly) {
      res.status(204).end();
      return;
    }

    let pending = ttsInFlight.get(cacheKey);
    if (!pending) {
      pending = synthesizeSpeechWav(spokenText, style, voiceName)
        .then((wavBuffer) => {
          setTtsCache(cacheKey, wavBuffer);
          return wavBuffer;
        })
        .finally(() => {
          ttsInFlight.delete(cacheKey);
        });
      ttsInFlight.set(cacheKey, pending);
    }

    const wavBuffer = await pending;
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(wavBuffer);
  } catch (err: any) {
    const isQuota = isQuotaOrRateLimitError(err);
    const status = isQuota
      ? 429
      : typeof err?.status === 'number'
        ? err.status
        : typeof err?.statusCode === 'number'
          ? err.statusCode
          : 500;
    const httpStatus = status >= 400 && status < 600 ? status : 500;
    if (isQuota) {
      console.warn('[YonyWood TTS Quota]: Bascule client recommandée (429 RESOURCE_EXHAUSTED).');
    } else {
      console.warn('[YonyWood TTS]:', formatTtsErrorMessage(err, httpStatus));
    }
    res.status(httpStatus).json({
      error: formatTtsErrorMessage(err, httpStatus),
      code: isQuota ? 'QUOTA_EXHAUSTED' : 'TTS_ERROR',
    });
  }
});

app.post('/api/tts-stream', async (req: Request, res: Response) => {
  try {
    const prepared = prepareTtsParams(req.body);
    if ('error' in prepared) {
      res.status(400).json({ error: prepared.error });
      return;
    }

    const { spokenText, style, voiceName, cacheKey } = prepared;
    const cached = getCachedTtsWav(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('X-TTS-Format', 'wav');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached);
      return;
    }

    if (req.body?.cacheOnly) {
      res.status(204).end();
      return;
    }

    const existingPending = ttsInFlight.get(cacheKey);
    if (existingPending) {
      const wavBuffer = await existingPending;
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('X-TTS-Format', 'wav');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(wavBuffer);
      return;
    }

    const ai = createTtsClient();
    const modelsToTry = getAvailableTtsModels();
    if (modelsToTry.length === 0) {
      res.status(429).json({
        error: 'Quota vocal Gemini temporairement saturé — bascule automatique active.',
        code: 'QUOTA_EXHAUSTED',
      });
      return;
    }

    const candidateVoices = Array.from(new Set([voiceName, 'Charon', 'Fenrir']));
    let lastError: any = null;
    for (const model of modelsToTry) {
      for (const activeVoice of candidateVoices) {
        let useMetadata = !speechMetadataUnsupported;
        let retryWithoutMetadata = false;

        do {
          retryWithoutMetadata = false;
          const pcmChunks: Buffer[] = [];
          let headersSent = false;
          let abortedByClient = false;
          let speechStarted = false;

          const onClose = () => {
            if (!res.writableEnded) {
              abortedByClient = true;
            }
          };
          res.on('close', onClose);

          try {
            const responseStream = await ai.models.generateContentStream({
              model,
              contents: [
                {
                  role: 'user',
                  parts: buildTtsParts(spokenText, style, useMetadata),
                },
              ],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: activeVoice },
                  },
                },
              },
            });

            let streamFormat: 'pcm' | 'encoded' = 'pcm';
            let streamContentType = 'application/octet-stream';

            for await (const chunk of responseStream) {
              if (abortedByClient) break;
              const inlineAudio = extractInlineAudioData(chunk.candidates?.[0]);
              if (!inlineAudio?.data) continue;

              let pcm = Buffer.from(inlineAudio.data, 'base64');
              if (pcm.length === 0) continue;

              const chunkMime = inlineAudio.mimeType.split(';')[0].trim().toLowerCase();
              if (
                !headersSent &&
                chunkMime &&
                !chunkMime.includes('pcm') &&
                !chunkMime.includes('l16') &&
                !chunkMime.includes('wav') &&
                !chunkMime.includes('octet-stream')
              ) {
                streamFormat = 'encoded';
                streamContentType = chunkMime;
              }

              if (streamFormat === 'pcm') {
                // Si un chunk contient un en-tête RIFF (selon modèle), extraire uniquement les octets PCM
                const wavInfo = findWavDataOffset(pcm);
                if (wavInfo && wavInfo.dataSize > 0) {
                  pcm = Buffer.from(pcm.subarray(wavInfo.dataOffset, wavInfo.dataOffset + wavInfo.dataSize));
                }

                if (!speechStarted) {
                  const sampleCount = Math.floor(pcm.length / 2);
                  let firstActive = -1;
                  for (let i = 0; i < sampleCount; i++) {
                    if (Math.abs(pcm.readInt16LE(i * 2)) >= PCM_SILENCE_THRESHOLD) {
                      firstActive = i;
                      break;
                    }
                  }
                  if (firstActive === -1) {
                    continue;
                  }
                  speechStarted = true;
                  const startByte = Math.max(0, firstActive - PCM_LEAD_IN_SAMPLES) * 2;
                  if (startByte > 0) {
                    pcm = Buffer.from(pcm.subarray(startByte));
                  }
                }

                if (pcm.length === 0) continue;
              }

              if (!headersSent) {
                headersSent = true;
                res.status(200);
                res.setHeader('Content-Type', streamContentType);
                res.setHeader('X-TTS-Format', streamFormat === 'pcm' ? 'pcm-24000' : 'encoded');
                res.setHeader('Access-Control-Expose-Headers', 'X-TTS-Format');
                res.setHeader('Cache-Control', 'no-store');
              }

              pcmChunks.push(pcm);
              res.write(pcm);
            }

            res.off('close', onClose);

            if (!headersSent) {
              throw new Error('Flux audio vide reçu du service TTS.');
            }

            if (!abortedByClient && pcmChunks.length > 0 && streamFormat === 'pcm') {
              const pcmAll = trimSilenceFromPcm(Buffer.concat(pcmChunks));
              const wavBuffer = Buffer.concat([buildWavHeader(pcmAll.length), pcmAll]);
              setTtsCache(cacheKey, wavBuffer);
            }

            res.end();
            return;
          } catch (err: any) {
            res.off('close', onClose);
            lastError = err;
            if (headersSent) {
              res.end();
              return;
            }
            if (abortedByClient) {
              return;
            }
            if (useMetadata && isSpeechMetadataError(err)) {
              speechMetadataUnsupported = true;
              useMetadata = false;
              retryWithoutMetadata = true;
              continue;
            }
            if (isInvalidVoiceError(err) && activeVoice !== candidateVoices[candidateVoices.length - 1]) {
              break;
            }
            if (isQuotaOrRateLimitError(err)) {
              markModelCooldown(model, err);
              break;
            }
            const status = err?.status || err?.statusCode;
            if (status === 401 || status === 403) {
              throw err;
            }
            break;
          }
        } while (retryWithoutMetadata);

        if (lastError && (isQuotaOrRateLimitError(lastError) || !isInvalidVoiceError(lastError))) {
          break;
        }
      }
    }

    throw lastError;
  } catch (err: any) {
    const isQuota = isQuotaOrRateLimitError(err);
    const status = isQuota
      ? 429
      : typeof err?.status === 'number'
        ? err.status
        : typeof err?.statusCode === 'number'
          ? err.statusCode
          : 500;
    const httpStatus = status >= 400 && status < 600 ? status : 500;
    if (isQuota) {
      console.warn('[YonyWood TTS Stream Quota]: Bascule client activée (429 RESOURCE_EXHAUSTED).');
    } else {
      console.warn('[YonyWood TTS Stream]:', formatTtsErrorMessage(err, httpStatus));
    }
    if (!res.headersSent) {
      res.status(httpStatus).json({
        error: formatTtsErrorMessage(err, httpStatus),
        code: isQuota ? 'QUOTA_EXHAUSTED' : 'TTS_ERROR',
      });
    } else {
      res.end();
    }
  }
});

// Series
app.get('/api/series', async (_req: Request, res: Response, next) => {
  try {
    await ensureDataLoaded();
    res.json(DOCUMENTARIES);
  } catch (err) {
    next(err);
  }
});

app.get('/api/series/:id', async (req: Request, res: Response, next) => {
  try {
    await ensureDataLoaded();
    const { id } = req.params;
    const canonicalId = resolveCanonicalSeriesIdFn(id) || id;
    const doc = DOCUMENTARIES.find((d) => d.id === canonicalId || d.slug === canonicalId);
    if (!doc) {
      res.status(404).json({ error: 'Série non trouvée' });
      return;
    }
    const seriesProtagonists = PROTAGONISTS.filter(
      (p) => (resolveCanonicalSeriesIdFn(p.documentaryId) || p.documentaryId) === doc.id
    );
    const seriesDuos = DUOS.filter(
      (d) => (resolveCanonicalSeriesIdFn(d.documentaryId) || d.documentaryId) === doc.id
    );
    res.json({
      ...doc,
      protagonists: seriesProtagonists,
      duos: seriesDuos,
    });
  } catch (err) {
    next(err);
  }
});

// Duos
app.get('/api/duos', async (req: Request, res: Response, next) => {
  try {
    await ensureDataLoaded();
    const { series } = req.query;
    let result = DUOS;
    if (series && typeof series === 'string') {
      const filter = series
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => resolveCanonicalSeriesIdFn(s) || s);
      if (filter.length > 0) {
        result = DUOS.filter((d) => {
          const canonicalDocId = resolveCanonicalSeriesIdFn(d.documentaryId) || d.documentaryId;
          return filter.includes(canonicalDocId) || filter.includes(d.documentaryId);
        });
      }
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.get('/api/duos/:id', async (req: Request, res: Response, next) => {
  try {
    await ensureDataLoaded();
    const { id } = req.params;
    const duo = DUOS.find((d) => d.id === id || d.slug === id);
    if (!duo) {
      res.status(404).json({ error: 'Duo non trouvé' });
      return;
    }
    res.json(duo);
  } catch (err) {
    next(err);
  }
});

// Explorer (Astrolabe)
app.get('/api/explorer/categories', async (_req: Request, res: Response, next) => {
  try {
    await ensureDataLoaded();
    res.json(EXPLORER_CATEGORIES);
  } catch (err) {
    next(err);
  }
});

// Redirection permanente /memoires -> /sagesses
app.get('/memoires', (_req: Request, res: Response) => {
  res.redirect(301, '/sagesses');
});

// Redirection permanente /entreprises -> /focus
app.get(['/entreprises', '/entreprise', '/lumieres'], (_req: Request, res: Response) => {
  res.redirect(301, '/focus');
});

app.get('/api/explorer/topics/:category', async (req: Request, res: Response, next) => {
  try {
    await ensureDataLoaded();
    let { category } = req.params;
    if (category === 'memoires') {
      category = 'sagesses';
    }
    const topics = (EXPLORER_CATALOG as Record<string, any>)[category] || [];
    res.json(topics);
  } catch (err) {
    next(err);
  }
});

// Coproduction
app.post('/api/coproduction/pledge', (req: Request, res: Response) => {
  const { seriesId, sharesCount, amount } = req.body;
  const pledge = {
    id: `pledge-${Date.now()}`,
    seriesId,
    sharesCount: Number(sharesCount) || 1,
    amount: Number(amount) || 10,
    createdAt: new Date().toISOString(),
    status: 'confirmed',
  };
  inMemoryPledges.push(pledge);
  res.status(201).json({ message: 'Coproduction confirmée avec succès', pledge });
});

app.get('/api/coproduction/portfolio', (_req: Request, res: Response) => {
  const totalShares = inMemoryPledges.reduce((sum, p) => sum + p.sharesCount, 0);
  const totalAmount = inMemoryPledges.reduce((sum, p) => sum + p.amount, 0);
  res.json({
    pledges: inMemoryPledges,
    summary: {
      totalShares,
      totalAmount,
      seriesCount: new Set(inMemoryPledges.map((p) => p.seriesId)).size,
    },
  });
});

app.get('/api/coproduction/simulation', async (req: Request, res: Response, next) => {
  try {
    await ensureDataLoaded();
    const { seriesId, sharesCount = '10' } = req.query;
    const shares = parseInt(sharesCount as string, 10) || 10;
    const PRICE_PER_SHARE = 10;
    const investedAmount = shares * PRICE_PER_SHARE;

    const scenarios = [
      {
        label: 'Scénario conservateur',
        viewerCount: 100000,
        revenuePerViewer: 0.05,
        projectedRevenue: 5000,
        yourShare: (shares / 1000) * 5000,
        roi: (((shares / 1000) * 5000 - investedAmount) / investedAmount) * 100,
      },
      {
        label: 'Scénario modéré',
        viewerCount: 500000,
        revenuePerViewer: 0.08,
        projectedRevenue: 40000,
        yourShare: (shares / 1000) * 40000,
        roi: (((shares / 1000) * 40000 - investedAmount) / investedAmount) * 100,
      },
      {
        label: 'Scénario optimiste',
        viewerCount: 2000000,
        revenuePerViewer: 0.12,
        projectedRevenue: 240000,
        yourShare: (shares / 1000) * 240000,
        roi: (((shares / 1000) * 240000 - investedAmount) / investedAmount) * 100,
      },
    ];

    const resolvedSeriesId =
      typeof seriesId === 'string' ? resolveCanonicalSeriesIdFn(seriesId) || seriesId : undefined;
    const series = resolvedSeriesId ? DOCUMENTARIES.find((d) => d.id === resolvedSeriesId) : undefined;

    res.json({
      sharesCount: shares,
      pricePerShare: PRICE_PER_SHARE,
      investedAmount,
      series: series ? { id: series.id, title: series.title } : null,
      scenarios,
    });
  } catch (err) {
    next(err);
  }
});

// Messaging
const handleGetThreads = (_req: Request, res: Response) => {
  res.json(inMemoryThreads);
};
const handleGetInvitations = (_req: Request, res: Response) => {
  res.json([]);
};
const handlePostMessage = (req: Request, res: Response) => {
  const { id } = req.params;
  const { text } = req.body;
  const message = {
    id: `msg-${Date.now()}`,
    threadId: id,
    content: text,
    createdAt: new Date().toISOString(),
  };
  inMemoryMessages.push(message);
  io.to(`thread:${id}`).emit('message', message);
  res.status(201).json(message);
};

app.get(['/api/messaging/threads', '/api/messages/threads'], handleGetThreads);
app.get(['/api/messaging/invitations', '/api/messages/invitations'], handleGetInvitations);
app.post(['/api/messaging/threads/:id/messages', '/api/messages/threads/:id/messages'], handlePostMessage);

app.post(['/api/messaging/invitations/:id/accept', '/api/messages/invitations/:id/accept'], (req: Request, res: Response) => {
  res.json({ success: true, invitationId: req.params.id, status: 'accepted' });
});

app.post(['/api/messaging/invitations/:id/decline', '/api/messages/invitations/:id/decline'], (req: Request, res: Response) => {
  res.json({ success: true, invitationId: req.params.id, status: 'declined' });
});

// Authentication & User preferences
app.post('/api/auth/register', (req: Request, res: Response) => {
  const { email, firstName, lastName } = req.body || {};
  if (!email) {
    res.status(400).json({ error: 'Email requis' });
    return;
  }
  const cleanEmail = email.trim().toLowerCase();
  const existing = inMemoryUsers.get(cleanEmail);
  if (existing) {
    res.json({
      message: 'Compte existant',
      token: `demo-token-${existing.id}`,
      user: existing,
    });
    return;
  }
  const newUser = {
    id: `usr-${Date.now()}`,
    email: cleanEmail,
    name: `${firstName || ''} ${lastName || ''}`.trim() || cleanEmail.split('@')[0],
    firstName: firstName || cleanEmail.split('@')[0],
    lastName: lastName || '',
    role: cleanEmail === 'romeoeshe@gmail.com' ? 'ADMIN' : 'USER',
    sharesCount: 10,
    messagePermission: 'all',
    pushNewMessage: true,
    messagePreview: true,
    language: 'fr',
    createdAt: new Date().toISOString().split('T')[0],
  };
  inMemoryUsers.set(cleanEmail, newUser);
  res.status(201).json({
    message: 'Compte créé avec succès',
    token: `demo-token-${newUser.id}`,
    user: newUser,
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const { email } = req.body || {};
  if (!email) {
    res.status(400).json({ error: 'Email requis' });
    return;
  }
  const cleanEmail = email.trim().toLowerCase();
  let user = inMemoryUsers.get(cleanEmail);
  if (!user) {
    user = {
      id: `usr-${Date.now()}`,
      email: cleanEmail,
      name: cleanEmail.split('@')[0],
      firstName: cleanEmail.split('@')[0],
      role: cleanEmail === 'romeoeshe@gmail.com' ? 'ADMIN' : 'USER',
      sharesCount: 10,
      createdAt: new Date().toISOString().split('T')[0],
    };
    inMemoryUsers.set(cleanEmail, user);
  }
  res.json({
    message: 'Connexion réussie',
    token: `demo-token-${user.id}`,
    user,
  });
});

app.get('/api/auth/me', (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    res.json(inMemoryUsers.get('romeoeshe@gmail.com') || null);
    return;
  }
  for (const user of inMemoryUsers.values()) {
    if (authHeader.includes(user.id)) {
      res.json(user);
      return;
    }
  }
  res.json(inMemoryUsers.get('romeoeshe@gmail.com') || null);
});

app.put('/api/auth/preferences', (req: Request, res: Response) => {
  res.json({ success: true, preferences: req.body });
});

let DOCUMENTARIES: any[] = [];
let DUOS: any[] = [];
let PROTAGONISTS: any[] = [];
let EXPLORER_CATEGORIES: any[] = [];
let EXPLORER_CATALOG: Record<string, any> = {};
let resolveCanonicalSeriesIdFn: (rawId?: string | null) => string | null = (id) => id ?? null;

const TRAILER_VOICE_NAME = 'Algenib';
const TRAILER_STYLE =
  "Voix d'homme noir africain francophone, timbre grave de baryton-basse naturellement chaud, posé, profond et humain, narration documentaire intimiste au phrasé fluide et respiré, sans aucune intonation robotique ni accent occidental artificiel. Prononcer « Vodoun » avec le son « ou » et prononcer le mot anglais « Rays » en anglais comme « Days » (/reɪz/).";

function cleanSpokenSegmentServer(text?: string): string {
  return (text || '')
    .trim()
    .replace(/[«»"]/g, '')
    .replace(/\bvodun\b/gi, 'Vodoun')
    .replace(/\s+/g, ' ');
}

let trailerPrewarmStarted = false;
async function prewarmTrailerSynopses(rawSynopses: string[]) {
  if (trailerPrewarmStarted || !process.env.GEMINI_API_KEY) return;
  trailerPrewarmStarted = true;

  const uniqueTexts = Array.from(
    new Set(rawSynopses.map((s) => cleanSpokenSegmentServer(s)).filter(Boolean))
  );

  for (const text of uniqueTexts) {
    const prepared = prepareTtsParams({
      text,
      style: TRAILER_STYLE,
      voiceName: TRAILER_VOICE_NAME,
    });
    if ('error' in prepared) continue;

    if (getCachedTtsWav(prepared.cacheKey)) continue;

    try {
      const existing = ttsInFlight.get(prepared.cacheKey);
      const pending =
        existing ||
        synthesizeSpeechWav(prepared.spokenText, prepared.style, prepared.voiceName)
          .then((wav) => {
            setTtsCache(prepared.cacheKey, wav);
            return wav;
          })
          .finally(() => {
            ttsInFlight.delete(prepared.cacheKey);
          });
      if (!existing) ttsInFlight.set(prepared.cacheKey, pending);
      await pending;
    } catch (err: any) {
      if (isQuotaOrRateLimitError(err)) {
        break;
      }
      // Continuer silencieusement sur les autres synopsis en cas d'erreur ponctuelle
    }

    await new Promise((resolve) => setTimeout(resolve, 450));
  }
}

let dataLoadPromise: Promise<void> | null = null;
function ensureDataLoaded(): Promise<void> {
  if (!dataLoadPromise) {
    dataLoadPromise = (async () => {
      let focusSynopses: string[] = [];
      let seriesSynopses: string[] = [];
      const unregisterTsx = registerTsx();
      try {
        const registry = await import('./src/data/seriesRegistry');
        resolveCanonicalSeriesIdFn = registry.resolveCanonicalSeriesId;
        seriesSynopses = (registry.SERIES_REGISTRY || []).map((s: any) => s?.synopsis || '');

        const focusModule = await import('./src/data/focusData');
        focusSynopses = (focusModule.FOCUS_DATA || []).map((f: any) => f?.synopsis || '');

        const mockData = await import('./src/data/mockData');
        DOCUMENTARIES = mockData.DOCUMENTARIES;
        DUOS = mockData.DUOS;
        PROTAGONISTS = mockData.PROTAGONISTS;

        const explorerData = await import('./src/data/explorerTopicsData');
        EXPLORER_CATEGORIES = explorerData.EXPLORER_CATEGORIES;
        EXPLORER_CATALOG = explorerData.EXPLORER_CATALOG;
      } finally {
        unregisterTsx();
      }
    })();
  }
  return dataLoadPromise;
}

// Vite & Static Server
async function startServer() {
  app.use('/archive', (_req: Request, res: Response) => {
    res.status(404).end();
  });

  if (!isProd) {
    app.use(express.static(path.resolve(__dirname, 'public'), { maxAge: '1h' }));
    const srcAssetsStatic = express.static(path.resolve(__dirname, 'src/assets'), { maxAge: '1h' });
    app.use('/src/assets', (req: Request, res: Response, next) => {
      if ('import' in req.query || req.originalUrl.includes('?import')) {
        return next();
      }
      return srcAssetsStatic(req, res, next);
    });

    const vitePromise = (async () => {
      const { createServer: createViteServer } = await import('vite');
      return createViteServer({
        server: { 
          middlewareMode: true,
          hmr: false,
          ws: false,
          watch: null,
        },
        appType: 'spa',
      });
    })();
    vitePromise.catch((err) => {
      console.error('[YonyWood] Vite startup error:', err);
    });

    app.use((req: Request, res: Response, next) => {
      vitePromise
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });

    app.use('*', async (req: Request, res: Response, next) => {
      if (req.originalUrl.startsWith('/api') || req.originalUrl.startsWith('/socket.io')) {
        return next();
      }
      if (req.originalUrl.match(/\.(jpg|jpeg|png|gif|svg|webp|avif|ico|mp4|webm|woff|woff2|ttf|eot)$/i)) {
        res.status(404).end();
        return;
      }
      try {
        const vite = await vitePromise;
        const url = req.originalUrl;
        const template = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
        const html = await vite.transformIndexHtml(url, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e: any) {
        try {
          const vite = await vitePromise;
          vite.ssrFixStacktrace(e);
        } catch {
          // ignore if vite failed to initialize
        }
        next(e);
      }
    });

    // Express error handler
    app.use((err: any, _req: Request, res: Response, _next: any) => {
      console.error('[YonyWood Server Error]:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Internal Server Error', message: err?.message || String(err) });
      }
    });
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  httpServer.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Exiting cleanly.`);
    } else {
      console.error('HTTP Server error:', err);
    }
    process.exit(1);
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(`🚀 YonyWood server running at http://${HOST}:${PORT}`);
  });

  // Warm up in-memory data in background without delaying HTTP port binding
  ensureDataLoaded().catch((err) => {
    console.error('[YonyWood] Data warmup error:', err);
  });
}

// Global safety guards
process.on('uncaughtException', (err) => {
  console.error('[YonyWood] Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[YonyWood] Unhandled Rejection at:', promise, 'reason:', reason);
});

const gracefulShutdown = () => {
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
