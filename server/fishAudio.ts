import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { performance } from 'node:perf_hooks';
import {
  FishHttpTransportError,
  type HttpPhaseTimings,
  readStreamToBuffer,
  requestFishHttps,
} from './httpClient.ts';
import { DEFAULT_SARAH_REFERENCE_ID } from './store.ts';

export const FISH_AUDIO_TTS_ENDPOINT = 'https://api.fish.audio/v1/tts';

/**
 * Modelo gratuito obrigatório travado exclusivamente no backend.
 * NUNCA alterar dinamicamente a partir do frontend e NUNCA fazer fallback para modelos pagos
 * (s3-pro, drama-3, s2.1-pro, s2-pro).
 */
export const LOCKED_FISH_MODEL = 's3-pro-free' as const;

export const MAX_TEXT_LENGTH = 5000;
export const ALLOWED_MP3_BITRATES = [64, 128, 192] as const;
export type AllowedMp3Bitrate = (typeof ALLOWED_MP3_BITRATES)[number];

/**
 * Cache LRU curto em memória para sínteses idênticas (mesmo texto, voz, formato, bitrate e velocidade).
 * - Nunca mistura resultados de entradas diferentes (chave SHA-256 exata de todos os parâmetros).
 * - Nunca armazena indefinidamente (TTL curto de 5 minutos e teto estrito de itens e bytes).
 * - Fica estritamente na memória do processo e não envia Cache-Control público ao navegador/CDN.
 */
const SYNTHESIS_CACHE_TTL_MS = 5 * 60_000;
const SYNTHESIS_CACHE_MAX_ENTRIES = 25;
const SYNTHESIS_CACHE_MAX_BYTES = 16 * 1024 * 1024; // 16 MB

interface SynthesisCacheEntry {
  audioBuffer: Buffer;
  contentType: string;
  expiresAt: number;
  sizeBytes: number;
}

const synthesisCache = new Map<string, SynthesisCacheEntry>();
let synthesisCacheTotalBytes = 0;

interface InFlightSynthesis {
  promise: Promise<{
    audioBuffer: Buffer;
    contentType: string;
    timings: HttpPhaseTimings;
  }>;
}

const inFlightSyntheses = new Map<string, InFlightSynthesis>();

export interface ValidatedSynthesisInput {
  text: string;
  reference_id: string;
  voice_name: string | null;
  format: 'mp3';
  mp3_bitrate: AllowedMp3Bitrate;
  speed: number;
  saveToHistory: boolean;
}

export type SynthesisCacheStatus = 'HIT' | 'MISS' | 'COALESCED';

export interface SynthesisDiagnostics {
  startedAt: string;
  mode: 'standard' | 'stream';
  model: typeof LOCKED_FISH_MODEL;
  cache: SynthesisCacheStatus;
  socketReused: boolean;
  dnsMs: number;
  tcpMs: number;
  tlsMs: number;
  connectMs: number;
  ttfbMs: number;
  firstByteMs: number | null;
  transferMs: number;
  fishTotalMs: number;
  apiOverheadMs: number;
  totalMs: number;
  sizeBytes: number;
  textLength: number;
  referenceId: string;
}

export class FishAudioError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: string;

  constructor(status: number, code: string, message: string, details?: string) {
    super(message);
    this.name = 'FishAudioError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isFishApiKeyConfigured(): boolean {
  const key = process.env.FISH_API_KEY?.trim();
  if (!key) return false;
  if (key === 'sua_chave_aqui' || key === 'YOUR_FISH_API_KEY' || key === 'MY_FISH_API_KEY') {
    return false;
  }
  return key.length >= 8;
}

