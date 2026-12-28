import type {
  LanguageOption,
  LanguagesResponse,
  VoiceAgeOption,
  VoiceItem,
  VoiceSample,
  VoiceSortOption,
  VoicesSearchResponse,
} from '../src/types/voxai.ts';
import { FishAudioError, isFishApiKeyConfigured } from './fishAudio.ts';
import { FishHttpTransportError, readStreamToBuffer, requestFishHttps } from './httpClient.ts';

const FISH_MODEL_LIST_ENDPOINT = 'https://api.fish.audio/model';
const FISH_PUBLIC_ASSET_BASE = 'https://public-platform.r2.fish.audio';

const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 120;

const NATIVE_SORT_OPTIONS = ['task_count', 'score', 'created_at'] as const;
const ALLOWED_SORT_OPTIONS: VoiceSortOption[] = ['task_count', 'score', 'created_at', 'like_count'];

export const LANGUAGE_LABELS_PT: Record<string, string> = {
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
  hi: 'Hindi',
  nl: 'Holandês',
  pl: 'Polonês',
  tr: 'Turco',
  sv: 'Sueco',
  id: 'Indonésio',
  vi: 'Vietnamita',
  th: 'Tailandês',
  uk: 'Ucraniano',
  cs: 'Tcheco',
  el: 'Grego',
  he: 'Hebraico',
  ro: 'Romeno',
  hu: 'Húngaro',
  da: 'Dinamarquês',
  fi: 'Finlandês',
  no: 'Norueguês',
  ms: 'Malaio',
  tl: 'Tagalo',
  bn: 'Bengali',
  fa: 'Persa',
  ca: 'Catalão',
};

export const FEATURED_LANGUAGE_CODES = ['pt', 'en', 'es', 'fr', 'de', 'it', 'ru', 'ja', 'zh', 'ko'];

interface FishRawSample {
  title?: unknown;
  text?: unknown;
  audio?: unknown;
}

interface FishRawAuthor {
  _id?: unknown;
  nickname?: unknown;
  avatar?: unknown;
}

interface FishRawModel {
  _id?: unknown;
  title?: unknown;
  description?: unknown;
  cover_image?: unknown;
  tags?: unknown;
  languages?: unknown;
  samples?: unknown;
  like_count?: unknown;
  task_count?: unknown;
  created_at?: unknown;
  author?: FishRawAuthor | null;
}

interface FishRawListResponse {
  total?: unknown;
  total_is_exact?: unknown;
  has_more?: unknown;
  window_limited?: unknown;
  max_offset?: unknown;
  items?: FishRawModel[];
}

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const searchCache = new Map<string, CacheEntry<VoicesSearchResponse>>();
const inFlightVoiceSearches = new Map<string, Promise<VoicesSearchResponse>>();
const discoveredLanguagesSet = new Set<string>(FEATURED_LANGUAGE_CODES);
let languagesWarmupExpiresAt = 0;
let inFlightLanguagesWarmup: Promise<LanguagesResponse> | null = null;

function getTimeoutMs(): number {
  const parsed = Number(process.env.FISH_API_TIMEOUT_MS);
  if (Number.isFinite(parsed) && parsed >= 5000 && parsed <= 180000) {
    return parsed;
  }
  return 60000;
}

function resolveFishAssetUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  if (trimmed.startsWith('javascript:') || trimmed.startsWith('data:')) {
    return null;
  }
  const cleanPath = trimmed.replace(/^\/+/, '');
  return `${FISH_PUBLIC_ASSET_BASE}/${cleanPath}`;
}

function resolveSafeAudioUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return null;
}

export function formatLanguageName(code: string): string {
  const normalized = code.trim().toLowerCase();
  return LANGUAGE_LABELS_PT[normalized] ?? normalized.toUpperCase();
}

