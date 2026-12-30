# WePosted in one image. It runs the app; the same image runs the worker with `npm run worker` (see docker-compose.yml).
FROM node:22-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# The build needs some value here. The real secret is given when the container starts.
RUN AUTH_SECRET=only-for-the-build-only-for-the-build npm run build \
 && npm prune --omit=dev --no-audit --no-fund \
 && rm -rf .next/cache

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 WEPOSTED_PGLITE_DIR=/data/db WEPOSTED_MEDIA_DIR=/data/media
COPY --from=build --chown=node:node /app ./
RUN mkdir /data && chown node:node /data /app
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD ["node", "-e", "fetch('http://localhost:3000/signin').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["npm", "start"]
