import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type {
  FreeTtsOutputFormat,
  LanguageOption,
  LanguagesResponse,
  VoiceItem,
  VoicesSearchResponse,
} from '../src/types/voxai.ts';
import { FishAudioError, type SynthesisCacheStatus } from './fishAudio.ts';
import { FEATURED_LANGUAGE_CODES, formatLanguageName } from './fishVoices.ts';
import {
  FishHttpTransportError,
  readStreamToBuffer,
  requestFishHttps,
} from './httpClient.ts';

export const FREETTS_API_BASE = 'https://freetts.org/api';
export const FREETTS_TTS_ENDPOINT = `${FREETTS_API_BASE}/v1/tts`;
export const FREETTS_VOICES_ENDPOINT = `${FREETTS_API_BASE}/voices`;
export const FREETTS_MODEL_LABEL = 'freetts-neural' as const;
export const DEFAULT_FREETTS_VOICE = 'pt-BR-FranciscaNeural';

export const ALLOWED_FREETTS_FORMATS: FreeTtsOutputFormat[] = ['mp3', 'mp3-hd', 'wav', 'ogg'];
export const FREETTS_MAX_TEXT_LENGTH = 25000;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHORT_NAME_REGEX = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]+){1,5}$/;
const RATE_REGEX = /^[+-]\d{1,3}%$/;
const PITCH_REGEX = /^[+-]\d{1,2}Hz$/i;

// Cache em memória do catálogo FreeTTS (2.489+ vozes) por 10 minutos
const VOICES_CACHE_TTL_MS = 10 * 60_000;
let cachedFreeTtsCatalog: {
  expiresAt: number;
  voices: VoiceItem[];
  freeCount: number;
  languages: LanguageOption[];
} | null = null;
let inFlightCatalogPromise: Promise<{
  voices: VoiceItem[];
  freeCount: number;
  languages: LanguageOption[];
}> | null = null;

// Cache LRU curto para sínteses idênticas da FreeTTS (5 min, máx 20 entradas / 16 MB)
const FREETTS_SYNTH_CACHE_TTL_MS = 5 * 60_000;
const FREETTS_SYNTH_CACHE_MAX_ENTRIES = 20;
const FREETTS_SYNTH_CACHE_MAX_BYTES = 16 * 1024 * 1024;

interface FreeTtsCacheEntry {
  audioBuffer: Buffer;
  contentType: string;
  fileId: string;
  format: FreeTtsOutputFormat;
  expiresAt: number;
  sizeBytes: number;
}

const freeTtsSynthCache = new Map<string, FreeTtsCacheEntry>();
let freeTtsSynthCacheBytes = 0;

interface InFlightFreeTtsSynth {
  promise: Promise<{
    audioBuffer: Buffer;
    contentType: string;
    fileId: string;
    timings: FreeTtsTimings;
  }>;
}

const inFlightFreeTtsSynths = new Map<string, InFlightFreeTtsSynth>();

export interface FreeTtsTimings {
  startedAt: string;
  socketReused: boolean;
  ttsStepMs: number;
  audioFetchMs: number;
  providerTotalMs: number;
}

export interface ValidatedFreeTtsInput {
  text: string;
  voice: string;
  voice_name: string | null;
  rate: string;
  speed: number;
  pitch: string;
  pitchHz: number;
  output_format: FreeTtsOutputFormat;
  saveToHistory: boolean;
}

interface RawFreeTtsVoice {
  Name?: unknown;
  ShortName?: unknown;
  Gender?: unknown;
  Locale?: unknown;
  LocaleName?: unknown;
  FriendlyName?: unknown;
  Tier?: unknown;
  RequiresPro?: unknown;
  Source?: unknown;
  VoiceTag?: {
    ContentCategories?: unknown;
    VoicePersonalities?: unknown;
  } | null;
}

export function isFreeTtsApiKeyConfigured(): boolean {
  const key = process.env.FREETTS_API_KEY?.trim();
  if (!key) return false;
  if (
    key === 'sua_chave_freetts_aqui' ||
    key === 'sua_chave_aqui' ||
    key === 'YOUR_FREETTS_API_KEY' ||
    key === 'MY_FREETTS_API_KEY'
  ) {
    return false;
  }
  return key.length >= 8;
}

function getFreeTtsApiKeyOrThrow(): string {
  if (!isFreeTtsApiKeyConfigured()) {
    throw new FishAudioError(
      502,
      'FREETTS_UNAVAILABLE',
      'A credencial da FreeTTS API ainda não está configurada no servidor.',
      'Defina a variável FREETTS_API_KEY no ambiente do backend (ou Environment Variables da Vercel) para gerar áudio via FreeTTS.'
    );
  }
  return process.env.FREETTS_API_KEY!.trim();
}

