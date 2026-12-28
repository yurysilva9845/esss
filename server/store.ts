import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { CreateVoicePayload, HistoryEntry, VoiceItem } from '../src/types/voxai.ts';

export const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = IS_SERVERLESS
  ? path.resolve(os.tmpdir(), 'voxai-studio-data')
  : path.resolve(process.cwd(), 'data');
const AUDIO_DIR = path.resolve(DATA_DIR, 'audio');
const VOICES_FILE = path.resolve(DATA_DIR, 'voices.json');
const HISTORY_FILE = path.resolve(DATA_DIR, 'history.json');

const MAX_HISTORY_ENTRIES = 100;

export const DEFAULT_SARAH_REFERENCE_ID = '933563129e564b19a115bedd57b7406a';

const SEED_VOICES: VoiceItem[] = [
  {
    id: 'voice-sarah-default',
    voice_id: DEFAULT_SARAH_REFERENCE_ID,
    reference_id: DEFAULT_SARAH_REFERENCE_ID,
    name: 'Sarah',
    language: 'Multilíngue (PT-BR / EN)',
    languages: ['pt', 'en'],
    gender: 'female',
    description:
      'Voz oficial da documentação Fish Audio. Tom natural, articulado e expressivo, ideal para narrações, diálogos e validação do modelo S3 Pro Free.',
    category: 'Conversacional',
    tags: ['female', 'conversational', 'natural', 'multilingual'],
    avatar: null,
    author: { id: 'fish-audio', name: 'Fish Audio', avatar: null },
    like_count: 0,
    task_count: 0,
    sample_audio_url: null,
    sample_text: null,
    samples: [],
    isDefault: true,
    source: 'custom',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const REFERENCE_ID_REGEX = /^[a-zA-Z0-9_-]{12,80}$/;

// Cache em memória para eliminar leituras repetidas de voices.json e history.json em cada requisição
let storeInitialized = false;
let initInFlight: Promise<void> | null = null;
let voicesCache: VoiceItem[] = [...SEED_VOICES];
const voicesByReferenceMap = new Map<string, VoiceItem>(
  SEED_VOICES.map((v) => [v.reference_id, v])
);
let historyCache: HistoryEntry[] = [];
const pendingAudioWrites = new Map<string, Promise<void>>();
let historyPersistChain: Promise<void> = Promise.resolve();
let voicesPersistChain: Promise<void> = Promise.resolve();

function rebuildVoicesIndex(voices: VoiceItem[]): void {
  voicesCache = voices;
  voicesByReferenceMap.clear();
  for (const voice of voices) {
    voicesByReferenceMap.set(voice.reference_id, voice);
  }
}

function assertSafeId(id: string): string {
  if (!SAFE_ID_REGEX.test(id)) {
    throw new StoreValidationError('Identificador inválido.');
  }
  return id;
}

function resolveConfinedAudioPath(id: string): string {
  const safeId = assertSafeId(id);
  const resolved = path.resolve(AUDIO_DIR, `${safeId}.mp3`);
  if (!resolved.startsWith(AUDIO_DIR + path.sep)) {
    throw new Error('Caminho de áudio fora do diretório permitido.');
  }
  return resolved;
}

async function ensureDirectories(): Promise<void> {
  await fs.mkdir(AUDIO_DIR, { recursive: true });
}

async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  await ensureDirectories();
  const tempPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data), 'utf-8');
  await fs.rename(tempPath, filePath);
}

async function readJsonSafe<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

function normalizeStoredVoice(v: Partial<VoiceItem>): VoiceItem {
  const refId = v.reference_id ?? v.voice_id ?? DEFAULT_SARAH_REFERENCE_ID;
  return {
    id: v.id ?? `voice-${refId}`,
    voice_id: v.voice_id ?? refId,
    reference_id: refId,
    name: v.name ?? 'Voz Personalizada',
    description: v.description ?? '',
    avatar: v.avatar ?? null,
    language: v.language ?? 'Multilíngue',
    languages: Array.isArray(v.languages) ? v.languages : ['pt'],
    gender: v.gender ?? null,
    category: v.category ?? 'Personalizada',
    tags: Array.isArray(v.tags) ? v.tags : [],
    author: v.author ?? null,
    like_count: typeof v.like_count === 'number' ? v.like_count : 0,
    task_count: typeof v.task_count === 'number' ? v.task_count : 0,
    sample_audio_url: v.sample_audio_url ?? null,
    sample_text: v.sample_text ?? null,
    samples: Array.isArray(v.samples) ? v.samples : [],
    isDefault: v.isDefault,
    source: 'custom',
    createdAt: v.createdAt ?? new Date().toISOString(),
  };
}