function inferGender(tags: string[], description: string): 'female' | 'male' | 'neutral' | null {
  const loweredTags = tags.map((t) => t.toLowerCase());
  if (
    loweredTags.includes('female') ||
    loweredTags.includes('woman') ||
    loweredTags.includes('girl') ||
    loweredTags.includes('feminina') ||
    loweredTags.includes('feminino')
  ) {
    return 'female';
  }
  if (
    loweredTags.includes('male') ||
    loweredTags.includes('man') ||
    loweredTags.includes('boy') ||
    loweredTags.includes('masculina') ||
    loweredTags.includes('masculino')
  ) {
    return 'male';
  }
  if (loweredTags.includes('neutral') || loweredTags.includes('androgynous')) {
    return 'neutral';
  }
  const desc = description.toLowerCase();
  if (/\bfemale\b|\bwoman\b|\bfeminina\b/.test(desc)) return 'female';
  if (/\bmale\b|\bman\b|\bmasculina\b/.test(desc)) return 'male';
  return null;
}

function inferAge(tags: string[], description: string): VoiceAgeOption | null {
  const loweredTags = tags.map((t) => t.toLowerCase());
  if (loweredTags.includes('young') || loweredTags.includes('teen') || loweredTags.includes('child')) {
    return 'young';
  }
  if (loweredTags.includes('middle-aged') || loweredTags.includes('adult')) {
    return 'middle-aged';
  }
  if (loweredTags.includes('old') || loweredTags.includes('elderly') || loweredTags.includes('senior')) {
    return 'old';
  }
  const desc = description.toLowerCase();
  if (/\byoung\b|\bjovem\b/.test(desc)) return 'young';
  if (/\bmiddle-aged\b|\badulto\b|\badulta\b/.test(desc)) return 'middle-aged';
  if (/\bold\b|\bmature\b|\belderly\b|\bmaduro\b|\bmadura\b/.test(desc)) return 'old';
  return null;
}

function normalizeFishModel(raw: FishRawModel): VoiceItem | null {
  const id = typeof raw._id === 'string' ? raw._id.trim() : '';
  if (!id) return null;

  const name = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Voz sem nome';
  const description = typeof raw.description === 'string' ? raw.description.trim() : '';

  const tags = Array.isArray(raw.tags)
    ? raw.tags
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim())
    : [];

  const languages = Array.isArray(raw.languages)
    ? raw.languages
        .filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
        .map((l) => l.trim().toLowerCase())
    : [];

  for (const lang of languages) {
    discoveredLanguagesSet.add(lang);
  }

  const samples: VoiceSample[] = Array.isArray(raw.samples)
    ? raw.samples
        .map((sample): VoiceSample | null => {
          if (!sample || typeof sample !== 'object') return null;
          const s = sample as FishRawSample;
          const audio = resolveSafeAudioUrl(s.audio);
          if (!audio) return null;
          return {
            title: typeof s.title === 'string' && s.title.trim() ? s.title.trim() : 'Amostra',
            text: typeof s.text === 'string' ? s.text.trim() : '',
            audio,
          };
        })
        .filter((s): s is VoiceSample => s !== null)
    : [];

  const authorRaw = raw.author;
  const author =
    authorRaw && typeof authorRaw === 'object' && typeof authorRaw.nickname === 'string' && authorRaw.nickname.trim()
      ? {
          id: typeof authorRaw._id === 'string' ? authorRaw._id : '',
          name: authorRaw.nickname.trim(),
          avatar: resolveFishAssetUrl(authorRaw.avatar),
        }
      : null;

  const gender = inferGender(tags, description);
  const age = inferAge(tags, description);
  const firstSample = samples[0] ?? null;

  const primaryLanguage =
    languages.length > 0 ? languages.map(formatLanguageName).join(', ') : 'Multilíngue';

  const primaryCategory =
    tags.find((t) => !['male', 'female', 'young', 'old', 'middle-aged'].includes(t.toLowerCase())) ??
    'Fish Audio';

  return {
    id,
    voice_id: id,
    reference_id: id,
    name,
    description,
    avatar: resolveFishAssetUrl(raw.cover_image),
    language: primaryLanguage,
    languages,
    gender,
    age,
    category: primaryCategory,
    tags,
    author,
    like_count: typeof raw.like_count === 'number' && Number.isFinite(raw.like_count) ? raw.like_count : 0,
    task_count: typeof raw.task_count === 'number' && Number.isFinite(raw.task_count) ? raw.task_count : 0,
    sample_audio_url: firstSample?.audio ?? null,
    sample_text: firstSample?.text ?? null,
    samples,
    source: 'fish_audio',
    createdAt:
      typeof raw.created_at === 'string' && raw.created_at.trim()
        ? raw.created_at
        : new Date().toISOString(),
  };
}

