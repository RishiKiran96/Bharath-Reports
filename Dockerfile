FROM node:22-bookworm-slim AS web-build
WORKDIR /app
COPY self-hosted/package*.json self-hosted/.npmrc ./
RUN npm ci
COPY self-hosted/ ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build && cp -r public .next/standalone/ && mkdir -p .next/standalone/.next && cp -r .next/static .next/standalone/.next/
FROM node:22-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=4101
COPY --from=web-build --chown=node:node /app/.next/standalone/ ./
USER node
CMD ["node","server.js"]
FROM node:22-bookworm-slim AS api-build
WORKDIR /app
COPY self-hosted/api/package*.json ./
RUN npm ci
COPY self-hosted/api/ ./
RUN npm run build
FROM api-build AS api-package
RUN npm prune --omit=dev
FROM node:22-bookworm-slim AS api
WORKDIR /app
COPY --from=api-package --chown=node:node /app/node_modules ./node_modules
COPY --from=api-package --chown=node:node /app/dist ./dist
COPY --from=api-package --chown=node:node /app/migrations ./migrations
COPY --chown=node:node bootstrap.cjs ./
USER node
CMD ["node","dist/src/server.js"]
