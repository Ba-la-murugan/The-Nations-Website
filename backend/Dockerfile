# syntax=docker/dockerfile:1
# Build context is the repository root. `dev` is what `just dev` runs (SPECS S26);
# `production` is built by GitHub Actions and pulled by Dokploy (PLAN R38-R40, T-P1-04).
FROM node:26.13.1-bookworm-slim AS base
WORKDIR /app
ENV NODE_ENV=production

FROM base AS deps
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

# The built pages (T-P1-04). A separate stage keeps Vite and TypeScript out of
# the final image. Fresh from the Node image: `base` sets NODE_ENV=production,
# which would make `npm ci` skip the dev tools this build needs.
FROM node:26.13.1-bookworm-slim AS pages
WORKDIR /app
ENV NODE_ENV=development
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM base AS dev
ENV NODE_ENV=development
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/tsconfig.json ./
COPY backend/src ./src
COPY backend/scripts ./scripts
COPY backend/test ./test
COPY backend/migrations ./migrations
EXPOSE 8787
CMD ["npm", "run", "dev"]

FROM base AS build
COPY backend/package.json backend/package-lock.json ./
# `base` sets NODE_ENV=production, which makes `npm ci` skip the dev tools, and
# `npm run build` runs tsc (a dev tool). Ask for the dev tools explicitly.
RUN npm ci --include=dev
COPY backend/tsconfig.json ./
COPY backend/src ./src
COPY backend/migrations ./migrations
RUN npm run build

FROM base AS production
COPY --from=deps /app/node_modules ./node_modules
# package.json says "type": "module"; without it Node would read dist/*.js as CommonJS.
COPY backend/package.json ./
COPY --from=build /app/dist ./dist
COPY --from=build /app/migrations ./migrations
# One address serves the pages and the API; /api/* is answered first (DEC-01).
COPY --from=pages /app/dist ./public
ENV PAGES_DIR=/app/public
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8787) + '/api/live').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "dist/index.js"]