export interface ValidatedVoiceQuery {
  search: string | null;
  language: string | null;
  page: number;
  page_size: number;
  gender: 'female' | 'male' | 'neutral' | null;
  age: VoiceAgeOption | null;
  style: string | null;
  tags: string[];
  author: string | null;
  has_sample: boolean;
  sort_by: VoiceSortOption;
}

export function validateVoiceQuery(query: Record<string, unknown>): ValidatedVoiceQuery {
  const searchRaw = typeof query.search === 'string' ? query.search.trim() : '';
  if (searchRaw.length > 150) {
    throw new FishAudioError(
      422,
      'VALIDATION_ERROR',
      'O parâmetro "search" deve ter no máximo 150 caracteres.'
    );
  }

  const languageRaw = typeof query.language === 'string' ? query.language.trim().toLowerCase() : '';
  if (languageRaw && !/^[a-z]{2,10}(,[a-z]{2,10})*$/.test(languageRaw)) {
    throw new FishAudioError(
      422,
      'VALIDATION_ERROR',
      'O parâmetro "language" deve conter códigos de idioma válidos (ex.: pt, en, es, ja).'
    );
  }

  let page = 1;
  if (query.page !== undefined && query.page !== '') {
    const parsedPage = Number(query.page);
    if (!Number.isInteger(parsedPage) || parsedPage < 1) {
      throw new FishAudioError(
        422,
        'VALIDATION_ERROR',
        'O parâmetro "page" deve ser um número inteiro maior ou igual a 1.'
      );
    }
    page = parsedPage;
  }

  let pageSize = 20;
  if (query.page_size !== undefined && query.page_size !== '') {
    const parsedSize = Number(query.page_size);
    if (!Number.isInteger(parsedSize) || parsedSize < 1 || parsedSize > 100) {
      throw new FishAudioError(
        422,
        'VALIDATION_ERROR',
        'O parâmetro "page_size" deve ser um número inteiro entre 1 e 100.'
      );
    }
    pageSize = parsedSize;
  }

  let gender: 'female' | 'male' | 'neutral' | null = null;
  if (typeof query.gender === 'string' && query.gender.trim() !== '') {
    const g = query.gender.trim().toLowerCase();
    if (g === 'female' || g === 'feminino' || g === 'feminina') {
      gender = 'female';
    } else if (g === 'male' || g === 'masculino' || g === 'masculina') {
      gender = 'male';
    } else if (g === 'neutral' || g === 'neutro' || g === 'neutra') {
      gender = 'neutral';
    } else {
      throw new FishAudioError(
        422,
        'VALIDATION_ERROR',
        'O parâmetro "gender" aceita apenas: female, male ou neutral.'
      );
    }
  }

  let age: VoiceAgeOption | null = null;
  if (typeof query.age === 'string' && query.age.trim() !== '') {
    const a = query.age.trim().toLowerCase();
    if (a === 'young' || a === 'jovem') {
      age = 'young';
    } else if (a === 'middle-aged' || a === 'adult' || a === 'adulto' || a === 'adulta') {
      age = 'middle-aged';
    } else if (a === 'old' || a === 'senior' || a === 'maduro' || a === 'madura') {
      age = 'old';
    } else {
      throw new FishAudioError(
        422,
        'VALIDATION_ERROR',
        'O parâmetro "age" aceita apenas: young, middle-aged ou old.'
      );
    }
  }

  let style: string | null = null;
  if (typeof query.style === 'string' && query.style.trim() !== '') {
    const s = query.style.trim().toLowerCase();
    if (!/^[a-z0-9_-]{2,40}$/.test(s)) {
      throw new FishAudioError(
        422,
        'VALIDATION_ERROR',
        'O parâmetro "style" deve conter um identificador de estilo válido (ex.: narration, calm, energetic).'
      );
    }
    style = s;
  }

  const tags: string[] = [];
  if (typeof query.tags === 'string' && query.tags.trim() !== '') {
    const split = query.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (split.length > 10) {
      throw new FishAudioError(
        422,
        'VALIDATION_ERROR',
        'Informe no máximo 10 tags separadas por vírgula.'
      );
    }
    tags.push(...split);
  }

  const authorRaw = typeof query.author === 'string' ? query.author.trim() : '';
  if (authorRaw.length > 100) {
    throw new FishAudioError(
      422,
      'VALIDATION_ERROR',
      'O parâmetro "author" deve ter no máximo 100 caracteres.'
    );
  }

  const hasSample =
    query.has_sample === true ||
    query.has_sample === 'true' ||
    query.has_sample === '1';

  let sortBy: VoiceSortOption = 'task_count';
  if (typeof query.sort_by === 'string' && query.sort_by.trim() !== '') {
    const candidate = query.sort_by.trim() as VoiceSortOption;
    if (!ALLOWED_SORT_OPTIONS.includes(candidate)) {
      throw new FishAudioError(
        422,
        'VALIDATION_ERROR',
        `O parâmetro "sort_by" deve ser um de: ${ALLOWED_SORT_OPTIONS.join(', ')}.`
      );
    }
    sortBy = candidate;
  }

  return {
    search: searchRaw || null,
    language: languageRaw || null,
    page,
    page_size: pageSize,
    gender,
    age,
    style,
    tags,
    author: authorRaw || null,
    has_sample: hasSample,
    sort_by: sortBy,
  };
}

