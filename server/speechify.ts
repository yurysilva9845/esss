import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { performance } from 'node:perf_hooks';
import type {
  LanguageOption,
  LanguagesResponse,
  SpeechifyAudioFormat,
  SpeechifyModel,
  VoiceItem,
  VoicesSearchResponse,
} from '../src/types/voxai.ts';
import { FishAudioError } from './fishAudio.ts';
import {
  FishHttpTransportError,
  readStreamToBuffer,
  requestFishHttps,
} from './httpClient.ts';

export const SPEECHIFY_API_BASE = 'https://api.speechify.ai/v1';
export const SPEECHIFY_SPEECH_ENDPOINT = `${SPEECHIFY_API_BASE}/audio/speech`;
export const SPEECHIFY_STREAM_ENDPOINT = `${SPEECHIFY_API_BASE}/audio/stream`;
export const SPEECHIFY_VOICES_ENDPOINT = `${SPEECHIFY_API_BASE}/voices`;
export const SPEECHIFY_API_VERSION = '2026-09-30';
export const DEFAULT_SPEECHIFY_MODEL: SpeechifyModel = 'simba-3.5';
export const ALLOWED_SPEECHIFY_MODELS: readonly SpeechifyModel[] = [
  'simba-3.5',
  'simba-3.2',
  'simba-3.0',
] as const;
export const ALLOWED_SPEECHIFY_FORMATS: readonly SpeechifyAudioFormat[] = [
  'mp3',
  'wav',
  'ogg',
  'aac',
] as const;
export const MAX_SPEECHIFY_TEXT_LENGTH = 20_000;

const DEFAULT_TIMEOUT_MS = Number(process.env.FISH_API_TIMEOUT_MS) || 60_000;
const VOICE_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const LANGUAGE_CODE_PATTERN = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,4})?$/;

const SYNTH_CACHE_TTL_MS = 5 * 60 * 1000;
const SYNTH_CACHE_MAX_ENTRIES = 20;
const SYNTH_CACHE_MAX_TOTAL_BYTES = 16 * 1024 * 1024;
const VOICES_CACHE_TTL_MS = 10 * 60 * 1000;

const SIMBA_30_LOCALES = new Set([
  'en-US',
  'en-GB',
  'de-DE',
  'es-ES',
  'es-MX',
  'fr-FR',
  'it-IT',
  'pt-BR',
]);

const LANGUAGE_LABELS: Record<string, string> = {
  pt: 'Português',
  en: 'Inglês',
  es: 'Espanhol',
  fr: 'Francês',
  de: 'Alemão',
  it: 'Italiano',
  ru: 'Russo',
  ja: 'Japonês',
  zh: 'Chinês',
  ko: 'Coreano',
  ar: 'Árabe',
  bn: 'Bengali',
  ca: 'Catalão',
  cs: 'Tcheco',
  da: 'Dinamarquês',
  el: 'Grego',
  fa: 'Persa',
  fi: 'Finlandês',
  fil: 'Filipino',
  gu: 'Guzerate',
  he: 'Hebraico',
  hi: 'Hindi',
  hr: 'Croata',
  hu: 'Húngaro',
  id: 'Indonésio',
  ka: 'Georgiano',
  kk: 'Cazaque',
  mr: 'Marati',
  ms: 'Malaio',
  nb: 'Norueguês',
  nl: 'Holandês',
  no: 'Norueguês',
  pl: 'Polonês',
  ro: 'Romeno',
  sk: 'Eslovaco',
  sl: 'Esloveno',
  sv: 'Sueco',
  ta: 'Tâmil',
  te: 'Telugu',
  th: 'Tailandês',
  tl: 'Tagalo',
  tr: 'Turco',
  uk: 'Ucraniano',
  ur: 'Urdu',
  vi: 'Vietnamita',
};

const FEATURED_LANGUAGES = ['pt', 'en', 'es', 'fr', 'de', 'it', 'ru', 'ja', 'zh', 'ko'];

interface OfficialSpeechifySeed {
  id: string;
  name: string;
  locale: string;
  languageLabel: string;
  gender: 'female' | 'male';
  rank: number;
  hasDocPreview?: boolean;
}

/**
 * Catálogo oficial de Staff Picks documentado em https://docs.speechify.ai
 * Usado como catálogo público imediato (com prévias MP3 oficiais) quando SPEECHIFY_API_KEY ainda não está ativa no servidor.
 */
