import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import type { HealthResponse, PublicConfig } from '../src/types/voxai.ts';
import {
  ALLOWED_MP3_BITRATES,
  FishAudioError,
  LOCKED_FISH_MODEL,
  MAX_TEXT_LENGTH,
  isFishApiKeyConfigured,
  openFishAudioStream,
  synthesizeWithFishAudio,
  validateSynthesisInput,
} from './fishAudio.ts';
import { getAvailableLanguages, searchFishAudioVoices } from './fishVoices.ts';
import { API_VERSION, buildOpenApiSpec, renderRedocHtml, renderSwaggerHtml } from './openapi.ts';
import {
  StoreValidationError,
  addVoice,
  deleteHistoryEntry,
  deleteVoice,
  findVoiceByReferenceId,
  getHistoryAudio,
  initializeStore,
  listHistory,
  listVoices,
  saveHistoryEntry,
} from './store.ts';

const DEFAULT_PORT = Number(process.env.PORT) || 3000;

export function buildPublicConfig(): PublicConfig {
  return {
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
  };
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

let storeInitPromise: Promise<void> | null = null;
function ensureStoreReady(): Promise<void> {
  if (!storeInitPromise) {
    storeInitPromise = initializeStore().catch((err) => {
      storeInitPromise = null;
      throw err;
    });
  }
  return storeInitPromise;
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
    res.setHeader('Cache-Control', 'no-cache');
    res.json(buildOpenApiSpec(getRequestBaseUrl(req)));
  });

  app.get('/docs', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderSwaggerHtml());
  });

  app.get('/redoc', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderRedocHtml());
  });

  /**
   * GET /api/health
   * Verifica disponibilidade do backend sem realizar síntese nem revelar credenciais.
   */
  app.get('/api/health', (_req, res) => {
    const payload: HealthResponse = {
      status: 'ok',
      service: 'VoxAI Studio Backend',
      version: API_VERSION,
      provider: 'Fish Audio',
      model: LOCKED_FISH_MODEL,
      apiKeyConfigured: isFishApiKeyConfigured(),
      externalApi: true,
      timestamp: new Date().toISOString(),
    };
    res.json(payload);
  });

  /**
   * GET /api/config
   * Retorna exclusivamente configurações públicas. Nunca expõe credenciais.
   */
  app.get('/api/config', (_req, res) => {
    res.json(buildPublicConfig());
  });

  /**
   * GET /api/voices
   * Pesquisa real na biblioteca da Fish Audio com filtros, ordenação, cache e paginação.
   */
  app.get('/api/voices', async (req, res) => {
    try {
      const result = await searchFishAudioVoices(req.query as Record<string, unknown>);
      res.json(result);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  /**
   * GET /api/voices/languages
   * Lista dinâmica de idiomas identificados na biblioteca da Fish Audio.
   */
  app.get('/api/voices/languages', async (_req, res) => {
    try {
      const payload = await getAvailableLanguages();
      res.json(payload);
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
      await ensureStoreReady();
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
      await ensureStoreReady();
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
      await ensureStoreReady();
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
   */
  app.post('/api/synthesize', async (req, res) => {
    try {
      const input = validateSynthesisInput(req.body);
      const { audioBuffer } = await synthesizeWithFishAudio(input);

      let historyId = '';
      if (input.saveToHistory) {
        try {
          await ensureStoreReady();
          const savedVoice = await findVoiceByReferenceId(input.reference_id);
          const resolvedVoiceName = input.voice_name ?? savedVoice?.name ?? 'Voz Fish Audio';
          const entry = await saveHistoryEntry({
            text: input.text,
            voiceId: savedVoice?.id ?? input.reference_id,
            voiceName: resolvedVoiceName,
            referenceId: input.reference_id,
            bitrate: input.mp3_bitrate,
            speed: input.speed,
            mode: 'standard',
            audioBuffer,
          });
          historyId = entry.id;
        } catch {
          // Não impede a entrega do MP3 caso o armazenamento efêmero falhe
        }
      }

      const filename = `voxai-${LOCKED_FISH_MODEL}-${Date.now()}.mp3`;
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(audioBuffer.byteLength));
      res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-VoxAI-Model', LOCKED_FISH_MODEL);
      res.setHeader('X-VoxAI-Byte-Length', String(audioBuffer.byteLength));
      if (historyId) {
        res.setHeader('X-VoxAI-History-Id', historyId);
      }

      res.status(200).send(audioBuffer);
    } catch (err) {
      sendApiError(res, err);
    }
  });

  /**
   * POST /api/synthesize/stream
   * Encaminha blocos de áudio MP3 em streaming diretamente da Fish Audio (s3-pro-free) para o frontend.
   */
  app.post('/api/synthesize/stream', async (req, res) => {
    let input;
    try {
      input = validateSynthesisInput(req.body);
    } catch (err) {
      sendApiError(res, err);
      return;
    }

    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    let streamSession;
    try {
      streamSession = await openFishAudioStream(input, abortController.signal);
    } catch (err) {
      sendApiError(res, err);
      return;
    }

    const { firstChunk, reader, clear } = streamSession;
    const collectedChunks: Uint8Array[] = [firstChunk];

    res.status(200);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Transfer-Encoding', 'chunked');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-VoxAI-Model', LOCKED_FISH_MODEL);
    res.setHeader('X-VoxAI-Stream', 'true');

    try {
      res.write(firstChunk);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          collectedChunks.push(value);
          if (!res.writableEnded) {
            res.write(value);
          }
        }
      }

      if (!res.writableEnded) {
        res.end();
      }

      if (input.saveToHistory) {
        try {
          const fullBuffer = Buffer.concat(collectedChunks);
          if (fullBuffer.byteLength > 0) {
            await ensureStoreReady();
            const savedVoice = await findVoiceByReferenceId(input.reference_id);
            await saveHistoryEntry({
              text: input.text,
              voiceId: savedVoice?.id ?? input.reference_id,
              voiceName: input.voice_name ?? savedVoice?.name ?? 'Voz Fish Audio',
              referenceId: input.reference_id,
              bitrate: input.mp3_bitrate,
              speed: input.speed,
              mode: 'stream',
              audioBuffer: fullBuffer,
            });
          }
        } catch {
          // ignora erro de disco efêmero após stream entregue
        }
      }
    } catch {
      if (!res.writableEnded) {
        res.end();
      }
    } finally {
      clear();
    }
  });

  /**
   * GET /api/history
   * Lista o histórico persistido de gerações de voz.
   */
  app.get('/api/history', async (_req, res) => {
    try {
      await ensureStoreReady();
      const history = await listHistory();
      res.json({ history });
    } catch (err) {
      sendApiError(res, err);
    }
  });

  /**
   * GET /api/history/:id/audio
   * Entrega o arquivo MP3 persistido para reprodução ou download.
   */
  app.get('/api/history/:id/audio', async (req, res) => {
    try {
      await ensureStoreReady();
      const record = await getHistoryAudio(req.params.id);
      if (!record) {
        res.status(404).json({
          error: 'Áudio não encontrado no histórico.',
          code: 'AUDIO_NOT_FOUND',
          status: 404,
        });
        return;
      }

      const audioBuffer = await fs.readFile(record.filePath);
      const isDownload = req.query.download === '1';
      const safeName = `voxai-${record.entry.id}.mp3`;

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(audioBuffer.byteLength));
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${safeName}"`
      );
      res.status(200).send(audioBuffer);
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
      await ensureStoreReady();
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
