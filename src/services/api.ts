import type {
  ApiErrorPayload,
  CreateVoicePayload,
  FreeTtsOutputFormat,
  HealthResponse,
  HistoryEntry,
  LanguagesResponse,
  PublicConfig,
  SpeechifyAudioFormat,
  SpeechifyModel,
  TtsProvider,
  VoiceItem,
  VoiceSearchParams,
  VoicesSearchResponse,
} from '../types/voxai';

export class VoxApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: string;

  constructor(payload: ApiErrorPayload) {
    super(payload.error);
    this.name = 'VoxApiError';
    this.status = payload.status;
    this.code = payload.code;
    this.details = payload.details;
  }
}

async function parseErrorResponse(response: Response): Promise<VoxApiError> {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      const data = (await response.json()) as Partial<ApiErrorPayload>;
      return new VoxApiError({
        error: data.error || `Erro na requisição (HTTP ${response.status}).`,
        code: data.code || `HTTP_${response.status}`,
        status: data.status || response.status,
        details: data.details,
      });
    } catch {
      // fallback abaixo
    }
  }

  let fallbackText = '';
  try {
    fallbackText = (await response.text()).slice(0, 200);
  } catch {
    fallbackText = '';
  }

  return new VoxApiError({
    error: `Falha na comunicação com o backend local (HTTP ${response.status}).`,
    code: `HTTP_${response.status}`,
    status: response.status,
    details: fallbackText || undefined,
  });
}

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch('/api/health', { cache: 'no-store' });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as HealthResponse;
}

export async function fetchConfig(): Promise<PublicConfig> {
  const response = await fetch('/api/config');
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as PublicConfig;
}

export async function searchVoices(
  params: VoiceSearchParams = {},
  signal?: AbortSignal
): Promise<VoicesSearchResponse> {
  const qs = new URLSearchParams();
  if (params.provider) qs.set('provider', params.provider);
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.language?.trim()) qs.set('language', params.language.trim());
  if (params.model?.trim()) qs.set('model', params.model.trim());
  if (params.page && params.page > 0) qs.set('page', String(params.page));
  if (params.page_size && params.page_size > 0) qs.set('page_size', String(params.page_size));
  if (params.gender?.trim()) qs.set('gender', params.gender.trim());
  if (params.age?.trim()) qs.set('age', params.age.trim());
  if (params.style?.trim()) qs.set('style', params.style.trim());
  if (params.tags?.trim()) qs.set('tags', params.tags.trim());
  if (params.author?.trim()) qs.set('author', params.author.trim());
  if (params.has_sample) qs.set('has_sample', 'true');
  if (params.free_only) qs.set('free_only', 'true');
  if (params.sort_by) qs.set('sort_by', params.sort_by);

  const queryString = qs.toString();
  const url = queryString ? `/api/voices?${queryString}` : '/api/voices';

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as VoicesSearchResponse;
}

export async function fetchAvailableLanguages(
  provider: TtsProvider = 'fish_audio'
): Promise<LanguagesResponse> {
  const url =
    provider === 'freetts'
      ? '/api/voices/languages?provider=freetts'
      : provider === 'speechify'
        ? '/api/voices/languages?provider=speechify'
        : '/api/voices/languages';
  const response = await fetch(url);
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as LanguagesResponse;
}

export async function fetchCustomVoices(): Promise<VoiceItem[]> {
  const response = await fetch('/api/voices/custom', { cache: 'no-store' });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { voices: VoiceItem[] };
  return data.voices;
}

