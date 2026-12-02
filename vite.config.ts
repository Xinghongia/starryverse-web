import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { siteApi } from './scripts/api.ts'
import { backgroundsApi } from './scripts/backgrounds-api.ts'
import { fanqieApi } from './scripts/fanqie-api.ts'
import { jmApi } from './scripts/jm-api.ts'
import { wenku8Api } from './scripts/wenku8-api.ts'
import { streamProxy } from './scripts/stream-proxy.ts'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // 让开发期的 /backgrounds 中间件能读到 .env 里的图床 Token。
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of [
    'IMGBED_BASE',
    'IMGBED_BG_DIR',
    'IMGBED_LANDSCAPE_DIR',
    'IMGBED_PORTRAIT_DIR',
    'IMGBED_TOKEN',
    'IMGBED_UPLOAD_TOKEN',
    'IMGBED_AVATAR_DIR',
    'FANQIE_ENABLED',
    'FANQIE_DATA_DIR',
    'FANQIE_DEVICE_COUNT',
    'FANQIE_REQUEST_TIMEOUT_MS',
    'FANQIE_REGISTRATION_TIMEOUT_MS',
    'FANQIE_USER_AGENT',
    'JM_ENABLED',
    'JM_API_BASE',
    'JM_UA',
    'JM_TIMEOUT',
    'JM_TOTAL_TIMEOUT',
    'JM_MAX_IMAGE_BYTES',
    'JM_IMAGE_CONCURRENCY',
    'JM_IMAGE_CONCURRENCY_PER_IP',
    'JM_IMAGE_QUEUE_LIMIT',
    'JM_IMAGE_QUEUE_TIMEOUT',
    'JM_COVER_CACHE_BYTES',
    'JM_MAX_CHAPTER_IMAGES',
    'JM_WEB_ENABLED',
    'JM_WEB_BASE',
    'JM_WEB_UA',
    'JM_WEB_TIMEOUT',
    'GALLERY_ENABLED',
    'GALLERY_BASE',
    'GALLERY_CACHE_MB',
    'GALLERY_CACHE_DIR',
    'GALLERY_IMAGE_CONCURRENCY',
    'GALLERY_MAX_IMAGE_MB',
    'WENKU8_ENABLED',
    'WENKU8_BASE',
    'WENKU8_UA',
    'WENKU8_TIMEOUT',
    'WENKU8_MAX_BYTES',
    'WENKU8_CONCURRENCY',
    'WENKU8_IMAGE_CONCURRENCY',
    'WENKU8_IMAGE_CONCURRENCY_PER_IP',
    'WENKU8_IMAGE_QUEUE_LIMIT',
    'WENKU8_IMAGE_QUEUE_TIMEOUT',
    'WENKU8_IMAGE_CACHE_BYTES',
    'WENKU8_MAX_IMAGE_BYTES',
    'WENKU8_COOKIE',
    'WENKU8_USERNAME',
    'OUTBOUND_PROXY_URL',
    'APP_DB_PATH',
    'APP_SECRET',
    'ADMIN_USERNAME',
    'ADMIN_PASSWORD',
    'COOKIE_SECURE',
    'TRUST_PROXY',
  ]) {
    if (env[key] && !process.env[key]) process.env[key] = env[key]
  }

  return {
    // 播放 CDN 没有 CORS 头，开发期用 /stream 同源转发 m3u8 与分片。
    plugins: [
      react(),
      streamProxy(),
      backgroundsApi(),
      fanqieApi(),
      jmApi(),
      wenku8Api(),
      siteApi(),
    ],
    server: {
      proxy: {
        // 官方接口没有 CORS 头，浏览器必须经同源代理访问。
        // 开发期用 Vite 代理；生产环境换成自己的反向代理，见 docs/protocol.md。
        '/myuko': {
          target: 'https://qbfbf.zshtys888.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/myuko/, ''),
        },
      },
    },
  }
})
