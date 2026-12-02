import { defineConfig } from 'vite';

// /api 요청은 AI 대화 서버로 넘긴다 (기본 localhost:8787, docker compose 의 api 서비스)
export default defineConfig({
  server: {
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:8787' },
  },
  preview: {
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:8787' },
  },
  // three.js(3D 리그 캐릭터)는 model 을 쓰는 캐릭터가 있을 때만 따로 불러오는 청크라 커도 괜찮다
  build: { chunkSizeWarningLimit: 800 },
});
