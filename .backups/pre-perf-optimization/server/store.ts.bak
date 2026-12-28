import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { CreateVoicePayload, HistoryEntry, VoiceItem } from '../src/types/voxai.ts';

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = IS_SERVERLESS
  ? path.resolve(os.tmpdir(), 'voxai-studio-data')
  : path.resolve(process.cwd(), 'data');
const AUDIO_DIR = path.resolve(DATA_DIR, 'audio');
const VOICES_FILE = path.resolve(DATA_DIR, 'voices.json');
const HISTORY_FILE = path.resolve(DATA_DIR, 'history.json');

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
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), 'utf-8');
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
  await ensureDirectories();

  const existingVoices = await readJsonSafe<Partial<VoiceItem>[]>(VOICES_FILE);
  if (!existingVoices || !Array.isArray(existingVoices) || existingVoices.length === 0) {
    await writeJsonAtomic(VOICES_FILE, SEED_VOICES);
  } else {
    const normalized = existingVoices.map(normalizeStoredVoice);
    const hasSarah = normalized.some((v) => v.reference_id === DEFAULT_SARAH_REFERENCE_ID);
    if (!hasSarah) {
      await writeJsonAtomic(VOICES_FILE, [...SEED_VOICES, ...normalized]);
    }
  }

  const existingHistory = await readJsonSafe<HistoryEntry[]>(HISTORY_FILE);
  if (!existingHistory || !Array.isArray(existingHistory)) {
    await writeJsonAtomic(HISTORY_FILE, []);
  }
}

export async function listVoices(): Promise<VoiceItem[]> {
  await initializeStore();
  const voices = await readJsonSafe<Partial<VoiceItem>[]>(VOICES_FILE);
  return Array.isArray(voices) ? voices.map(normalizeStoredVoice) : SEED_VOICES;
}

export async function findVoiceByReferenceId(referenceId: string): Promise<VoiceItem | undefined> {
  const voices = await listVoices();
  return voices.find((v) => v.reference_id === referenceId);
}

export async function addVoice(payload: CreateVoicePayload): Promise<VoiceItem> {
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

  const voices = await listVoices();
  if (voices.some((v) => v.reference_id.toLowerCase() === reference_id.toLowerCase())) {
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

  await writeJsonAtomic(VOICES_FILE, [...voices, newVoice]);
  return newVoice;
}

export async function deleteVoice(id: string): Promise<boolean> {
  assertSafeId(id);
  const voices = await listVoices();
  const target = voices.find((v) => v.id === id);
  if (!target) {
    return false;
  }
  if (target.isDefault) {
    throw new StoreValidationError('A voz padrão Sarah da documentação não pode ser removida.');
  }
  const updated = voices.filter((v) => v.id !== id);
  await writeJsonAtomic(VOICES_FILE, updated);
  return true;
}

export async function listHistory(): Promise<HistoryEntry[]> {
  await initializeStore();
  const items = await readJsonSafe<HistoryEntry[]>(HISTORY_FILE);
  if (!Array.isArray(items)) return [];
  return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function saveHistoryEntry(params: {
  text: string;
  voiceId: string;
  voiceName: string;
  referenceId: string;
  bitrate: number;
  speed: number;
  mode: 'standard' | 'stream';
  audioBuffer: Buffer;
}): Promise<HistoryEntry> {
  await ensureDirectories();
  const id = `aud_${crypto.randomBytes(10).toString('hex')}`;
  const audioPath = resolveConfinedAudioPath(id);
  await fs.writeFile(audioPath, params.audioBuffer);

  const entry: HistoryEntry = {
    id,
    text: params.text,
    voiceId: params.voiceId,
    voiceName: params.voiceName,
    referenceId: params.referenceId,
    model: 's3-pro-free',
    format: 'mp3',
    bitrate: params.bitrate,
    speed: params.speed,
    sizeBytes: params.audioBuffer.byteLength,
    mode: params.mode,
    createdAt: new Date().toISOString(),
    audioUrl: `/api/history/${id}/audio`,
  };

  const current = await listHistory();
  // Mantém os 100 registros mais recentes preservando os áudios antigos no disco apenas enquanto listados
  const updated = [entry, ...current];
  await writeJsonAtomic(HISTORY_FILE, updated);
  return entry;
}

export async function getHistoryAudio(id: string): Promise<{ entry: HistoryEntry; filePath: string } | null> {
  const safeId = assertSafeId(id);
  const items = await listHistory();
  const entry = items.find((item) => item.id === safeId);
  if (!entry) return null;

  const filePath = resolveConfinedAudioPath(safeId);
  try {
    await fs.access(filePath);
    return { entry, filePath };
  } catch {
    return null;
  }
}

export async function deleteHistoryEntry(id: string): Promise<boolean> {
  const safeId = assertSafeId(id);
  const items = await listHistory();
  const exists = items.some((item) => item.id === safeId);
  if (!exists) return false;

  const updated = items.filter((item) => item.id !== safeId);
  await writeJsonAtomic(HISTORY_FILE, updated);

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