export async function initializeStore(): Promise<void> {
  if (storeInitialized) return;
  if (initInFlight) return initInFlight;

  initInFlight = (async () => {
    await ensureDirectories();

    const [existingVoices, existingHistory] = await Promise.all([
      readJsonSafe<Partial<VoiceItem>[]>(VOICES_FILE),
      readJsonSafe<HistoryEntry[]>(HISTORY_FILE),
    ]);

    if (!existingVoices || !Array.isArray(existingVoices) || existingVoices.length === 0) {
      rebuildVoicesIndex([...SEED_VOICES]);
      await writeJsonAtomic(VOICES_FILE, voicesCache);
    } else {
      const normalized = existingVoices.map(normalizeStoredVoice);
      const hasSarah = normalized.some((v) => v.reference_id === DEFAULT_SARAH_REFERENCE_ID);
      if (!hasSarah) {
        const merged = [...SEED_VOICES, ...normalized];
        rebuildVoicesIndex(merged);
        await writeJsonAtomic(VOICES_FILE, voicesCache);
      } else {
        rebuildVoicesIndex(normalized);
      }
    }

    if (!existingHistory || !Array.isArray(existingHistory)) {
      historyCache = [];
      await writeJsonAtomic(HISTORY_FILE, historyCache);
    } else {
      historyCache = existingHistory.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }

    storeInitialized = true;
  })();

  try {
    await initInFlight;
  } finally {
    initInFlight = null;
  }
}

export async function listVoices(): Promise<VoiceItem[]> {
  await initializeStore();
  return [...voicesCache];
}

/**
 * Busca instantânea O(1) em memória (zero I/O em disco durante a síntese).
 */
export function findVoiceByReferenceIdSync(referenceId: string): VoiceItem | undefined {
  return voicesByReferenceMap.get(referenceId);
}

export async function findVoiceByReferenceId(referenceId: string): Promise<VoiceItem | undefined> {
  await initializeStore();
  return voicesByReferenceMap.get(referenceId);
}

export async function addVoice(payload: CreateVoicePayload): Promise<VoiceItem> {
  await initializeStore();

  const name = payload.name.trim();
  const reference_id = payload.reference_id.trim();
  const language = payload.language.trim();
  const description = payload.description.trim();
  const category = payload.category.trim();

  if (name.length < 2 || name.length > 80) {
    throw new StoreValidationError('O nome da voz deve ter entre 2 e 80 caracteres.');
  }
  if (!REFERENCE_ID_REGEX.test(reference_id)) {
    throw new StoreValidationError(
      'Informe um reference_id válido da Fish Audio (12 a 80 caracteres alfanuméricos, sem espaços).'
    );
  }
  if (language.length < 2 || language.length > 60) {
    throw new StoreValidationError('Informe o idioma da voz (2 a 60 caracteres).');
  }
  if (category.length < 2 || category.length > 60) {
    throw new StoreValidationError('Informe a categoria da voz (2 a 60 caracteres).');
  }
  if (description.length > 400) {
    throw new StoreValidationError('A descrição deve ter no máximo 400 caracteres.');
  }

  if (voicesCache.some((v) => v.reference_id.toLowerCase() === reference_id.toLowerCase())) {
    throw new StoreValidationError('Já existe uma voz cadastrada com este reference_id.');
  }

  const newVoice: VoiceItem = {
    id: `voice-${crypto.randomUUID()}`,
    voice_id: reference_id,
    reference_id,
    name,
    language,
    languages: [language.toLowerCase().slice(0, 2)],
    gender: null,
    description: description || 'Voz cadastrada manualmente via Fish Audio reference_id.',
    category,
    tags: [category.toLowerCase()],
    avatar: null,
    author: null,
    like_count: 0,
    task_count: 0,
    sample_audio_url: null,
    sample_text: null,
    samples: [],
    isDefault: false,
    source: 'custom',
    createdAt: new Date().toISOString(),
  };

  const nextVoices = [...voicesCache, newVoice];
  rebuildVoicesIndex(nextVoices);

  voicesPersistChain = voicesPersistChain
    .catch(() => {})
    .then(() => writeJsonAtomic(VOICES_FILE, voicesCache));
  await voicesPersistChain;

  return newVoice;
}

export async function deleteVoice(id: string): Promise<boolean> {
  assertSafeId(id);
  await initializeStore();

  const target = voicesCache.find((v) => v.id === id);
  if (!target) {
    return false;
  }
  if (target.isDefault) {
    throw new StoreValidationError('A voz padrão Sarah da documentação não pode ser removida.');
  }
  const updated = voicesCache.filter((v) => v.id !== id);
  rebuildVoicesIndex(updated);

  voicesPersistChain = voicesPersistChain
    .catch(() => {})
    .then(() => writeJsonAtomic(VOICES_FILE, voicesCache));
  await voicesPersistChain;

  return true;
}

