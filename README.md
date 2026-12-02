<div align="center">
  <img src="public/favicon.svg" width="88" height="88" alt="漫天星" />
  <h1>漫天星 · StarryVerse Web</h1>
  <p>动漫 · 小说 · 听书 · 短剧 · 轻小说 · 漫画 · 美图，一个站点全部装下。</p>

  [![React](https://img.shields.io/badge/React-19-087ea4?logo=react&logoColor=white)](https://react.dev)
  [![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)](https://vite.dev)
  [![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
  [![Node.js](https://img.shields.io/badge/Node.js-24%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org)
  [![Docker](https://img.shields.io/badge/Docker-ready-2496ed?logo=docker&logoColor=white)](https://www.docker.com)
  [![License](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](LICENSE)
  [![CI](https://github.com/Xinghongia/starryverse-web/actions/workflows/docker.yml/badge.svg)](https://github.com/Xinghongia/starryverse-web/actions/workflows/docker.yml)
  [![LinuxDo](https://img.shields.io/badge/Community-LinuxDo-0b5fff)](https://linux.do/)
</div>

---

漫天星（StarryVerse Web）是一个自托管的聚合内容 Web 客户端：前端用 React + Vite，服务端用 Node.js + SQLite（`node:sqlite`），单容器即可运行。项目把动漫、fq 小说、听书、短剧、轻小说、JM 漫画和美图整合进同一套界面与账号体系，并配有云端书架/收藏/历史、邀请码注册、管理后台和 Docker 部署。

> **重要说明**
>
> 本项目的接口全部来自第三方公开服务，部分协议来自逆向分析结果，并非官方授权。上游接口、签名、鉴权或播放地址随时可能变更、限流或失效，项目不保证长期可用。
>
> 本项目不存储、不制作、不分发任何音视频与图文内容，所有内容均来自第三方公开接口，站点只做聚合展示、播放代理和用户数据同步。仅供学习与自托管研究使用。

## 界面预览

| 动漫放映厅 | 小说书城 |
| --- | --- |
| ![动漫首页](assets/screenshots/01-home-anime.png) | ![小说首页](assets/screenshots/02-home-novel.png) |

| 轻小说频道 | 动漫详情 |
| --- | --- |
| ![轻小说频道](assets/screenshots/03-lightnovel.png) | ![动漫详情](assets/screenshots/04-anime-detail.png) |

| 听书播放 | 沉浸阅读 |
| --- | --- |
| ![听书播放](assets/screenshots/05-audio.png) | ![沉浸阅读](assets/screenshots/06-reader.png) |

## 功能特性

### 内容频道

| 频道 | 能力 |
| --- | --- |
| 动漫 | 首页推荐、放送表、分类筛选、搜索、详情与选集、HLS / MP4 播放、弹幕、评论、追番、收藏、历史、续播进度 |
| 小说 | fq 书城、排行榜、分类与标签、搜索、目录、沉浸阅读（主题 / 字体 / 书签 / 查找 / 段评 / 书评）、书架与阅读进度 |
| 听书 | fq 畅听与智能朗读、逐行字幕、边听边读、倍速 / 定时 / 自动连播、全局迷你播放器、媒体键支持 |
| 短剧 | 竖滑刷剧、详情与选集、清晰度切换、剧评、CENC 解密与 H.264 转码、收藏与历史 |
| 轻小说 | 分类、排行榜、「这本轻小说真厉害！」大赏、官方搜索、插图阅读器、电子书下载、书架 |
| 漫画 | JM 内容源，默认关闭；18+ 确认后开启，Canvas 解扰阅读器，长条 / 单页 / 日漫左翻，收藏与历史 |
| 美图 | 写真图集与视频，默认关闭；18+ 确认后开启，图片 / 视频代理，收藏与历史 |

### 站点能力

- **账号体系**：邀请码注册、个人资料、头像上传、登录设备管理、会话与 CSRF 防护。
- **云端同步**：书架、动漫收藏、小说 / 听书进度、短剧、漫画、美图收藏与历史，多设备登录后自动合并。
- **管理后台**：概览、用户、邀请码、审计日志、fq 设备池、图床设置、出站网络与频道统计，移动端可用。
- **外观系统**：深浅色、图床背景轮播、六套站点字体、阅读主题与配色、鼠标光标与点击特效、桌面 / 移动端导航布局。
- **代理与解密**：同源 `/stream` 播放代理、HLS 改写、短剧 CENC 解密与转码、听书 CENC 解密、图片代理与缩略图缓存。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | React 19、TypeScript 7、Vite 8、React Router 7、Motion、CSS Modules |
| 播放 | hls.js、原生 Video / Audio、Canvas 弹幕与漫画解扰 |
| 服务端 | Node.js 24+、原生 HTTP、SQLite（`node:sqlite`）、undici、sharp、iconv-lite |
| 安全 | scrypt 密码哈希、HttpOnly Cookie、CSRF、Origin 校验、AES-256-GCM 凭据加密、限流与审计 |
| 部署 | 多阶段 Docker、GitHub Actions、GHCR、ffmpeg |

## 项目结构

```text
starryverse-web/
├─ src/                 React 前端，按 features 分目录
│  ├─ app/              路由、全局 Provider、布局
│  ├─ components/       通用组件
│  ├─ features/         动漫 / 小说 / 听书 / 短剧 / 轻小说 / 漫画 / 美图 / 账号 / 后台
│  ├─ hooks/            通用 React Hooks
│  ├─ lib/              协议、同步、格式化等纯逻辑
│  └─ styles/           设计变量与全局样式
├─ server/              Node API：账号、同步、代理与各内容源
├─ scripts/             开发期 Vite API 插件与工具脚本
├─ test/                Vitest 单元与接口测试
├─ assets/              README 展示截图
├─ public/              图标、字体、光标等静态资源
├─ Dockerfile
└─ docker-compose.yml
```

## 本地开发

要求 **Node.js 24 或更高版本**（推荐 26）。开发服务器内置 API 中间件，不需要单独启动后端。

```bash
git clone https://github.com/Xinghongia/starryverse-web.git
cd starryverse-web
npm install

cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
# 按需编辑 .env：管理员密码、APP_SECRET、图床、代理等

npm run dev                 # http://localhost:5173
```

常用命令：

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动开发服务器（Vite，含 API 代理） |
| `npm run build` | 类型检查 + 构建前端与服务端 |
| `npm start` | 运行生产构建（`server-dist`，默认 3000 端口） |
| `npm test` | Vitest 单元 / 接口测试 |
| `npm run lint` | oxlint 静态检查 |
| `npm run preview` | 预览 Vite 构建产物 |

本地开发默认写入 `data/db/app.sqlite`、`data/fanqie/` 等目录，均已在 `.gitignore` 中忽略。

## 环境变量

完整列表与注释见 [`.env.example`](.env.example)，常用项如下：

| 变量 | 说明 |
| --- | --- |
| `PORT` / `HOST` | 生产服务监听端口与地址，默认 `3000` / `0.0.0.0` |
| `APP_DB_PATH` | SQLite 数据库路径，默认 `./data/db/app.sqlite`，Docker 内为 `/data/db/app.sqlite` |
| `APP_SECRET` | 32 字节随机密钥，用于加密上游凭据与会话；不填会自动生成到数据库目录，**备份时需一并保留** |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | 仅在没有管理员时创建；用户名 2–24 位字母/数字/下划线，密码至少 8 位；首次登录后请立即修改初始密码 |
| `COOKIE_SECURE` / `TRUST_PROXY` | 前置 HTTPS 反代时都设为 `1` |
| `MYUKO_UPSTREAM` | 动漫接口上游地址 |
| `IMGBED_BASE` / `IMGBED_TOKEN` / `IMGBED_UPLOAD_TOKEN` | 图床地址、列表 Token、上传 Token；只在服务端使用 |
| `FANQIE_ENABLED` / `FANQIE_DATA_DIR` | fq 小说开关与设备池 / 缓存目录 |
| `JM_ENABLED` / `JM_API_BASE` / `JM_WEB_ENABLED` | JM 漫画开关、线路覆盖与官网注册代理 |
| `GALLERY_ENABLED` / `GALLERY_BASE` | 美图频道开关与上游站点 |
| `WENKU8_ENABLED` / `WENKU8_BASE` | 轻小说频道开关与上游站点 |
| `OUTBOUND_PROXY_URL` | 服务端出站代理，例如 `http://127.0.0.1:7897`；也可在后台按频道配置 |
| `STREAM_ALLOW_HOSTS` | 限制 `/stream` 允许访问的域名，逗号分隔 |

> 图床地址、Token 与出站网络也可以在后台「设置」中保存到数据库，后台值优先于环境变量。**不要提交 `.env` 或 `data/` 目录。**

## Docker

### 首次部署顺序（重要）

请按下面的顺序操作：**先改 `.env` 的账号密码和密钥，再启动容器，最后进后台调试设置。**

1. **修改 `.env` 的账号和密钥**

   ```bash
   cp .env.example .env
   ```

   至少设置：

   - `ADMIN_USERNAME`：管理员用户名，2–24 位字母、数字或下划线
   - `ADMIN_PASSWORD`：至少 8 位，建议使用强密码
   - `APP_SECRET`：32 字节随机字符串，可用 `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` 生成；不填会自动生成到数据卷，但建议显式设置并备份
   - `COOKIE_SECURE` / `TRUST_PROXY`：本地 HTTP 调试保持 `0`；通过 HTTPS 反代访问时设为 `1`

   > `ADMIN_USERNAME` / `ADMIN_PASSWORD` 只在数据库里还没有管理员时生效。已有数据库后再改 `.env` 不会改变管理员密码；首次登录后个人中心会提示修改初始密码，请立即修改。

2. **启动容器**

   ```bash
   docker compose up -d --build
   ```

3. **用第 1 步的账号登录**

   直连 HTTP 打开 `http://服务器地址:3000`；配了 HTTPS 反代就打开 `https://你的域名`。首次登录后先到个人中心修改初始密码。

4. **进入 `/admin` 调试设置**

   - **站点设置 → 出站网络**：直连 / 代理，以及哪些频道走代理
   - **站点设置 → 图床**：图床地址、列表 Token、上传 Token
   - **轻小说服务账号**（站点设置页下方）：用图形验证码登录一次，Cookie 加密存入数据库
   - 其它：频道开关、用户、邀请码、审计日志、设备池

   > 后台保存的设置优先于 `.env` 中的同名配置，保存后立即生效，不用重启。

5. **验证**

   `/healthz`、`/api/health`、`/fanqie/health` 返回正常，再打开首页、登录和播放。

### 使用 Docker Compose（推荐）

按上面的顺序准备好 `.env` 后：

```bash
docker compose up -d --build
# 打开 http://localhost:3000
```

数据持久化在命名卷 `fanqie-data`（容器内 `/data`），包含数据库、`app-secret`、fq 设备池、听书缓存与美图缓存。

### 手动构建与运行

同样先完成「首次部署顺序」第 1 步，然后：

```bash
docker build -t starryverse-web .
docker run -d \
  --name starryverse-web \
  --restart unless-stopped \
  -p 3000:3000 \
  --env-file .env \
  -v starryverse-data:/data \
  starryverse-web
```

卷名可以自定义；首次启动后同样用管理员账号登录，并进入 `/admin` 完成图床、网络和服务账号设置。

镜像内已包含 ffmpeg（短剧转码）与生产依赖（sharp、undici），运行层不使用 root 用户。

### 使用 CI 构建的镜像

推送到 `master` 后，GitHub Actions 会构建并推送：

```bash
docker pull ghcr.io/xinghongia/starryverse-web:latest
```

同时提供 `:<commit-sha>` 标签，便于固定版本与回滚。

## 部署

容器只监听 HTTP 3000，生产环境必须在前置反向代理上配置 HTTPS。

Caddy 示例：

```caddyfile
example.com {
    encode gzip
    reverse_proxy 127.0.0.1:3000
}
```

Nginx 示例：

```nginx
server {
    listen 443 ssl http2;
    server_name example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

部署检查清单：

1. **启动前**：在 `.env` 设置强 `ADMIN_PASSWORD`（至少 8 位）、合法的 `ADMIN_USERNAME`，生成并妥善保存 `APP_SECRET`。
2. **启动后**：用管理员账号登录，立即修改初始密码；再进入 `/admin` 配置图床、出站网络和轻小说服务账号。
3. 反代后设置 `COOKIE_SECURE=1`、`TRUST_PROXY=1`，并重启容器。
4. 持久化 `/data` 卷，备份数据库与 `app-secret`；两者同时泄露可解密已保存的上游凭据。
5. 按需配置 `STREAM_ALLOW_HOSTS`，限制播放代理可访问的域名。
6. 健康检查：`/healthz`、`/api/health`、`/fanqie/health`。

## 测试与质量

```bash
npm test          # 274 个测试通过，4 个联网探针默认跳过
npm run lint      # oxlint
npm run build     # tsc + 前端 + 服务端构建
```

GitHub Actions 在每次推送时执行 Docker 构建与容器冒烟测试（健康检查、登录、注册、静态资源与代理）。

## 安全设计

- 本站密码使用 scrypt 单向哈希，登录态为 HttpOnly Cookie，写操作要求 CSRF Token 与同源 Origin。
- 上游账号密码与漫画会话使用 AES-256-GCM 加密后入库，后台查看需管理员权限、限流、`no-store` 与审计日志。
- 图床 Token、上游密钥等敏感配置只存在于服务端，不会下发到浏览器或写入前端构建产物。
- 18+ 频道默认关闭，服务端接口同样校验开关，不能仅靠前端隐藏绕过。
- 所有密钥通过环境变量或后台配置注入；仓库中的 `.env`、`data/`、设备池与 APK 均被忽略。

如果发现安全问题，请通过 GitHub 私密渠道联系维护者，不要在公开 Issue 中披露可利用细节。

## 致谢

- 漫天星 StarryVerse 提供的协议与产品蓝本。
- fqapp（GPL-3.0）与 jm-web（GPL-3.0）的协议实现参考。
- CloudFlare-ImgBed 提供图床能力。
- [LinuxDo 社区](https://linux.do/) 的分享与讨论。
- 所有开源依赖与社区贡献者。

## 免责声明

本项目仅用于个人学习、技术研究与自托管实验。项目不存储、不制作、不分发任何受版权保护的内容，内容版权归原权利人所有；接口来自第三方公开服务，可能随时变更或失效。请遵守所在地法律法规及内容源的服务条款，因使用本项目产生的任何责任由使用者自行承担。请勿将本项目用于商业用途或公开传播侵权内容。

## 开源协议

本项目以 [GNU General Public License v3.0](LICENSE) 开源。

Copyright (C) 2026 漫天星 / StarryVerse Web contributors.