function getFishApiKeyOrThrow(): string {
  if (!isFishApiKeyConfigured()) {
    throw new FishAudioError(
      502,
      'PROVIDER_UNAVAILABLE',
      'O serviço de síntese de voz está temporariamente indisponível no servidor.',
      'A credencial do provedor ainda não foi ativada no ambiente do backend.'
    );
  }
  return process.env.FISH_API_KEY!.trim();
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

export function buildSynthesisCacheKey(input: ValidatedSynthesisInput): string {
  const canonical = JSON.stringify([
    LOCKED_FISH_MODEL,
    input.text,
    input.reference_id,
    input.format,
    input.mp3_bitrate,
    input.speed,
  ]);
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function evictExpiredCacheEntries(now: number): void {
  for (const [key, entry] of synthesisCache.entries()) {
    if (entry.expiresAt <= now) {
      synthesisCache.delete(key);
      synthesisCacheTotalBytes = Math.max(0, synthesisCacheTotalBytes - entry.sizeBytes);
    }
  }
}

export function getCachedSynthesis(cacheKey: string): SynthesisCacheEntry | null {
  const entry = synthesisCache.get(cacheKey);
  if (!entry) return null;
  const now = Date.now();
  if (entry.expiresAt <= now) {
    synthesisCache.delete(cacheKey);
    synthesisCacheTotalBytes = Math.max(0, synthesisCacheTotalBytes - entry.sizeBytes);
    return null;
  }
  // Atualiza ordem LRU
  synthesisCache.delete(cacheKey);
  synthesisCache.set(cacheKey, entry);
  return entry;
}

export function storeCachedSynthesis(
  cacheKey: string,
  audioBuffer: Buffer,
  contentType = 'audio/mpeg'
): void {
  const sizeBytes = audioBuffer.byteLength;
  if (sizeBytes === 0 || sizeBytes > SYNTHESIS_CACHE_MAX_BYTES / 2) {
    return;
  }

  const now = Date.now();
  evictExpiredCacheEntries(now);

  const existing = synthesisCache.get(cacheKey);
  if (existing) {
    synthesisCache.delete(cacheKey);
    synthesisCacheTotalBytes = Math.max(0, synthesisCacheTotalBytes - existing.sizeBytes);
  }

  while (
    synthesisCache.size >= SYNTHESIS_CACHE_MAX_ENTRIES ||
    synthesisCacheTotalBytes + sizeBytes > SYNTHESIS_CACHE_MAX_BYTES
  ) {
    const oldestKey = synthesisCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = synthesisCache.get(oldestKey);
    synthesisCache.delete(oldestKey);
    if (oldest) {
      synthesisCacheTotalBytes = Math.max(0, synthesisCacheTotalBytes - oldest.sizeBytes);
    }
  }

  synthesisCache.set(cacheKey, {
    audioBuffer,
    contentType,
    expiresAt: now + SYNTHESIS_CACHE_TTL_MS,
    sizeBytes,
  });
  synthesisCacheTotalBytes += sizeBytes;
}

export function logSynthesisDiagnostics(diag: SynthesisDiagnostics): void {
  console.log(
    `[VoxAI Perf] ${JSON.stringify({
      startedAt: diag.startedAt,
      mode: diag.mode,
      model: diag.model,
      cache: diag.cache,
      socketReused: diag.socketReused,
      connectMs: diag.connectMs,
      dnsMs: diag.dnsMs,
      tcpMs: diag.tcpMs,
      tlsMs: diag.tlsMs,
      ttfbMs: diag.ttfbMs,
      firstByteMs: diag.firstByteMs,
      transferMs: diag.transferMs,
      fishTotalMs: diag.fishTotalMs,
      apiOverheadMs: diag.apiOverheadMs,
      totalMs: diag.totalMs,
      sizeBytes: diag.sizeBytes,
      textLength: diag.textLength,
      referenceId: diag.referenceId,
    })}`
  );
}

export function formatServerTimingHeader(diag: SynthesisDiagnostics): string {
  const parts = [
    `connect;dur=${diag.connectMs}`,
    `ttfb;dur=${diag.ttfbMs}`,
    `transfer;dur=${diag.transferMs}`,
    `fish;dur=${diag.fishTotalMs}`,
    `api;dur=${diag.apiOverheadMs}`,
    `total;dur=${diag.totalMs}`,
  ];
  return parts.join(', ');
}

/**
 * Valida os dados de entrada preservando intactas todas as tags de direção e emoção
 * (ex.: [excited], [whispering], [laughing], [sad], [angry], [break]).
 * Aceita tanto "voice_id" (padrão público) quanto "reference_id" (compatibilidade).
 * Qualquer campo "model" enviado pelo cliente é ignorado — o modelo permanece travado em s3-pro-free.
 */
export function validateSynthesisInput(raw: unknown): ValidatedSynthesisInput {
  if (!raw || typeof raw !== 'object') {
    throw new FishAudioError(400, 'INVALID_PAYLOAD', 'Corpo da solicitação inválido.');
  }

  const body = raw as Record<string, unknown>;

  if (typeof body.text !== 'string') {
    throw new FishAudioError(422, 'VALIDATION_ERROR', 'O campo "text" é obrigatório.');
  }

  // Preserva integralmente tags de direção; remove apenas espaços extremos nas pontas.
  const text = body.text.trim();
  if (text.length === 0) {
    throw new FishAudioError(422, 'EMPTY_TEXT', 'Digite um texto antes de gerar o áudio.');
  }
  if (text.length > MAX_TEXT_LENGTH) {
    throw new FishAudioError(
      422,
      'TEXT_TOO_LONG',
      `O texto ultrapassa o limite máximo de ${MAX_TEXT_LENGTH} caracteres.`
    );
  }

  const rawVoiceCandidate =
    typeof body.voice_id === 'string' && body.voice_id.trim().length > 0
      ? body.voice_id.trim()
      : typeof body.reference_id === 'string' && body.reference_id.trim().length > 0
        ? body.reference_id.trim()
        : DEFAULT_SARAH_REFERENCE_ID;

  if (!/^[a-zA-Z0-9_-]{12,80}$/.test(rawVoiceCandidate)) {
    throw new FishAudioError(
      422,
      'INVALID_VOICE_ID',
      'O identificador da voz (voice_id) é inválido. Selecione uma voz válida da biblioteca.'
    );
  }

  const voiceName =
    typeof body.voice_name === 'string' && body.voice_name.trim().length > 0
      ? body.voice_name.trim().slice(0, 120)
      : null;

  if (body.format !== undefined && body.format !== 'mp3') {
    throw new FishAudioError(
      422,
      'UNSUPPORTED_FORMAT',
      'Formato de áudio não suportado. Utilize "mp3".'
    );
  }

  let mp3Bitrate: AllowedMp3Bitrate = 128;
  if (body.mp3_bitrate !== undefined) {
    const parsedBitrate = Number(body.mp3_bitrate);
    if (!ALLOWED_MP3_BITRATES.includes(parsedBitrate as AllowedMp3Bitrate)) {
      throw new FishAudioError(
        422,
        'INVALID_BITRATE',
        'Bitrate MP3 inválido. Valores permitidos: 64, 128 ou 192 kbps.'
      );
    }
    mp3Bitrate = parsedBitrate as AllowedMp3Bitrate;
  }

  let speed = 1.0;
  if (body.speed !== undefined) {
    const parsedSpeed = Number(body.speed);
    if (!Number.isFinite(parsedSpeed) || parsedSpeed < 0.5 || parsedSpeed > 2.0) {
      throw new FishAudioError(
        422,
        'INVALID_SPEED',
        'A velocidade da voz deve estar entre 0.5x e 2.0x.'
      );
    }
    speed = Math.round(parsedSpeed * 100) / 100;
  }

  const saveToHistory = body.saveToHistory !== false;

  return {
    text,
    reference_id: rawVoiceCandidate,
    voice_name: voiceName,
    format: 'mp3',
    mp3_bitrate: mp3Bitrate,
    speed,
    saveToHistory,
  };
}

/**
 * Verifica se o buffer começa com cabeçalho válido de MP3 (ID3 tag ou frame sync MPEG).
 * Garante que respostas JSON/HTML ou bytes corrompidos nunca sejam entregues como MP3.
 */
export function looksLikeValidMp3(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 64) {
    return false;
  }
  // Cabeçalho ID3v2 ("ID3")
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    return true;
  }
  // Frame sync MPEG (11 bits em 1: 0xFF seguido de (byte & 0xE0) === 0xE0)
  for (let i = 0; i < Math.min(bytes.byteLength - 1, 32); i++) {
    if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0) {
      return true;
    }
  }
  return false;
}