const OFFICIAL_SPEECHIFY_STAFF_PICKS: OfficialSpeechifySeed[] = [
  // Português (Brasil)
  { id: 'fabio-agent', name: 'Fábio', locale: 'pt-BR', languageLabel: 'Português (Brasil)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'leticia-agent', name: 'Letícia', locale: 'pt-BR', languageLabel: 'Português (Brasil)', gender: 'female', rank: 2 },
  { id: 'cristiane-agent', name: 'Cristiane', locale: 'pt-BR', languageLabel: 'Português (Brasil)', gender: 'female', rank: 3 },
  { id: 'thiago', name: 'Thiago', locale: 'pt-BR', languageLabel: 'Português (Brasil)', gender: 'male', rank: 4 },
  { id: 'patricia-agent', name: 'Patrícia', locale: 'pt-BR', languageLabel: 'Português (Brasil)', gender: 'female', rank: 5 },
  { id: 'wesley', name: 'Wesley', locale: 'pt-BR', languageLabel: 'Português (Brasil)', gender: 'male', rank: 6 },
  // Português (Portugal)
  { id: 'madalena', name: 'Madalena', locale: 'pt-PT', languageLabel: 'Português (Portugal)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'gaspar', name: 'Gaspar', locale: 'pt-PT', languageLabel: 'Português (Portugal)', gender: 'male', rank: 2 },
  { id: 'vasco', name: 'Vasco', locale: 'pt-PT', languageLabel: 'Português (Portugal)', gender: 'male', rank: 3 },
  { id: 'iris', name: 'Íris', locale: 'pt-PT', languageLabel: 'Português (Portugal)', gender: 'female', rank: 4 },
  // Inglês (EUA)
  { id: 'harper_32', name: 'Harper', locale: 'en-US', languageLabel: 'Inglês (EUA)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'wyatt_32', name: 'Wyatt', locale: 'en-US', languageLabel: 'Inglês (EUA)', gender: 'male', rank: 2, hasDocPreview: true },
  { id: 'geffen_32', name: 'Geffen', locale: 'en-US', languageLabel: 'Inglês (EUA)', gender: 'female', rank: 3, hasDocPreview: true },
  { id: 'dominic_32', name: 'Dominic', locale: 'en-US', languageLabel: 'Inglês (EUA)', gender: 'male', rank: 4, hasDocPreview: true },
  { id: 'george', name: 'George', locale: 'en-US', languageLabel: 'Inglês (EUA)', gender: 'male', rank: 5 },
  { id: 'henry', name: 'Henry', locale: 'en-US', languageLabel: 'Inglês (EUA)', gender: 'male', rank: 6 },
  { id: 'carly', name: 'Carly', locale: 'en-US', languageLabel: 'Inglês (EUA)', gender: 'female', rank: 7 },
  { id: 'oliver', name: 'Oliver', locale: 'en-US', languageLabel: 'Inglês (EUA)', gender: 'male', rank: 8 },
  // Inglês (Reino Unido)
  { id: 'beatrice_32', name: 'Beatrice', locale: 'en-GB', languageLabel: 'Inglês (Reino Unido)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'imogen_32', name: 'Imogen', locale: 'en-GB', languageLabel: 'Inglês (Reino Unido)', gender: 'female', rank: 2, hasDocPreview: true },
  { id: 'edmund_32', name: 'Edmund', locale: 'en-GB', languageLabel: 'Inglês (Reino Unido)', gender: 'male', rank: 3, hasDocPreview: true },
  { id: 'hugh_32', name: 'Hugh', locale: 'en-GB', languageLabel: 'Inglês (Reino Unido)', gender: 'male', rank: 4, hasDocPreview: true },
  // Espanhol (Espanha & México)
  { id: 'vega', name: 'Vega', locale: 'es-ES', languageLabel: 'Espanhol (Espanha)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'guille', name: 'Guille', locale: 'es-ES', languageLabel: 'Espanhol (Espanha)', gender: 'male', rank: 2 },
  { id: 'fidel-agent', name: 'Fidel', locale: 'es-MX', languageLabel: 'Espanhol (México)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'gabi-agent', name: 'Gabi', locale: 'es-MX', languageLabel: 'Espanhol (México)', gender: 'female', rank: 2 },
  // Francês, Alemão, Italiano
  { id: 'isabelle-agent', name: 'Isabelle', locale: 'fr-FR', languageLabel: 'Francês (França)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'romain-agent', name: 'Romain', locale: 'fr-FR', languageLabel: 'Francês (França)', gender: 'male', rank: 2 },
  { id: 'henrik-agent', name: 'Henrik', locale: 'de-DE', languageLabel: 'Alemão (Alemanha)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'runa-agent', name: 'Runa', locale: 'de-DE', languageLabel: 'Alemão (Alemanha)', gender: 'female', rank: 2 },
  { id: 'benedetta-agent', name: 'Benedetta', locale: 'it-IT', languageLabel: 'Italiano (Itália)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'daniele-agent', name: 'Daniele', locale: 'it-IT', languageLabel: 'Italiano (Itália)', gender: 'male', rank: 2 },
  // Demais idiomas oficiais Simba 3.5
  { id: 'saku', name: 'Saku', locale: 'ja-JP', languageLabel: 'Japonês (Japão)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'da-on', name: 'Da-on', locale: 'ko-KR', languageLabel: 'Coreano (Coreia do Sul)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'xubai', name: 'Xùbái', locale: 'zh-CN', languageLabel: 'Chinês (China)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'tikhon', name: 'Vladimir', locale: 'ru-RU', languageLabel: 'Russo (Rússia)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'aseel', name: 'Aseel', locale: 'ar-AE', languageLabel: 'Árabe (EAU)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'mihika', name: 'Mihika', locale: 'hi-IN', languageLabel: 'Hindi (Índia)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'fennaa', name: 'Fenna', locale: 'nl-NL', languageLabel: 'Holandês (Países Baixos)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'kajetan', name: 'Kajetan', locale: 'pl-PL', languageLabel: 'Polonês (Polônia)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'yusuf', name: 'Yusuf', locale: 'tr-TR', languageLabel: 'Turco (Turquia)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'signe', name: 'Signe', locale: 'sv-SE', languageLabel: 'Sueco (Suécia)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'frida', name: 'Frida', locale: 'nb-NO', languageLabel: 'Norueguês (Noruega)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'cecilie', name: 'Cecilie', locale: 'da-DK', languageLabel: 'Dinamarquês (Dinamarca)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'tuuli', name: 'Tuuli', locale: 'fi-FI', languageLabel: 'Finlandês (Finlândia)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'myrto', name: 'Myrto', locale: 'el-GR', languageLabel: 'Grego (Grécia)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'hynek', name: 'Hynek', locale: 'cs-CZ', languageLabel: 'Tcheco (Tchéquia)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'levente', name: 'Levente', locale: 'hu-HU', languageLabel: 'Húngaro (Hungria)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'alexandru', name: 'Alexandru', locale: 'ro-RO', languageLabel: 'Romeno (Romênia)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'zoriana', name: 'Zoriana', locale: 'uk-UA', languageLabel: 'Ucraniano (Ucrânia)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'inbar', name: 'Inbar', locale: 'he-IL', languageLabel: 'Hebraico (Israel)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'langit', name: 'Langit', locale: 'id-ID', languageLabel: 'Indonésio (Indonésia)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'somchai', name: 'Somchai', locale: 'th-TH', languageLabel: 'Tailandês (Tailândia)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'lam', name: 'Khánh', locale: 'vi-VN', languageLabel: 'Vietnamita (Vietnã)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'tuah', name: 'Tuah', locale: 'ms-MY', languageLabel: 'Malaio (Malásia)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'lakan', name: 'Lakan', locale: 'fil-PH', languageLabel: 'Tagalo / Filipino', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'bernat', name: 'Bernat', locale: 'ca-ES', languageLabel: 'Catalão (Espanha)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'bartol', name: 'Bartol', locale: 'hr-HR', languageLabel: 'Croata (Croácia)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'viktria', name: 'Viktória', locale: 'sk-SK', languageLabel: 'Eslovaco (Eslováquia)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'marko', name: 'Marko', locale: 'sl-SI', languageLabel: 'Esloveno (Eslovênia)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'lasha', name: 'Lasha', locale: 'ka-GE', languageLabel: 'Georgiano (Geórgia)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'abai', name: 'Abai', locale: 'kk-KZ', languageLabel: 'Cazaque (Cazaquistão)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'taraneh', name: 'Taraneh', locale: 'fa-IR', languageLabel: 'Persa (Irã)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'kinjal', name: 'Kinjal', locale: 'gu-IN', languageLabel: 'Guzerate (Índia)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'revati', name: 'Revati', locale: 'mr-IN', languageLabel: 'Marati (Índia)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'murugan', name: 'Murugan', locale: 'ta-IN', languageLabel: 'Tâmil (Índia)', gender: 'male', rank: 1, hasDocPreview: true },
  { id: 'aadhya', name: 'Aadhya', locale: 'te-IN', languageLabel: 'Telugu (Índia)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'naureen', name: 'Naureen', locale: 'ur-IN', languageLabel: 'Urdu (Índia)', gender: 'female', rank: 1, hasDocPreview: true },
  { id: 'ritwik', name: 'Ritwik', locale: 'bn-IN', languageLabel: 'Bengali (Índia)', gender: 'male', rank: 1 },
];

export interface ValidatedSpeechifyInput {
  text: string;
  inputPayload: string;
  voice_id: string;
  voice_name?: string;
  model: SpeechifyModel;
  language?: string;
  audio_format: SpeechifyAudioFormat;
  mp3_bitrate: 64 | 128 | 192;
  output_format?: string;
  speed: number;
  loudness_normalization: boolean;
  text_normalization: boolean;
  saveToHistory: boolean;
}

export interface SpeechifyTimings {
  startedAt: string;
  socketReused: boolean;
  ttfbMs: number;
  providerTotalMs: number;
}

export interface SpeechifySynthResult {
  audioBuffer: Buffer;
  contentType: string;
  model: SpeechifyModel;
  format: SpeechifyAudioFormat;
  billableChars?: number;
  cacheStatus: 'HIT' | 'MISS' | 'COALESCED';
  timings: SpeechifyTimings;
  totalMs: number;
}

export interface SpeechifyStreamSession {
  cacheStatus: 'HIT' | 'MISS';
  cacheKey: string;
  contentType: string;
  firstChunk: Buffer;
  stream: IncomingMessage | null;
  timings: {
    startedAt: string;
    socketReused: boolean;
    ttfbMs: number;
    firstByteMs: number | null;
    providerTotalMs: number;
  };
  markCompleted: () => {
    startedAt: string;
    socketReused: boolean;
    ttfbMs: number;
    firstByteMs: number | null;
    providerTotalMs: number;
  };
  cleanup: () => void;
}

interface SynthCacheEntry {
  buffer: Buffer;
  contentType: string;
  billableChars?: number;
  expiresAt: number;
}

interface RawSpeechifyApiVoice {
  id?: string;
  display_name?: string;
  gender?: string;
  locale?: string;
  type?: string;
  avatar_image?: string | null;
  preview_audio?: string | null;
  staff_pick_rank?: number | null;
  tags?: string[] | null;
  models?: Array<{
    name?: string;
    languages?: Array<{ locale?: string; preview_audio?: string | null }>;
  }>;
}

const synthCache = new Map<string, SynthCacheEntry>();
let synthCacheBytes = 0;
const inFlightSynth = new Map<
  string,
  Promise<{ buffer: Buffer; contentType: string; billableChars?: number; timings: SpeechifyTimings }>
>();

let cachedLiveVoices: { voices: VoiceItem[]; expiresAt: number } | null = null;
let liveVoicesInFlight: Promise<VoiceItem[]> | null = null;

function roundMs(value: number): number {
  return Math.round(Math.max(0, value) * 10) / 10;
}

function getSpeechifyApiKey(): string | null {
  const key = process.env.SPEECHIFY_API_KEY?.trim();
  if (!key || key === 'sua_chave_speechify_aqui') {
    return null;
  }
  return key;
}

export function isSpeechifyApiKeyConfigured(): boolean {
  return getSpeechifyApiKey() !== null;
}

export function getSpeechifyContentType(format: SpeechifyAudioFormat): string {
  switch (format) {
    case 'wav':
      return 'audio/wav';
    case 'ogg':
      return 'audio/ogg';
    case 'aac':
      return 'audio/aac';
    case 'mp3':
    default:
      return 'audio/mpeg';
  }
}

export function getSpeechifyFileExtension(format: SpeechifyAudioFormat): string {
  switch (format) {
    case 'wav':
      return 'wav';
    case 'ogg':
      return 'ogg';
    case 'aac':
      return 'aac';
    case 'mp3':
    default:
      return 'mp3';
  }
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildSpeechifyInputPayload(text: string, speed: number): string {
  const trimmed = text.trim();
  // Se o usuário já escreveu SSML explícito (<speak>...</speak>), preserva integralmente
  if (/^<speak[\s>]/i.test(trimmed)) {
    return trimmed;
  }
  if (Math.abs(speed - 1.0) < 0.01) {
    return trimmed;
  }
  const pct = Math.max(-50, Math.min(100, Math.round((speed - 1.0) * 100)));
  const rateAttr = pct >= 0 ? `+${pct}%` : `${pct}%`;
  return `<speak><prosody rate="${rateAttr}">${escapeXml(trimmed)}</prosody></speak>`;
}

export function validateSpeechifyInput(body: unknown): ValidatedSpeechifyInput {
  if (!body || typeof body !== 'object') {
    throw new FishAudioError(
      400,
      'INVALID_BODY',
      'Corpo da requisição inválido. Envie um objeto JSON.'
    );
  }

  const raw = body as Record<string, unknown>;
  const text = typeof raw.text === 'string' ? raw.text.trim() : '';
  if (!text) {
    throw new FishAudioError(422, 'EMPTY_TEXT', 'O campo "text" é obrigatório e não pode estar vazio.');
  }
  if (text.length > MAX_SPEECHIFY_TEXT_LENGTH) {
    throw new FishAudioError(
      422,
      'TEXT_TOO_LONG',
      `O texto excede o limite de ${MAX_SPEECHIFY_TEXT_LENGTH.toLocaleString('pt-BR')} caracteres da Speechify API.`
    );
  }

  const rawVoice =
    typeof raw.voice_id === 'string'
      ? raw.voice_id.trim()
      : typeof raw.voice === 'string'
        ? raw.voice.trim()
        : typeof raw.reference_id === 'string'
          ? raw.reference_id.trim()
          : '';

  if (!rawVoice || !VOICE_ID_PATTERN.test(rawVoice)) {
    throw new FishAudioError(
      422,
      'INVALID_VOICE_ID',
      'Identificador de voz Speechify inválido. Informe um voice_id oficial (ex.: fabio-agent, harper_32, madalena).'
    );
  }

  const rawModel =
    typeof raw.speechify_model === 'string'
      ? raw.speechify_model.trim()
      : typeof raw.model === 'string'
        ? raw.model.trim()
        : DEFAULT_SPEECHIFY_MODEL;

  if (rawModel === 'simba-english' || rawModel === 'simba-multilingual') {
    throw new FishAudioError(
      422,
      'MODEL_RETIRED',
      `O modelo "${rawModel}" foi descontinuado pela Speechify. Utilize simba-3.5 (48 idiomas), simba-3.2 (inglês) ou simba-3.0.`
    );
  }

  if (!ALLOWED_SPEECHIFY_MODELS.includes(rawModel as SpeechifyModel)) {
    throw new FishAudioError(
      422,
      'INVALID_MODEL',
      `Modelo Speechify inválido. Valores suportados: ${ALLOWED_SPEECHIFY_MODELS.join(', ')}.`
    );
  }
  const model = rawModel as SpeechifyModel;

  let language: string | undefined;
  if (typeof raw.language === 'string' && raw.language.trim()) {
    const cleanLang = raw.language.trim();
    if (!LANGUAGE_CODE_PATTERN.test(cleanLang)) {
      throw new FishAudioError(
        422,
        'INVALID_LANGUAGE',
        'Código de idioma inválido. Use formato ISO/BCP-47 (ex.: pt-BR, en-US, es-ES, fr-FR).'
      );
    }
    language = cleanLang;
  }

  const rawFormat =
    typeof raw.audio_format === 'string'
      ? raw.audio_format.trim().toLowerCase()
      : typeof raw.output_format === 'string'
        ? raw.output_format.trim().toLowerCase().replace('mp3-hd', 'mp3')
        : 'mp3';

  if (!ALLOWED_SPEECHIFY_FORMATS.includes(rawFormat as SpeechifyAudioFormat)) {
    throw new FishAudioError(
      422,
      'INVALID_FORMAT',
      `Formato de áudio Speechify inválido. Utilize: ${ALLOWED_SPEECHIFY_FORMATS.join(', ')}.`
    );
  }
  const audio_format = rawFormat as SpeechifyAudioFormat;

  const rawBitrate = raw.mp3_bitrate !== undefined ? Number(raw.mp3_bitrate) : 128;
  const mp3_bitrate: 64 | 128 | 192 =
    rawBitrate === 64 || rawBitrate === 192 ? rawBitrate : 128;

  let speed = 1.0;
  if (raw.speed !== undefined && raw.speed !== null && raw.speed !== '') {
    const parsed = Number(raw.speed);
    if (!Number.isFinite(parsed) || parsed < 0.5 || parsed > 2.0) {
      throw new FishAudioError(
        422,
        'INVALID_SPEED',
        'O parâmetro "speed" deve estar entre 0.5 e 2.0.'
      );
    }
    speed = Math.round(parsed * 100) / 100;
  }

  const voice_name =
    typeof raw.voice_name === 'string' && raw.voice_name.trim()
      ? raw.voice_name.trim().slice(0, 120)
      : undefined;

  const loudness_normalization = raw.loudness_normalization === true;
  const text_normalization = raw.text_normalization !== false;
  const saveToHistory = raw.saveToHistory !== false;

  const output_format =
    audio_format === 'mp3'
      ? `mp3_24000_${mp3_bitrate}`
      : audio_format === 'ogg'
        ? 'ogg_24000'
        : audio_format === 'aac'
          ? 'aac_24000'
          : 'wav_24000';

  return {
    text,
    inputPayload: buildSpeechifyInputPayload(text, speed),
    voice_id: rawVoice,
    voice_name,
    model,
    language,
    audio_format,
    mp3_bitrate,
    output_format,
    speed,
    loudness_normalization,
    text_normalization,
    saveToHistory,
  };
}

function buildCacheKey(input: ValidatedSpeechifyInput): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        p: 'speechify',
        t: input.inputPayload,
        v: input.voice_id,
        m: input.model,
        l: input.language ?? '',
        f: input.output_format ?? input.audio_format,
        ln: input.loudness_normalization,
        tn: input.text_normalization,
      })
    )
    .digest('hex');
}

function getCached(key: string): SynthCacheEntry | null {
  const entry = synthCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    synthCacheBytes = Math.max(0, synthCacheBytes - entry.buffer.byteLength);
    synthCache.delete(key);
    return null;
  }
  synthCache.delete(key);
  synthCache.set(key, entry);
  return entry;
}

export function storeSpeechifyCachedSynthesis(
  key: string,
  buffer: Buffer,
  contentType: string,
  billableChars?: number
): void {
  if (buffer.byteLength === 0 || buffer.byteLength > SYNTH_CACHE_MAX_TOTAL_BYTES / 2) return;
  const prev = synthCache.get(key);
  if (prev) {
    synthCacheBytes = Math.max(0, synthCacheBytes - prev.buffer.byteLength);
    synthCache.delete(key);
  }
  while (
    synthCache.size >= SYNTH_CACHE_MAX_ENTRIES ||
    synthCacheBytes + buffer.byteLength > SYNTH_CACHE_MAX_TOTAL_BYTES
  ) {
    const oldestKey = synthCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = synthCache.get(oldestKey);
    if (oldest) synthCacheBytes = Math.max(0, synthCacheBytes - oldest.buffer.byteLength);
    synthCache.delete(oldestKey);
  }
  synthCache.set(key, {
    buffer,
    contentType,
    billableChars,
    expiresAt: Date.now() + SYNTH_CACHE_TTL_MS,
  });
  synthCacheBytes += buffer.byteLength;
}

function extractSpeechifyErrorDetail(rawText: string): { code?: string; message?: string } {
  const cleaned = rawText.trim();
  if (!cleaned) return {};
  try {
    const parsed = JSON.parse(cleaned) as {
      error?: { code?: string; message?: string };
      message?: string;
      detail?: string;
    };
    return {
      code: parsed.error?.code,
      message: parsed.error?.message || parsed.message || parsed.detail,
    };
  } catch {
    return { message: cleaned.slice(0, 260) };
  }
}

function mapSpeechifyHttpError(status: number, rawBody: string): FishAudioError {
  const { code, message } = extractSpeechifyErrorDetail(rawBody);
  const safeDetail = message ? message.slice(0, 280) : undefined;

  if (status === 401) {
    return new FishAudioError(
      502,
      'SPEECHIFY_AUTH_ERROR',
      'Chave da Speechify API inválida ou expirada no servidor.',
      'Verifique a variável SPEECHIFY_API_KEY no ambiente do backend (platform.speechify.ai).'
    );
  }
  if (status === 403) {
    return new FishAudioError(
      403,
      'SPEECHIFY_FORBIDDEN',
      'A chave da Speechify API não possui permissão para esta operação.',
      safeDetail
    );
  }
  if (status === 404) {
    return new FishAudioError(
      404,
      'SPEECHIFY_NOT_FOUND',
      'Voz ou recurso não encontrado na Speechify API.',
      safeDetail
    );
  }
  if (status === 429) {
    return new FishAudioError(
      429,
      'SPEECHIFY_RATE_LIMIT',
      'Limite de requisições da Speechify API atingido. Aguarde alguns segundos e tente novamente.',
      safeDetail
    );
  }
  if (status === 400 || status === 422) {
    if (code === 'model_retired') {
      return new FishAudioError(
        422,
        'MODEL_RETIRED',
        'O modelo solicitado foi descontinuado pela Speechify. Utilize simba-3.5.',
        safeDetail
      );
    }
    return new FishAudioError(
      422,
      'SPEECHIFY_VALIDATION_ERROR',
      'A Speechify API rejeitou os parâmetros enviados (verifique se a voz é compatível com o modelo escolhido).',
      safeDetail
    );
  }

  return new FishAudioError(
    502,
    'SPEECHIFY_UPSTREAM_ERROR',
    `Erro na comunicação com a Speechify API (HTTP ${status}).`,
    safeDetail
  );
}

function buildSpeechifyRequestBody(
  input: ValidatedSpeechifyInput,
  forStream: boolean
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    input: input.inputPayload,
    voice_id: input.voice_id,
    model: input.model,
    options: {
      loudness_normalization: input.loudness_normalization,
      text_normalization: input.text_normalization,
    },
  };
  if (input.language) {
    payload.language = input.language;
  }
  if (forStream) {
    if (input.output_format && !input.output_format.startsWith('wav_')) {
      payload.output_format = input.output_format;
    }
  } else {
    payload.audio_format = input.audio_format;
    if (input.output_format) {
      payload.output_format = input.output_format;
    }
  }
  return payload;
}

/**
 * Síntese padrão via POST https://api.speechify.ai/v1/audio/speech (decodifica base64 -> áudio binário).
 */
export async function synthesizeWithSpeechify(
  input: ValidatedSpeechifyInput,
  requestStartMs = performance.now(),
  signal?: AbortSignal
): Promise<SpeechifySynthResult> {
  const apiKey = getSpeechifyApiKey();
  if (!apiKey) {
    throw new FishAudioError(
      502,
      'SPEECHIFY_UNAVAILABLE',
      'A credencial da Speechify API ainda não está configurada no servidor.',
      'Defina a variável SPEECHIFY_API_KEY no ambiente do backend (ou Environment Variables da Vercel) para gerar áudio via Speechify.'
    );
  }

  const cacheKey = buildCacheKey(input);
  const cached = getCached(cacheKey);
  if (cached) {
    return {
      audioBuffer: cached.buffer,
      contentType: cached.contentType,
      model: input.model,
      format: input.audio_format,
      billableChars: cached.billableChars,
      cacheStatus: 'HIT',
      timings: {
        startedAt: new Date().toISOString(),
        socketReused: true,
        ttfbMs: 0,
        providerTotalMs: 0,
      },
      totalMs: roundMs(performance.now() - requestStartMs),
    };
  }

  const existing = inFlightSynth.get(cacheKey);
  if (existing) {
    const shared = await existing;
    return {
      audioBuffer: shared.buffer,
      contentType: shared.contentType,
      model: input.model,
      format: input.audio_format,
      billableChars: shared.billableChars,
      cacheStatus: 'COALESCED',
      timings: shared.timings,
      totalMs: roundMs(performance.now() - requestStartMs),
    };
  }

  const runPromise = (async () => {
    const bodyJson = JSON.stringify(buildSpeechifyRequestBody(input, false));
    let response;
    try {
      response = await requestFishHttps(SPEECHIFY_SPEECH_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Speechify-Version': SPEECHIFY_API_VERSION,
          Accept: 'application/json',
        },
        body: bodyJson,
        timeoutMs: DEFAULT_TIMEOUT_MS,
        signal,
      });
    } catch (err) {
      if (err instanceof FishHttpTransportError) {
        if (err.kind === 'timeout') {
          throw new FishAudioError(
            504,
            'SPEECHIFY_TIMEOUT',
            'Tempo limite excedido ao aguardar a síntese da Speechify API.'
          );
        }
        if (err.kind === 'aborted') {
          throw new FishAudioError(499, 'REQUEST_ABORTED', 'Requisição cancelada pelo cliente.');
        }
      }
      throw new FishAudioError(
        502,
        'SPEECHIFY_NETWORK_ERROR',
        'Não foi possível conectar à Speechify API.'
      );
    }

    let rawBuffer: Buffer;
    try {
      rawBuffer = await readStreamToBuffer(response.stream, response.markFirstByte);
    } finally {
      response.cleanup();
    }

    const completed = response.markCompleted();
    const rawText = rawBuffer.toString('utf8');

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw mapSpeechifyHttpError(response.statusCode, rawText);
    }

    let parsed: {
      audio_data?: string;
      audio_format?: string;
      billable_characters_count?: number;
    };
    try {
      parsed = JSON.parse(rawText) as {
        audio_data?: string;
        audio_format?: string;
        billable_characters_count?: number;
      };
    } catch {
      throw new FishAudioError(
        502,
        'SPEECHIFY_INVALID_RESPONSE',
        'Resposta inesperada recebida da Speechify API.'
      );
    }

    if (!parsed.audio_data || typeof parsed.audio_data !== 'string') {
      throw new FishAudioError(
        502,
        'SPEECHIFY_EMPTY_AUDIO',
        'A Speechify API não retornou dados de áudio na resposta.'
      );
    }

    const audioBuffer = Buffer.from(parsed.audio_data, 'base64');
    if (audioBuffer.byteLength === 0) {
      throw new FishAudioError(
        502,
        'SPEECHIFY_EMPTY_AUDIO',
        'O arquivo de áudio retornado pela Speechify API está vazio.'
      );
    }

    const contentType = getSpeechifyContentType(input.audio_format);
    storeSpeechifyCachedSynthesis(cacheKey, audioBuffer, contentType, parsed.billable_characters_count);

    return {
      buffer: audioBuffer,
      contentType,
      billableChars: parsed.billable_characters_count,
      timings: {
        startedAt: completed.startedAt,
        socketReused: completed.socketReused,
        ttfbMs: completed.ttfbMs,
        providerTotalMs: completed.fishTotalMs,
      },
    };
  })();

  inFlightSynth.set(cacheKey, runPromise);
  try {
    const result = await runPromise;
    return {
      audioBuffer: result.buffer,
      contentType: result.contentType,
      model: input.model,
      format: input.audio_format,
      billableChars: result.billableChars,
      cacheStatus: 'MISS',
      timings: result.timings,
      totalMs: roundMs(performance.now() - requestStartMs),
    };
  } finally {
    inFlightSynth.delete(cacheKey);
  }
}

/**
 * Streaming real via POST https://api.speechify.ai/v1/audio/stream (áudio binário progressivo).
 */
export async function openSpeechifyStream(
  input: ValidatedSpeechifyInput,
  signal?: AbortSignal
): Promise<SpeechifyStreamSession> {
  const apiKey = getSpeechifyApiKey();
  if (!apiKey) {
    throw new FishAudioError(
      502,
      'SPEECHIFY_UNAVAILABLE',
      'A credencial da Speechify API ainda não está configurada no servidor.',
      'Defina a variável SPEECHIFY_API_KEY no ambiente do backend (ou Environment Variables da Vercel) para gerar áudio via Speechify.'
    );
  }

  const cacheKey = buildCacheKey(input);
  const cached = getCached(cacheKey);
  if (cached) {
    const nowIso = new Date().toISOString();
    const zeroTimings = {
      startedAt: nowIso,
      socketReused: true,
      ttfbMs: 0,
      firstByteMs: 0,
      providerTotalMs: 0,
    };
    return {
      cacheStatus: 'HIT',
      cacheKey,
      contentType: cached.contentType,
      firstChunk: cached.buffer,
      stream: null,
      timings: zeroTimings,
      markCompleted: () => zeroTimings,
      cleanup: () => {},
    };
  }

  const acceptMime = getSpeechifyContentType(
    input.audio_format === 'wav' ? 'mp3' : input.audio_format
  );

  let response;
  try {
    response = await requestFishHttps(SPEECHIFY_STREAM_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Speechify-Version': SPEECHIFY_API_VERSION,
        Accept: acceptMime,
      },
      body: JSON.stringify(buildSpeechifyRequestBody(input, true)),
      timeoutMs: DEFAULT_TIMEOUT_MS,
      signal,
    });
  } catch (err) {
    if (err instanceof FishHttpTransportError) {
      if (err.kind === 'timeout') {
        throw new FishAudioError(
          504,
          'SPEECHIFY_TIMEOUT',
          'Tempo limite excedido ao abrir o streaming na Speechify API.'
        );
      }
      if (err.kind === 'aborted') {
        throw new FishAudioError(499, 'REQUEST_ABORTED', 'Requisição cancelada pelo cliente.');
      }
    }
    throw new FishAudioError(
      502,
      'SPEECHIFY_NETWORK_ERROR',
      'Não foi possível conectar ao streaming da Speechify API.'
    );
  }

  if (response.statusCode < 200 || response.statusCode >= 300) {
    let errText = '';
    try {
      const errBuf = await readStreamToBuffer(response.stream);
      errText = errBuf.toString('utf8');
    } finally {
      response.cleanup();
    }
    throw mapSpeechifyHttpError(response.statusCode, errText);
  }

  // Aguarda o primeiro bloco real de áudio para confirmar streaming válido antes de abrir headers ao cliente
  const firstChunk = await new Promise<Buffer>((resolve, reject) => {
    const onData = (chunk: Buffer | Uint8Array) => {
      const buf = Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      if (buf.byteLength === 0) return;
      response.stream.pause();
      response.stream.off('data', onData);
      response.stream.off('end', onEnd);
      response.stream.off('error', onError);
      response.markFirstByte();
      resolve(buf);
    };
    const onEnd = () => {
      response.cleanup();
      reject(
        new FishAudioError(
          502,
          'SPEECHIFY_EMPTY_STREAM',
          'A Speechify API encerrou o stream sem enviar bytes de áudio.'
        )
      );
    };
    const onError = (err: Error) => {
      response.cleanup();
      reject(
        new FishAudioError(
          502,
          'SPEECHIFY_STREAM_ERROR',
          'Erro ao receber o fluxo de áudio da Speechify API.',
          err.message
        )
      );
    };
    response.stream.on('data', onData);
    response.stream.once('end', onEnd);
    response.stream.once('error', onError);
  });

  const respContentType =
    typeof response.headers['content-type'] === 'string' && response.headers['content-type'].startsWith('audio/')
      ? response.headers['content-type']
      : acceptMime;

  return {
    cacheStatus: 'MISS',
    cacheKey,
    contentType: respContentType,
    firstChunk,
    stream: response.stream,
    timings: {
      startedAt: response.timings.startedAt,
      socketReused: response.timings.socketReused,
      ttfbMs: response.timings.ttfbMs,
      firstByteMs: response.timings.firstByteMs,
      providerTotalMs: response.timings.fishTotalMs,
    },
    markCompleted: () => {
      const done = response.markCompleted();
      return {
        startedAt: done.startedAt,
        socketReused: done.socketReused,
        ttfbMs: done.ttfbMs,
        firstByteMs: done.firstByteMs,
        providerTotalMs: done.fishTotalMs,
      };
    },
    cleanup: response.cleanup,
  };
}

