FROM node:24-bookworm-slim AS frontend
WORKDIR /build/Frontend
COPY Frontend/package.json Frontend/package-lock.json ./
RUN npm ci
COPY Frontend/ ./
RUN npm run build

FROM node:24-bookworm-slim AS backend
WORKDIR /build/Backend
COPY Backend/package.json Backend/package-lock.json ./
RUN npm ci
COPY Backend/ ./
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3009 FRONTEND_DIST=/app/Frontend/dist
WORKDIR /app/Backend
COPY --from=backend --chown=node:node /build/Backend/package.json ./
COPY --from=backend --chown=node:node /build/Backend/node_modules ./node_modules
COPY --from=backend --chown=node:node /build/Backend/dist ./dist
COPY --from=backend --chown=node:node /build/Backend/openapi-implemented.yaml ./
COPY --from=frontend --chown=node:node /build/Frontend/dist /app/Frontend/dist
USER node
EXPOSE 3009
CMD ["npm", "start"]