function getHeaderString(headers: IncomingMessage['headers'], name: string): string | null {
  const value = headers[name.toLowerCase()];
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.length > 0) return value[0] ?? null;
  return null;
}

function sanitizeUpstreamMessage(rawText: string): string | undefined {
  const trimmed = rawText.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const candidate = parsed.message || parsed.detail || parsed.error;
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim().slice(0, 260);
    }
  } catch {
    // Texto simples
  }
  if (trimmed.startsWith('<!') || trimmed.startsWith('<html')) {
    return undefined;
  }
  return trimmed.slice(0, 260);
}

async function mapUpstreamStreamError(
  statusCode: number,
  stream: IncomingMessage
): Promise<FishAudioError> {
  let rawDetail = '';
  try {
    const buf = await readStreamToBuffer(stream);
    rawDetail = buf.toString('utf8');
  } catch {
    rawDetail = '';
  }
  const detail = sanitizeUpstreamMessage(rawDetail);

  switch (statusCode) {
    case 400:
      return new FishAudioError(
        400,
        'FISH_BAD_REQUEST',
        'Solicitação inválida enviada à Fish Audio. Verifique o texto, a voz selecionada (reference_id) e os parâmetros.',
        detail
      );
    case 401:
      return new FishAudioError(
        401,
        'FISH_UNAUTHORIZED',
        'Chave da Fish Audio inválida ou não autorizada. Verifique a variável FISH_API_KEY no backend.',
        detail
      );
    case 403:
      return new FishAudioError(
        403,
        'FISH_FORBIDDEN',
        'Acesso negado pela Fish Audio para o modelo s3-pro-free ou voz solicitada.',
        detail
      );
    case 404:
      return new FishAudioError(
        404,
        'FISH_NOT_FOUND',
        'Voz (reference_id) ou recurso não encontrado na Fish Audio.',
        detail
      );
    case 429:
      return new FishAudioError(
        429,
        'FISH_RATE_LIMIT',
        'Limite de requisições do modelo gratuito Fish Audio (s3-pro-free) atingido. Aguarde alguns instantes e tente novamente — nenhum modelo pago será acionado.',
        detail
      );
    default:
      if (statusCode >= 500) {
        return new FishAudioError(
          502,
          'FISH_UPSTREAM_ERROR',
          `O modelo gratuito Fish Audio (s3-pro-free) retornou um erro interno (HTTP ${statusCode}). Nenhum fallback pago foi utilizado.`,
          detail
        );
      }
      return new FishAudioError(
        statusCode >= 400 && statusCode < 600 ? statusCode : 502,
        'FISH_HTTP_ERROR',
        `Erro inesperado na comunicação com a Fish Audio (HTTP ${statusCode}).`,
        detail
      );
  }
}