function getCacheKey(q: ValidatedVoiceQuery): string {
  return JSON.stringify(q);
}

function pruneCache(): void {
  const now = Date.now();
  for (const [key, entry] of searchCache.entries()) {
    if (entry.expiresAt <= now) {
      searchCache.delete(key);
    }
  }
  if (searchCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
}

export function buildAvailableLanguagesList(): LanguageOption[] {
  const ordered: string[] = [];
  for (const code of FEATURED_LANGUAGE_CODES) {
    ordered.push(code);
  }
  const extra = Array.from(discoveredLanguagesSet)
    .filter((code) => !FEATURED_LANGUAGE_CODES.includes(code))
    .sort((a, b) => formatLanguageName(a).localeCompare(formatLanguageName(b), 'pt-BR'));

  return [...ordered, ...extra].map((code) => ({
    code,
    name: formatLanguageName(code),
    discovered: discoveredLanguagesSet.has(code),
  }));
}

async function fetchFishModelsUpstream(url: URL): Promise<FishRawListResponse> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (isFishApiKeyConfigured()) {
    headers.Authorization = `Bearer ${process.env.FISH_API_KEY!.trim()}`;
  }

  let res;
  try {
    res = await requestFishHttps(url, {
      method: 'GET',
      headers,
      timeoutMs: getTimeoutMs(),
    });
  } catch (err: unknown) {
    if (err instanceof FishHttpTransportError && err.kind === 'timeout') {
      throw new FishAudioError(
        504,
        'FISH_TIMEOUT',
        'Tempo limite excedido ao consultar a biblioteca de vozes da Fish Audio.'
      );
    }
    throw new FishAudioError(
      502,
      'FISH_CONNECTION_FAILED',
      'Não foi possível conectar ao catálogo da Fish Audio.'
    );
  }

  try {
    const rawBuffer = await readStreamToBuffer(res.stream);
    const rawText = rawBuffer.toString('utf8');

    if (res.statusCode < 200 || res.statusCode >= 300) {
      let detail: string | undefined;
      try {
        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        if (typeof parsed.message === 'string') detail = parsed.message.slice(0, 200);
      } catch {
        // ignora erro ao ler detalhes
      }

      if (res.statusCode === 429) {
        throw new FishAudioError(
          429,
          'FISH_RATE_LIMIT',
          'Limite de requisições de busca na biblioteca Fish Audio atingido. Aguarde alguns segundos e tente novamente.',
          detail
        );
      }
      if (res.statusCode === 400 || res.statusCode === 422) {
        throw new FishAudioError(
          res.statusCode,
          'FISH_QUERY_REJECTED',
          'A Fish Audio rejeitou os parâmetros da busca informados.',
          detail
        );
      }
      throw new FishAudioError(
        502,
        'FISH_CATALOG_ERROR',
        `Erro ao consultar o catálogo de vozes da Fish Audio (HTTP ${res.statusCode}).`,
        detail
      );
    }

    return JSON.parse(rawText) as FishRawListResponse;
  } catch (err: unknown) {
    if (err instanceof FishAudioError) throw err;
    if (err instanceof FishHttpTransportError && err.kind === 'timeout') {
      throw new FishAudioError(
        504,
        'FISH_TIMEOUT',
        'Tempo limite excedido ao consultar a biblioteca de vozes da Fish Audio.'
      );
    }
    throw new FishAudioError(
      502,
      'FISH_CONNECTION_FAILED',
      'Não foi possível conectar ao catálogo da Fish Audio.'
    );
  } finally {
    res.cleanup();
  }
}

