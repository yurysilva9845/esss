import 'dotenv/config';
import express from 'express';
import { createReadStream } from 'node:fs';
import { performance } from 'node:perf_hooks';
import type { HealthResponse, PublicConfig } from '../src/types/voxai.ts';
import {
  ALLOWED_MP3_BITRATES,
  FishAudioError,
  LOCKED_FISH_MODEL,
  MAX_TEXT_LENGTH,
  type SynthesisDiagnostics,
  formatServerTimingHeader,
  isFishApiKeyConfigured,
  logSynthesisDiagnostics,
  openFishAudioStream,
  storeCachedSynthesis,
  synthesizeWithFishAudio,
  validateSynthesisInput,
} from './fishAudio.ts';
import { getAvailableLanguages, searchFishAudioVoices } from './fishVoices.ts';
import {
  ALLOWED_FREETTS_FORMATS,
  FREETTS_MODEL_LABEL,
  FREETTS_TTS_ENDPOINT,
  fetchFreeTtsSrt,
  formatFreeTtsServerTiming,
  getFreeTtsContentType,
  getFreeTtsFileExtension,
  getFreeTtsLanguages,
  isFreeTtsApiKeyConfigured,
  searchFreeTtsVoices,
  synthesizeWithFreeTts,
  validateFreeTtsInput,
} from './freeTts.ts';
import {
  ALLOWED_SPEECHIFY_FORMATS,
  ALLOWED_SPEECHIFY_MODELS,
  DEFAULT_SPEECHIFY_MODEL,
  MAX_SPEECHIFY_TEXT_LENGTH,
  SPEECHIFY_SPEECH_ENDPOINT,
  formatSpeechifyServerTiming,
  getSpeechifyContentType,
  getSpeechifyFileExtension,
  getSpeechifyLanguages,
  isSpeechifyApiKeyConfigured,
  openSpeechifyStream,
  searchSpeechifyVoices,
  storeSpeechifyCachedSynthesis,
  synthesizeWithSpeechify,
  validateSpeechifyInput,
} from './speechify.ts';
import { API_VERSION, buildOpenApiSpec, renderRedocHtml, renderSwaggerHtml } from './openapi.ts';
import {
  DEFAULT_SARAH_REFERENCE_ID,
  IS_SERVERLESS,
  StoreValidationError,
  addVoice,
  deleteHistoryEntry,
  deleteVoice,
  enqueueHistorySave,
  findVoiceByReferenceIdSync,
  getHistoryAudio,
  initializeStore,
  listHistory,
  listVoices,
} from './store.ts';

const DEFAULT_PORT = Number(process.env.PORT) || 3000;

const CACHED_PUBLIC_CONFIG: PublicConfig = Object.freeze<PublicConfig>({
  appName: 'VoxAI Studio',
  version: API_VERSION,
  provider: 'Fish Audio',
  model: LOCKED_FISH_MODEL,
  modelDisplayName: 'Fish Audio — S3 Pro Free',
  modelLocked: true,
  externalApi: true,
  paidFallbackAllowed: false,
  formats: ['mp3'],
  defaultFormat: 'mp3',
  bitrates: [...ALLOWED_MP3_BITRATES],
  defaultBitrate: 128,
  speedRange: {
    min: 0.5,
    max: 2.0,
    step: 0.05,
    default: 1.0,
  },
  maxTextLength: MAX_TEXT_LENGTH,
  streamingSupported: true,
  providers: [
    {
      id: 'fish_audio',
      name: 'Fish Audio — S3 Pro Free',
      model: LOCKED_FISH_MODEL,
      formats: ['mp3'],
      maxTextLength: MAX_TEXT_LENGTH,
      supportsStreaming: true,
      supportsPitch: false,
      supportsSrt: false,
    },
    {
      id: 'freetts',
      name: 'FreeTTS API — Vozes Neurais',
      model: FREETTS_MODEL_LABEL,
      formats: [...ALLOWED_FREETTS_FORMATS],
      maxTextLength: 5000,
      supportsStreaming: false,
      supportsPitch: true,
      supportsSrt: true,
      rateLimitNote: 'Plano gratuito: 10 req/min, 5.000 caracteres/geração, arquivos válidos por 1 hora.',
    },
    {
      id: 'speechify',
      name: 'Speechify API — Simba 3.5',
      model: DEFAULT_SPEECHIFY_MODEL,
      models: [...ALLOWED_SPEECHIFY_MODELS],
      formats: [...ALLOWED_SPEECHIFY_FORMATS],
      maxTextLength: MAX_SPEECHIFY_TEXT_LENGTH,
      supportsStreaming: true,
      supportsPitch: false,
      supportsSrt: false,
      rateLimitNote: 'Simba 3.5 (48 idiomas), Simba 3.2 (inglês), Simba 3.0 (6 idiomas) + SSML e streaming real.',
    },
  ],
});

export function buildPublicConfig(): PublicConfig {
  return CACHED_PUBLIC_CONFIG;
}

