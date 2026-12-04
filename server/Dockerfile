# Node 24 의 TypeScript 타입 제거 기능으로 .ts 를 바로 실행.
# 런타임 의존성은 Claude 공식 SDK 하나 (LLM_PROVIDER=anthropic 일 때만 불러옴)
FROM node:24-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY src ./src
ENV NODE_ENV=production PORT=8787
EXPOSE 8787
USER node
CMD ["node", "src/index.ts"]
