import { defineConfig } from 'vite';
import { sourceMiddleware } from './source-document.mjs';

// Astro's preview server discards user plugins. Serve the same static output
// through Vite so the archived source document also gets its production MIME.
export default defineConfig({
  appType: 'mpa',
  preview: { strictPort: true, port: 4321 },
  plugins: [{
    name: 'kiln-archive-content-type',
    configurePreviewServer(server) {
      server.middlewares.use(sourceMiddleware('dist'));
    },
  }],
});