function getRequestBaseUrl(req: express.Request): string {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string' && forwardedProto.split(',')[0].trim()
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'https';
  const forwardedHost = req.headers['x-forwarded-host'];
  const host =
    typeof forwardedHost === 'string' && forwardedHost.split(',')[0].trim()
      ? forwardedHost.split(',')[0].trim()
      : req.get('host') || `localhost:${DEFAULT_PORT}`;
  return `${proto}://${host}`;
}

function sendApiError(res: express.Response, err: unknown): void {
  if (res.headersSent) {
    if (!res.writableEnded) {
      res.end();
    }
    return;
  }

  if (err instanceof FishAudioError) {
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      status: err.status,
      details: err.details,
    });
    return;
  }

  if (err instanceof StoreValidationError) {
    res.status(422).json({
      error: err.message,
      code: 'VALIDATION_ERROR',
      status: 422,
    });
    return;
  }

  res.status(500).json({
    error: 'Erro interno inesperado no servidor do VoxAI Studio.',
    code: 'INTERNAL_SERVER_ERROR',
    status: 500,
  });
}

function roundMs(value: number): number {
  return Math.round(Math.max(0, value) * 10) / 10;
}

/**
 * Cria a instância Express compartilhada entre o servidor Node/Vite local e a função Serverless da Vercel.
 */