function getTimeoutMs(): number {
  const parsed = Number(process.env.FISH_API_TIMEOUT_MS);
  if (Number.isFinite(parsed) && parsed >= 5000 && parsed <= 180000) {
    return parsed;
  }
  return 60000;
}

function roundMs(value: number): number {
  return Math.round(Math.max(0, value) * 10) / 10;
}

export function speedToFreeTtsRate(speed: number): string {
  const clamped = Math.min(2.0, Math.max(0.5, speed));
  const pct = Math.round((clamped - 1.0) * 100);
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

export function formatPitchHz(hz: number): string {
  const clamped = Math.min(20, Math.max(-20, Math.round(hz)));
  return clamped >= 0 ? `+${clamped}Hz` : `${clamped}Hz`;
}

export function getFreeTtsContentType(format: FreeTtsOutputFormat): string {
  switch (format) {
    case 'wav':
      return 'audio/wav';
    case 'ogg':
      return 'audio/ogg';
    case 'mp3-hd':
    case 'mp3':
    default:
      return 'audio/mpeg';
  }
}

export function getFreeTtsFileExtension(format: FreeTtsOutputFormat): string {
  switch (format) {
    case 'wav':
      return 'wav';
    case 'ogg':
      return 'ogg';
    case 'mp3-hd':
    case 'mp3':
    default:
      return 'mp3';
  }
}

export function validateFreeTtsInput(raw: unknown): ValidatedFreeTtsInput {
  if (!raw || typeof raw !== 'object') {
    throw new FishAudioError(400, 'INVALID_PAYLOAD', 'Corpo da solicitação inválido.');
  }

  const body = raw as Record<string, unknown>;

  if (typeof body.text !== 'string') {
    throw new FishAudioError(422, 'VALIDATION_ERROR', 'O campo "text" é obrigatório.');
  }

  const text = body.text.trim();
  if (text.length === 0) {
    throw new FishAudioError(422, 'EMPTY_TEXT', 'Digite um texto antes de gerar o áudio.');
  }
  if (text.length > FREETTS_MAX_TEXT_LENGTH) {
    throw new FishAudioError(
      422,
      'TEXT_TOO_LONG',
      `O texto ultrapassa o limite máximo suportado (${FREETTS_MAX_TEXT_LENGTH} caracteres).`
    );
  }

  const rawVoice =
    typeof body.voice === 'string' && body.voice.trim().length > 0
      ? body.voice.trim()
      : typeof body.voice_id === 'string' && body.voice_id.trim().length > 0
        ? body.voice_id.trim()
        : DEFAULT_FREETTS_VOICE;

  if (!SHORT_NAME_REGEX.test(rawVoice) || rawVoice.length > 80) {
    throw new FishAudioError(
      422,
      'INVALID_VOICE_ID',
      'Identificador de voz FreeTTS inválido. Use um ShortName oficial (ex.: pt-BR-FranciscaNeural, en-US-JennyNeural).'
    );
  }

  const voiceName =
    typeof body.voice_name === 'string' && body.voice_name.trim().length > 0
      ? body.voice_name.trim().slice(0, 120)
      : null;

  // Velocidade: aceita `rate` direto ("-50%" a "+100%") ou `speed` numérico (0.5x a 2.0x)
  let speed = 1.0;
  let rate = '+0%';
  if (typeof body.rate === 'string' && body.rate.trim().length > 0) {
    const trimmedRate = body.rate.trim();
    if (!RATE_REGEX.test(trimmedRate)) {
      throw new FishAudioError(
        422,
        'INVALID_RATE',
        'O parâmetro "rate" deve estar entre -50% e +100% (ex.: +0%, +25%, -20%).'
      );
    }
    const numericPct = Number(trimmedRate.slice(0, -1));
    if (!Number.isFinite(numericPct) || numericPct < -50 || numericPct > 100) {
      throw new FishAudioError(
        422,
        'INVALID_RATE',
        'O parâmetro "rate" deve estar entre -50% e +100%.'
      );
    }
    rate = numericPct >= 0 ? `+${numericPct}%` : `${numericPct}%`;
    speed = Math.round((1 + numericPct / 100) * 100) / 100;
  } else if (body.speed !== undefined) {
    const parsedSpeed = Number(body.speed);
    if (!Number.isFinite(parsedSpeed) || parsedSpeed < 0.5 || parsedSpeed > 2.0) {
      throw new FishAudioError(
        422,
        'INVALID_SPEED',
        'A velocidade da voz deve estar entre 0.5x e 2.0x.'
      );
    }
    speed = Math.round(parsedSpeed * 100) / 100;
    rate = speedToFreeTtsRate(speed);
  }

  // Tom (Pitch): aceita "-20Hz" a "+20Hz" ou número -20..20
  let pitchHz = 0;
  let pitch = '+0Hz';
  if (typeof body.pitch === 'string' && body.pitch.trim().length > 0) {
    const trimmedPitch = body.pitch.trim();
    if (!PITCH_REGEX.test(trimmedPitch)) {
      throw new FishAudioError(
        422,
        'INVALID_PITCH',
        'O parâmetro "pitch" deve estar entre -20Hz e +20Hz (ex.: +0Hz, +5Hz, -10Hz).'
      );
    }
    const parsedHz = Number(trimmedPitch.slice(0, -2));
    if (!Number.isFinite(parsedHz) || parsedHz < -20 || parsedHz > 20) {
      throw new FishAudioError(
        422,
        'INVALID_PITCH',
        'O parâmetro "pitch" deve estar entre -20Hz e +20Hz.'
      );
    }
    pitchHz = Math.round(parsedHz);
    pitch = formatPitchHz(pitchHz);
  } else if (typeof body.pitch === 'number') {
    if (!Number.isFinite(body.pitch) || body.pitch < -20 || body.pitch > 20) {
      throw new FishAudioError(
        422,
        'INVALID_PITCH',
        'O parâmetro "pitch" deve estar entre -20 e +20 Hz.'
      );
    }
    pitchHz = Math.round(body.pitch);
    pitch = formatPitchHz(pitchHz);
  }

  let outputFormat: FreeTtsOutputFormat = 'mp3';
  const rawFormat = body.output_format ?? body.format;
  if (rawFormat !== undefined) {
    if (
      typeof rawFormat !== 'string' ||
      !ALLOWED_FREETTS_FORMATS.includes(rawFormat as FreeTtsOutputFormat)
    ) {
      throw new FishAudioError(
        422,
        'UNSUPPORTED_FORMAT',
        `Formato não suportado pela FreeTTS API. Valores aceitos: ${ALLOWED_FREETTS_FORMATS.join(', ')}.`
      );
    }
    outputFormat = rawFormat as FreeTtsOutputFormat;
  }

  const saveToHistory = body.saveToHistory !== false;

  return {
    text,
    voice: rawVoice,
    voice_name: voiceName,
    rate,
    speed,
    pitch,
    pitchHz,
    output_format: outputFormat,
    saveToHistory,
  };
}

function parseUpstreamDetail(rawText: string): string | undefined {
  const trimmed = rawText.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const candidate = parsed.detail || parsed.message || parsed.error;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim().slice(0, 260);
    }
  } catch {
    // texto simples
  }
  if (trimmed.startsWith('<!') || trimmed.startsWith('<html')) return undefined;
  return trimmed.slice(0, 260);
}

