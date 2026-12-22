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

export interface ValidatedSynthesisInput {
  text: string;
  reference_id: string;
  voice_name: string | null;
  format: 'mp3';
  mp3_bitrate: AllowedMp3Bitrate;
  speed: number;
  saveToHistory: boolean;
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

function isAudioContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  const normalized = contentType.toLowerCase();
  return (
    normalized.includes('audio/mpeg') ||
    normalized.includes('audio/mp3') ||
    normalized.includes('audio/') ||
    normalized.includes('application/octet-stream')
  );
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
  // Evita retornar HTML bruto de páginas de erro
  if (trimmed.startsWith('<!') || trimmed.startsWith('<html')) {
    return undefined;
  }
  return trimmed.slice(0, 260);
}

async function mapUpstreamErrorResponse(response: Response): Promise<FishAudioError> {
  let rawDetail = '';
  try {
    rawDetail = await response.text();
  } catch {
    rawDetail = '';
  }
  const detail = sanitizeUpstreamMessage(rawDetail);

  switch (response.status) {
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
      if (response.status >= 500) {
        return new FishAudioError(
          502,
          'FISH_UPSTREAM_ERROR',
          `O modelo gratuito Fish Audio (s3-pro-free) retornou um erro interno (HTTP ${response.status}). Nenhum fallback pago foi utilizado.`,
          detail
        );
      }
      return new FishAudioError(
        response.status >= 400 && response.status < 600 ? response.status : 502,
        'FISH_HTTP_ERROR',
        `Erro inesperado na comunicação com a Fish Audio (HTTP ${response.status}).`,
        detail
      );
  }
}

function buildFishRequestPayload(input: ValidatedSynthesisInput): Record<string, unknown> {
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

  return payload;
}

async function performFishFetch(
  input: ValidatedSynthesisInput,
  externalSignal?: AbortSignal
): Promise<{ response: Response; clear: () => void }> {
  const apiKey = getFishApiKeyOrThrow();
  const timeoutMs = getTimeoutMs();
  const controller = new AbortController();

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const clear = () => {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };

  try {
    const response = await fetch(FISH_AUDIO_TTS_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        model: LOCKED_FISH_MODEL,
      },
      body: JSON.stringify(buildFishRequestPayload(input)),
      signal: controller.signal,
    });

    return { response, clear };
  } catch (err: unknown) {
    clear();
    if (err instanceof Error && err.name === 'AbortError') {
      throw new FishAudioError(
        504,
        'FISH_TIMEOUT',
        'Tempo limite excedido ao aguardar resposta da API da Fish Audio (s3-pro-free). Tente novamente com um texto menor ou aguarde alguns segundos.'
      );
    }
    throw new FishAudioError(
      502,
      'FISH_CONNECTION_FAILED',
      'Falha de conexão ao comunicar com a API da Fish Audio. Verifique a conectividade de rede do servidor.'
    );
  }
}

/**
 * Executa síntese padrão via Fish Audio (s3-pro-free) e retorna buffer MP3 validado.
 */
export async function synthesizeWithFishAudio(
  input: ValidatedSynthesisInput
): Promise<{ audioBuffer: Buffer; contentType: string }> {
  const { response, clear } = await performFishFetch(input);

  try {
    if (!response.ok) {
      throw await mapUpstreamErrorResponse(response);
    }

    const contentType = response.headers.get('content-type');
    if (contentType && (contentType.includes('application/json') || contentType.includes('text/'))) {
      throw new FishAudioError(
        502,
        'UNEXPECTED_CONTENT_TYPE',
        'A Fish Audio retornou um formato inesperado em vez de áudio MP3.',
        `Content-Type recebido: ${contentType}`
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    const audioBuffer = Buffer.from(arrayBuffer);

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
      contentType: isAudioContentType(contentType) ? 'audio/mpeg' : 'audio/mpeg',
    };
  } finally {
    clear();
  }
}

/**
 * Executa síntese em modo streaming via Fish Audio (s3-pro-free), validando cabeçalhos e
 * os primeiros bytes antes de encaminhar os blocos MP3 ao cliente.
 */
export async function openFishAudioStream(
  input: ValidatedSynthesisInput,
  abortSignal?: AbortSignal
): Promise<{
  firstChunk: Uint8Array;
  reader: ReadableStreamDefaultReader<Uint8Array>;
  clear: () => void;
}> {
  const { response, clear } = await performFishFetch(input, abortSignal);

  if (!response.ok) {
    try {
      throw await mapUpstreamErrorResponse(response);
    } finally {
      clear();
    }
  }

  const contentType = response.headers.get('content-type');
  if (contentType && (contentType.includes('application/json') || contentType.includes('text/'))) {
    clear();
    throw new FishAudioError(
      502,
      'UNEXPECTED_CONTENT_TYPE',
      'A Fish Audio retornou conteúdo textual/JSON em vez de fluxo de áudio MP3.',
      `Content-Type recebido: ${contentType}`
    );
  }

  if (!response.body) {
    clear();
    throw new FishAudioError(
      502,
      'EMPTY_AUDIO_RESPONSE',
      'A resposta em streaming da Fish Audio veio sem corpo de áudio.'
    );
  }

  const reader = response.body.getReader();
  const initialChunks: Uint8Array[] = [];
  let initialLength = 0;

  try {
    // Acumula pelo menos 64 bytes iniciais para validar assinatura MP3 antes de enviar 200 audio/mpeg
    while (initialLength < 64) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        initialChunks.push(value);
        initialLength += value.byteLength;
      }
    }
  } catch (err: unknown) {
    clear();
    if (err instanceof Error && err.name === 'AbortError') {
      throw new FishAudioError(
        504,
        'FISH_TIMEOUT',
        'Tempo limite excedido ao iniciar o streaming de áudio na Fish Audio.'
      );
    }
    throw new FishAudioError(
      502,
      'FISH_STREAM_FAILED',
      'Falha ao ler os blocos iniciais do fluxo de áudio da Fish Audio.'
    );
  }

  if (initialLength === 0) {
    clear();
    throw new FishAudioError(
      502,
      'EMPTY_AUDIO_RESPONSE',
      'O streaming da Fish Audio retornou 0 bytes de áudio.'
    );
  }

  const firstChunk = Buffer.concat(initialChunks);
  if (!looksLikeValidMp3(firstChunk)) {
    clear();
    try {
      await reader.cancel();
    } catch {
      // ignora cancelamento
    }
    throw new FishAudioError(
      502,
      'INVALID_AUDIO_FORMAT',
      'Os primeiros bytes do fluxo não correspondem a um áudio MP3 válido.'
    );
  }

  return { firstChunk, reader, clear };
}