export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Tratamento de JSON malformado (HTTP 400)
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.parse.failed') {
      res.status(400).json({
        error: 'JSON inválido na requisição.',
        code: 'INVALID_JSON',
        status: 400,
      });
      return;
    }
    next(err);
  });

  /**
   * Documentação pública OpenAPI, Swagger UI e ReDoc (sem autenticação)
   */
  app.get('/openapi.json', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json(buildOpenApiSpec(getRequestBaseUrl(req)));
  });

  app.get('/docs', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(renderSwaggerHtml());
  });

  app.get('/redoc', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(renderRedocHtml());
  });

  /**
   * GET /api/health
   * Verifica disponibilidade do backend sem realizar síntese nem revelar credenciais.
   */
  app.get('/api/health', (_req, res) => {
    const fishConfigured = isFishApiKeyConfigured();
    const freeTtsConfigured = isFreeTtsApiKeyConfigured();
    const speechifyConfigured = isSpeechifyApiKeyConfigured();
    const payload: HealthResponse = {
      status: 'ok',
      service: 'VoxAI Studio Backend',
      version: API_VERSION,
      provider: 'Fish Audio',
      model: LOCKED_FISH_MODEL,
      apiKeyConfigured: fishConfigured,
      freettsApiKeyConfigured: freeTtsConfigured,
      speechifyApiKeyConfigured: speechifyConfigured,
      providers: {
        fish_audio: {
          configured: fishConfigured,
          model: LOCKED_FISH_MODEL,
        },
        freetts: {
          configured: freeTtsConfigured,
          endpoint: FREETTS_TTS_ENDPOINT,
        },
        speechify: {
          configured: speechifyConfigured,
          defaultModel: DEFAULT_SPEECHIFY_MODEL,
          models: [...ALLOWED_SPEECHIFY_MODELS],
          endpoint: SPEECHIFY_SPEECH_ENDPOINT,
        },
      },
      externalApi: true,
      timestamp: new Date().toISOString(),
    };
    res.setHeader('Cache-Control', 'no-store');
    res.json(payload);
  });

  /**
   * GET /api/config
   * Retorna exclusivamente configurações públicas pré-computadas. Nunca expõe credenciais.
   */
  app.get('/api/config', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json(CACHED_PUBLIC_CONFIG);
  });

  /**
   * GET /api/models
   * Lista os provedores e modelos de síntese disponíveis (com filtro opcional ?provider=).
   * Nunca expõe chaves ou variáveis internas de credenciais.
   */
  app.get('/api/models', (req, res) => {
    const fishConfigured = isFishApiKeyConfigured();
    const freeTtsConfigured = isFreeTtsApiKeyConfigured();
    const speechifyConfigured = isSpeechifyApiKeyConfigured();
    const providerFilter =
      typeof req.query.provider === 'string' ? req.query.provider.trim().toLowerCase() : '';

    const allModels = [
      {
        id: LOCKED_FISH_MODEL,
        provider: 'fish_audio' as const,
        name: 'Fish Audio — S3 Pro Free',
        description:
          'Modelo gratuito oficial da Fish Audio com suporte a tags de expressão inline ([excited], [whispering], [laughing], [break]) e streaming em tempo real.',
        languages: 'Multilíngue (PT, EN, ES, FR, DE, IT, JA, ZH, KO e mais)',
        formats: ['mp3'],
        mp3_bitrates: [64, 128, 192],
        max_text_length: MAX_TEXT_LENGTH,
        supports_streaming: true,
        supports_ssml: false,
        supports_emotion_tags: true,
        supports_pitch: false,
        supports_srt: false,
        default_voice_id: DEFAULT_SARAH_REFERENCE_ID,
        configured: fishConfigured,
        example_request: {
          provider: 'fish_audio',
          text: 'Olá! Este áudio usa o modelo s3-pro-free da Fish Audio.',
          voice_id: DEFAULT_SARAH_REFERENCE_ID,
          speed: 1.0,
          mp3_bitrate: 128,
        },
      },
      {
        id: 'freetts-neural',
        provider: 'freetts' as const,
        name: 'FreeTTS API — Vozes Neurais',
        description:
          'Mais de 2.489 vozes neurais (316+ no plano gratuito) com controle de velocidade (rate), tom (pitch), múltiplos formatos e legendas SRT sincronizadas por palavra.',
        languages: '140+ idiomas e variantes regionais',
        formats: ['mp3', 'mp3-hd', 'wav', 'ogg'],
        mp3_bitrates: [128, 192],
        max_text_length: MAX_TEXT_LENGTH,
        supports_streaming: false,
        supports_ssml: false,
        supports_emotion_tags: false,
        supports_pitch: true,
        supports_srt: true,
        default_voice_id: 'pt-BR-FranciscaNeural',
        configured: freeTtsConfigured,
        example_request: {
          provider: 'freetts',
          text: 'Olá! Este áudio usa a FreeTTS API com voz neural em português.',
          voice_id: 'pt-BR-FranciscaNeural',
          output_format: 'mp3',
          rate: '+0%',
          pitch: '+0Hz',
        },
      },
      {
        id: 'simba-3.5',
        provider: 'speechify' as const,
        name: 'Speechify — Simba 3.5 (Recomendado)',
        description:
          'Modelo principal da Speechify em 48 idiomas com suporte a SSML (<speak>, <break>, <prosody>), streaming real e até 20.000 caracteres.',
        languages: '48 idiomas (incluindo pt-BR, pt-PT, en-US, en-GB, es-ES, fr-FR e mais)',
        formats: ['mp3', 'wav', 'ogg', 'aac'],
        mp3_bitrates: [64, 128, 192],
        max_text_length: MAX_SPEECHIFY_TEXT_LENGTH,
        supports_streaming: true,
        supports_ssml: true,
        supports_emotion_tags: false,
        supports_pitch: false,
        supports_srt: false,
        default_voice_id: 'fabio-agent',
        configured: speechifyConfigured,
        example_request: {
          provider: 'speechify',
          speechify_model: 'simba-3.5',
          text: 'Olá! Este áudio utiliza o modelo Simba 3.5 da Speechify API.',
          voice_id: 'fabio-agent',
          language: 'pt-BR',
          audio_format: 'mp3',
          mp3_bitrate: 128,
        },
      },
      {
        id: 'simba-3.2',
        provider: 'speechify' as const,
        name: 'Speechify — Simba 3.2 (Inglês)',
        description:
          'Modelo especializado em inglês (US/UK) com expressividade aprimorada, suporte a SSML e streaming real.',
        languages: 'Inglês (en-US, en-GB)',
        formats: ['mp3', 'wav', 'ogg', 'aac'],
        mp3_bitrates: [64, 128, 192],
        max_text_length: MAX_SPEECHIFY_TEXT_LENGTH,
        supports_streaming: true,
        supports_ssml: true,
        supports_emotion_tags: false,
        supports_pitch: false,
        supports_srt: false,
        default_voice_id: 'harper_32',
        configured: speechifyConfigured,
        example_request: {
          provider: 'speechify',
          speechify_model: 'simba-3.2',
          text: 'Hello! This audio uses Speechify Simba 3.2 for expressive English.',
          voice_id: 'harper_32',
          language: 'en-US',
          audio_format: 'mp3',
        },
      },
      {
        id: 'simba-3.0',
        provider: 'speechify' as const,
        name: 'Speechify — Simba 3.0 (6 idiomas)',
        description:
          'Modelo multilíngue focado em 6 idiomas principais (en, de-DE, es-ES/MX, fr-FR, it-IT, pt-BR) com suporte a SSML e streaming real.',
        languages: 'en-*, de-DE, es-ES, es-MX, fr-FR, it-IT, pt-BR',
        formats: ['mp3', 'wav', 'ogg', 'aac'],
        mp3_bitrates: [64, 128, 192],
        max_text_length: MAX_SPEECHIFY_TEXT_LENGTH,
        supports_streaming: true,
        supports_ssml: true,
        supports_emotion_tags: false,
        supports_pitch: false,
        supports_srt: false,
        default_voice_id: 'fabio-agent',
        configured: speechifyConfigured,
        example_request: {
          provider: 'speechify',
          speechify_model: 'simba-3.0',
          text: 'Olá! Este áudio utiliza o modelo Simba 3.0 da Speechify API.',
          voice_id: 'fabio-agent',
          language: 'pt-BR',
          audio_format: 'mp3',
        },
      },
    ];

    const filteredModels = providerFilter
      ? allModels.filter((m) => m.provider === providerFilter)
      : allModels;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      default_provider: 'fish_audio',
      default_model: LOCKED_FISH_MODEL,
      providers: [
        {
          id: 'fish_audio',
          name: 'Fish Audio — S3 Pro Free',
          default_model: LOCKED_FISH_MODEL,
          models: [LOCKED_FISH_MODEL],
          configured: fishConfigured,
        },
        {
          id: 'freetts',
          name: 'FreeTTS API — Vozes Neurais',
          default_model: 'freetts-neural',
          models: ['freetts-neural'],
          configured: freeTtsConfigured,
        },
        {
          id: 'speechify',
          name: 'Speechify API — Simba',
          default_model: DEFAULT_SPEECHIFY_MODEL,
          models: [...ALLOWED_SPEECHIFY_MODELS],
          configured: speechifyConfigured,
        },
      ],
      models: filteredModels,
      total: filteredModels.length,
    });
  });

  /**
   * GET /api/voices
   * Pesquisa real na biblioteca da Fish Audio (padrão), FreeTTS API (?provider=freetts) ou Speechify (?provider=speechify).
   */
  app.get('/api/voices', async (req, res) => {
    try {
      const providerParam =
        typeof req.query.provider === 'string' ? req.query.provider.trim().toLowerCase() : 'fish_audio';
      const result =
        providerParam === 'freetts'
          ? await searchFreeTtsVoices(req.query as Record<string, unknown>)
          : providerParam === 'speechify'
            ? await searchSpeechifyVoices(req.query as Record<string, unknown>)
            : await searchFishAudioVoices(req.query as Record<string, unknown>);
      res.setHeader('Cache-Control', 'public, max-age=30');
      res.json(result);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  /**
   * GET /api/voices/languages
   * Lista dinâmica de idiomas identificados na biblioteca do provedor selecionado.
   */
  app.get('/api/voices/languages', async (req, res) => {
    try {
      const providerParam =
        typeof req.query.provider === 'string' ? req.query.provider.trim().toLowerCase() : 'fish_audio';
      const payload =
        providerParam === 'freetts'
          ? await getFreeTtsLanguages()
          : providerParam === 'speechify'
            ? await getSpeechifyLanguages()
            : await getAvailableLanguages();
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(payload);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  /**
   * GET /api/freetts/srt/:fileId
   * Baixa o arquivo de legendas SRT sincronizadas gerado pela FreeTTS API.
   */
  app.get('/api/freetts/srt/:fileId', async (req, res) => {
    try {
      const srtContent = await fetchFreeTtsSrt(req.params.fileId);
      const safeId = req.params.fileId.trim();
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="voxai-${safeId}.srt"`);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.status(200).send(srtContent);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  /**
   * GET /api/voices/custom
   * Lista vozes cadastradas localmente pelo usuário (incluindo Sarah padrão).
   */
  app.get('/api/voices/custom', async (_req, res) => {
    try {
      const voices = await listVoices();
      res.json({ voices });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  /**
   * POST /api/voices
   * Cadastra uma nova voz personalizada utilizando seu reference_id oficial da Fish Audio.
   */
  app.post('/api/voices', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const voice = await addVoice({
        name: typeof body?.name === 'string' ? body.name : '',
        reference_id: typeof body?.reference_id === 'string' ? body.reference_id : '',
        language: typeof body?.language === 'string' ? body.language : '',
        description: typeof body?.description === 'string' ? body.description : '',
        category: typeof body?.category === 'string' ? body.category : '',
      });
      res.status(201).json({ voice });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  /**
   * DELETE /api/voices/:id
   * Remove uma voz cadastrada manualmente.
   */
  app.delete('/api/voices/:id', async (req, res) => {
    try {
      const removed = await deleteVoice(req.params.id);
      if (!removed) {
        res.status(404).json({
          error: 'Voz não encontrada no catálogo local.',
          code: 'VOICE_NOT_FOUND',
          status: 404,
        });
        return;
      }
      res.json({ deleted: true });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  /**
   * POST /api/synthesize
   * Gera áudio MP3 via API oficial da Fish Audio utilizando exclusivamente s3-pro-free.
   * Entrega o MP3 imediatamente sem bloquear a resposta em operações de escrita em disco.
   */
  app.post('/api/synthesize', async (req, res) => {
    const requestStartMs = performance.now();
    const abortController = new AbortController();

    // Em Node 18+, res.on('close') antes de writableEnded indica desconexão real do cliente
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const requestedProvider =
      req.body && typeof req.body === 'object' && typeof req.body.provider === 'string'
        ? req.body.provider.trim().toLowerCase()
        : 'fish_audio';

    if (requestedProvider === 'freetts') {
      try {
        const input = validateFreeTtsInput(req.body);
        const { audioBuffer, contentType, fileId, cacheStatus, timings, totalMs } =
          await synthesizeWithFreeTts(input, requestStartMs, abortController.signal);

        const srtUrl = `/api/freetts/srt/${fileId}`;
        let historyId = '';

        if (input.saveToHistory) {
          try {
            const { entry, persistPromise } = enqueueHistorySave({
              text: input.text,
              voiceId: input.voice,
              voiceName: input.voice_name ?? input.voice,
              referenceId: input.voice,
              provider: 'freetts',
              model: FREETTS_MODEL_LABEL,
              format: input.output_format,
              bitrate: input.output_format === 'mp3-hd' ? 192 : 128,
              speed: input.speed,
              pitch: input.pitchHz,
              mode: 'standard',
              audioBuffer,
              srtUrl,
            });
            historyId = entry.id;
            if (IS_SERVERLESS) {
              void initializeStore().then(() => persistPromise).catch(() => {});
            } else {
              void persistPromise;
            }
          } catch {
            // Não impede a entrega do áudio caso o armazenamento efêmero falhe
          }
        }

        const ext = getFreeTtsFileExtension(input.output_format);
        const filename = `voxai-freetts-${Date.now()}.${ext}`;
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Length', String(audioBuffer.byteLength));
        res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-VoxAI-Provider', 'freetts');
        res.setHeader('X-VoxAI-Model', FREETTS_MODEL_LABEL);
        res.setHeader('X-VoxAI-File-Id', fileId);
        res.setHeader('X-VoxAI-Srt-Url', srtUrl);
        res.setHeader('X-VoxAI-Byte-Length', String(audioBuffer.byteLength));
        res.setHeader('X-VoxAI-Cache', cacheStatus);
        res.setHeader('X-VoxAI-Total-Ms', String(totalMs));
        res.setHeader('Server-Timing', formatFreeTtsServerTiming(timings, totalMs));
        if (historyId) {
          res.setHeader('X-VoxAI-History-Id', historyId);
        }

        res.status(200).send(audioBuffer);
        console.log(
          `[VoxAI Perf] ${JSON.stringify({
            startedAt: timings.startedAt,
            provider: 'freetts',
            mode: 'standard',
            cache: cacheStatus,
            socketReused: timings.socketReused,
            ttsStepMs: timings.ttsStepMs,
            audioFetchMs: timings.audioFetchMs,
            providerTotalMs: timings.providerTotalMs,
            totalMs,
            sizeBytes: audioBuffer.byteLength,
            textLength: input.text.length,
            voice: input.voice,
            format: input.output_format,
          })}`
        );
      } catch (err) {
        sendApiError(res, err);
      }
      return;
    }

    if (requestedProvider === 'speechify') {
      try {
        const input = validateSpeechifyInput(req.body);
        const { audioBuffer, contentType, model, format, billableChars, cacheStatus, timings, totalMs } =
          await synthesizeWithSpeechify(input, requestStartMs, abortController.signal);

        let historyId = '';
        if (input.saveToHistory) {
          try {
            const { entry, persistPromise } = enqueueHistorySave({
              text: input.text,
              voiceId: input.voice_id,
              voiceName: input.voice_name ?? input.voice_id,
              referenceId: input.voice_id,
              provider: 'speechify',
              model,
              format,
              bitrate: input.mp3_bitrate,
              speed: input.speed,
              mode: 'standard',
              audioBuffer,
            });
            historyId = entry.id;
            if (IS_SERVERLESS) {
              void initializeStore().then(() => persistPromise).catch(() => {});
            } else {
              void persistPromise;
            }
          } catch {
            // Não impede a entrega do áudio caso o armazenamento efêmero falhe
          }
        }

        const ext = getSpeechifyFileExtension(format);
        const filename = `voxai-speechify-${model}-${Date.now()}.${ext}`;
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Length', String(audioBuffer.byteLength));
        res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-VoxAI-Provider', 'speechify');
        res.setHeader('X-VoxAI-Model', model);
        res.setHeader('X-VoxAI-Byte-Length', String(audioBuffer.byteLength));
        res.setHeader('X-VoxAI-Cache', cacheStatus);
        res.setHeader('X-VoxAI-Total-Ms', String(totalMs));
        res.setHeader('Server-Timing', formatSpeechifyServerTiming(timings, totalMs));
        if (typeof billableChars === 'number') {
          res.setHeader('X-VoxAI-Billable-Chars', String(billableChars));
        }
        if (historyId) {
          res.setHeader('X-VoxAI-History-Id', historyId);
        }

        res.status(200).send(audioBuffer);
        console.log(
          `[VoxAI Perf] ${JSON.stringify({
            startedAt: timings.startedAt,
            provider: 'speechify',
            model,
            mode: 'standard',
            cache: cacheStatus,
            socketReused: timings.socketReused,
            ttfbMs: timings.ttfbMs,
            providerTotalMs: timings.providerTotalMs,
            totalMs,
            sizeBytes: audioBuffer.byteLength,
            textLength: input.text.length,
            voice: input.voice_id,
            format,
          })}`
        );
      } catch (err) {
        sendApiError(res, err);
      }
      return;
    }

    try {
      const input = validateSynthesisInput(req.body);
      const { audioBuffer, cacheStatus, diagnostics } = await synthesizeWithFishAudio(
        input,
        requestStartMs,
        abortController.signal
      );

      let historyId = '';
      if (input.saveToHistory) {
        try {
          // Busca instantânea O(1) em memória e agendamento assíncrono em disco (0ms no caminho crítico)
          const savedVoice = findVoiceByReferenceIdSync(input.reference_id);
          const resolvedVoiceName = input.voice_name ?? savedVoice?.name ?? 'Voz Fish Audio';
          const { entry, persistPromise } = enqueueHistorySave({
            text: input.text,
            voiceId: savedVoice?.id ?? input.reference_id,
            voiceName: resolvedVoiceName,
            referenceId: input.reference_id,
            provider: 'fish_audio',
            model: LOCKED_FISH_MODEL,
            format: 'mp3',
            bitrate: input.mp3_bitrate,
            speed: input.speed,
            mode: 'standard',
            audioBuffer,
          });
          historyId = entry.id;

          // Em ambiente serverless, garante inicialização silenciosa sem travar entrega do MP3
          if (IS_SERVERLESS) {
            void initializeStore().then(() => persistPromise).catch(() => {});
          } else {
            void persistPromise;
          }
        } catch {
          // Não impede a entrega do MP3 caso o armazenamento efêmero falhe
        }
      }

      const finalTotalMs = roundMs(performance.now() - requestStartMs);
      const finalDiag: SynthesisDiagnostics = {
        ...diagnostics,
        totalMs: finalTotalMs,
        apiOverheadMs: roundMs(Math.max(0, finalTotalMs - diagnostics.fishTotalMs)),
      };

      const filename = `voxai-${LOCKED_FISH_MODEL}-${Date.now()}.mp3`;
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(audioBuffer.byteLength));
      res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-VoxAI-Provider', 'fish_audio');
      res.setHeader('X-VoxAI-Model', LOCKED_FISH_MODEL);
      res.setHeader('X-VoxAI-Byte-Length', String(audioBuffer.byteLength));
      res.setHeader('X-VoxAI-Cache', cacheStatus);
      res.setHeader('X-VoxAI-Total-Ms', String(finalDiag.totalMs));
      res.setHeader('Server-Timing', formatServerTimingHeader(finalDiag));
      if (historyId) {
        res.setHeader('X-VoxAI-History-Id', historyId);
      }

      res.status(200).send(audioBuffer);
      logSynthesisDiagnostics(finalDiag);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  /**
   * POST /api/synthesize/stream
   * Encaminha blocos de áudio MP3 em streaming real da Fish Audio (s3-pro-free) para o frontend
   * assim que os primeiros bytes válidos chegam, sem aguardar a transferência completa.
   */
  app.post('/api/synthesize/stream', async (req, res) => {
    const requestStartMs = performance.now();
    const requestedProvider =
      req.body && typeof req.body === 'object' && typeof req.body.provider === 'string'
        ? req.body.provider.trim().toLowerCase()
        : 'fish_audio';

    // FreeTTS API opera em 2 etapas (POST /v1/tts -> GET /audio/{file_id}) sem streaming progressivo;
    // entregamos a resposta real sem simular streaming.
    if (requestedProvider === 'freetts') {
      const abortController = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) abortController.abort();
      });
      try {
        const input = validateFreeTtsInput(req.body);
        const { audioBuffer, contentType, fileId, cacheStatus, timings, totalMs } =
          await synthesizeWithFreeTts(input, requestStartMs, abortController.signal);
        const srtUrl = `/api/freetts/srt/${fileId}`;
        if (input.saveToHistory) {
          try {
            const { persistPromise } = enqueueHistorySave({
              text: input.text,
              voiceId: input.voice,
              voiceName: input.voice_name ?? input.voice,
              referenceId: input.voice,
              provider: 'freetts',
              model: FREETTS_MODEL_LABEL,
              format: input.output_format,
              bitrate: input.output_format === 'mp3-hd' ? 192 : 128,
              speed: input.speed,
              pitch: input.pitchHz,
              mode: 'standard',
              audioBuffer,
              srtUrl,
            });
            void persistPromise;
          } catch {
            // ignora erro de disco efêmero
          }
        }
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Length', String(audioBuffer.byteLength));
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-VoxAI-Provider', 'freetts');
        res.setHeader('X-VoxAI-Model', FREETTS_MODEL_LABEL);
        res.setHeader('X-VoxAI-File-Id', fileId);
        res.setHeader('X-VoxAI-Srt-Url', srtUrl);
        res.setHeader('X-VoxAI-Stream', 'false');
        res.setHeader('X-VoxAI-Cache', cacheStatus);
        res.setHeader('Server-Timing', formatFreeTtsServerTiming(timings, totalMs));
        res.status(200).send(audioBuffer);
      } catch (err) {
        sendApiError(res, err);
      }
      return;
    }

    if (requestedProvider === 'speechify') {
      let input;
      try {
        input = validateSpeechifyInput(req.body);
      } catch (err) {
        sendApiError(res, err);
        return;
      }

      const abortController = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) {
          abortController.abort();
        }
      });

      // Speechify /v1/audio/stream não suporta WAV; usa /v1/audio/speech automaticamente quando WAV for escolhido
      if (input.audio_format === 'wav') {
        try {
          const { audioBuffer, contentType, model, format, cacheStatus, timings, totalMs } =
            await synthesizeWithSpeechify(input, requestStartMs, abortController.signal);
          res.setHeader('Content-Type', contentType);
          res.setHeader('Content-Length', String(audioBuffer.byteLength));
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-VoxAI-Provider', 'speechify');
          res.setHeader('X-VoxAI-Model', model);
          res.setHeader('X-VoxAI-Stream', 'false');
          res.setHeader('X-VoxAI-Cache', cacheStatus);
          res.setHeader('Server-Timing', formatSpeechifyServerTiming(timings, totalMs));
          res.status(200).send(audioBuffer);
        } catch (err) {
          sendApiError(res, err);
        }
        return;
      }

      let session;
      try {
        session = await openSpeechifyStream(input, abortController.signal);
      } catch (err) {
        sendApiError(res, err);
        return;
      }

      const { cacheStatus, cacheKey, contentType, firstChunk, stream, markCompleted, cleanup } = session;
      const collectedChunks: Buffer[] = [firstChunk];
      let totalBytes = firstChunk.byteLength;

      res.status(200);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('X-VoxAI-Provider', 'speechify');
      res.setHeader('X-VoxAI-Model', input.model);
      res.setHeader('X-VoxAI-Stream', 'true');
      res.setHeader('X-VoxAI-Cache', cacheStatus);
      if (cacheStatus === 'HIT') {
        res.setHeader('Content-Length', String(firstChunk.byteLength));
      }
      res.flushHeaders();

      try {
        res.write(firstChunk);
        if (stream) {
          await new Promise<void>((resolve, reject) => {
            stream.on('data', (chunk: Buffer | Uint8Array) => {
              const buf = Buffer.isBuffer(chunk)
                ? chunk
                : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
              if (buf.byteLength === 0) return;
              collectedChunks.push(buf);
              totalBytes += buf.byteLength;
              if (!res.writableEnded) {
                res.write(buf);
              }
            });
            stream.once('end', () => resolve());
            stream.once('error', (err) => reject(err));
            stream.resume();
          });
        }
        if (!res.writableEnded) {
          res.end();
        }
        const completed = markCompleted();
        const fullBuffer =
          collectedChunks.length === 1 ? collectedChunks[0] : Buffer.concat(collectedChunks, totalBytes);
        if (cacheStatus === 'MISS' && fullBuffer.byteLength > 0) {
          storeSpeechifyCachedSynthesis(cacheKey, fullBuffer, contentType);
        }
        if (input.saveToHistory && fullBuffer.byteLength > 0) {
          try {
            const { persistPromise } = enqueueHistorySave({
              text: input.text,
              voiceId: input.voice_id,
              voiceName: input.voice_name ?? input.voice_id,
              referenceId: input.voice_id,
              provider: 'speechify',
              model: input.model,
              format: input.audio_format,
              bitrate: input.mp3_bitrate,
              speed: input.speed,
              mode: 'stream',
              audioBuffer: fullBuffer,
            });
            void persistPromise;
          } catch {
            // ignora erro de disco efêmero após stream entregue
          }
        }
        console.log(
          `[VoxAI Perf] ${JSON.stringify({
            startedAt: completed.startedAt,
            provider: 'speechify',
            model: input.model,
            mode: 'stream',
            cache: cacheStatus,
            socketReused: completed.socketReused,
            ttfbMs: completed.ttfbMs,
            firstByteMs: completed.firstByteMs,
            providerTotalMs: completed.providerTotalMs,
            totalMs: roundMs(performance.now() - requestStartMs),
            sizeBytes: fullBuffer.byteLength,
            textLength: input.text.length,
            voice: input.voice_id,
            format: input.audio_format,
          })}`
        );
      } catch {
        if (!res.writableEnded) {
          res.end();
        }
      } finally {
        cleanup();
      }
      return;
    }

    let input;
    try {
      input = validateSynthesisInput(req.body);
    } catch (err) {
      sendApiError(res, err);
      return;
    }

    const abortController = new AbortController();
    // Corrige o comportamento do Node 18+: req.on('close') dispara ao fim do body JSON;
    // res.on('close') antes de writableEnded detecta exclusivamente desconexão do cliente.
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    let session;
    try {
      session = await openFishAudioStream(input, abortController.signal);
    } catch (err) {
      sendApiError(res, err);
      return;
    }

    const { cacheStatus, cacheKey, firstChunk, stream, markCompleted, cleanup } = session;
    const collectedChunks: Buffer[] = [firstChunk];
    let totalBytes = firstChunk.byteLength;

    res.status(200);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('X-VoxAI-Provider', 'fish_audio');
    res.setHeader('X-VoxAI-Model', LOCKED_FISH_MODEL);
    res.setHeader('X-VoxAI-Stream', 'true');
    res.setHeader('X-VoxAI-Cache', cacheStatus);
    if (cacheStatus === 'HIT') {
      res.setHeader('Content-Length', String(firstChunk.byteLength));
    }
    res.flushHeaders();

    try {
      res.write(firstChunk);

      if (stream) {
        await new Promise<void>((resolve, reject) => {
          stream.on('data', (chunk: Buffer | Uint8Array) => {
            const buf = Buffer.isBuffer(chunk)
              ? chunk
              : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
            if (buf.byteLength === 0) return;
            collectedChunks.push(buf);
            totalBytes += buf.byteLength;
            if (!res.writableEnded) {
              res.write(buf);
            }
          });
          stream.once('end', () => resolve());
          stream.once('error', (err) => reject(err));
          stream.resume();
        });
      }

      if (!res.writableEnded) {
        res.end();
      }

      const completedTimings = markCompleted();
      const totalMs = roundMs(performance.now() - requestStartMs);
      const fullBuffer =
        collectedChunks.length === 1 ? collectedChunks[0] : Buffer.concat(collectedChunks, totalBytes);

      if (cacheStatus === 'MISS' && fullBuffer.byteLength > 0) {
        storeCachedSynthesis(cacheKey, fullBuffer, 'audio/mpeg');
      }

      logSynthesisDiagnostics({
        startedAt: completedTimings.startedAt,
        mode: 'stream',
        model: LOCKED_FISH_MODEL,
        cache: cacheStatus,
        socketReused: completedTimings.socketReused,
        dnsMs: completedTimings.dnsMs,
        tcpMs: completedTimings.tcpMs,
        tlsMs: completedTimings.tlsMs,
        connectMs: completedTimings.connectMs,
        ttfbMs: completedTimings.ttfbMs,
        firstByteMs: completedTimings.firstByteMs,
        transferMs: completedTimings.transferMs,
        fishTotalMs: completedTimings.fishTotalMs,
        apiOverheadMs: roundMs(Math.max(0, totalMs - completedTimings.fishTotalMs)),
        totalMs,
        sizeBytes: fullBuffer.byteLength,
        textLength: input.text.length,
        referenceId: input.reference_id,
      });

      if (input.saveToHistory && fullBuffer.byteLength > 0) {
        try {
          const savedVoice = findVoiceByReferenceIdSync(input.reference_id);
          const { persistPromise } = enqueueHistorySave({
            text: input.text,
            voiceId: savedVoice?.id ?? input.reference_id,
            voiceName: input.voice_name ?? savedVoice?.name ?? 'Voz Fish Audio',
            referenceId: input.reference_id,
            bitrate: input.mp3_bitrate,
            speed: input.speed,
            mode: 'stream',
            audioBuffer: fullBuffer,
          });
          void persistPromise;
        } catch {
          // ignora erro de disco efêmero após stream entregue
        }
      }
    } catch {
      if (!res.writableEnded) {
        res.end();
      }
    } finally {
      cleanup();
    }
  });

  /**
   * GET /api/history
   * Lista o histórico persistido de gerações de voz (leitura em memória O(1)).
   */
  app.get('/api/history', async (_req, res) => {
    try {
      const history = await listHistory();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ history });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  /**
   * GET /api/history/:id/audio
   * Faz streaming direto do arquivo MP3 persistido sem carregá-lo integralmente na RAM.
   */
  app.get('/api/history/:id/audio', async (req, res) => {
    try {
      const record = await getHistoryAudio(req.params.id);
      if (!record) {
        res.status(404).json({
          error: 'Áudio não encontrado no histórico.',
          code: 'AUDIO_NOT_FOUND',
          status: 404,
        });
        return;
      }

      const isDownload = req.query.download === '1';
      const rawFmt = record.entry.format;
      let contentType: string;
      let ext: string;
      if (rawFmt === 'aac') {
        contentType = getSpeechifyContentType('aac');
        ext = 'aac';
      } else {
        const format =
          rawFmt === 'wav' || rawFmt === 'ogg' || rawFmt === 'mp3-hd' ? rawFmt : 'mp3';
        contentType = getFreeTtsContentType(format);
        ext = getFreeTtsFileExtension(format);
      }
      const safeName = `voxai-${record.entry.id}.${ext}`;

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(record.sizeBytes));
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${safeName}"`
      );

      const fileStream = createReadStream(record.filePath);
      fileStream.on('error', () => {
        if (!res.headersSent) {
          res.status(404).json({
            error: 'Arquivo de áudio indisponível no disco.',
            code: 'AUDIO_NOT_FOUND',
            status: 404,
          });
        } else if (!res.writableEnded) {
          res.end();
        }
      });
      fileStream.pipe(res);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  /**
   * DELETE /api/history/:id
   * Remove um item do histórico e seu arquivo MP3 associado.
   */
  app.delete('/api/history/:id', async (req, res) => {
    try {
      const deleted = await deleteHistoryEntry(req.params.id);
      if (!deleted) {
        res.status(404).json({
          error: 'Item de histórico não encontrado.',
          code: 'HISTORY_NOT_FOUND',
          status: 404,
        });
        return;
      }
      res.json({ deleted: true });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  // 404 JSON para qualquer rota /api desconhecida
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'Endpoint da API não encontrado.',
      code: 'NOT_FOUND',
      status: 404,
    });
  });

  return app;
}