function mapFreeTtsHttpError(statusCode: number, rawText: string): FishAudioError {
  const detail = parseUpstreamDetail(rawText);
  switch (statusCode) {
    case 400:
    case 422:
      return new FishAudioError(
        statusCode,
        'FREETTS_BAD_REQUEST',
        'Parâmetros rejeitados pela FreeTTS API. Verifique a voz, taxa, tom e limite de caracteres.',
        detail
      );
    case 401:
      return new FishAudioError(
        401,
        'FREETTS_UNAUTHORIZED',
        'Chave da FreeTTS API inválida ou não autorizada. Verifique a variável FREETTS_API_KEY no backend.',
        detail
      );
    case 403:
      return new FishAudioError(
        403,
        'FREETTS_FORBIDDEN',
        'Recurso ou voz exige plano FreeTTS PRO ou permissão adicional na conta.',
        detail
      );
    case 404:
      return new FishAudioError(
        404,
        'FREETTS_NOT_FOUND',
        'Arquivo ou recurso não encontrado na FreeTTS API (arquivos expiram após 1 hora).',
        detail
      );
    case 429:
      return new FishAudioError(
        429,
        'FREETTS_RATE_LIMIT',
        'Limite de taxa da FreeTTS API atingido (plano gratuito: 10 requisições/minuto ou cota diária). Aguarde 60 segundos e tente novamente.',
        detail
      );
    default:
      return new FishAudioError(
        statusCode >= 500 ? 502 : statusCode,
        'FREETTS_UPSTREAM_ERROR',
        `Erro na comunicação com a FreeTTS API (HTTP ${statusCode}).`,
        detail
      );
  }
}

