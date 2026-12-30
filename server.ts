import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import dotenv from 'dotenv';
import { attachAuth } from './server/auth.ts';
import { cleanupExpiredSessions, getDb } from './server/db.ts';
import { loadModels } from './server/ml/engine.ts';
import authRoutes from './server/routes/authRoutes.ts';
import scanRoutes from './server/routes/scanRoutes.ts';

dotenv.config();

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  // Initialize SQLite database and clean up expired sessions at startup
  getDb();
  cleanupExpiredSessions();
  // Preload locally trained ML models once (gracefully reports if missing)
  const modelStatus = loadModels();
  if (modelStatus.loadError) {
    console.warn(`[SafeGuard] Warning: ${modelStatus.loadError}`);
  } else {
    console.log('[SafeGuard] Local TF-IDF + Linear SVM models loaded successfully.');
  }

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers (never set X-Frame-Options so AI Studio iframe preview renders cleanly)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    next();
  });

  // Strict payload size limits
  app.use('/api/scan/qr', express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '256kb' }));
  app.use(attachAuth);

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    const models = loadModels();
    res.json({
      status: 'ok',
      modelsReady: !models.loadError,
      localOnly: true,
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api', scanRoutes);

  // Unknown API route handler
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const httpServer = http.createServer(app);

  // Mount Vite middleware in dev, or serve static dist in production
  const distDir = path.resolve(process.cwd(), 'dist');
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.K_SERVICE) ||
      Boolean(process.env.APP_URL);
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : undefined,
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });

    if (disableHmr) {
      // Vite 8 still injects /@vite/client even when hmr:false; replace only its WS transport
      // with a no-op so style injection helpers (updateStyle/removeStyle) continue working
      // without firing failing WebSocket connection attempts behind the preview proxy.
      app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed) {
            next();
            return;
          }
          const patched = transformed.code.replace(
            /transport\s*=\s*normalizeModuleRunnerTransport\(\(\(\)\s*=>\s*\{[\s\S]*?\}\)\(\)\);/,
            'transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });',
          );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.send(patched);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Centralized error handler — never leak stack traces to clients
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    if (status === 413) {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Invalid JSON payload.' });
      return;
    }
    console.error('[SafeGuard Server Error]', err);
    res.status(status).json({ error: 'An unexpected server error occurred. Please try again.' });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[SafeGuard] Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[SafeGuard] Fatal startup error:', err);
  process.exit(1);
});