function buildFishRequestPayload(input: ValidatedSynthesisInput): string {
  const payload: Record<string, unknown> = {
    text: input.text,
    reference_id: input.reference_id,
    format: input.format,
    mp3_bitrate: input.mp3_bitrate,
  };

  if (input.speed !== 1.0) {
    payload.prosody = {
      speed: input.speed,
      volume: 0,
    };
  }

  return JSON.stringify(payload);
}

function mapTransportError(err: unknown, mode: 'standard' | 'stream'): FishAudioError {
  if (err instanceof FishAudioError) return err;
  if (err instanceof FishHttpTransportError) {
    if (err.kind === 'timeout') {
      return new FishAudioError(
        504,
        'FISH_TIMEOUT',
        mode === 'stream'
          ? 'Tempo limite excedido ao iniciar o streaming de áudio na Fish Audio.'
          : 'Tempo limite excedido ao aguardar resposta da API da Fish Audio (s3-pro-free). Tente novamente com um texto menor ou aguarde alguns segundos.'
      );
    }
    if (err.kind === 'aborted') {
      return new FishAudioError(499, 'CLIENT_ABORTED', 'Solicitação de síntese cancelada pelo cliente.');
    }
  }
  return new FishAudioError(
    502,
    'FISH_CONNECTION_FAILED',
    'Falha de conexão ao comunicar com a API da Fish Audio. Verifique a conectividade de rede do servidor.'
  );
}