function buildFreeTtsCacheKey(input: ValidatedFreeTtsInput): string {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify([
        'freetts',
        input.text,
        input.voice,
        input.rate,
        input.pitch,
        input.output_format,
      ])
    )
    .digest('hex');
}

function getCachedFreeTts(key: string): FreeTtsCacheEntry | null {
  const entry = freeTtsSynthCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    freeTtsSynthCache.delete(key);
    freeTtsSynthCacheBytes = Math.max(0, freeTtsSynthCacheBytes - entry.sizeBytes);
    return null;
  }
  freeTtsSynthCache.delete(key);
  freeTtsSynthCache.set(key, entry);
  return entry;
}

function storeCachedFreeTts(key: string, entry: Omit<FreeTtsCacheEntry, 'expiresAt' | 'sizeBytes'>): void {
  const sizeBytes = entry.audioBuffer.byteLength;
  if (sizeBytes === 0 || sizeBytes > FREETTS_SYNTH_CACHE_MAX_BYTES / 2) return;

  const now = Date.now();
  for (const [k, item] of freeTtsSynthCache.entries()) {
    if (item.expiresAt <= now) {
      freeTtsSynthCache.delete(k);
      freeTtsSynthCacheBytes = Math.max(0, freeTtsSynthCacheBytes - item.sizeBytes);
    }
  }

  while (
    freeTtsSynthCache.size >= FREETTS_SYNTH_CACHE_MAX_ENTRIES ||
    freeTtsSynthCacheBytes + sizeBytes > FREETTS_SYNTH_CACHE_MAX_BYTES
  ) {
    const oldestKey = freeTtsSynthCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = freeTtsSynthCache.get(oldestKey);
    freeTtsSynthCache.delete(oldestKey);
    if (oldest) {
      freeTtsSynthCacheBytes = Math.max(0, freeTtsSynthCacheBytes - oldest.sizeBytes);
    }
  }

  freeTtsSynthCache.set(key, {
    ...entry,
    sizeBytes,
    expiresAt: now + FREETTS_SYNTH_CACHE_TTL_MS,
  });
  freeTtsSynthCacheBytes += sizeBytes;
}

async function executeFreeTtsTwoStep(
  input: ValidatedFreeTtsInput,
  signal?: AbortSignal
): Promise<{
  audioBuffer: Buffer;
  contentType: string;
  fileId: string;
  timings: FreeTtsTimings;
}> {
  const apiKey = getFreeTtsApiKeyOrThrow();
  const timeoutMs = getTimeoutMs();
  const startedAt = new Date().toISOString();
  const t0 = performance.now();

  // Passo 1: POST /api/v1/tts -> { file_id }
  let step1Res;
  try {
    step1Res = await requestFishHttps(FREETTS_TTS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        text: input.text,
        voice: input.voice,
        rate: input.rate,
        pitch: input.pitch,
        output_format: input.output_format,
      }),
      timeoutMs,
      signal,
    });
  } catch (err) {
    if (err instanceof FishHttpTransportError && err.kind === 'timeout') {
      throw new FishAudioError(
        504,
        'FREETTS_TIMEOUT',
        'Tempo limite excedido ao gerar áudio na FreeTTS API.'
      );
    }
    if (err instanceof FishHttpTransportError && err.kind === 'aborted') {
      throw new FishAudioError(499, 'CLIENT_ABORTED', 'Solicitação cancelada pelo cliente.');
    }
    throw new FishAudioError(
      502,
      'FREETTS_CONNECTION_FAILED',
      'Falha de conexão ao comunicar com a FreeTTS API.'
    );
  }

  let fileId = '';
  let socketReused = step1Res.timings.socketReused;
  try {
    const rawBuf = await readStreamToBuffer(step1Res.stream);
    const rawText = rawBuf.toString('utf8');

    if (step1Res.statusCode < 200 || step1Res.statusCode >= 300) {
      throw mapFreeTtsHttpError(step1Res.statusCode, rawText);
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      throw new FishAudioError(
        502,
        'FREETTS_INVALID_RESPONSE',
        'A FreeTTS API retornou uma resposta JSON inválida.'
      );
    }

    if (typeof parsed.file_id !== 'string' || !UUID_REGEX.test(parsed.file_id.trim())) {
      throw new FishAudioError(
        502,
        'FREETTS_MISSING_FILE_ID',
        'A FreeTTS API não retornou um file_id válido para download do áudio.'
      );
    }
    fileId = parsed.file_id.trim();
  } finally {
    step1Res.cleanup();
  }

  const tAfterStep1 = performance.now();

  // Passo 2: GET /api/audio/{file_id} (reutiliza o mesmo socket Keep-Alive)
  let step2Res;
  try {
    step2Res = await requestFishHttps(`${FREETTS_API_BASE}/audio/${fileId}`, {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        Accept: 'audio/*, application/octet-stream',
      },
      timeoutMs,
      signal,
    });
  } catch (err) {
    if (err instanceof FishHttpTransportError && err.kind === 'timeout') {
      throw new FishAudioError(
        504,
        'FREETTS_TIMEOUT',
        'Tempo limite excedido ao baixar o áudio gerado pela FreeTTS API.'
      );
    }
    if (err instanceof FishHttpTransportError && err.kind === 'aborted') {
      throw new FishAudioError(499, 'CLIENT_ABORTED', 'Solicitação cancelada pelo cliente.');
    }
    throw new FishAudioError(
      502,
      'FREETTS_CONNECTION_FAILED',
      'Falha ao baixar o arquivo de áudio da FreeTTS API.'
    );
  }

  try {
    const audioBuffer = await readStreamToBuffer(step2Res.stream);
    if (step2Res.statusCode < 200 || step2Res.statusCode >= 300) {
      throw mapFreeTtsHttpError(step2Res.statusCode, audioBuffer.toString('utf8'));
    }

    if (audioBuffer.byteLength === 0) {
      throw new FishAudioError(
        502,
        'EMPTY_AUDIO_RESPONSE',
        'A FreeTTS API retornou um arquivo de áudio vazio.'
      );
    }

    const tEnd = performance.now();
    const contentType = getFreeTtsContentType(input.output_format);

    return {
      audioBuffer,
      contentType,
      fileId,
      timings: {
        startedAt,
        socketReused: socketReused || step2Res.timings.socketReused,
        ttsStepMs: roundMs(tAfterStep1 - t0),
        audioFetchMs: roundMs(tEnd - tAfterStep1),
        providerTotalMs: roundMs(tEnd - t0),
      },
    };
  } finally {
    step2Res.cleanup();
  }
}

