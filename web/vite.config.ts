import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const require = createRequire(import.meta.url);
// Tesseract constructs the last path segment from the language. Version the
// directory so production can keep immutable asset caching enabled.
const ocrLanguageAsset = 'assets/ocr-eng-1.0.0/eng.traineddata.gz';
function localOcrLanguage(): Plugin {
  const source = () => readFileSync(require.resolve('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'));
  return {
    name: 'local-ocr-language',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: ocrLanguageAsset, source: source() });
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url !== '/' + ocrLanguageAsset) return next();
        response.setHeader('Content-Type', 'application/octet-stream');
        response.end(source());
      });
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react(), tailwindcss(), localOcrLanguage()],
  build: { outDir: 'dist', emptyOutDir: true, assetsDir: 'assets', target: 'es2022', assetsInlineLimit: 0 },
  server: {
    port: Number(process.env.WEB_PORT ?? 5173),
    proxy: {
      '/api': process.env.API_ORIGIN ?? 'http://127.0.0.1:8787',
      '/healthz': process.env.API_ORIGIN ?? 'http://127.0.0.1:8787',
    },
  },
});
