# syntax=docker/dockerfile:1
# Dev image for `just dev` (SPECS S26). The production pages are built by CI in T-P1-09.
FROM node:26.13.1-bookworm-slim AS base
ENV NODE_ENV=development
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS dev
COPY --from=deps /app/node_modules ./node_modules
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]
