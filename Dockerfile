# syntax=docker/dockerfile:1

# 构建阶段：安装全部依赖，编译前端和运行时服务。
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# 生产依赖：运行时需要 undici（出站代理）和 sharp（美图缩略图）。
# 与运行阶段同为 bookworm-slim，保证 sharp 的 glibc 预编译二进制可用。
FROM node:24-bookworm-slim AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# 运行阶段：静态产物、编译后的 Node 服务和生产依赖。
FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    FANQIE_DATA_DIR=/data/fanqie \
    APP_DB_PATH=/data/db/app.sqlite \
    GALLERY_CACHE_DIR=/data/gallery
WORKDIR /app
# 短剧上游只有 HEVC + CENC；浏览器多数不认 HEVC，运行时用 ffmpeg 转 H.264。
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /data/fanqie /data/db /data/gallery \
    && chown -R node:node /data
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/server-dist ./server-dist
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server-dist/index.js"]