export async function synthesizeWithFreeTts(
  input: ValidatedFreeTtsInput,
  requestStartMs = performance.now(),
  signal?: AbortSignal
): Promise<{
  audioBuffer: Buffer;
  contentType: string;
  fileId: string;
  cacheStatus: SynthesisCacheStatus;
  timings: FreeTtsTimings;
  totalMs: number;
}> {
  const cacheKey = buildFreeTtsCacheKey(input);
  const cached = getCachedFreeTts(cacheKey);
  if (cached) {
    const totalMs = roundMs(performance.now() - requestStartMs);
    return {
      audioBuffer: cached.audioBuffer,
      contentType: cached.contentType,
      fileId: cached.fileId,
      cacheStatus: 'HIT',
      timings: {
        startedAt: new Date().toISOString(),
        socketReused: true,
        ttsStepMs: 0,
        audioFetchMs: 0,
        providerTotalMs: 0,
      },
      totalMs,
    };
  }

  const existing = inFlightFreeTtsSynths.get(cacheKey);
  if (existing) {
    const result = await existing.promise;
    return {
      ...result,
      cacheStatus: 'COALESCED',
      totalMs: roundMs(performance.now() - requestStartMs),
    };
  }

  const promise = executeFreeTtsTwoStep(input, signal);
  inFlightFreeTtsSynths.set(cacheKey, { promise });

  try {
    const result = await promise;
    storeCachedFreeTts(cacheKey, {
      audioBuffer: result.audioBuffer,
      contentType: result.contentType,
      fileId: result.fileId,
      format: input.output_format,
    });
    return {
      ...result,
      cacheStatus: 'MISS',
      totalMs: roundMs(performance.now() - requestStartMs),
    };
  } finally {
    inFlightFreeTtsSynths.delete(cacheKey);
  }
}

/**
 * Faz proxy seguro das legendas SRT geradas pela FreeTTS API para um file_id UUID válido.
 */
