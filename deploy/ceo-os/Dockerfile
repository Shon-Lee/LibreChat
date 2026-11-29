FROM node:24.22.1-bookworm-slim

ENV NODE_ENV=production HOST=0.0.0.0 PORT=3080 \
    NODE_OPTIONS=--max-old-space-size=768 \
    NPM_CONFIG_AUDIT=false NPM_CONFIG_FUND=false \
    NPM_CONFIG_UPDATE_NOTIFIER=false SCARF_ANALYTICS=false HUSKY=0
WORKDIR /app
RUN chown node:node /app
USER node

# Separate manifest staging preserves npm's complete workspace graph and install cache.
COPY --chown=node:node manifests/ ./
RUN npm ci --omit=dev --include=optional && npm cache clean --force
COPY --chown=node:node runtime/ ./
RUN mkdir -p uploads logs api/logs data client/public/images skill

EXPOSE 3080
# Compose supplies PID 1 init and the /health healthcheck.
CMD ["node", "api/server/index.js"]