async function fetchFishAudioBufferDirect(
  input: ValidatedSynthesisInput,
  signal?: AbortSignal
): Promise<{ audioBuffer: Buffer; contentType: string; timings: HttpPhaseTimings }> {
  const apiKey = getFishApiKeyOrThrow();
  const timeoutMs = getTimeoutMs();

  let res;
  try {
    res = await requestFishHttps(FISH_AUDIO_TTS_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        model: LOCKED_FISH_MODEL,
      },
      body: buildFishRequestPayload(input),
      timeoutMs,
      signal,
    });
  } catch (err) {
    throw mapTransportError(err, 'standard');
  }

  try {
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw await mapUpstreamStreamError(res.statusCode, res.stream);
    }

    const contentType = getHeaderString(res.headers, 'content-type');
    if (contentType && (contentType.includes('application/json') || contentType.includes('text/'))) {
      res.stream.resume();
      throw new FishAudioError(
        502,
        'UNEXPECTED_CONTENT_TYPE',
        'A Fish Audio retornou um formato inesperado em vez de áudio MP3.',
        `Content-Type recebido: ${contentType}`
      );
    }

    let audioBuffer: Buffer;
    try {
      audioBuffer = await readStreamToBuffer(res.stream, () => res.markFirstByte());
    } catch (err) {
      throw mapTransportError(err, 'standard');
    }

    const completedTimings = res.markCompleted();

    if (audioBuffer.byteLength === 0) {
      throw new FishAudioError(
        502,
        'EMPTY_AUDIO_RESPONSE',
        'A API da Fish Audio retornou uma resposta de áudio vazia.'
      );
    }

    if (!looksLikeValidMp3(audioBuffer)) {
      throw new FishAudioError(
        502,
        'INVALID_AUDIO_FORMAT',
        'Os bytes retornados pela API não correspondem a um arquivo MP3 válido.'
      );
    }

    return {
      audioBuffer,
      contentType: 'audio/mpeg',
      timings: completedTimings,
    };
  } finally {
    res.cleanup();
  }
}

/**
 * Executa síntese padrão via Fish Audio (s3-pro-free) utilizando pool Keep-Alive persistente,
 * cache LRU seguro por hash exato dos parâmetros e deduplicação de chamadas idênticas em andamento.
 */