export async function createVoice(payload: CreateVoicePayload): Promise<VoiceItem> {
  const response = await fetch('/api/voices', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { voice: VoiceItem };
  return data.voice;
}

export async function removeVoice(id: string): Promise<void> {
  const response = await fetch(`/api/voices/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}

export async function fetchHistory(): Promise<HistoryEntry[]> {
  const response = await fetch('/api/history', { cache: 'no-store' });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { history: HistoryEntry[] };
  return data.history;
}

export async function removeHistoryEntry(id: string): Promise<void> {
  const response = await fetch(`/api/history/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}

export interface SynthesizeParams {
  provider?: TtsProvider;
  text: string;
  voice_id: string;
  voice_name?: string;
  speed: number;
  pitch?: number;
  output_format?: FreeTtsOutputFormat;
  speechify_model?: SpeechifyModel;
  speechify_format?: SpeechifyAudioFormat;
  language?: string;
  mp3_bitrate: 64 | 128 | 192;
  saveToHistory: boolean;
  mode: 'standard' | 'stream';
  signal?: AbortSignal;
  onStreamProgress?: (bytesReceived: number) => void;
  onProgressiveUrlReady?: (info: { streamUrl: string; model: string }) => void;
}

export interface SynthesizeResult {
  blob: Blob;
  objectUrl: string;
  progressiveStreamUrl: string | null;
  sizeBytes: number;
  provider: TtsProvider;
  model: string;
  format: string;
  historyId: string | null;
  fileId: string | null;
  srtUrl: string | null;
  cacheStatus: string | null;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException
    ? err.name === 'AbortError'
    : err instanceof Error && err.name === 'AbortError';
}

function canUseProgressiveMp3Stream(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof MediaSource !== 'undefined' &&
    typeof MediaSource.isTypeSupported === 'function' &&
    MediaSource.isTypeSupported('audio/mpeg')
  );
}

export async function synthesizeAudio(params: SynthesizeParams): Promise<SynthesizeResult> {
  const provider: TtsProvider = params.provider ?? 'fish_audio';
  const speechifyFormat: SpeechifyAudioFormat = params.speechify_format ?? 'mp3';
  const useStream =
    (provider === 'fish_audio' && params.mode === 'stream') ||
    (provider === 'speechify' && params.mode === 'stream' && speechifyFormat === 'mp3');
  const endpoint = useStream ? '/api/synthesize/stream' : '/api/synthesize';

  const payload: Record<string, unknown> =
    provider === 'freetts'
      ? {
          provider: 'freetts',
          text: params.text,
          voice_id: params.voice_id,
          voice_name: params.voice_name,
          speed: params.speed,
          pitch: params.pitch ?? 0,
          output_format: params.output_format ?? 'mp3',
          saveToHistory: params.saveToHistory,
        }
      : provider === 'speechify'
        ? {
            provider: 'speechify',
            text: params.text,
            voice_id: params.voice_id,
            voice_name: params.voice_name,
            speechify_model: params.speechify_model ?? 'simba-3.5',
            language: params.language || undefined,
            audio_format: speechifyFormat,
            mp3_bitrate: params.mp3_bitrate,
            speed: params.speed,
            saveToHistory: params.saveToHistory,
          }
        : {
            provider: 'fish_audio',
            text: params.text,
            voice_id: params.voice_id,
            voice_name: params.voice_name,
            format: 'mp3',
            speed: params.speed,
            mp3_bitrate: params.mp3_bitrate,
            saveToHistory: params.saveToHistory,
          };

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (isAbortError(err)) {
      throw err;
    }
    throw new VoxApiError({
      error: 'Não foi possível conectar ao backend local do VoxAI Studio.',
      code: 'BACKEND_UNREACHABLE',
      status: 0,
      details: 'Verifique se o servidor backend está em execução.',
    });
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const isAudio =
    contentType.includes('audio/mpeg') ||
    contentType.includes('audio/mp3') ||
    contentType.includes('audio/wav') ||
    contentType.includes('audio/ogg') ||
    contentType.includes('audio/aac') ||
    contentType.includes('audio/');

  if (!isAudio) {
    throw new VoxApiError({
      error: 'O servidor retornou um conteúdo inesperado em vez de áudio.',
      code: 'UNEXPECTED_CONTENT_TYPE',
      status: response.status,
      details: `Content-Type recebido: ${contentType || 'desconhecido'}`,
    });
  }

  const headerProvider = response.headers.get('x-voxai-provider');
  const resolvedProvider: TtsProvider =
    headerProvider === 'freetts'
      ? 'freetts'
      : headerProvider === 'speechify'
        ? 'speechify'
        : provider;
  const model =
    response.headers.get('x-voxai-model') ||
    (resolvedProvider === 'freetts'
      ? 'freetts-neural'
      : resolvedProvider === 'speechify'
        ? (params.speechify_model ?? 'simba-3.5')
        : 's3-pro-free');
  const historyId = response.headers.get('x-voxai-history-id');
  const fileId = response.headers.get('x-voxai-file-id');
  const srtUrl = response.headers.get('x-voxai-srt-url');
  const cacheStatus = response.headers.get('x-voxai-cache');
  const format =
    resolvedProvider === 'freetts'
      ? (params.output_format ?? 'mp3')
      : resolvedProvider === 'speechify'
        ? speechifyFormat
        : 'mp3';

  let blob: Blob;
  let progressiveStreamUrl: string | null = null;

  if (useStream && response.body) {
    const reader = response.body.getReader();
    const chunks: BlobPart[] = [];
    let totalBytes = 0;

    // Reprodução progressiva real via MediaSource quando o navegador suporta audio/mpeg
    // e a resposta não veio instantaneamente de cache HIT.
    let mediaSource: MediaSource | null = null;
    let sourceBuffer: SourceBuffer | null = null;
    let mseFailed = false;
    let mseEnded = false;
    const mseQueue: Uint8Array[] = [];
    let resolveDrain: (() => void) | null = null;

    const flushMseQueue = () => {
      if (mseFailed || !mediaSource || !sourceBuffer || sourceBuffer.updating) {
        return;
      }
      if (mseQueue.length > 0) {
        const nextChunk = mseQueue.shift()!;
        try {
          sourceBuffer.appendBuffer(nextChunk as unknown as BufferSource);
        } catch {
          mseFailed = true;
          mseQueue.length = 0;
          resolveDrain?.();
          resolveDrain = null;
        }
        return;
      }
      if (mseEnded && mediaSource.readyState === 'open') {
        try {
          mediaSource.endOfStream();
        } catch {
          // ignora erro ao finalizar stream
        }
        resolveDrain?.();
        resolveDrain = null;
      }
    };

    const startProgressivePlayerIfSupported = () => {
      if (mediaSource || mseFailed || cacheStatus === 'HIT' || !params.onProgressiveUrlReady) {
        return;
      }
      if (!canUseProgressiveMp3Stream()) {
        return;
      }
      try {
        mediaSource = new MediaSource();
        progressiveStreamUrl = URL.createObjectURL(mediaSource);
        mediaSource.addEventListener(
          'sourceopen',
          () => {
            if (!mediaSource || mseFailed || mediaSource.readyState !== 'open') return;
            try {
              sourceBuffer = mediaSource.addSourceBuffer('audio/mpeg');
              sourceBuffer.mode = 'sequence';
              sourceBuffer.addEventListener('updateend', flushMseQueue);
              flushMseQueue();
            } catch {
              mseFailed = true;
              mseQueue.length = 0;
              resolveDrain?.();
              resolveDrain = null;
            }
          },
          { once: true }
        );
        params.onProgressiveUrlReady({ streamUrl: progressiveStreamUrl, model });
      } catch {
        mseFailed = true;
        if (progressiveStreamUrl) {
          URL.revokeObjectURL(progressiveStreamUrl);
          progressiveStreamUrl = null;
        }
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          if (totalBytes === 0) {
            startProgressivePlayerIfSupported();
          }
          // Reaproveita o mesmo Uint8Array sem alocação/cópia redundante
          chunks.push(value as unknown as BlobPart);
          totalBytes += value.byteLength;
          params.onStreamProgress?.(totalBytes);

          if (mediaSource && !mseFailed) {
            mseQueue.push(value);
            flushMseQueue();
          }
        }
      }
    } catch (err) {
      if (progressiveStreamUrl) {
        URL.revokeObjectURL(progressiveStreamUrl);
      }
      if (isAbortError(err)) {
        throw err;
      }
      throw new VoxApiError({
        error: 'Conexão interrompida durante o recebimento do fluxo MP3.',
        code: 'STREAM_INTERRUPTED',
        status: 502,
      });
    }

    if (totalBytes === 0) {
      if (progressiveStreamUrl) {
        URL.revokeObjectURL(progressiveStreamUrl);
      }
      throw new VoxApiError({
        error: 'O fluxo de áudio recebido está vazio.',
        code: 'EMPTY_STREAM',
        status: 502,
      });
    }

    // Finaliza o MediaSource de forma limpa após anexar os blocos pendentes
    if (mediaSource && !mseFailed) {
      mseEnded = true;
      await new Promise<void>((resolve) => {
        resolveDrain = resolve;
        flushMseQueue();
        // Segurança caso sourceopen nunca tenha disparado
        window.setTimeout(resolve, 1500);
      });
    } else if (progressiveStreamUrl) {
      URL.revokeObjectURL(progressiveStreamUrl);
      progressiveStreamUrl = null;
    }

    blob = new Blob(chunks, { type: 'audio/mpeg' });
  } else {
    // Lê diretamente como Blob (evita conversão redundante arrayBuffer -> new Blob)
    const rawBlob = await response.blob();
    if (rawBlob.size === 0) {
      throw new VoxApiError({
        error: 'O arquivo de áudio retornado está vazio.',
        code: 'EMPTY_AUDIO',
        status: 502,
      });
    }
    const targetMime =
      contentType.includes('wav')
        ? 'audio/wav'
        : contentType.includes('ogg')
          ? 'audio/ogg'
          : contentType.includes('aac')
            ? 'audio/aac'
            : 'audio/mpeg';
    blob = rawBlob.type === targetMime ? rawBlob : rawBlob.slice(0, rawBlob.size, targetMime);
  }

  const objectUrl = URL.createObjectURL(blob);
  return {
    blob,
    objectUrl,
    progressiveStreamUrl,
    sizeBytes: blob.size,
    provider: resolvedProvider,
    model,
    format,
    historyId,
    fileId,
    srtUrl,
    cacheStatus,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(
    value
  );
}

export function formatDateTimeBr(iso: string): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function triggerFileDownload(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function triggerMp3Download(url: string, filename: string): void {
  const safeName = /\.(mp3|wav|ogg|aac|srt)$/i.test(filename) ? filename : `${filename}.mp3`;
  triggerFileDownload(url, safeName);
}
