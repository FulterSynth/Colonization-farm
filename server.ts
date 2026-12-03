import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();

  // Export Complete GitHub Repository ZIP Archive (exclusively for nickname Fulter)
  app.get('/api/export-github-zip', async (req, res) => {
    const nick = String(req.query.nick ?? '').trim();
    if (nick !== 'Fulter') {
      res.status(403).json({ error: 'Завантаження GitHub ZIP доступне лише для ніку Fulter.' });
      return;
    }
    try {
      const zip = new JSZip();
      const rootFolder = zip.folder('ostriv-kolonistiv')!;

      const includeFiles = [
        'package.json',
        'tsconfig.json',
        'vite.config.ts',
        'index.html',
        'server.ts',
        'metadata.json',
        '.gitignore',
      ];

      for (const rel of includeFiles) {
        const full = path.join(__dirname, rel);
        if (fs.existsSync(full)) {
          rootFolder.file(rel, fs.readFileSync(full, 'utf-8'));
        }
      }

      const addDirRecursive = (absDir: string, zipPrefix: string) => {
        if (!fs.existsSync(absDir)) return;
        for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
          if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
          const absPath = path.join(absDir, entry.name);
          const nextZipPath = `${zipPrefix}/${entry.name}`;
          if (entry.isDirectory()) {
            addDirRecursive(absPath, nextZipPath);
          } else {
            rootFolder.file(nextZipPath, fs.readFileSync(absPath));
          }
        }
      };

      addDirRecursive(path.join(__dirname, 'src'), 'src');

      rootFolder.file(
        '.github/workflows/deploy-pages.yml',
        `name: Deploy Острів Колоністів to GitHub Pages

on:
  push:
    branches: ["main"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4
      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: 20
      - name: Install dependencies
        run: npm install
      - name: Build static bundle
        run: npm run build
      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: ./dist
  deploy:
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
`,
      );

      rootFolder.file(
        'README.md',
        `# Острів Колоністів

Ізометрична 3D гра-ферма колоністів на островах у класичному стилі **«Зомбі Ферма» від Vizor** (Three.js + React + TypeScript).

## Особливості гри
- **Класична ортографічна ізометрія** у дусі «Зомбі Ферма»: грядки, рубка дерев і скель, піратські скрині, паркани, Млин, Кухня, Ратуша та Маяк.
- **Багатоетапне будівництво**: спочатку ставиться будівельний майданчик, який ви добудовуєте кліками.
- **Автономні помічники (Лісоруб і Каменяр)** зі змінами роботи: коли робітник втомлюється, його можна підгодувати хлібом або монетами.
- **Енергія, Кухня та Крафт**: вирощуйте кукурудзу, пшеницю, гарбузи, каву й золоті ананаси, випікайте хліб та пироги.
- **Відкриття туманних секторів і подорожі на Острів Скарбів та Смарагдовий Риф**.

## Запуск локально
\`\`\`bash
npm install
npm run dev
\`\`\`

## Публікація на GitHub Pages
Завантажте вміст архіву в гілку \`main\` вашого репозиторію та увімкніть **Settings → Pages → Source: GitHub Actions**.
`,
      );

      const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="ostriv-kolonistiv-github.zip"');
      res.send(zipBuffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Помилка створення ZIP-архіву.' });
    }
  });

  if (isProd) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Colony Island server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