export async function fetchFreeTtsSrt(fileId: string): Promise<string> {
  const cleanId = fileId.trim();
  if (!UUID_REGEX.test(cleanId)) {
    throw new FishAudioError(
      422,
      'INVALID_FILE_ID',
      'Identificador de arquivo (file_id) inválido. Informe um UUID válido retornado pela FreeTTS API.'
    );
  }

  const headers: Record<string, string> = {
    Accept: 'text/plain, application/x-subrip, */*',
  };
  if (isFreeTtsApiKeyConfigured()) {
    headers['x-api-key'] = process.env.FREETTS_API_KEY!.trim();
  }

  let res;
  try {
    res = await requestFishHttps(`${FREETTS_API_BASE}/srt/${cleanId}`, {
      method: 'GET',
      headers,
      timeoutMs: getTimeoutMs(),
    });
  } catch (err) {
    if (err instanceof FishHttpTransportError && err.kind === 'timeout') {
      throw new FishAudioError(504, 'FREETTS_TIMEOUT', 'Tempo limite ao baixar legendas SRT.');
    }
    throw new FishAudioError(
      502,
      'FREETTS_CONNECTION_FAILED',
      'Não foi possível baixar o arquivo de legendas SRT da FreeTTS API.'
    );
  }

  try {
    const buf = await readStreamToBuffer(res.stream);
    const text = buf.toString('utf8');
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw mapFreeTtsHttpError(res.statusCode, text);
    }
    return text;
  } finally {
    res.cleanup();
  }
}

