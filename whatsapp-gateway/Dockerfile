FROM node:22-slim

WORKDIR /app

COPY whatsapp-gateway/package*.json ./
RUN npm ci

COPY whatsapp-gateway ./
RUN npm run build && npm prune --omit=dev && mkdir -p /app/auth_info_baileys \
    && chown -R node:node /app/auth_info_baileys
USER node

EXPOSE 3000

VOLUME ["/app/auth_info_baileys"]

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=5 \
    CMD node -e "fetch('http://localhost:' + (process.env.GATEWAY_PORT || process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/index.js"]