export async function searchFishAudioVoices(
  rawQuery: Record<string, unknown>
): Promise<VoicesSearchResponse> {
  const q = validateVoiceQuery(rawQuery);
  const cacheKey = getCacheKey(q);
  const cachedEntry = searchCache.get(cacheKey);
  if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
    return {
      ...cachedEntry.value,
      available_languages: buildAvailableLanguagesList(),
      meta: {
        ...cachedEntry.value.meta,
        cached: true,
      },
    };
  }

  const existingInFlight = inFlightVoiceSearches.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const fetchPromise = executeVoiceSearch(q, cacheKey);
  inFlightVoiceSearches.set(cacheKey, fetchPromise);
  try {
    return await fetchPromise;
  } finally {
    inFlightVoiceSearches.delete(cacheKey);
  }
}

async function executeVoiceSearch(
  q: ValidatedVoiceQuery,
  cacheKey: string
): Promise<VoicesSearchResponse> {

  const upstreamUrl = new URL(FISH_MODEL_LIST_ENDPOINT);
  upstreamUrl.searchParams.set('page_number', String(q.page));
  upstreamUrl.searchParams.set('page_size', String(q.page_size));

  const complementaryNotes: string[] = [];

  // Fish Audio suporta nativamente: score, task_count, created_at
  const upstreamSort = q.sort_by === 'like_count' ? 'task_count' : q.sort_by;
  upstreamUrl.searchParams.set('sort_by', upstreamSort);
  if (q.sort_by === 'like_count') {
    complementaryNotes.push(
      'A API da Fish Audio ordena nativamente por popularidade (task_count), relevância (score) e data (created_at); a ordenação por curtidas (like_count) é aplicada de forma complementar sobre os resultados retornados nesta página.'
    );
  }

  if (q.search) {
    upstreamUrl.searchParams.set('title', q.search);
  }

  if (q.language) {
    for (const lang of q.language.split(',')) {
      if (lang.trim()) {
        upstreamUrl.searchParams.append('language', lang.trim());
      }
    }
  }

  // Gênero, faixa etária e estilo são indexados nativamente via tags na Fish Audio
  const upstreamTags = new Set<string>(q.tags);
  if (q.gender === 'female' || q.gender === 'male') {
    upstreamTags.add(q.gender);
  } else if (q.gender === 'neutral') {
    complementaryNotes.push(
      'O filtro de gênero neutro é aplicado de forma complementar sobre os resultados carregados da página.'
    );
  }

  if (q.age) {
    upstreamTags.add(q.age);
  }

  if (q.style) {
    upstreamTags.add(q.style);
  }

  for (const tag of upstreamTags) {
    upstreamUrl.searchParams.append('tag', tag);
  }

  if (q.author) {
    complementaryNotes.push(
      'O filtro por nome de autor é aplicado de forma complementar sobre os resultados carregados da página.'
    );
  }

  if (q.has_sample) {
    complementaryNotes.push(
      'O filtro de vozes com amostra de áudio é aplicado de forma complementar sobre os resultados retornados nesta página.'
    );
  }

  const rawData = await fetchFishModelsUpstream(upstreamUrl);
  const rawItems = Array.isArray(rawData.items) ? rawData.items : [];

  let items = rawItems
    .map(normalizeFishModel)
    .filter((item): item is VoiceItem => item !== null);

  // Filtros complementares transparentes (quando a API não expõe filtro nativo)
  if (q.gender === 'neutral') {
    items = items.filter((item) => item.gender === 'neutral' || item.gender === null);
  }

  if (q.author) {
    const authorLower = q.author.toLowerCase();
    items = items.filter((item) => item.author?.name.toLowerCase().includes(authorLower));
  }

  if (q.has_sample) {
    items = items.filter((item) => Boolean(item.sample_audio_url));
  }

  if (q.sort_by === 'like_count') {
    items = [...items].sort((a, b) => b.like_count - a.like_count);
  }

  const total = typeof rawData.total === 'number' && Number.isFinite(rawData.total) ? rawData.total : null;
  const totalIsExact = rawData.total_is_exact === true;
  const windowLimited = rawData.window_limited === true;
  const maxOffset =
    typeof rawData.max_offset === 'number' && Number.isFinite(rawData.max_offset)
      ? rawData.max_offset
      : null;

  const hasMore =
    typeof rawData.has_more === 'boolean'
      ? rawData.has_more
      : rawItems.length >= q.page_size && (maxOffset === null || q.page * q.page_size < maxOffset);

  const responsePayload: VoicesSearchResponse = {
    items,
    voices: items,
    pagination: {
      page: q.page,
      page_size: q.page_size,
      returned: items.length,
      total,
      total_is_exact: totalIsExact,
      has_more: hasMore,
      window_limited: windowLimited,
      max_offset: maxOffset,
    },
    filters: {
      search: q.search,
      language: q.language,
      gender: q.gender,
      age: q.age,
      style: q.style,
      tags: q.tags,
      author: q.author,
      has_sample: q.has_sample,
      sort_by: q.sort_by,
    },
    available_languages: buildAvailableLanguagesList(),
    meta: {
      provider: 'Fish Audio',
      cached: false,
      native_sort_options: [...NATIVE_SORT_OPTIONS],
      complementary_notes: complementaryNotes,
    },
  };

  pruneCache();
  searchCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    value: responsePayload,
  });

  return responsePayload;
}

