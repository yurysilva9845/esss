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
 * Representação unificada de uma voz da biblioteca Fish Audio ou cadastrada manualmente.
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
  source: 'fish_audio' | 'custom';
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
  search?: string;
  language?: string;
  page?: number;
  page_size?: number;
  gender?: string;
  age?: string;
  style?: string;
  tags?: string;
  author?: string;
  has_sample?: boolean;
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
    search: string | null;
    language: string | null;
    gender: string | null;
    age: VoiceAgeOption | null;
    style: string | null;
    tags: string[];
    author: string | null;
    has_sample: boolean;
    sort_by: VoiceSortOption;
  };
  available_languages: LanguageOption[];
  meta: {
    provider: string;
    cached: boolean;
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
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  provider: string;
  model: 's3-pro-free';
  apiKeyConfigured: boolean;
  externalApi: boolean;
  timestamp: string;
}

export interface HistoryEntry {
  id: string;
  text: string;
  voiceId: string;
  voiceName: string;
  referenceId: string;
  model: 's3-pro-free';
  format: 'mp3';
  bitrate: number;
  speed: number;
  sizeBytes: number;
  mode: 'standard' | 'stream';
  createdAt: string;
  audioUrl: string;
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
  model: string;
  speed: number;
  bitrate: number;
  sizeBytes: number;
  mode: 'standard' | 'stream';
  url: string;
  isObjectUrl: boolean;
  createdAt: string;
}
