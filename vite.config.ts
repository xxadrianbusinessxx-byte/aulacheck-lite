import { defineConfig } from 'vite';

// base relativa: funciona igual en local y en GitHub Pages (/aulacheck-lite/).
export default defineConfig({
  base: './',
  server: { port: 5180 },
});