function normalizeFreeTtsVoice(raw: RawFreeTtsVoice): VoiceItem | null {
  const shortName = typeof raw.ShortName === 'string' ? raw.ShortName.trim() : '';
  if (!shortName) return null;

  const locale = typeof raw.Locale === 'string' ? raw.Locale.trim() : '';
  const baseLang = locale ? locale.split('-')[0].toLowerCase() : 'en';
  const localeName = typeof raw.LocaleName === 'string' && raw.LocaleName.trim()
    ? raw.LocaleName.trim()
    : formatLanguageName(baseLang);

  // Extrai nome amigável curto a partir de ShortName (ex.: pt-BR-FranciscaNeural -> Francisca)
  const parts = shortName.split('-');
  const rawVoicePart = parts.length >= 3 ? parts.slice(2).join(' ') : shortName;
  const cleanDisplayName = rawVoicePart
    .replace(/MultilingualNeural$/i, ' Multilíngue')
    .replace(/DragonHDLatestNeural$/i, ' HD')
    .replace(/Neural$/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim();

  const genderRaw = typeof raw.Gender === 'string' ? raw.Gender.trim().toLowerCase() : '';
  const gender: VoiceItem['gender'] =
    genderRaw === 'female' ? 'female' : genderRaw === 'male' ? 'male' : null;

  const personalities = Array.isArray(raw.VoiceTag?.VoicePersonalities)
    ? raw.VoiceTag!.VoicePersonalities.filter((x): x is string => typeof x === 'string')
    : [];
  const categories = Array.isArray(raw.VoiceTag?.ContentCategories)
    ? raw.VoiceTag!.ContentCategories.filter((x): x is string => typeof x === 'string')
    : [];

  const tier = typeof raw.Tier === 'string' && raw.Tier.trim() ? raw.Tier.trim() : 'standard';
  const requiresPro = raw.RequiresPro === true;
  const tags = Array.from(
    new Set([
      ...personalities.map((p) => p.toLowerCase()),
      ...categories.map((c) => c.toLowerCase()),
      tier.toLowerCase(),
      requiresPro ? 'pro' : 'free',
    ])
  );

  const descriptionParts: string[] = [];
  if (personalities.length > 0) {
    descriptionParts.push(`Personalidade: ${personalities.join(', ')}.`);
  }
  if (categories.length > 0) {
    descriptionParts.push(`Uso: ${categories.join(', ')}.`);
  }
  descriptionParts.push(
    requiresPro ? `Nível ${tier.toUpperCase()} (FreeTTS PRO).` : 'Disponível no nível gratuito FreeTTS.'
  );

  const friendlyLang =
    baseLang === 'pt' && locale.toLowerCase() === 'pt-br'
      ? 'Português (Brasil)'
      : baseLang === 'pt' && locale.toLowerCase() === 'pt-pt'
        ? 'Português (Portugal)'
        : `${formatLanguageName(baseLang)} (${locale || localeName})`;

  return {
    id: `freetts-${shortName}`,
    voice_id: shortName,
    reference_id: shortName,
    name: cleanDisplayName || shortName,
    description: descriptionParts.join(' '),
    avatar: null,
    language: friendlyLang,
    languages: [baseLang],
    locale: locale || null,
    gender,
    age: null,
    category: categories[0] ?? 'Neural',
    tags,
    author: {
      id: 'freetts',
      name: requiresPro ? `FreeTTS (${tier})` : 'FreeTTS Gratuito',
      avatar: null,
    },
    like_count: 0,
    task_count: 0,
    sample_audio_url: null,
    sample_text: null,
    samples: [],
    requiresPro,
    tier,
    provider: 'freetts',
    source: 'freetts',
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

async function loadFreeTtsCatalog(): Promise<{
  voices: VoiceItem[];
  freeCount: number;
  languages: LanguageOption[];
}> {
  const now = Date.now();
  if (cachedFreeTtsCatalog && cachedFreeTtsCatalog.expiresAt > now) {
    return {
      voices: cachedFreeTtsCatalog.voices,
      freeCount: cachedFreeTtsCatalog.freeCount,
      languages: cachedFreeTtsCatalog.languages,
    };
  }

  if (inFlightCatalogPromise) {
    return inFlightCatalogPromise;
  }

  inFlightCatalogPromise = (async () => {
    let res;
    try {
      res = await requestFishHttps(FREETTS_VOICES_ENDPOINT, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        timeoutMs: getTimeoutMs(),
      });
    } catch (err) {
      if (err instanceof FishHttpTransportError && err.kind === 'timeout') {
        throw new FishAudioError(
          504,
          'FREETTS_TIMEOUT',
          'Tempo limite excedido ao carregar o catálogo de vozes da FreeTTS API.'
        );
      }
      throw new FishAudioError(
        502,
        'FREETTS_CONNECTION_FAILED',
        'Não foi possível conectar ao catálogo de vozes da FreeTTS API.'
      );
    }

    try {
      const buf = await readStreamToBuffer(res.stream);
      const rawText = buf.toString('utf8');
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw mapFreeTtsHttpError(res.statusCode, rawText);
      }

      const rawList = JSON.parse(rawText) as unknown;
      if (!Array.isArray(rawList)) {
        throw new FishAudioError(
          502,
          'FREETTS_INVALID_CATALOG',
          'Formato inesperado retornado pelo catálogo da FreeTTS API.'
        );
      }

      const voices: VoiceItem[] = [];
      const langSet = new Set<string>();
      let freeCount = 0;

      for (const item of rawList) {
        if (!item || typeof item !== 'object') continue;
        const normalized = normalizeFreeTtsVoice(item as RawFreeTtsVoice);
        if (!normalized) continue;
        voices.push(normalized);
        if (!normalized.requiresPro) freeCount++;
        for (const l of normalized.languages) {
          langSet.add(l);
        }
      }

      // Prioriza vozes gratuitas + Português/Inglês no topo para melhor usabilidade
      voices.sort((a, b) => {
        const proDiff = Number(Boolean(a.requiresPro)) - Number(Boolean(b.requiresPro));
        if (proDiff !== 0) return proDiff;
        const aPt = a.locale?.toLowerCase() === 'pt-br' ? 0 : a.languages[0] === 'pt' ? 1 : a.languages[0] === 'en' ? 2 : 3;
        const bPt = b.locale?.toLowerCase() === 'pt-br' ? 0 : b.languages[0] === 'pt' ? 1 : b.languages[0] === 'en' ? 2 : 3;
        if (aPt !== bPt) return aPt - bPt;
        return a.name.localeCompare(b.name, 'pt-BR');
      });

      const featuredPresent = FEATURED_LANGUAGE_CODES.filter((c) => langSet.has(c));
      const extras = Array.from(langSet)
        .filter((c) => !FEATURED_LANGUAGE_CODES.includes(c))
        .sort((a, b) => formatLanguageName(a).localeCompare(formatLanguageName(b), 'pt-BR'));

      const languages: LanguageOption[] = [...featuredPresent, ...extras].map((code) => ({
        code,
        name: formatLanguageName(code),
        discovered: true,
      }));

      cachedFreeTtsCatalog = {
        expiresAt: Date.now() + VOICES_CACHE_TTL_MS,
        voices,
        freeCount,
        languages,
      };

      return { voices, freeCount, languages };
    } finally {
      res.cleanup();
    }
  })();

  try {
    return await inFlightCatalogPromise;
  } finally {
    inFlightCatalogPromise = null;
  }
}

export async function searchFreeTtsVoices(
  rawQuery: Record<string, unknown>
): Promise<VoicesSearchResponse> {
  const wasCached = Boolean(cachedFreeTtsCatalog && cachedFreeTtsCatalog.expiresAt > Date.now());
  const catalog = await loadFreeTtsCatalog();

  const search = typeof rawQuery.search === 'string' ? rawQuery.search.trim().toLowerCase() : '';
  const language = typeof rawQuery.language === 'string' ? rawQuery.language.trim().toLowerCase() : '';
  const genderRaw = typeof rawQuery.gender === 'string' ? rawQuery.gender.trim().toLowerCase() : '';
  const gender: 'female' | 'male' | 'neutral' | null =
    genderRaw === 'female' || genderRaw === 'feminino' || genderRaw === 'feminina'
      ? 'female'
      : genderRaw === 'male' || genderRaw === 'masculino' || genderRaw === 'masculina'
        ? 'male'
        : genderRaw === 'neutral' || genderRaw === 'neutro'
          ? 'neutral'
          : null;

  const style = typeof rawQuery.style === 'string' ? rawQuery.style.trim().toLowerCase() : '';
  const tags =
    typeof rawQuery.tags === 'string' && rawQuery.tags.trim()
      ? rawQuery.tags
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean)
      : [];

  const freeOnly =
    rawQuery.free_only === true ||
    rawQuery.free_only === 'true' ||
    rawQuery.free_only === '1';

  const pageNum = Math.max(1, Number.isInteger(Number(rawQuery.page)) ? Number(rawQuery.page) : 1);
  const pageSizeRaw = Number(rawQuery.page_size);
  const pageSize =
    Number.isInteger(pageSizeRaw) && pageSizeRaw >= 1 && pageSizeRaw <= 100 ? pageSizeRaw : 20;

  let filtered = catalog.voices;

  if (freeOnly) {
    filtered = filtered.filter((v) => !v.requiresPro);
  }

  if (language) {
    const langCodes = language.split(',').map((l) => l.trim()).filter(Boolean);
    filtered = filtered.filter((v) =>
      langCodes.some(
        (code) =>
          v.languages.includes(code) ||
          (v.locale && v.locale.toLowerCase() === code) ||
          (v.locale && v.locale.toLowerCase().startsWith(`${code}-`))
      )
    );
  }

  if (gender) {
    filtered = filtered.filter((v) => v.gender === gender);
  }

  if (style) {
    filtered = filtered.filter(
      (v) =>
        v.tags.some((t) => t.includes(style)) ||
        v.description.toLowerCase().includes(style) ||
        v.category.toLowerCase().includes(style)
    );
  }

  if (tags.length > 0) {
    filtered = filtered.filter((v) =>
      tags.every(
        (tag) =>
          v.tags.some((vt) => vt.includes(tag)) ||
          v.description.toLowerCase().includes(tag) ||
          v.voice_id.toLowerCase().includes(tag)
      )
    );
  }

  if (search) {
    filtered = filtered.filter(
      (v) =>
        v.name.toLowerCase().includes(search) ||
        v.voice_id.toLowerCase().includes(search) ||
        v.language.toLowerCase().includes(search) ||
        (v.locale && v.locale.toLowerCase().includes(search)) ||
        v.description.toLowerCase().includes(search) ||
        v.tags.some((t) => t.includes(search))
    );
  }

  const total = filtered.length;
  const start = (pageNum - 1) * pageSize;
  const pageItems = filtered.slice(start, start + pageSize);
  const hasMore = start + pageItems.length < total;

  return {
    items: pageItems,
    voices: pageItems,
    pagination: {
      page: pageNum,
      page_size: pageSize,
      returned: pageItems.length,
      total,
      total_is_exact: true,
      has_more: hasMore,
      window_limited: false,
      max_offset: null,
    },
    filters: {
      provider: 'freetts',
      search: search || null,
      language: language || null,
      gender,
      age: null,
      style: style || null,
      tags,
      author: null,
      has_sample: false,
      free_only: freeOnly,
      sort_by: 'score',
    },
    available_languages: catalog.languages,
    meta: {
      provider: 'FreeTTS API',
      cached: wasCached,
      free_count: catalog.freeCount,
      total_catalog: catalog.voices.length,
      native_sort_options: ['score'],
      complementary_notes: [],
    },
  };
}

export async function getFreeTtsLanguages(): Promise<LanguagesResponse> {
  const catalog = await loadFreeTtsCatalog();
  return {
    languages: catalog.languages,
    featured_codes: FEATURED_LANGUAGE_CODES,
    discovered_from_api: true,
    provider: 'FreeTTS API',
  };
}

export function formatFreeTtsServerTiming(timings: FreeTtsTimings, totalMs: number): string {
  const apiOverhead = roundMs(Math.max(0, totalMs - timings.providerTotalMs));
  return [
    `tts;dur=${timings.ttsStepMs}`,
    `audio;dur=${timings.audioFetchMs}`,
    `provider;dur=${timings.providerTotalMs}`,
    `api;dur=${apiOverhead}`,
    `total;dur=${totalMs}`,
  ].join(', ');
}
