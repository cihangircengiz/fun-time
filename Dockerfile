# ---- Stage 1: Build ----
FROM node:22-slim AS builder
WORKDIR /app

# Copy workspace manifests first for efficient caching
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json packages/shared/
COPY packages/games/hirsizvar/package.json packages/games/hirsizvar/tsconfig.json packages/games/hirsizvar/
COPY packages/games/hot-potato/package.json packages/games/hot-potato/tsconfig.json packages/games/hot-potato/
COPY packages/games/buzzer/package.json packages/games/buzzer/tsconfig.json packages/games/buzzer/
COPY packages/games/tabubu/package.json packages/games/tabubu/tsconfig.json packages/games/tabubu/
COPY packages/games/tombalak/package.json packages/games/tombalak/tsconfig.json packages/games/tombalak/
COPY packages/games/knowledge-power/package.json packages/games/knowledge-power/tsconfig.json packages/games/knowledge-power/
COPY apps/server/package.json apps/server/tsconfig.json apps/server/
COPY apps/web/package.json apps/web/tsconfig.json apps/web/

RUN npm install

COPY scripts ./scripts
COPY packages ./packages
COPY apps ./apps

RUN npm run build

# ---- Stage 2: Lightweight Pure-Node Runtime (Zero Python!) ----
FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY packages/games/hirsizvar/package.json packages/games/hirsizvar/
COPY packages/games/hot-potato/package.json packages/games/hot-potato/
COPY packages/games/buzzer/package.json packages/games/buzzer/
COPY packages/games/tabubu/package.json packages/games/tabubu/
COPY packages/games/tombalak/package.json packages/games/tombalak/
COPY packages/games/knowledge-power/package.json packages/games/knowledge-power/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

RUN npm install --omit=dev

COPY --chown=node:node --from=builder /app/apps/server/dist ./apps/server/dist
COPY --chown=node:node --from=builder /app/apps/web/dist ./apps/web/dist
COPY --chown=node:node --from=builder /app/apps/server/assets ./apps/server/assets

RUN chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/server/dist/index.cjs"]
