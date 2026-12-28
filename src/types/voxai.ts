export type TtsProvider = 'fish_audio' | 'freetts' | 'speechify';
export type FreeTtsOutputFormat = 'mp3' | 'mp3-hd' | 'wav' | 'ogg';
export type SpeechifyModel = 'simba-3.5' | 'simba-3.2' | 'simba-3.0';
export type SpeechifyAudioFormat = 'mp3' | 'wav' | 'ogg' | 'aac';

export interface VoiceSample {
  title: string;
  text: string;
  audio: string;
}

export interface VoiceAuthor {
  id: string;
  name: string;
  avatar: string | null;
}

/**
 * Representação unificada de uma voz da Fish Audio, FreeTTS API, Speechify API ou cadastrada manualmente.
 */
export interface VoiceItem {
  id: string;
  voice_id: string;
  reference_id: string;
  name: string;
  description: string;
  avatar: string | null;
  language: string;
  languages: string[];
  locale?: string | null;
  gender: 'female' | 'male' | 'neutral' | null;
  age?: 'young' | 'middle-aged' | 'old' | null;
  category: string;
  tags: string[];
  author: VoiceAuthor | null;
  like_count: number;
  task_count: number;
  sample_audio_url: string | null;
  sample_text: string | null;
  samples: VoiceSample[];
  isDefault?: boolean;
  requiresPro?: boolean;
  tier?: string | null;
  staff_pick_rank?: number | null;
  speechifyModels?: string[];
  voiceType?: 'shared' | 'personal';
  provider?: TtsProvider;
  source: 'fish_audio' | 'freetts' | 'speechify' | 'custom';
  createdAt: string;
}

export interface CreateVoicePayload {
  name: string;
  reference_id: string;
  language: string;
  description: string;
  category: string;
}

export type VoiceSortOption = 'task_count' | 'score' | 'created_at' | 'like_count';
export type VoiceAgeOption = 'young' | 'middle-aged' | 'old';

export interface VoiceSearchParams {
  provider?: TtsProvider;
  search?: string;
  language?: string;
  model?: string;
  page?: number;
  page_size?: number;
  gender?: string;
  age?: string;
  style?: string;
  tags?: string;
  author?: string;
  has_sample?: boolean;
  free_only?: boolean;
  sort_by?: VoiceSortOption;
}

export interface VoicesPagination {
  page: number;
  page_size: number;
  returned: number;
  total: number | null;
  total_is_exact: boolean;
  has_more: boolean;
  window_limited: boolean;
  max_offset: number | null;
}

export interface VoicesSearchResponse {
  items: VoiceItem[];
  voices: VoiceItem[];
  pagination: VoicesPagination;
  filters: {
    provider?: TtsProvider;
    search: string | null;
    language: string | null;
    gender: string | null;
    age: VoiceAgeOption | null;
    style: string | null;
    tags: string[];
    author: string | null;
    has_sample: boolean;
    free_only?: boolean;
    sort_by: VoiceSortOption;
  };
  available_languages: LanguageOption[];
  meta: {
    provider: string;
    cached: boolean;
    free_count?: number;
    total_catalog?: number;
    native_sort_options: ('task_count' | 'score' | 'created_at')[];
    complementary_notes: string[];
  };
}

export interface LanguageOption {
  code: string;
  name: string;
  discovered: boolean;
}

export interface LanguagesResponse {
  languages: LanguageOption[];
  featured_codes: string[];
  discovered_from_api: boolean;
  provider: string;
}

export interface ProviderPublicMeta {
  id: TtsProvider;
  name: string;
  model: string;
  models?: string[];
  formats: string[];
  maxTextLength: number;
  supportsStreaming: boolean;
  supportsPitch: boolean;
  supportsSrt: boolean;
  rateLimitNote?: string;
}

export interface PublicConfig {
  appName: string;
  version: string;
  provider: string;
  model: 's3-pro-free';
  modelDisplayName: string;
  modelLocked: boolean;
  externalApi: boolean;
  paidFallbackAllowed: boolean;
  formats: ('mp3')[];
  defaultFormat: 'mp3';
  bitrates: (64 | 128 | 192)[];
  defaultBitrate: 128;
  speedRange: {
    min: number;
    max: number;
    step: number;
    default: number;
  };
  maxTextLength: number;
  streamingSupported: boolean;
  providers?: ProviderPublicMeta[];
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  provider: string;
  model: 's3-pro-free';
  apiKeyConfigured: boolean;
  freettsApiKeyConfigured?: boolean;
  speechifyApiKeyConfigured?: boolean;
  providers?: {
    fish_audio: {
      configured: boolean;
      model: 's3-pro-free';
    };
    freetts: {
      configured: boolean;
      endpoint: string;
    };
    speechify: {
      configured: boolean;
      defaultModel: SpeechifyModel;
      models: SpeechifyModel[];
      endpoint: string;
    };
  };
  externalApi: boolean;
  timestamp: string;
}

export interface HistoryEntry {
  id: string;
  text: string;
  voiceId: string;
  voiceName: string;
  referenceId: string;
  provider?: TtsProvider;
  model: string;
  format: string;
  bitrate: number;
  speed: number;
  pitch?: number;
  sizeBytes: number;
  mode: 'standard' | 'stream';
  createdAt: string;
  audioUrl: string;
  srtUrl?: string | null;
}

export interface ApiErrorPayload {
  error: string;
  code: string;
  status: number;
  details?: string;
}

export interface DirectionTag {
  tag: string;
  label: string;
  description: string;
  example: string;
}

export interface ActiveAudioTrack {
  id: string;
  title: string;
  text: string;
  voiceName: string;
  referenceId: string;
  provider?: TtsProvider;
  model: string;
  format?: string;
  speed: number;
  bitrate: number;
  sizeBytes: number;
  mode: 'standard' | 'stream';
  url: string;
  downloadUrl?: string;
  srtUrl?: string | null;
  isStreaming?: boolean;
  isObjectUrl: boolean;
  createdAt: string;
}
