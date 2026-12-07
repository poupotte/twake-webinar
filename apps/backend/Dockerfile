FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/backend/package.json apps/backend/
COPY packages/api-contract/package.json packages/api-contract/
RUN npm ci --workspace @twake-bbb/backend --include-workspace-root --omit=dev --no-audit --no-fund

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY package.json tsconfig.base.json ./
COPY packages/api-contract packages/api-contract
COPY apps/backend/package.json apps/backend/
COPY apps/backend/migrations apps/backend/migrations
COPY apps/backend/src apps/backend/src
WORKDIR /app/apps/backend
USER 1000:1000
EXPOSE 8080 9464
HEALTHCHECK --interval=10s --timeout=5s --retries=30 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health/ready').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# Node 24 runs the TypeScript sources as they are (type stripping).
CMD ["node", "--disable-warning=ExperimentalWarning", "src/main.ts"]
