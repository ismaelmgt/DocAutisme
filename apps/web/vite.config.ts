import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      /**
       * `@paps/shared` est compilé en CommonJS pour NestJS et Metro, format
       * dont Vite ne sait pas extraire les exports nommés. On vise donc les
       * sources : Vite compile le TypeScript à la volée, et le paquet reste
       * inchangé pour l'API et les applications mobiles.
       */
      '@paps/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
    },
  },
  server: {
    port: 4805,
    // L'API tourne à côté : le proxy évite d'avoir à gérer CORS en local.
    proxy: { '/api': { target: 'http://localhost:4800', changeOrigin: true } },
  },
});
