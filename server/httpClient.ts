import type { IncomingMessage } from 'node:http';
import https from 'node:https';
import { performance } from 'node:perf_hooks';

export interface HttpPhaseTimings {
  startedAt: string;
  startMs: number;
  socketReused: boolean;
  dnsMs: number;
  tcpMs: number;
  tlsMs: number;
  connectMs: number;
  ttfbMs: number;
  firstByteMs: number | null;
  transferMs: number;
  fishTotalMs: number;
}

export interface FishHttpsResponse {
  statusCode: number;
  headers: IncomingMessage['headers'];
  stream: IncomingMessage;
  timings: HttpPhaseTimings;
  markFirstByte: () => void;
  markCompleted: () => HttpPhaseTimings;
  cleanup: () => void;
}

export interface FishHttpsRequestOptions {
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string | Buffer;
  timeoutMs: number;
  signal?: AbortSignal;
}

export class FishHttpTransportError extends Error {
  public readonly kind: 'timeout' | 'aborted' | 'network';

  constructor(kind: 'timeout' | 'aborted' | 'network', message: string) {
    super(message);
    this.name = 'FishHttpTransportError';
    this.kind = kind;
  }
}

/**
 * Pool persistente de conexões HTTPS (Keep-Alive + TLS session reuse) compartilhado entre
 * todas as chamadas de síntese e catálogo da Fish Audio.
 *
 * - Evita criar um novo cliente HTTP / novo handshake TCP+TLS a cada geração.
 * - Usa agendamento LIFO para priorizar o socket mais recente e ainda aquecido no servidor.
 * - Funciona de forma nativa no Node.js local e em invocações quentes na Vercel Serverless.
 */
const fishHttpsAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 30_000,
  maxSockets: 32,
  maxFreeSockets: 16,
  scheduling: 'lifo',
  timeout: 65_000,
});

export function getFishHttpsAgent(): https.Agent {
  return fishHttpsAgent;
}

/**
 * Encerra ordenadamente os sockets keep-alive ociosos durante o desligamento do servidor.
 */
export function destroyFishHttpAgent(): void {
  fishHttpsAgent.destroy();
}

function roundMs(value: number): number {
  return Math.round(Math.max(0, value) * 10) / 10;
}

/**
 * Executa uma requisição HTTPS reutilizando o pool Keep-Alive da Fish Audio e mede
 * DNS, TCP, TLS, TTFB, primeiro byte e tempo total de transferência sem bloquear o event loop.
 */
