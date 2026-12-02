import { defineConfig } from 'vitest/config';

// 单测只跑纯函数和 server 模块，不需要番茄/图床/流代理这些 Vite 开发中间件。
// 单独用最小配置，避免开发插件在 Vitest 的配置阶段抢 Vite server 上下文。
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