export function formatSpeechifyServerTiming(timings: SpeechifyTimings, totalMs: number): string {
  return [
    `speechify;dur=${timings.providerTotalMs};desc="Speechify API"`,
    `ttfb;dur=${timings.ttfbMs};desc="TTFB"`,
    `total;dur=${totalMs};desc="Total"`,
  ].join(', ');
}

function getBaseLangCode(locale: string): string {
  const lower = locale.toLowerCase();
  const base = lower.split('-')[0] || 'en';
  if (base === 'fil') return 'tl';
  if (base === 'nb') return 'no';
  return base;
}

function formatLocaleLabel(locale: string): string {
  const base = getBaseLangCode(locale);
  const name = LANGUAGE_LABELS[base] ?? locale;
  if (locale === 'pt-BR') return 'Português (Brasil)';
  if (locale === 'pt-PT') return 'Português (Portugal)';
  if (locale === 'en-US') return 'Inglês (EUA)';
  if (locale === 'en-GB') return 'Inglês (Reino Unido)';
  if (locale === 'es-ES') return 'Espanhol (Espanha)';
  if (locale === 'es-MX') return 'Espanhol (México)';
  return `${name} (${locale})`;
}

function buildOfficialCatalogVoices(): VoiceItem[] {
  return OFFICIAL_SPEECHIFY_STAFF_PICKS.map((seed) => {
    const baseLang = getBaseLangCode(seed.locale);
    const models: SpeechifyModel[] = ['simba-3.5'];
    if (seed.locale.startsWith('en-')) models.push('simba-3.2');
    if (SIMBA_30_LOCALES.has(seed.locale)) models.push('simba-3.0');
    const previewUrl = seed.hasDocPreview
      ? `https://docs.speechify.ai/voices/${encodeURIComponent(seed.id)}.mp3`
      : null;

    return {
      id: `speechify-${seed.id}`,
      voice_id: seed.id,
      reference_id: seed.id,
      name: seed.name,
      description: `Voz oficial Speechify (Staff Pick #${seed.rank} para ${seed.languageLabel}). Compatível com ${models.join(', ')}.`,
      avatar: null,
      language: seed.languageLabel,
      languages: [baseLang],
      locale: seed.locale,
      gender: seed.gender,
      age: null,
      category: `Staff Pick #${seed.rank}`,
      tags: [seed.locale, `rank-${seed.rank}`, ...models],
      author: { id: 'speechify', name: 'Speechify Oficial', avatar: null },
      like_count: Math.max(100, 1000 - seed.rank * 80),
      task_count: 0,
      sample_audio_url: previewUrl,
      sample_text: null,
      samples: previewUrl ? [{ title: 'Prévia oficial', text: '', audio: previewUrl }] : [],
      staff_pick_rank: seed.rank,
      speechifyModels: models,
      voiceType: 'shared',
      provider: 'speechify',
      source: 'speechify',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
  });
}

function normalizeLiveSpeechifyVoice(raw: RawSpeechifyApiVoice): VoiceItem | null {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;
  const name = typeof raw.display_name === 'string' && raw.display_name.trim() ? raw.display_name.trim() : id;
  const locale = typeof raw.locale === 'string' && raw.locale.trim() ? raw.locale.trim() : 'en-US';
  const baseLang = getBaseLangCode(locale);

  const gender: VoiceItem['gender'] =
    raw.gender === 'female' ? 'female' : raw.gender === 'male' ? 'male' : 'neutral';

  const activeModels = Array.isArray(raw.models)
    ? raw.models
        .map((m) => m?.name)
        .filter((n): n is string => typeof n === 'string' && n.startsWith('simba-3.'))
    : [];
  const speechifyModels = activeModels.length > 0 ? activeModels : ['simba-3.5'];

  const modelPreview = Array.isArray(raw.models)
    ? raw.models.flatMap((m) => m?.languages ?? []).find((l) => l?.preview_audio)?.preview_audio ?? null
    : null;
  const sampleUrl = raw.preview_audio || modelPreview || null;

  const rawTags = Array.isArray(raw.tags)
    ? raw.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : [];
  const cleanTags = rawTags.map((t) => (t.includes(':') ? t.split(':')[1] : t));
  const voiceType: 'shared' | 'personal' = raw.type === 'personal' ? 'personal' : 'shared';
  const rank = typeof raw.staff_pick_rank === 'number' ? raw.staff_pick_rank : null;

  const langLabel = formatLocaleLabel(locale);
  const descParts = [
    voiceType === 'personal' ? 'Clone pessoal da sua conta Speechify.' : `Voz Speechify para ${langLabel}.`,
    rank ? `Staff Pick #${rank}.` : '',
    `Modelos: ${speechifyModels.join(', ')}.`,
  ].filter(Boolean);

  return {
    id: `speechify-${id}`,
    voice_id: id,
    reference_id: id,
    name,
    description: descParts.join(' '),
    avatar: typeof raw.avatar_image === 'string' ? raw.avatar_image : null,
    language: langLabel,
    languages: [baseLang],
    locale,
    gender,
    age: null,
    category: voiceType === 'personal' ? 'Clone Pessoal' : rank ? `Staff Pick #${rank}` : 'Catálogo Speechify',
    tags: Array.from(new Set([...cleanTags, locale, ...speechifyModels])).slice(0, 10),
    author: {
      id: voiceType === 'personal' ? 'workspace' : 'speechify',
      name: voiceType === 'personal' ? 'Seu Workspace' : 'Speechify Oficial',
      avatar: null,
    },
    like_count: 0,
    task_count: 0,
    sample_audio_url: sampleUrl,
    sample_text: null,
    samples: sampleUrl ? [{ title: 'Prévia oficial', text: '', audio: sampleUrl }] : [],
    staff_pick_rank: rank,
    speechifyModels,
    voiceType,
    provider: 'speechify',
    source: 'speechify',
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

async function fetchLiveSpeechifyCatalog(apiKey: string): Promise<VoiceItem[]> {
  if (cachedLiveVoices && Date.now() < cachedLiveVoices.expiresAt) {
    return cachedLiveVoices.voices;
  }
  if (liveVoicesInFlight) {
    return liveVoicesInFlight;
  }

  liveVoicesInFlight = (async () => {
    const collected: VoiceItem[] = [];
    const seen = new Set<string>();
    let cursor: string | null = null;

    // Busca até 4 páginas de 200 vozes (até 800 vozes reais do workspace + catálogo)
    for (let pageIdx = 0; pageIdx < 4; pageIdx++) {
      const url = new URL(SPEECHIFY_VOICES_ENDPOINT);
      url.searchParams.set('limit', '200');
      if (cursor) url.searchParams.set('cursor', cursor);

      const response = await requestFishHttps(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Speechify-Version': SPEECHIFY_API_VERSION,
          Accept: 'application/json',
        },
        timeoutMs: 25_000,
      });

      let buf: Buffer;
      try {
        buf = await readStreamToBuffer(response.stream);
      } finally {
        response.cleanup();
      }

      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw mapSpeechifyHttpError(response.statusCode, buf.toString('utf8'));
      }

      const parsed = JSON.parse(buf.toString('utf8')) as {
        voices?: RawSpeechifyApiVoice[];
        has_more?: boolean;
        next_cursor?: string | null;
      };

      for (const raw of parsed.voices ?? []) {
        const normalized = normalizeLiveSpeechifyVoice(raw);
        if (normalized && !seen.has(normalized.voice_id)) {
          seen.add(normalized.voice_id);
          collected.push(normalized);
        }
      }

      if (!parsed.has_more || !parsed.next_cursor) {
        break;
      }
      cursor = parsed.next_cursor;
    }

    // Ordena: clones pessoais primeiro, depois PT-BR Staff Picks, EN-US Staff Picks e demais Staff Picks
    collected.sort((a, b) => {
      if (a.voiceType === 'personal' && b.voiceType !== 'personal') return -1;
      if (b.voiceType === 'personal' && a.voiceType !== 'personal') return 1;
      const aPt = a.locale === 'pt-BR' ? 0 : a.locale === 'pt-PT' ? 1 : a.locale === 'en-US' ? 2 : 3;
      const bPt = b.locale === 'pt-BR' ? 0 : b.locale === 'pt-PT' ? 1 : b.locale === 'en-US' ? 2 : 3;
      if (aPt !== bPt) return aPt - bPt;
      const aRank = a.staff_pick_rank ?? 9999;
      const bRank = b.staff_pick_rank ?? 9999;
      if (aRank !== bRank) return aRank - bRank;
      return a.name.localeCompare(b.name);
    });

    cachedLiveVoices = {
      voices: collected,
      expiresAt: Date.now() + VOICES_CACHE_TTL_MS,
    };
    return collected;
  })();

  try {
    return await liveVoicesInFlight;
  } finally {
    liveVoicesInFlight = null;
  }
}