export async function synthesizeWithFishAudio(
  input: ValidatedSynthesisInput,
  requestStartMs = performance.now(),
  signal?: AbortSignal
): Promise<{
  audioBuffer: Buffer;
  contentType: string;
  cacheStatus: SynthesisCacheStatus;
  diagnostics: SynthesisDiagnostics;
}> {
  const startedAt = new Date().toISOString();
  const cacheKey = buildSynthesisCacheKey(input);
  const cached = getCachedSynthesis(cacheKey);

  if (cached) {
    const totalMs = roundMs(performance.now() - requestStartMs);
    return {
      audioBuffer: cached.audioBuffer,
      contentType: cached.contentType,
      cacheStatus: 'HIT',
      diagnostics: {
        startedAt,
        mode: 'standard',
        model: LOCKED_FISH_MODEL,
        cache: 'HIT',
        socketReused: true,
        dnsMs: 0,
        tcpMs: 0,
        tlsMs: 0,
        connectMs: 0,
        ttfbMs: 0,
        firstByteMs: 0,
        transferMs: 0,
        fishTotalMs: 0,
        apiOverheadMs: totalMs,
        totalMs,
        sizeBytes: cached.sizeBytes,
        textLength: input.text.length,
        referenceId: input.reference_id,
      },
    };
  }

  const existingInFlight = inFlightSyntheses.get(cacheKey);
  if (existingInFlight) {
    const result = await existingInFlight.promise;
    const totalMs = roundMs(performance.now() - requestStartMs);
    return {
      audioBuffer: result.audioBuffer,
      contentType: result.contentType,
      cacheStatus: 'COALESCED',
      diagnostics: {
        startedAt,
        mode: 'standard',
        model: LOCKED_FISH_MODEL,
        cache: 'COALESCED',
        socketReused: result.timings.socketReused,
        dnsMs: result.timings.dnsMs,
        tcpMs: result.timings.tcpMs,
        tlsMs: result.timings.tlsMs,
        connectMs: result.timings.connectMs,
        ttfbMs: result.timings.ttfbMs,
        firstByteMs: result.timings.firstByteMs,
        transferMs: result.timings.transferMs,
        fishTotalMs: result.timings.fishTotalMs,
        apiOverheadMs: roundMs(Math.max(0, totalMs - result.timings.fishTotalMs)),
        totalMs,
        sizeBytes: result.audioBuffer.byteLength,
        textLength: input.text.length,
        referenceId: input.reference_id,
      },
    };
  }

  const promise = fetchFishAudioBufferDirect(input, signal);
  inFlightSyntheses.set(cacheKey, { promise });

  try {
    const result = await promise;
    storeCachedSynthesis(cacheKey, result.audioBuffer, result.contentType);
    const totalMs = roundMs(performance.now() - requestStartMs);

    return {
      audioBuffer: result.audioBuffer,
      contentType: result.contentType,
      cacheStatus: 'MISS',
      diagnostics: {
        startedAt: result.timings.startedAt,
        mode: 'standard',
        model: LOCKED_FISH_MODEL,
        cache: 'MISS',
        socketReused: result.timings.socketReused,
        dnsMs: result.timings.dnsMs,
        tcpMs: result.timings.tcpMs,
        tlsMs: result.timings.tlsMs,
        connectMs: result.timings.connectMs,
        ttfbMs: result.timings.ttfbMs,
        firstByteMs: result.timings.firstByteMs,
        transferMs: result.timings.transferMs,
        fishTotalMs: result.timings.fishTotalMs,
        apiOverheadMs: roundMs(Math.max(0, totalMs - result.timings.fishTotalMs)),
        totalMs,
        sizeBytes: result.audioBuffer.byteLength,
        textLength: input.text.length,
        referenceId: input.reference_id,
      },
    };
  } finally {
    inFlightSyntheses.delete(cacheKey);
  }
}

export interface FishAudioStreamSession {
  cacheStatus: 'HIT' | 'MISS';
  cacheKey: string;
  firstChunk: Buffer;
  stream: IncomingMessage | null;
  timings: HttpPhaseTimings;
  markCompleted: () => HttpPhaseTimings;
  cleanup: () => void;
}

/**
 * Abre um fluxo progressivo real da Fish Audio (s3-pro-free) utilizando o pool Keep-Alive.
 * Valida os primeiros >= 64 bytes como cabeçalho MP3 válido e devolve imediatamente o
 * IncomingMessage nativo para encaminhamento chunk-a-chunk sem buffering extra.
 */
