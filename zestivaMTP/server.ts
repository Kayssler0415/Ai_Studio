import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SWIFT_PROJECT_FILES } from './server/swiftProjectFiles.ts';
import { buildZipArchive } from './server/zipBuilder.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/download-swift-project', (_req, res) => {
    const entries: Array<{ path: string; content: string | Buffer; executable?: boolean }> =
      SWIFT_PROJECT_FILES.map((file) => ({
        path: `ZestivaMTP-macOS/${file.path}`,
        content: file.content,
        executable: Boolean(file.executable),
      }));

    const bundledAssets: Array<{ source: string; target: string }> = [
      {
        source: path.resolve(__dirname, 'public/assets/aistudio/iconMTP_e9f93425.png'),
        target: 'ZestivaMTP-macOS/Resources/AppIcon.png',
      },
      {
        source: path.resolve(__dirname, 'public/assets/aistudio/_title_MTP_5f6aad81.png'),
        target: 'ZestivaMTP-macOS/Resources/TitleLogo.png',
      },
    ];

    for (const asset of bundledAssets) {
      if (fs.existsSync(asset.source)) {
        entries.push({
          path: asset.target,
          content: fs.readFileSync(asset.source),
          executable: false,
        });
      }
    }

    const zipBuffer = buildZipArchive(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="ZestivaMTP-macOS.zip"'
    );
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.send(zipBuffer);
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    let viteMiddleware: express.RequestHandler | null = null;
    let initError: unknown = null;

    const viteReady = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
      })
      .catch((err) => {
        initError = err;
        console.error('Vite middleware initialization failed:', err);
      });

    app.use(async (req, res, next) => {
      if (!viteMiddleware && !initError) {
        await viteReady;
      }
      if (initError) {
        res.status(500).send('Vite initialization failed.');
        return;
      }
      viteMiddleware!(req, res, next);
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zestiva MTP server listening on http://localhost:${PORT}`);
  });
}

startServer();