function buildLanguageOptions(voices: VoiceItem[]): LanguageOption[] {
  const counts = new Map<string, number>();
  for (const voice of voices) {
    const code = voice.languages[0] || 'en';
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  const codes = Array.from(counts.keys());
  codes.sort((a, b) => {
    const ai = FEATURED_LANGUAGES.indexOf(a);
    const bi = FEATURED_LANGUAGES.indexOf(b);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return (LANGUAGE_LABELS[a] ?? a).localeCompare(LANGUAGE_LABELS[b] ?? b, 'pt-BR');
  });
  return codes.map((code) => ({
    code,
    name: LANGUAGE_LABELS[code] ?? code.toUpperCase(),
    discovered: true,
  }));
}

export async function searchSpeechifyVoices(
  query: Record<string, unknown>
): Promise<VoicesSearchResponse> {
  const apiKey = getSpeechifyApiKey();
  let allVoices: VoiceItem[];
  let fromLiveApi = false;
  const complementaryNotes: string[] = [];

  if (apiKey) {
    try {
      allVoices = await fetchLiveSpeechifyCatalog(apiKey);
      fromLiveApi = true;
    } catch {
      allVoices = buildOfficialCatalogVoices();
      complementaryNotes.push(
        'Não foi possível consultar GET /v1/voices no momento; exibindo o catálogo oficial de Staff Picks da Speechify.'
      );
    }
  } else {
    allVoices = buildOfficialCatalogVoices();
    complementaryNotes.push(
      'Exibindo as vozes oficiais Staff Picks da Speechify com prévias em MP3. Configure SPEECHIFY_API_KEY no servidor para listar todo o catálogo da conta, clones pessoais e sintetizar áudio.'
    );
  }

  const search = typeof query.search === 'string' ? query.search.trim().toLowerCase() : '';
  const language = typeof query.language === 'string' ? query.language.trim().toLowerCase() : '';
  const gender = typeof query.gender === 'string' ? query.gender.trim().toLowerCase() : '';
  const style = typeof query.style === 'string' ? query.style.trim().toLowerCase() : '';
  const modelFilter = typeof query.model === 'string' ? query.model.trim().toLowerCase() : '';
  const tagsRaw = typeof query.tags === 'string' ? query.tags.trim() : '';
  const tagsList = tagsRaw
    ? tagsRaw
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
    : [];

  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.page_size) || 20));

  const filtered = allVoices.filter((voice) => {
    if (language) {
      const voiceBase = voice.languages[0] || '';
      const voiceLocale = (voice.locale || '').toLowerCase();
      if (voiceBase !== language && voiceLocale !== language && !voiceLocale.startsWith(`${language}-`)) {
        return false;
      }
    }
    if (gender && voice.gender !== gender) {
      return false;
    }
    if (modelFilter && voice.speechifyModels && !voice.speechifyModels.includes(modelFilter)) {
      return false;
    }
    if (style) {
      const hay = `${voice.name} ${voice.description} ${voice.category} ${voice.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(style)) return false;
    }
    if (tagsList.length > 0) {
      const hay = `${voice.name} ${voice.description} ${voice.locale ?? ''} ${voice.tags.join(' ')}`.toLowerCase();
      if (!tagsList.every((tag) => hay.includes(tag))) return false;
    }
    if (search) {
      const hay = `${voice.name} ${voice.voice_id} ${voice.language} ${voice.locale ?? ''} ${voice.description} ${voice.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);
  const hasMore = start + items.length < total;

  return {
    items,
    voices: items,
    pagination: {
      page,
      page_size: pageSize,
      returned: items.length,
      total,
      total_is_exact: true,
      has_more: hasMore,
      window_limited: false,
      max_offset: null,
    },
    filters: {
      provider: 'speechify',
      search: search || null,
      language: language || null,
      gender: gender || null,
      age: null,
      style: style || null,
      tags: tagsList,
      author: null,
      has_sample: false,
      sort_by: 'score',
    },
    available_languages: buildLanguageOptions(allVoices),
    meta: {
      provider: fromLiveApi ? 'Speechify API (Live)' : 'Speechify API (Staff Picks Oficiais)',
      cached: Boolean(cachedLiveVoices && fromLiveApi),
      total_catalog: allVoices.length,
      native_sort_options: ['score'],
      complementary_notes: complementaryNotes,
    },
  };
}

export async function getSpeechifyLanguages(): Promise<LanguagesResponse> {
  const apiKey = getSpeechifyApiKey();
  let voices: VoiceItem[];
  let fromLive = false;
  if (apiKey) {
    try {
      voices = await fetchLiveSpeechifyCatalog(apiKey);
      fromLive = true;
    } catch {
      voices = buildOfficialCatalogVoices();
    }
  } else {
    voices = buildOfficialCatalogVoices();
  }

  return {
    languages: buildLanguageOptions(voices),
    featured_codes: FEATURED_LANGUAGES,
    discovered_from_api: fromLive,
    provider: 'Speechify API',
  };
}