export async function listHistory(): Promise<HistoryEntry[]> {
  await initializeStore();
  return [...historyCache];
}

export interface SaveHistoryParams {
  text: string;
  voiceId: string;
  voiceName: string;
  referenceId: string;
  provider?: 'fish_audio' | 'freetts' | 'speechify';
  model?: string;
  format?: string;
  bitrate: number;
  speed: number;
  pitch?: number;
  mode: 'standard' | 'stream';
  audioBuffer: Buffer;
  srtUrl?: string | null;
}

/**
 * Registra o item no histórico em memória de forma síncrona (0ms de espera em disco)
 * e agenda a persistência do arquivo de áudio e do history.json em segundo plano de forma serializada.
 * Retorna imediatamente o `entry` (com ID válido) e a `persistPromise` para controle opcional.
 */
export function enqueueHistorySave(params: SaveHistoryParams): {
  entry: HistoryEntry;
  persistPromise: Promise<void>;
} {
  const id = `aud_${crypto.randomBytes(10).toString('hex')}`;
  const audioPath = resolveConfinedAudioPath(id);

  const entry: HistoryEntry = {
    id,
    text: params.text,
    voiceId: params.voiceId,
    voiceName: params.voiceName,
    referenceId: params.referenceId,
    provider: params.provider ?? 'fish_audio',
    model: params.model ?? 's3-pro-free',
    format: params.format ?? 'mp3',
    bitrate: params.bitrate,
    speed: params.speed,
    pitch: params.pitch,
    sizeBytes: params.audioBuffer.byteLength,
    mode: params.mode,
    createdAt: new Date().toISOString(),
    audioUrl: `/api/history/${id}/audio`,
    srtUrl: params.srtUrl ?? null,
  };

  // Atualiza cache em memória imediatamente para consistência instantânea em GET /api/history
  const trimmedOverflow = historyCache.length >= MAX_HISTORY_ENTRIES
    ? historyCache.slice(MAX_HISTORY_ENTRIES - 1)
    : [];
  historyCache = [entry, ...historyCache.slice(0, MAX_HISTORY_ENTRIES - 1)];

  const snapshot = [...historyCache];

  const writeAudioPromise = (async () => {
    await ensureDirectories();
    await fs.writeFile(audioPath, params.audioBuffer);
  })().finally(() => {
    pendingAudioWrites.delete(id);
  });

  pendingAudioWrites.set(id, writeAudioPromise);

  const persistPromise = writeAudioPromise
    .then(() => {
      historyPersistChain = historyPersistChain
        .catch(() => {})
        .then(async () => {
          await writeJsonAtomic(HISTORY_FILE, snapshot);
          // Remove arquivos MP3 excedentes quando o histórico passa do limite de 100 itens
          for (const removed of trimmedOverflow) {
            try {
              await fs.unlink(resolveConfinedAudioPath(removed.id));
            } catch {
              // arquivo já removido
            }
          }
        });
      return historyPersistChain;
    })
    .catch(() => {
      // Não derruba o processo em caso de erro de disco efêmero
    });

  return { entry, persistPromise };
}

export async function saveHistoryEntry(params: SaveHistoryParams): Promise<HistoryEntry> {
  await initializeStore();
  const { entry, persistPromise } = enqueueHistorySave(params);
  await persistPromise;
  return entry;
}

export async function getHistoryAudio(
  id: string
): Promise<{ entry: HistoryEntry; filePath: string; sizeBytes: number } | null> {
  const safeId = assertSafeId(id);
  await initializeStore();

  const entry = historyCache.find((item) => item.id === safeId);
  if (!entry) return null;

  // Se o MP3 ainda estiver terminando de ser gravado em segundo plano, aguarda sem condição de corrida
  const inFlightWrite = pendingAudioWrites.get(safeId);
  if (inFlightWrite) {
    try {
      await inFlightWrite;
    } catch {
      return null;
    }
  }

  const filePath = resolveConfinedAudioPath(safeId);
  try {
    const stat = await fs.stat(filePath);
    return { entry, filePath, sizeBytes: stat.size };
  } catch {
    return null;
  }
}

export async function deleteHistoryEntry(id: string): Promise<boolean> {
  const safeId = assertSafeId(id);
  await initializeStore();

  const exists = historyCache.some((item) => item.id === safeId);
  if (!exists) return false;

  historyCache = historyCache.filter((item) => item.id !== safeId);
  const snapshot = [...historyCache];

  historyPersistChain = historyPersistChain
    .catch(() => {})
    .then(() => writeJsonAtomic(HISTORY_FILE, snapshot));
  await historyPersistChain;

  const filePath = resolveConfinedAudioPath(safeId);
  try {
    await fs.unlink(filePath);
  } catch {
    // Arquivo já não existe no disco
  }
  return true;
}

export class StoreValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoreValidationError';
  }
}
