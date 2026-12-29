FROM node:24-alpine
ENV NODE_ENV=production DATA_DIR=/data GAMES_DIR=/games
WORKDIR /app
COPY package.json package-lock.json LICENSE ./
RUN npm ci --omit=dev && npm cache clean --force && mkdir /data /games && chown node:node /data
COPY src ./src
USER node
VOLUME /data
EXPOSE 8200
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD wget -q -O /dev/null http://127.0.0.1:8200/healthz || exit 1
CMD ["node", "src/server.js"]