export async function openFishAudioStream(
  input: ValidatedSynthesisInput,
  abortSignal?: AbortSignal
): Promise<FishAudioStreamSession> {
  const cacheKey = buildSynthesisCacheKey(input);
  const cached = getCachedSynthesis(cacheKey);

  if (cached) {
    const now = performance.now();
    const zeroTimings: HttpPhaseTimings = {
      startedAt: new Date().toISOString(),
      startMs: now,
      socketReused: true,
      dnsMs: 0,
      tcpMs: 0,
      tlsMs: 0,
      connectMs: 0,
      ttfbMs: 0,
      firstByteMs: 0,
      transferMs: 0,
      fishTotalMs: 0,
    };
    return {
      cacheStatus: 'HIT',
      cacheKey,
      firstChunk: cached.audioBuffer,
      stream: null,
      timings: zeroTimings,
      markCompleted: () => zeroTimings,
      cleanup: () => {},
    };
  }

  const apiKey = getFishApiKeyOrThrow();
  const timeoutMs = getTimeoutMs();

  let res;
  try {
    res = await requestFishHttps(FISH_AUDIO_TTS_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        model: LOCKED_FISH_MODEL,
      },
      body: buildFishRequestPayload(input),
      timeoutMs,
      signal: abortSignal,
    });
  } catch (err) {
    throw mapTransportError(err, 'stream');
  }

  if (res.statusCode < 200 || res.statusCode >= 300) {
    try {
      throw await mapUpstreamStreamError(res.statusCode, res.stream);
    } finally {
      res.cleanup();
    }
  }

  const contentType = getHeaderString(res.headers, 'content-type');
  if (contentType && (contentType.includes('application/json') || contentType.includes('text/'))) {
    res.stream.resume();
    res.cleanup();
    throw new FishAudioError(
      502,
      'UNEXPECTED_CONTENT_TYPE',
      'A Fish Audio retornou conteúdo textual/JSON em vez de fluxo de áudio MP3.',
      `Content-Type recebido: ${contentType}`
    );
  }

  // Aguarda os primeiros >= 64 bytes para validar a assinatura MP3 antes de emitir HTTP 200 audio/mpeg
  const firstChunk = await new Promise<Buffer>((resolve, reject) => {
    const initialChunks: Buffer[] = [];
    let initialLength = 0;

    const cleanupListeners = () => {
      res.stream.off('data', onData);
      res.stream.off('end', onEnd);
      res.stream.off('error', onError);
    };

    const onData = (chunk: Buffer | Uint8Array) => {
      const buf = Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      if (buf.byteLength === 0) return;
      res.markFirstByte();
      initialChunks.push(buf);
      initialLength += buf.byteLength;

      if (initialLength >= 64) {
        res.stream.pause();
        cleanupListeners();
        resolve(initialChunks.length === 1 ? initialChunks[0] : Buffer.concat(initialChunks, initialLength));
      }
    };

    const onEnd = () => {
      cleanupListeners();
      if (initialLength === 0) {
        resolve(Buffer.alloc(0));
      } else {
        resolve(initialChunks.length === 1 ? initialChunks[0] : Buffer.concat(initialChunks, initialLength));
      }
    };

    const onError = (err: Error) => {
      cleanupListeners();
      reject(err);
    };

    res.stream.on('data', onData);
    res.stream.once('end', onEnd);
    res.stream.once('error', onError);
  }).catch((err: unknown) => {
    res.cleanup();
    throw mapTransportError(err, 'stream');
  });

  if (firstChunk.byteLength === 0) {
    res.cleanup();
    throw new FishAudioError(
      502,
      'EMPTY_AUDIO_RESPONSE',
      'O streaming da Fish Audio retornou 0 bytes de áudio.'
    );
  }

  if (!looksLikeValidMp3(firstChunk)) {
    res.stream.destroy();
    res.cleanup();
    throw new FishAudioError(
      502,
      'INVALID_AUDIO_FORMAT',
      'Os primeiros bytes do fluxo não correspondem a um áudio MP3 válido.'
    );
  }

  return {
    cacheStatus: 'MISS',
    cacheKey,
    firstChunk,
    stream: res.stream,
    timings: res.timings,
    markCompleted: res.markCompleted,
    cleanup: res.cleanup,
  };
}