export function requestFishHttps(
  targetUrl: string | URL,
  options: FishHttpsRequestOptions
): Promise<FishHttpsResponse> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new FishHttpTransportError('aborted', 'Requisição cancelada antes do envio.'));
      return;
    }

    const url = targetUrl instanceof URL ? targetUrl : new URL(targetUrl);
    const startedAt = new Date().toISOString();
    const t0 = performance.now();

    let tLookup: number | null = null;
    let tConnect: number | null = null;
    let tTls: number | null = null;
    let tFirstByte: number | null = null;
    let socketReused = false;
    let settled = false;
    let cleanedUp = false;

    const bodyBuffer =
      options.body === undefined
        ? undefined
        : Buffer.isBuffer(options.body)
          ? options.body
          : Buffer.from(options.body, 'utf8');

    const headers: Record<string, string | number> = {
      ...options.headers,
      Connection: 'keep-alive',
    };

    if (bodyBuffer !== undefined) {
      headers['Content-Length'] = bodyBuffer.byteLength;
    }

    const req = https.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port ? Number(url.port) : 443,
        path: `${url.pathname}${url.search}`,
        method: options.method,
        agent: fishHttpsAgent,
        headers,
      },
      (res) => {
        if (settled) {
          res.resume();
          return;
        }
        settled = true;
        const tHeaders = performance.now();

        const dnsMs = tLookup !== null ? roundMs(tLookup - t0) : 0;
        const tcpMs = tConnect !== null ? roundMs(tConnect - (tLookup ?? t0)) : 0;
        const tlsMs = tTls !== null ? roundMs(tTls - (tConnect ?? tLookup ?? t0)) : 0;
        const connectMs = socketReused
          ? 0
          : tTls !== null
            ? roundMs(tTls - t0)
            : roundMs(dnsMs + tcpMs + tlsMs);

        const timings: HttpPhaseTimings = {
          startedAt,
          startMs: t0,
          socketReused,
          dnsMs,
          tcpMs,
          tlsMs,
          connectMs,
          ttfbMs: roundMs(tHeaders - t0),
          firstByteMs: null,
          transferMs: 0,
          fishTotalMs: roundMs(tHeaders - t0),
        };

        const markFirstByte = () => {
          if (tFirstByte === null) {
            tFirstByte = performance.now();
            timings.firstByteMs = roundMs(tFirstByte - t0);
          }
        };

        const markCompleted = (): HttpPhaseTimings => {
          const tEnd = performance.now();
          timings.fishTotalMs = roundMs(tEnd - t0);
          const transferStart = tFirstByte ?? tHeaders;
          timings.transferMs = roundMs(tEnd - transferStart);
          return timings;
        };

        resolve({
          statusCode: res.statusCode ?? 502,
          headers: res.headers,
          stream: res,
          timings,
          markFirstByte,
          markCompleted,
          cleanup,
        });
      }
    );

    const onTimeout = () => {
      cleanup();
      const timeoutErr = new FishHttpTransportError(
        'timeout',
        `Tempo limite de ${options.timeoutMs}ms excedido ao aguardar a Fish Audio.`
      );
      req.destroy(timeoutErr);
      if (!settled) {
        settled = true;
        reject(timeoutErr);
      }
    };

    const onAbort = () => {
      cleanup();
      const abortErr = new FishHttpTransportError('aborted', 'Requisição abortada pelo cliente.');
      req.destroy(abortErr);
      if (!settled) {
        settled = true;
        reject(abortErr);
      }
    };

    const timer = setTimeout(onTimeout, options.timeoutMs);

    if (options.signal) {
      options.signal.addEventListener('abort', onAbort, { once: true });
    }

    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      clearTimeout(timer);
      if (options.signal) {
        options.signal.removeEventListener('abort', onAbort);
      }
    };

    req.on('socket', (socket) => {
      socketReused = !socket.connecting;
      if (!socketReused) {
        socket.once('lookup', () => {
          tLookup = performance.now();
        });
        socket.once('connect', () => {
          tConnect = performance.now();
        });
        socket.once('secureConnect', () => {
          tTls = performance.now();
        });
      }
    });

    req.on('error', (err) => {
      cleanup();
      if (!settled) {
        settled = true;
        if (err instanceof FishHttpTransportError) {
          reject(err);
        } else {
          reject(
            new FishHttpTransportError(
              'network',
              err instanceof Error ? err.message : 'Erro de conexão HTTPS com a Fish Audio.'
            )
          );
        }
      }
    });

    if (bodyBuffer !== undefined) {
      req.end(bodyBuffer);
    } else {
      req.end();
    }
  });
}

/**
 * Lê todo o corpo de um IncomingMessage como Buffer único sem cópias intermediárias desnecessárias.
 */
export function readStreamToBuffer(
  stream: IncomingMessage,
  onFirstByte?: () => void
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalLength = 0;
    let sawFirst = false;

    stream.on('data', (chunk: Buffer | Uint8Array) => {
      if (!sawFirst) {
        sawFirst = true;
        onFirstByte?.();
      }
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      chunks.push(buf);
      totalLength += buf.byteLength;
    });

    stream.once('end', () => {
      if (chunks.length === 1) {
        resolve(chunks[0]);
      } else {
        resolve(Buffer.concat(chunks, totalLength));
      }
    });

    stream.once('error', (err) => {
      reject(err);
    });
  });
}
