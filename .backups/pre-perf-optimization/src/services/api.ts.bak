import type {
  ApiErrorPayload,
  CreateVoicePayload,
  HealthResponse,
  HistoryEntry,
  LanguagesResponse,
  PublicConfig,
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
  const response = await fetch('/api/config', { cache: 'no-store' });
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
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.language?.trim()) qs.set('language', params.language.trim());
  if (params.page && params.page > 0) qs.set('page', String(params.page));
  if (params.page_size && params.page_size > 0) qs.set('page_size', String(params.page_size));
  if (params.gender?.trim()) qs.set('gender', params.gender.trim());
  if (params.age?.trim()) qs.set('age', params.age.trim());
  if (params.style?.trim()) qs.set('style', params.style.trim());
  if (params.tags?.trim()) qs.set('tags', params.tags.trim());
  if (params.author?.trim()) qs.set('author', params.author.trim());
  if (params.has_sample) qs.set('has_sample', 'true');
  if (params.sort_by) qs.set('sort_by', params.sort_by);

  const queryString = qs.toString();
  const url = queryString ? `/api/voices?${queryString}` : '/api/voices';

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as VoicesSearchResponse;
}

export async function fetchAvailableLanguages(): Promise<LanguagesResponse> {
  const response = await fetch('/api/voices/languages');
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
  text: string;
  voice_id: string;
  voice_name?: string;
  speed: number;
  mp3_bitrate: 64 | 128 | 192;
  saveToHistory: boolean;
  mode: 'standard' | 'stream';
  onStreamProgress?: (bytesReceived: number) => void;
}

export interface SynthesizeResult {
  blob: Blob;
  objectUrl: string;
  sizeBytes: number;
  model: string;
  historyId: string | null;
}

export async function synthesizeAudio(params: SynthesizeParams): Promise<SynthesizeResult> {
  const endpoint = params.mode === 'stream' ? '/api/synthesize/stream' : '/api/synthesize';

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: params.text,
        voice_id: params.voice_id,
        voice_name: params.voice_name,
        format: 'mp3',
        speed: params.speed,
        mp3_bitrate: params.mp3_bitrate,
        saveToHistory: params.saveToHistory,
      }),
    });
  } catch {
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
  if (!contentType.includes('audio/mpeg') && !contentType.includes('audio/mp3')) {
    throw new VoxApiError({
      error: 'O servidor retornou um conteúdo inesperado em vez de áudio MP3.',
      code: 'UNEXPECTED_CONTENT_TYPE',
      status: response.status,
      details: `Content-Type recebido: ${contentType || 'desconhecido'}`,
    });
  }

  const model = response.headers.get('x-voxai-model') || 's3-pro-free';
  const historyId = response.headers.get('x-voxai-history-id');

  let blob: Blob;

  if (params.mode === 'stream' && response.body) {
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        const copy = new Uint8Array(new ArrayBuffer(value.byteLength));
        copy.set(value);
        chunks.push(copy);
        totalBytes += value.byteLength;
        params.onStreamProgress?.(totalBytes);
      }
    }

    if (totalBytes === 0) {
      throw new VoxApiError({
        error: 'O fluxo de áudio recebido está vazio.',
        code: 'EMPTY_STREAM',
        status: 502,
      });
    }

    blob = new Blob(chunks, { type: 'audio/mpeg' });
  } else {
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      throw new VoxApiError({
        error: 'O arquivo MP3 retornado está vazio.',
        code: 'EMPTY_AUDIO',
        status: 502,
      });
    }
    blob = new Blob([arrayBuffer], { type: 'audio/mpeg' });
  }

  const objectUrl = URL.createObjectURL(blob);
  return {
    blob,
    objectUrl,
    sizeBytes: blob.size,
    model,
    historyId,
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

export function triggerMp3Download(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.mp3') ? filename : `${filename}.mp3`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
