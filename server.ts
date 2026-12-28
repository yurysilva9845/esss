import express from 'express';
import path from 'node:path';
import { createApiApp } from './server/app.ts';
import { LOCKED_FISH_MODEL } from './server/fishAudio.ts';
import { destroyFishHttpAgent } from './server/httpClient.ts';
import { API_VERSION } from './server/openapi.ts';
import { initializeStore } from './server/store.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function startServer(): Promise<void> {
  await initializeStore();

  const app = createApiApp();

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[VoxAI Studio] Servidor ativo na porta ${PORT} | Modelo travado: ${LOCKED_FISH_MODEL} | API v${API_VERSION}`
    );
  });

  // Encerramento limpo do pool HTTPS Keep-Alive e do servidor HTTP
  const shutdown = () => {
    destroyFishHttpAgent();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('[VoxAI Studio] Falha ao iniciar servidor:', err instanceof Error ? err.message : err);
  process.exit(1);
});