/**
 * Descobre idiomas presentes na biblioteca real da Fish Audio sem inventar disponibilidades.
 */
export async function getAvailableLanguages(): Promise<LanguagesResponse> {
  const now = Date.now();
  if (now <= languagesWarmupExpiresAt) {
    return {
      languages: buildAvailableLanguagesList(),
      featured_codes: FEATURED_LANGUAGE_CODES,
      discovered_from_api: true,
      provider: 'Fish Audio',
    };
  }

  if (inFlightLanguagesWarmup) {
    return inFlightLanguagesWarmup;
  }

  inFlightLanguagesWarmup = (async (): Promise<LanguagesResponse> => {
    let discoveredFromApi = false;
    try {
      const url = new URL(FISH_MODEL_LIST_ENDPOINT);
      url.searchParams.set('page_number', '1');
      url.searchParams.set('page_size', '100');
      url.searchParams.set('sort_by', 'score');
      const rawData = await fetchFishModelsUpstream(url);
      if (Array.isArray(rawData.items)) {
        for (const item of rawData.items) {
          if (Array.isArray(item.languages)) {
            for (const lang of item.languages) {
              if (typeof lang === 'string' && lang.trim()) {
                discoveredLanguagesSet.add(lang.trim().toLowerCase());
              }
            }
          }
        }
        discoveredFromApi = true;
        languagesWarmupExpiresAt = Date.now() + 5 * 60_000;
      }
    } catch {
      // Mantém códigos já descobertos se o provedor falhar momentaneamente
    }

    return {
      languages: buildAvailableLanguagesList(),
      featured_codes: FEATURED_LANGUAGE_CODES,
      discovered_from_api: discoveredFromApi,
      provider: 'Fish Audio',
    };
  })();

  try {
    return await inFlightLanguagesWarmup;
  } finally {
    inFlightLanguagesWarmup = null;
  }
}
