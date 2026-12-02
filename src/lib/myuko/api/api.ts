/**
 * 动漫共和国业务接口封装（浏览 / 搜索 / 详情 / 剧集 / 清晰度 / 播放 / 登录）。
 *
 * 逐项对照 StarryVerse `api/myuko_api.dart`，只保留 Web 项目常用的主链路。
 * 其余端点（评论、弹幕、收藏、历史、会员）在 docs/protocol.md 列出，
 * 需要时按同样方式补充。
 */
import { ApiClient, ApiError, type ApiResult } from './api-client';
import { buildHlsPlaylist } from './playlist';
import { sessionFromLoginData, type Session } from './session';
import { rsaPkcs1Encrypt } from '../protocol/rsa';
import { stdBase64Encode, utf8Bytes } from '../protocol/int-utils';

// ------------------------------------------------------------------ 模型

export interface VideoSummary {
  id: string;
  title: string;
  coverUrl: string;
  score: number;
  categoryName: string;
  year: number;
  updateSchedule: string;
  totalEpisodes: number;
  currentEpisodes: number;
  description: string;
  playCount: number;
}

export interface ChannelTab {
  id: string;
  name: string;
  code: string;
}

export const RECOMMEND_CATEGORY_ID = '99';

export interface HomeBanner {
  id: string;
  title: string;
  imageUrl: string;
  linkType: number;
  linkId: string;
  linkUrl: string;
}

export interface VideoModule {
  id: string;
  name: string;
  kind: string;
  layout: string;
  displayCount: number;
  displayRows: number;
  items: VideoSummary[];
}

export interface PlayerSource {
  code: string;
  name: string;
  isVip: boolean;
}

export interface VideoDetail {
  id: string;
  title: string;
  subTitle: string;
  coverUrl: string;
  description: string;
  director: string;
  tags: string[];
  score: number;
  scoreCount: number;
  playCount: number;
  collectCount: number;
  categoryName: string;
  area: string;
  year: number;
  updateSchedule: string;
  totalEpisodes: number;
  currentEpisodes: number;
  isFinished: boolean;
  isFavorite: boolean;
  players: PlayerSource[];
}

export interface VideoEpisode {
  num: number;
  displayName: string;
  code: string;
  isVip: boolean;
}

export interface QualityOption {
  code: string;
  label: string;
  vipOnly: boolean;
  isDefault: boolean;
}

export interface QualityList {
  qualities: QualityOption[];
  exchangeToken: string;
}

export interface PlaySource {
  url: string;
  qualityLabel: string;
  codec: string;
  height: number;
  type: string;
  /** v2 分段播放的 m3u8 文本，播放器会转成 blob URL 交给 hls.js。 */
  hlsText?: string;
}

export interface SearchPage {
  videos: VideoSummary[];
  total: number;
  pages: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface BrowseFilter {
  dimensionCode: string;
  optionId: string;
}

export interface BrowsePage {
  videos: VideoSummary[];
  total: number;
  pages: number;
  hasMore: boolean;
}

export interface FilterOption {
  id: string;
  name: string;
}

export interface FilterDimension {
  code: string;
  name: string;
  options: FilterOption[];
}

export interface FavoriteItem {
  /** 收藏记录 ID；取消收藏必须用它，不是作品 ID。 */
  id: string;
  targetId: string;
  videoName: string;
  coverUrl: string;
  watchProgress: string;
  episodeNum: string;
  typeItemName: string;
  updateSchedule: string;
  totalEpisodes: number;
  currentEpisodes: number;
  watchEpisodeNum: number;
  watchProgressMs: number;
  watchStatus: number;
  createdAt: number;
}

export interface FavoritePage {
  items: FavoriteItem[];
  total: number;
  pages: number;
}

export interface PlayHistoryItem {
  id: string;
  videoId: string;
  videoName: string;
  coverUrl: string;
  episodeNum: number;
  /** 毫秒 */
  playProgress: number;
  /** 毫秒；旧记录可能为 0 */
  totalDuration: number;
  lastPlayTime: number;
  playStatus: number;
  updateSchedule: string;
  totalEpisodes: number;
  currentEpisodes: number;
}

export interface PlayHistoryPage {
  items: PlayHistoryItem[];
  total: number;
  pages: number;
}

export interface CalendarVideo {
  videoId: string;
  videoName: string;
  coverUrl: string;
  episodeNum: string;
  updateDesc: string;
  categoryName: string;
  typeItemName: string;
  isSubscribed: boolean;
}

export interface CalendarGroup {
  updateTime: string;
  videos: CalendarVideo[];
}

export interface CalendarDay {
  date: string;
  groups: CalendarGroup[];
}

export interface UserInfo {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatar: string;
  /** 0=保密，1=男，2=女 */
  sex: number;
  birthday: string;
  coin: number;
  vipLevelCode: number;
  inviteCode: string;
  /** 毫秒时间戳；旧数据可能是秒 */
  createdAt: number;
}

export interface DefaultAvatar {
  id: string;
  name: string;
  url: string;
}

export interface EmailWhitelistItem {
  suffix: string;
  description: string;
}

export interface PasswordPolicy {
  minLength: number;
  maxLength: number;
  requireLetter: boolean;
  requireNumber: boolean;
  requireSpecial: boolean;
}

export interface VerifyCodeResult {
  message: string;
  retryAfter: number;
}

export interface RegisterOutcome {
  session: Session;
  message: string;
  warning: string;
}

// ------------------------------------------------------------------ 评论

/** 服务端只认 hot / new。 */
export type CommentSort = 'hot' | 'new';

/** 官方举报原因。 */
export type CommentReportReason =
  | 'spam'
  | 'porn'
  | 'abuse'
  | 'spoiler'
  | 'mislead'
  | 'other';

export interface CommentItem {
  id: string;
  videoId: string;
  userId: string;
  userNickname: string;
  userAvatar: string;
  parentId: string;
  rootId: string;
  replyToUserId: string;
  replyToCommentId: string;
  replyToUserNickname: string;
  content: string;
  likeCount: number;
  replyCount: number;
  episodeNum: number;
  floorNumber: number;
  createdAt: number;
  updatedAt: number;
  liked: boolean;
  isTop: boolean;
  isDeleted: boolean;
  isVip: boolean;
  isSelf: boolean;
  canReport: boolean;
  canBlock: boolean;
  authorType: string;
  /** 列表接口自带的前几条回复。 */
  children: CommentItem[];
}

export interface CommentPage {
  items: CommentItem[];
  page: number;
  pageSize: number;
  total: number;
  pages: number;
  hasMore: boolean;
}

export interface CommentLikeState {
  targetId: string;
  liked: boolean;
  likeCount: number;
}

// ------------------------------------------------------------------ 弹幕

/** 弹幕列表的显示类型：0 滚动 / 1 顶部 / 2 底部。 */
export type DanmakuType = 0 | 1 | 2;

/** 发送弹幕的模式：1 滚动 / 2 顶部 / 3 底部（与列表 type 相差 1）。 */
export type DanmakuMode = 1 | 2 | 3;

export interface DanmakuItem {
  id: string;
  text: string;
  /** 相对本集开头的毫秒数。 */
  timeMs: number;
  type: DanmakuType;
  color: string;
  author: string;
  likes: number;
  fontSize: number;
  isSelf: boolean;
  canReport: boolean;
  canBlock: boolean;
}

export interface DanmakuFeed {
  items: DanmakuItem[];
  total: number;
  poolKey: string;
}

export interface DanmakuSendResult {
  id: string;
  poolKey: string;
  timeOffset: number;
}

// ------------------------------------------------------------------ 客户端

export class MyukoApi {
  readonly client: ApiClient;

  constructor(client: ApiClient) {
    this.client = client;
  }

  /** 账号密码登录。密码只在内存中用服务端公钥 RSA 加密，不落盘。 */
  async login(account: string, password: string): Promise<Session> {
    const publicKey = await this.fetchPublicKey();
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/auth/login',
      JSON.stringify({
        account: account.trim(),
        password: rsaPkcs1Encrypt(publicKey, password),
        deviceId: this.client.profile.deviceId,
        deviceName: `${this.client.profile.brand} ${this.client.profile.model}`,
      }),
      { encrypt: true, auth: false },
    );
    if (!result.ok) {
      throw new ApiError(result.message ?? '登录失败', result.status, result.code);
    }
    const data = result.data;
    const session = data ? sessionFromLoginData(data) : null;
    if (!session) {
      throw new ApiError(
        asString(data?.message) ?? result.message ?? '登录响应缺少 token',
        result.status,
        result.code,
      );
    }
    await this.client.adoptSession(session);
    return session;
  }

  /** 登录、注册、改密共用：取服务端 RSA 公钥。 */
  async fetchPublicKey(): Promise<string> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/auth/encryptKey',
      '{}',
      { encrypt: false, auth: false },
    );
    if (!result.ok) {
      throw new ApiError(result.message ?? '获取加密公钥失败', result.status, result.code);
    }
    const publicKey = asString(result.data?.publicKey) ?? '';
    if (!publicKey) throw new ApiError('加密公钥为空');
    return publicKey;
  }

  /** 账号资料；成功后把昵称/头像/邮箱同步回本地会话。 */
  async userInfo(): Promise<UserInfo> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/auth/userInfo',
      '{}',
    );
    if (!result.ok) {
      throw new ApiError(result.message ?? '获取账号资料失败', result.status, result.code);
    }
    const data = result.data;
    if (!data) throw new ApiError('账号资料为空', result.status, result.code);
    const info = userInfoFromJson(data);
    const current = this.client.currentSession;
    if (current) {
      await this.client.adoptSession({
        ...current,
        userId: info.id || current.userId,
        nickname: info.name,
        avatar: info.avatar,
        email: info.email,
      });
    }
    return info;
  }

  /** 注册可用的邮箱后缀；失败时由调用方降级为空列表。 */
  async emailWhitelist(): Promise<EmailWhitelistItem[]> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/auth/listEmailWhitelist',
      '{}',
      { auth: false },
    );
    const data = result.data;
    if (!result.ok) {
      throw new ApiError(result.message ?? '获取邮箱白名单失败', result.status, result.code);
    }
    if (data?.success === false) {
      throw new ApiError(
        asString(data.message) ?? '获取邮箱白名单失败',
        result.status,
        result.code,
      );
    }
    const items: EmailWhitelistItem[] = [];
    for (const raw of asList(data?.items)) {
      const map = asMap(raw);
      if (!map) continue;
      const suffix = (asString(map.suffix) ?? '').trim();
      if (!suffix) continue;
      items.push({
        suffix,
        description: asString(map.description) ?? '',
      });
    }
    return items;
  }

  /** 密码规则；失败时由调用方使用官方默认值。 */
  async passwordPolicy(): Promise<PasswordPolicy> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/auth/passwordPolicy',
      '{}',
      { auth: false },
    );
    const data = result.data;
    if (!result.ok || !data) {
      throw new ApiError(result.message ?? '获取密码规则失败', result.status, result.code);
    }
    return {
      minLength: asInt(data.minLength) ?? 6,
      maxLength: asInt(data.maxLength) ?? 32,
      requireLetter: data.requireLetter === true,
      requireNumber: data.requireNumber === true,
      requireSpecial: data.requireSpecial === true,
    };
  }

  /** 发送注册邮箱验证码；scene 固定 register。 */
  async sendRegisterVerifyCode(email: string): Promise<VerifyCodeResult> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/auth/sendVerifyCode',
      JSON.stringify({ email, scene: 'register' }),
      { auth: false },
    );
    const data = result.data;
    if (!result.ok || !data) {
      throw new ApiError(result.message ?? '发送验证码失败', result.status, result.code);
    }
    if (data.success === false) {
      throw new ApiError(
        asString(data.message) ?? '验证码发送失败',
        result.status,
        result.code,
      );
    }
    return {
      message: asString(data.message) || '验证码已发送',
      retryAfter: clamp(asInt(data.retryAfter) ?? 60, 1, 3600),
    };
  }

  /**
   * 邮箱注册。两个密码都用服务端 RSA 公钥加密；成功后服务端直接返回 token，
   * 等同自动登录，这里同步写入本地会话。
   */
  async register(options: {
    email: string;
    verifyCode: string;
    password: string;
    passwordConfirm: string;
    inviteCode?: string;
  }): Promise<RegisterOutcome> {
    const publicKey = await this.fetchPublicKey();
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/auth/register',
      JSON.stringify({
        email: options.email,
        verifyCode: options.verifyCode,
        password: rsaPkcs1Encrypt(publicKey, options.password),
        passwordConfirm: rsaPkcs1Encrypt(publicKey, options.passwordConfirm),
        agreeTerms: true,
        userName: '',
        inviteCode: options.inviteCode ?? '',
        phone: '',
        sex: 0,
        // 官方注册请求固定传空串，不传指纹设备 ID。
        deviceId: '',
      }),
      { auth: false },
    );
    const data = result.data;
    if (!result.ok || !data) {
      throw new ApiError(result.message ?? '注册失败', result.status, result.code);
    }
    if (data.success === false) {
      throw new ApiError(
        asString(data.message) ?? '注册失败',
        result.status,
        result.code,
      );
    }
    const session = sessionFromLoginData(data);
    if (!session) {
      throw new ApiError('注册响应缺少 token', result.status, result.code);
    }
    await this.client.adoptSession(session);
    return {
      session,
      message: asString(data.message) || '注册成功',
      warning: asString(data.warning) ?? '',
    };
  }

  /**
   * 更新资料。只提交传入的字段（服务端按字段增量更新）；
   * 没选新头像时不要传 avatarId，以免覆盖已有头像。
   */
  async updateProfile(options: {
    name?: string;
    avatarId?: string;
    sex?: number;
    birthday?: string;
  }): Promise<UserInfo> {
    const fields: Record<string, string | number> = {};
    if (options.name !== undefined) fields.name = options.name;
    if (options.avatarId !== undefined) fields.avatarId = options.avatarId;
    if (options.sex !== undefined) fields.sex = options.sex;
    if (options.birthday !== undefined) fields.birthday = options.birthday;
    if (Object.keys(fields).length === 0) return this.userInfo();
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/auth/updateProfile',
      JSON.stringify(fields),
    );
    if (!result.ok) {
      throw new ApiError(result.message ?? '保存资料失败', result.status, result.code);
    }
    return this.userInfo();
  }

  /** 可选默认头像列表。 */
  async defaultAvatars(pageSize = 60): Promise<DefaultAvatar[]> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/auth/defaultAvatars',
      JSON.stringify({ pageIndex: 1, pageSize }),
    );
    this.ensureOk(result, '获取默认头像失败');
    const avatars: DefaultAvatar[] = [];
    for (const raw of asList(result.data?.list)) {
      const map = asMap(raw);
      if (!map) continue;
      const id = asIdString(map.id);
      const url = asString(map.url);
      if (!id || !url) continue;
      avatars.push({ id, url, name: asString(map.name) ?? '' });
    }
    return avatars;
  }

  /** 修改密码：三个字段分别 RSA 加密后再经 ESDK 传输。 */
  async changePassword(options: {
    oldPassword: string;
    newPassword: string;
    passwordConfirm: string;
  }): Promise<void> {
    const publicKey = await this.fetchPublicKey();
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/auth/changePassword',
      JSON.stringify({
        oldPassword: rsaPkcs1Encrypt(publicKey, options.oldPassword),
        newPassword: rsaPkcs1Encrypt(publicKey, options.newPassword),
        passwordConfirm: rsaPkcs1Encrypt(publicKey, options.passwordConfirm),
      }),
    );
    this.ensureOk(result, '修改密码失败');
  }

  /** 顶部分区列表（不含「推荐」，由界面自行补在首位）。 */
  async channels(): Promise<ChannelTab[]> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/type/listActive',
      JSON.stringify({ pageIndex: 1, pageSize: 100, parentId: '0' }),
    );
    this.ensureOk(result, '获取分区失败');
    const channels: Array<ChannelTab & { order: number }> = [];
    for (const item of asList(result.data?.types)) {
      const map = asMap(item);
      if (!map || (asInt(map.status) ?? 1) !== 1) continue;
      const id = asString(map.id);
      const name = asString(map.name);
      if (!id || !name) continue;
      channels.push({ id, name, code: asString(map.code) ?? '', order: asInt(map.sortOrder) ?? 0 });
    }
    channels.sort((a, b) => a.order - b.order);
    return channels.map(({ id, name, code }) => ({ id, name, code }));
  }

  /** 分区轮播图；「推荐」传 99。 */
  async banners(categoryId: string): Promise<HomeBanner[]> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/banner/list',
      JSON.stringify({ categoryId }),
    );
    this.ensureOk(result, '获取轮播失败');
    const banners: HomeBanner[] = [];
    for (const item of asList(result.data?.banners)) {
      const map = asMap(item);
      if (!map || (asInt(map.status) ?? 1) !== 1) continue;
      const id = asString(map.id);
      const imageUrl = asString(map.imageUrl);
      if (!id || !imageUrl) continue;
      banners.push({
        id,
        title: asString(map.title) ?? '',
        imageUrl,
        linkType: asInt(map.linkType) ?? 0,
        linkId: asString(map.linkId) ?? '',
        linkUrl: asString(map.linkUrl) ?? '',
      });
    }
    return banners;
  }

  /** 首页模块（热播榜 / 近期更新 / 猜你喜欢）。「推荐」映射为 categoryId=0。 */
  async videoModules(categoryId: string): Promise<VideoModule[]> {
    const resolved = categoryId === RECOMMEND_CATEGORY_ID ? '0' : categoryId;
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/video/modules',
      JSON.stringify({ categoryId: resolved, pageIndex: 1, pageSize: 20 }),
    );
    this.ensureOk(result, '获取首页模块失败');
    const modules: VideoModule[] = [];
    for (const item of asList(result.data?.list)) {
      const map = asMap(item);
      if (!map) continue;
      const id = asString(map.id);
      const name = asString(map.name);
      if (!id || !name) continue;
      const items = asList(map.items)
        .map(videoSummaryFromJson)
        .filter((v): v is VideoSummary => !!v);
      if (!items.length) continue;
      modules.push({
        id,
        name,
        kind: asString(map.k) ?? '',
        layout: asString(map.layout) ?? '',
        displayCount: asInt(map.displayCount) ?? 0,
        displayRows: asInt(map.displayRows) ?? 0,
        items,
      });
    }
    return modules;
  }

  async videoDetail(videoId: string): Promise<VideoDetail> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/video/detail',
      JSON.stringify({ videoId }),
    );
    if (!result.ok) {
      throw new ApiError(result.message ?? '获取作品详情失败', result.status, result.code);
    }
    const data = result.data;
    const video = asMap(data?.video);
    if (!video) {
      throw new ApiError(result.message ?? '作品详情为空', result.status, result.code);
    }
    const players: PlayerSource[] = [];
    for (const raw of asList(video.player)) {
      const map = asMap(raw);
      if (!map) continue;
      const code = asString(map.playerCode);
      if (!code) continue;
      const name = asString(map.playerName) ?? '';
      players.push({ code, name: name || code, isVip: (asInt(map.isVip) ?? 0) !== 0 });
    }
    const tags = asStringList(video.categories);
    if (!tags.length) {
      for (const tag of (asString(video.types) ?? '').split(',')) {
        const trimmed = tag.trim();
        if (trimmed) tags.push(trimmed);
      }
    }
    const userState = asMap(data?.userState);
    return {
      id: asString(video.id) ?? videoId,
      title: asString(video.title) ?? '',
      subTitle: asString(video.subTitle) ?? '',
      coverUrl: asString(video.coverUrl) ?? asString(video.posterUrl) ?? '',
      description: asString(video.description) ?? '',
      director: asString(video.director) ?? '',
      tags,
      score: asDouble(video.score),
      scoreCount: asInt(video.scoreCount) ?? 0,
      playCount: asInt(video.playCount) ?? 0,
      collectCount: asInt(video.collectCount) ?? 0,
      categoryName: asString(video.categoryName) ?? '',
      area: asString(video.area) ?? '',
      year: asInt(video.year) ?? 0,
      updateSchedule: asString(video.updateSchedule) ?? '',
      totalEpisodes: asInt(video.totalEpisodes) ?? 0,
      currentEpisodes: asInt(video.currentEpisodes) ?? 0,
      isFinished: (asInt(video.isFinished) ?? 0) !== 0,
      isFavorite: userState?.isFavorite === true,
      players,
    };
  }

  /** 某条线路的剧集列表（resolve/episodes）。 */
  async episodes(videoId: string, playerCode: string): Promise<VideoEpisode[]> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/resolve/episodes',
      JSON.stringify({ videoId, playerCode }),
    );
    this.ensureOk(result, '获取剧集失败');
    const episodes: VideoEpisode[] = [];
    for (const raw of asList(result.data?.episodes)) {
      const map = asMap(raw);
      if (!map) continue;
      const num = asInt(map.episodeNum);
      if (num === null) continue;
      episodes.push({
        num,
        displayName: asString(map.displayName) ?? asString(map.episodeName) ?? '',
        code: asString(map.code) ?? playerCode,
        isVip: (asInt(map.isVip) ?? 0) !== 0,
      });
    }
    return episodes;
  }

  /** 当前账号在该集可用的清晰度（普通账号通常只有 1080P，会员多出 4K）。 */
  async qualities(
    videoId: string,
    playerCode: string,
    episodeNum: number,
  ): Promise<QualityList> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/resolve/qualities',
      JSON.stringify({ videoId, code: playerCode, episodeNum, caps: [] }),
    );
    if (!result.ok) {
      throw new ApiError(result.message ?? '获取清晰度失败', result.status, result.code);
    }
    const data = result.data;
    if (!data) throw new ApiError('清晰度列表为空', result.status, result.code);
    const qualities: QualityOption[] = [];
    for (const raw of asList(data.qualities)) {
      const map = asMap(raw);
      if (!map) continue;
      const code = asString(map.quality);
      if (!code) continue;
      qualities.push({
        code,
        label: asString(map.label) ?? code,
        vipOnly: map.isVipOnly === true,
        isDefault: map.isDefault === true,
      });
    }
    return { qualities, exchangeToken: asString(data.exchangeToken) ?? '' };
  }

  /**
   * 原生复刻官方 luaScript 的解析链路：
   * exchange → resolve/sign(get_api_url) → 解析站 GET → resolve/sign(process_url)。
   */
  async playSource(options: {
    videoId: string;
    playerCode: string;
    episodeNum: number;
    quality: QualityOption;
    exchangeToken: string;
  }): Promise<PlaySource> {
    const { videoId, playerCode, episodeNum, quality, exchangeToken } = options;
    const exchange = await this.client.call(
      'POST',
      '/api/v1/app/client/resolve/exchange',
      JSON.stringify({
        videoId,
        code: playerCode,
        episodeNum,
        quality: quality.code,
        exchangeToken,
        caps: [],
      }),
    );
    if (!exchange.ok || !exchange.data) {
      throw new ApiError(
        exchange.message ?? '换取播放信息失败',
        exchange.status,
        exchange.code,
      );
    }
    const data = exchange.data;
    const qualityLabel = asString(data.quality) ?? quality.label;
    const direct = asString(data.playUrl) ?? '';
    if (data.isClientParse !== true && direct) {
      return { url: direct, qualityLabel, codec: '', height: 0, type: 'direct' };
    }
    const playlist = asMap(data.playlist);
    if (playlist) {
      const playlistType = asString(playlist.type) ?? '';
      if (playlistType !== 'hls_ts') {
        throw new ApiError(`暂不支持这种播放格式（${playlistType || '未知'}）`);
      }
      const segments = asMapList(playlist.segments).map((node) => ({
        url: asString(node.url) ?? '',
        duration: asDouble(node.duration),
        seq: asInt(node.seq) ?? undefined,
      }));
      const keyNode = asMap(playlist.key);
      const key = keyNode
        ? {
            method: asString(keyNode.method) ?? 'AES-128',
            uri: asString(keyNode.uri) ?? '',
            iv: asString(keyNode.iv) ?? '',
          }
        : null;
      const hlsText = buildHlsPlaylist(segments, key, (url) =>
        absoluteUrl(this.client.proxiedUrl(url)),
      );
      if (!hlsText) throw new ApiError('播放分段为空');
      return {
        url: '',
        hlsText,
        qualityLabel,
        codec: '',
        height: 0,
        type: 'hls',
      };
    }
    const originalUrl = asString(data.originalUrl) ?? '';
    if (!originalUrl) throw new ApiError('服务端未返回解析源');

    const signRaw = await this.resolveSign(videoId, playerCode, episodeNum, 'get_api_url', originalUrl);
    const sign = asMap(signRaw);
    if (!sign) throw new ApiError('解析源未返回签名信息');
    const apiUrl = asString(sign.api_url);
    if (!apiUrl) throw new ApiError('解析源未返回 api_url');

    const headers: Record<string, string> = {};
    const rawHeaders = asMap(sign.headers);
    if (rawHeaders) {
      for (const [key, value] of Object.entries(rawHeaders)) {
        if (typeof value === 'string') headers[key] = value;
      }
    }
    const isNewApi = sign.is_new_api === true;

    let bodyText = await this.client.plainGet(apiUrl, headers);
    if (!isNewApi) {
      const encoded = stdBase64Encode(utf8Bytes(bodyText));
      const decrypted = await this.resolveSign(
        videoId,
        playerCode,
        episodeNum,
        'decrypt_response',
        encoded,
      );
      bodyText = typeof decrypted === 'string' ? decrypted : JSON.stringify(decrypted);
    }

    let decoded: unknown;
    try {
      decoded = JSON.parse(bodyText);
    } catch {
      throw new ApiError('解析站返回了无法识别的数据');
    }
    const root = asMap(decoded);
    if (!root) throw new ApiError('解析站返回了无法识别的数据');
    const code = asInt(root.code) ?? 200;
    if (code !== 0 && code !== 200) {
      throw new ApiError(asString(root.msg) ?? '解析站返回错误');
    }
    const dataNode = asMap(root.data);
    let playAddrs = asMapList(dataNode?.playAddr);
    if (!playAddrs.length) playAddrs = asMapList(root.playAddr);
    if (!playAddrs.length) throw new ApiError('解析站没有返回播放线路');

    const target = qualityHeight(`${quality.code} ${quality.label}`);
    const candidates = playAddrs.map((node) => {
      const desc = asString(node.desc) ?? '';
      let rank = qualityHeight(desc);
      if (rank <= 0) rank = asInt(node.height) ?? 0;
      return { node, rank, codec: asString(node.vcodec) ?? '' };
    });

    for (const candidate of orderCandidates(candidates, target)) {
      try {
        const processed = await this.resolveSign(
          videoId,
          playerCode,
          episodeNum,
          'process_url',
          { playAddr: candidate.node, is_new_api: isNewApi },
        );
        const map = asMap(processed);
        if (!map) continue;
        const url = asString(map.url) ?? '';
        if (!url) continue;
        return {
          url,
          qualityLabel,
          codec: candidate.codec,
          height: candidate.rank,
          type: asString(map.type) ?? 'mp4',
        };
      } catch {
        // 这条线路失败就试下一条；全部失败后再抛出统一错误。
      }
    }
    throw new ApiError('线路解析失败，请重试或更换清晰度');
  }

  private async resolveSign(
    videoId: string,
    playerCode: string,
    episodeNum: number,
    action: string,
    params: unknown,
  ): Promise<unknown> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/resolve/sign',
      JSON.stringify({ videoId, code: playerCode, episodeNum, action, params }),
    );
    if (!result.ok) {
      throw new ApiError(result.message ?? '播放签名失败', result.status, result.code);
    }
    const sign = result.data?.sign;
    if (sign === undefined || sign === null) {
      throw new ApiError(result.message ?? '签名结果为空', result.status, result.code);
    }
    return sign;
  }

  /** 关键字搜索（video/search）。categoryId/tags 固定空串，与官方客户端一致。 */
  async search(keyword: string, page = 1, size = 20): Promise<SearchPage> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/video/search',
      JSON.stringify({
        keyword,
        pageIndex: page,
        pageSize: size,
        categoryId: '',
        tags: '',
      }),
    );
    this.ensureOk(result, '搜索失败');
    const data = result.data;
    const videos = parseVideos(data?.videos);
    const pageInfo = asMap(data?.pageinfo);
    const pages = asInt(pageInfo?.pages) ?? 0;
    const total = asInt(pageInfo?.total) ?? 0;
    const pageIndex = asInt(pageInfo?.pageIndex) ?? page;
    const pageSize = asInt(pageInfo?.pageSize) ?? size;
    const hasMore =
      typeof data?.hasMore === 'boolean'
        ? data.hasMore
        : typeof pageInfo?.hasMore === 'boolean'
          ? pageInfo.hasMore
          : pages > 0
            ? page < pages
            : videos.length >= size;
    return { videos, total, pages, page: pageIndex, pageSize, hasMore };
  }

  /** 分类浏览；categoryId 为空表示全站。 */
  async categoryList(options: {
    categoryId?: string;
    filters?: BrowseFilter[];
    sort?: string;
    page?: number;
    size?: number;
  } = {}): Promise<BrowsePage> {
    const { categoryId = '', filters = [], sort = '', page = 1, size = 30 } = options;
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/video/categoryList',
      JSON.stringify({
        pageIndex: page,
        pageSize: size,
        categoryId,
        filters: filters.map((f) => ({
          dimensionCode: f.dimensionCode,
          optionId: f.optionId,
        })),
        sort,
        billing: '',
      }),
    );
    this.ensureOk(result, '加载作品列表失败');
    const data = result.data;
    const pageInfo = asMap(data?.pageinfo);
    const pages = asInt(pageInfo?.pages) ?? 0;
    const hasMore =
      typeof data?.hasMore === 'boolean' ? data.hasMore : pages > page;
    return {
      videos: parseVideos(data?.videos),
      total: asInt(pageInfo?.total) ?? 0,
      pages,
      hasMore,
    };
  }

  /** 当前分区可用的筛选维度；分区为空时返回全站维度。 */
  async filterDimensions(channelId = ''): Promise<FilterDimension[]> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/filter/dimensions',
      channelId ? JSON.stringify({ channelId }) : '{}',
    );
    this.ensureOk(result, '获取筛选条件失败');
    const dimensions: FilterDimension[] = [];
    for (const raw of asList(result.data?.dimensions)) {
      const map = asMap(raw);
      if (!map) continue;
      const code = asString(map.code);
      const name = asString(map.name);
      if (!code || !name) continue;
      const options: FilterOption[] = [];
      for (const optionRaw of asList(map.options)) {
        const option = asMap(optionRaw);
        if (!option || (asInt(option.status) ?? 1) !== 1) continue;
        const id = asString(option.id);
        const optionName = asString(option.name);
        if (!id || !optionName) continue;
        options.push({ id, name: optionName });
      }
      dimensions.push({ code, name, options });
    }
    return dimensions;
  }

  // ---------------------------------------------------------------- 收藏

  /** 收藏列表；targetType=1 是作品收藏。 */
  async favoriteList(page = 1, size = 20): Promise<FavoritePage> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/favorite/list',
      JSON.stringify({ targetType: 1, page, pageSize: size }),
    );
    this.ensureOk(result, '获取收藏列表失败');
    const data = result.data;
    const items = asList(data?.userFavorites)
      .map(favoriteItemFromJson)
      .filter((item): item is FavoriteItem => !!item);
    const pageInfo = asMap(data?.pageinfo);
    return {
      items,
      total: asInt(pageInfo?.total) ?? items.length,
      pages: asInt(pageInfo?.pages) ?? 1,
    };
  }

  /** 查询单个作品是否已收藏（favorite/status）。 */
  async favoriteStatus(videoId: string): Promise<boolean> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/favorite/status',
      JSON.stringify({ targetIds: [videoId], targetType: 1 }),
    );
    this.ensureOk(result, '查询收藏状态失败');
    return asMap(result.data?.statusMap)?.[videoId] === true;
  }

  /** 收藏作品，返回收藏记录 ID（取消收藏时用它）。 */
  async favoriteCreate(videoId: string): Promise<string> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/favorite/create',
      JSON.stringify({ targetId: videoId, targetType: 1 }),
    );
    const data = result.data;
    if (!result.ok || data?.success === false) {
      throw new ApiError(
        asString(data?.message) ?? result.message ?? '收藏失败',
        result.status,
        result.code,
      );
    }
    return asIdString(data?.id) ?? '';
  }

  /** 按收藏记录 ID 取消收藏。 */
  async favoriteDelete(favoriteId: string): Promise<void> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/favorite/delete',
      JSON.stringify({ id: favoriteId }),
    );
    const data = result.data;
    if (!result.ok || data?.success === false) {
      throw new ApiError(
        asString(data?.message) ?? result.message ?? '取消收藏失败',
        result.status,
        result.code,
      );
    }
  }

  /** 详情页取消收藏：收藏状态接口不返回记录 ID，需要翻列表找到它。 */
  async favoriteDeleteByVideo(videoId: string): Promise<void> {
    const favoriteId = await this.favoriteIdForVideo(videoId);
    if (!favoriteId) throw new ApiError('没有找到该作品的收藏记录');
    await this.favoriteDelete(favoriteId);
  }

  async favoriteIdForVideo(videoId: string): Promise<string | null> {
    let page = 1;
    let pages = 1;
    do {
      const data = await this.favoriteList(page, 50);
      const hit = data.items.find((item) => item.targetId === videoId);
      if (hit) return hit.id;
      pages = data.pages;
      page += 1;
    } while (page <= pages && page <= 20);
    return null;
  }

  // ------------------------------------------------------------ 追番订阅

  /**
   * 追番开关：status 1=订阅，2=取消；videoId 必须是数字。
   * 作品 ID 是 18 位整数，超出 JS 安全整数范围，不能先 parseInt；
   * 这里直接拼 JSON 数字字面量，保证服务端收到原始 ID。
   */
  async subscribeVideo(videoId: string, subscribe: boolean): Promise<void> {
    if (!/^\d+$/.test(videoId)) throw new ApiError('作品 ID 不正确，无法追番');
    const body = `{"videoId":${videoId},"status":${subscribe ? 1 : 2}}`;
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/video/subscribe',
      body,
    );
    const data = result.data;
    if (!result.ok || data?.success === false) {
      throw new ApiError(
        asString(data?.message) ?? result.message ?? '追番操作失败',
        result.status,
        result.code,
      );
    }
  }

  // ------------------------------------------------------------ 播放记录

  /** 播放记录；distinctVideo=true 时每个作品只保留最近一条。 */
  async playHistory(
    page = 1,
    size = 20,
    distinct = true,
  ): Promise<PlayHistoryPage> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/history/list',
      JSON.stringify({ pageIndex: page, pageSize: size, distinctVideo: distinct }),
    );
    this.ensureOk(result, '获取播放记录失败');
    const data = result.data;
    const items = asList(data?.playHistorys)
      .map(playHistoryItemFromJson)
      .filter((item): item is PlayHistoryItem => !!item);
    const pageInfo = asMap(data?.pageinfo);
    return {
      items,
      total: asInt(pageInfo?.total) ?? items.length,
      pages: asInt(pageInfo?.pages) ?? 1,
    };
  }

  /**
   * 删除播放记录。旧版路由 `/api/v1/app/play_history/batchDelete` 不会解密
   * 请求体，必须发明文 JSON；传作品 ID，会删除该作品的全部集数记录。
   * 返回真正删除的作品数。
   */
  async deletePlayHistory(videoIds: string[]): Promise<number> {
    if (videoIds.length === 0) return 0;
    const ids = [...new Set(videoIds)];
    let total = 0;
    for (let start = 0; start < ids.length; start += 200) {
      const chunk = ids.slice(start, start + 200);
      const result = await this.client.call(
        'POST',
        '/api/v1/app/play_history/batchDelete',
        JSON.stringify({ videoIds: chunk }),
        { encrypt: false },
      );
      const data = result.data;
      if (!result.ok) {
        throw new ApiError(
          result.message ?? '删除播放记录失败',
          result.status,
          result.code,
        );
      }
      if (!data) continue;
      const deleted = asStringList(data.deleted);
      if (deleted.length === 0 && data.success === false) {
        throw new ApiError(
          asString(data.message) ?? '删除播放记录失败',
          result.status,
          result.code,
        );
      }
      total += deleted.length;
    }
    return total;
  }

  /** 上报播放进度；位置和时长单位毫秒。 */
  async uploadPlayHistory(options: {
    videoId: string;
    episodeNum: number;
    positionMs: number;
    durationMs: number;
    playerCode: string;
  }): Promise<void> {
    const progress = Math.max(0, Math.trunc(options.positionMs));
    const total = Math.max(0, Math.trunc(options.durationMs));
    const finished = total > 0 && progress >= total * 0.98;
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/history/upload',
      JSON.stringify({
        videoId: options.videoId,
        episodeNum: options.episodeNum,
        playProgress: progress,
        playDuration: progress,
        lastPlayTime: Date.now(),
        videoSource: options.playerCode,
        totalDuration: total,
        playStatus: finished ? 3 : 1,
        deviceId: this.client.profile.deviceId,
        platform: 'android',
        reportSource: 'app',
        appVersion: this.client.profile.appVersion,
      }),
    );
    const data = result.data;
    if (!result.ok || data?.success === false) {
      throw new ApiError(
        asString(data?.message) ?? result.message ?? '上报播放记录失败',
        result.status,
        result.code,
      );
    }
  }

  // ------------------------------------------------------------ 放送日历

  /** 某一天的放送日历（yyyy-MM-dd）；未登录也可调用。 */
  async calendar(date: string): Promise<CalendarDay> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/schedule/calendar',
      JSON.stringify({ playDate: date, pageIndex: 1, pageSize: 100 }),
    );
    this.ensureOk(result, '获取放送日历失败');
    const groups: CalendarGroup[] = [];
    for (const rawGroup of asList(result.data?.data)) {
      const group = asMap(rawGroup);
      if (!group) continue;
      const videos: CalendarVideo[] = [];
      for (const raw of asList(group.videoCalendarData)) {
        const map = asMap(raw);
        if (!map) continue;
        const videoId = asIdString(map.videoId);
        if (!videoId) continue;
        videos.push({
          videoId,
          videoName: asString(map.videoName) ?? '',
          coverUrl: asString(map.coverUrl) ?? '',
          episodeNum: asString(map.episodeNum) ?? '',
          updateDesc: asString(map.updateDesc) ?? '',
          categoryName: asString(map.categoryName) ?? '',
          typeItemName: asString(map.typeItemName) ?? '',
          isSubscribed: (asInt(map.isSubscribed) ?? 0) !== 0,
        });
      }
      if (!videos.length) continue;
      groups.push({
        updateTime: asString(group.updateTime) ?? '',
        videos,
      });
    }
    return { date, groups };
  }

  // ---------------------------------------------------------------- 评论

  /** 评论列表。评论是视频级的，服务端不按 episodeNum 过滤，官方固定传 1。 */
  async commentList(options: {
    videoId: string;
    episodeNum?: number;
    page?: number;
    pageSize?: number;
    sort?: CommentSort;
  }): Promise<CommentPage> {
    const {
      videoId,
      episodeNum = 1,
      page = 1,
      pageSize = 10,
      sort = 'hot',
    } = options;
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/comment/list',
      JSON.stringify({
        videoId,
        episodeNum,
        pageIndex: page,
        pageSize,
        sortBy: sort,
      }),
    );
    this.ensurePayloadOk(result, '评论加载失败');
    return commentPageFromData(result.data, page, pageSize, 'comments');
  }

  /** 某条顶层评论的回复分页。 */
  async commentReplies(options: {
    rootId: string;
    page?: number;
    pageSize?: number;
    sort?: CommentSort;
  }): Promise<CommentPage> {
    const { rootId, page = 1, pageSize = 20, sort = 'hot' } = options;
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/comment/replies',
      JSON.stringify({
        rootId,
        pageIndex: page,
        pageSize,
        sortBy: sort,
      }),
    );
    this.ensurePayloadOk(result, '回复加载失败');
    return commentPageFromData(result.data, page, pageSize, 'replies');
  }

  /**
   * 发表评论或回复。顶层评论四个目标 ID 都是 "0"；
   * 回复时由调用方按 CommentReplyTarget 规则填好。
   */
  async commentCreate(options: {
    videoId: string;
    episodeNum: number;
    content: string;
    parentId?: string;
    rootId?: string;
    replyToUserId?: string;
    replyToCommentId?: string;
  }): Promise<CommentItem | null> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/comment/create',
      JSON.stringify({
        videoId: options.videoId,
        episodeNum: Math.max(1, Math.trunc(options.episodeNum)),
        content: options.content,
        parentId: options.parentId ?? '0',
        rootId: options.rootId ?? '0',
        replyToUserId: options.replyToUserId ?? '0',
        replyToCommentId: options.replyToCommentId ?? '0',
      }),
    );
    this.ensurePayloadOk(result, '评论发布失败');
    const data = result.data;
    if (!data) return null;
    const nested = asMap(data.comment);
    const item = commentItemFromJson(nested ?? data);
    // 刚发布的一定是自己的；服务端省略 isSelf 时也保证删除入口出现。
    return item ? { ...item, isSelf: true } : null;
  }

  /** 删除自己的评论。 */
  async commentDelete(commentId: string): Promise<void> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/comment/delete',
      JSON.stringify({ commentId }),
    );
    this.ensurePayloadOk(result, '删除评论失败');
  }

  /** 举报评论；blockAuthor 需要该评论 canBlock。 */
  async commentReport(options: {
    commentId: string;
    reason: CommentReportReason;
    detail?: string;
    blockAuthor?: boolean;
  }): Promise<void> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/comment/report',
      JSON.stringify({
        commentId: options.commentId,
        reasonType: options.reason,
        reasonDetail: options.detail ?? '',
        blockAuthor: options.blockAuthor ?? false,
      }),
    );
    this.ensurePayloadOk(result, '举报失败');
  }

  /** 评论点赞切换：一次调用即切换，不要连发两次。 */
  async commentToggleLike(options: {
    commentId: string;
    liked: boolean;
    likeCount: number;
  }): Promise<CommentLikeState> {
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/interaction/operate',
      JSON.stringify({
        targetId: options.commentId,
        targetType: 2,
        actionType: 2,
      }),
    );
    this.ensurePayloadOk(result, '点赞失败');
    const state = asMap(result.data?.state) ?? result.data;
    const fallbackLiked = !options.liked;
    const fallbackCount = Math.max(
      0,
      options.likeCount + (options.liked ? -1 : 1),
    );
    return {
      targetId: asIdString(state?.targetId) ?? options.commentId,
      liked:
        state?.voteStatus !== undefined
          ? asBool(state.voteStatus)
          : state?.liked !== undefined
            ? asBool(state.liked)
            : fallbackLiked,
      likeCount: asInt(state?.likeCount) ?? fallbackCount,
    };
  }

  // ---------------------------------------------------------------- 弹幕

  /**
   * 整集弹幕。timeFrom / timeTo 单位毫秒，可省略；
   * JSON 字段是 playerName，值是线路代码，不是 playerCode。
   */
  async danmakuList(options: {
    videoId: string;
    playerName: string;
    episodeNum: number;
    timeFrom?: number;
    timeTo?: number;
  }): Promise<DanmakuFeed> {
    const body: Record<string, string | number> = {
      videoId: options.videoId,
      playerName: options.playerName,
      episodeNum: options.episodeNum,
    };
    if (options.timeFrom !== undefined) body.timeFrom = options.timeFrom;
    if (options.timeTo !== undefined) body.timeTo = options.timeTo;
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/comment/danmaku',
      JSON.stringify(body),
    );
    this.ensurePayloadOk(result, '弹幕加载失败');
    return danmakuFeedFromData(result.data);
  }

  /** 发送弹幕。mode 与列表 type 相差 1：1 滚动 / 2 顶部 / 3 底部。 */
  async danmakuSend(options: {
    videoId: string;
    content: string;
    timeOffset: number;
    mode: DanmakuMode;
    color: string;
    playerName: string;
    episodeNum: number;
    fontSize?: number;
  }): Promise<DanmakuSendResult> {
    const body: Record<string, string | number> = {
      videoId: options.videoId,
      content: options.content,
      timeOffset: Math.max(0, Math.trunc(options.timeOffset)),
      mode: options.mode,
      color: options.color,
      playerName: options.playerName,
      episodeNum: options.episodeNum,
      skinId: '0',
    };
    if (options.fontSize && options.fontSize > 0) {
      body.fontSize = options.fontSize;
    }
    const result = await this.client.call(
      'POST',
      '/api/v1/app/client/comment/send',
      JSON.stringify(body),
    );
    this.ensurePayloadOk(result, '弹幕发送失败');
    const data = result.data;
    return {
      id: asIdString(data?.id) ?? '',
      poolKey: asString(data?.poolKey) ?? '',
      timeOffset:
        asInt(data?.timeOffset) ?? Math.max(0, Math.trunc(options.timeOffset)),
    };
  }

  private ensureOk(result: ApiResult, fallback: string): void {
    if (!result.ok) {
      throw new ApiError(result.message ?? fallback, result.status, result.code);
    }
  }

  /** 评论/弹幕接口的 data 里可能也带 success，HTTP 2xx 且未显式失败即视为成功。 */
  private ensurePayloadOk(result: ApiResult, fallback: string): void {
    const failed =
      result.status < 200 ||
      result.status >= 300 ||
      result.json?.success === false ||
      result.data?.success === false ||
      (result.code !== null && result.code !== 200);
    if (!failed) return;
    throw new ApiError(
      asString(result.data?.message) ?? result.message ?? fallback,
      result.status,
      result.code,
    );
  }
}

// ------------------------------------------------------------------ 工具

/** 从清晰度代码/文案推断目标高度（与旧 Kotlin 版 qualityHeight 一致）。 */
export function qualityHeight(text: string): number {
  const value = text.toLowerCase();
  if (value.includes('4k') || value.includes('2160')) return 2160;
  if (value.includes('2k') || value.includes('1440')) return 1440;
  if (
    value.includes('1080') ||
    value.includes('fhd') ||
    value.includes('蓝光') ||
    value.includes('超清')
  ) {
    return 1080;
  }
  if (value.includes('720') || value.includes('hd') || value.includes('高清')) return 720;
  if (value.includes('480') || value.includes('sd') || value.includes('标清')) return 480;
  if (value.includes('360') || value.includes('流畅')) return 360;
  return 0;
}

interface PlayCandidate {
  node: Record<string, unknown>;
  rank: number;
  codec: string;
}

function preferH264(list: PlayCandidate[]): PlayCandidate[] {
  return [...list].sort((a, b) => {
    const a264 = a.codec.toLowerCase().includes('264') ? 1 : 0;
    const b264 = b.codec.toLowerCase().includes('264') ? 1 : 0;
    return b264 - a264;
  });
}

function orderCandidates(list: PlayCandidate[], target: number): PlayCandidate[] {
  if (!list.length) return [];
  if (target > 0) {
    const exact = list.filter((item) => item.rank === target);
    if (exact.length) {
      const rest = list.filter((item) => item.rank !== target);
      return [...preferH264(exact), ...rest];
    }
    const lower = list.filter((item) => item.rank >= 1 && item.rank <= target);
    if (lower.length) {
      const best = lower.reduce((a, b) => (a.rank > b.rank ? a : b)).rank;
      const bestList = lower.filter((item) => item.rank === best);
      const rest = list.filter((item) => item.rank !== best || item.rank === 0);
      return [...preferH264(bestList), ...preferH264(rest)];
    }
    const known = list.filter((item) => item.rank > 0);
    if (known.length) {
      const lowest = known.reduce((a, b) => (a.rank < b.rank ? a : b)).rank;
      const lowestList = list.filter((item) => item.rank === lowest);
      const rest = list.filter((item) => item.rank !== lowest);
      return [...preferH264(lowestList), ...preferH264(rest)];
    }
  }
  return preferH264(list);
}

export function videoSummaryFromJson(value: unknown): VideoSummary | null {
  const map = asMap(value);
  if (!map) return null;
  const id = asString(map.id);
  const title = asString(map.title) ?? asString(map.name);
  if (!id || !title) return null;
  return {
    id,
    title,
    coverUrl: asString(map.coverUrl) ?? asString(map.posterUrl) ?? '',
    score: asDouble(map.score),
    categoryName: asString(map.categoryName) ?? '',
    year: asInt(map.year) ?? 0,
    updateSchedule: asString(map.updateSchedule) ?? '',
    totalEpisodes: asInt(map.totalEpisodes) ?? 0,
    currentEpisodes: asInt(map.currentEpisodes) ?? 0,
    description: asString(map.description) ?? '',
    playCount: asInt(map.playCount) ?? 0,
  };
}

function parseVideos(value: unknown): VideoSummary[] {
  return asList(value)
    .map(videoSummaryFromJson)
    .filter((v): v is VideoSummary => !!v);
}

function favoriteItemFromJson(value: unknown): FavoriteItem | null {
  const map = asMap(value);
  if (!map) return null;
  const id = asIdString(map.id);
  const targetId = asIdString(map.targetId);
  if (!id || !targetId) return null;
  return {
    id,
    targetId,
    videoName: asString(map.videoName) ?? '',
    coverUrl: asString(map.coverUrl) ?? '',
    watchProgress: asString(map.watchProgress) ?? '',
    episodeNum: asString(map.episodeNum) ?? '',
    typeItemName: asString(map.typeItemName) ?? '',
    updateSchedule: asString(map.updateSchedule) ?? '',
    totalEpisodes: asInt(map.totalEpisodes) ?? 0,
    currentEpisodes: asInt(map.currentEpisodes) ?? 0,
    watchEpisodeNum: asInt(map.watchEpisodeNum) ?? 0,
    watchProgressMs: asInt(map.watchProgressMs) ?? 0,
    watchStatus: asInt(map.watchStatus) ?? 1,
    createdAt: asInt(map.createdAt) ?? 0,
  };
}

function userInfoFromJson(map: Record<string, unknown>): UserInfo {
  return {
    id: asIdString(map.id) ?? '',
    name: asString(map.name) ?? asString(map.nickname) ?? '',
    email: asString(map.email) ?? '',
    phone: asString(map.phone) ?? '',
    avatar: asString(map.avatar) ?? asString(map.avatarUrl) ?? '',
    sex: asInt(map.sex) ?? 0,
    birthday: asString(map.birthday) ?? '',
    coin: asInt(map.coin) ?? 0,
    vipLevelCode: asInt(map.vipLevelCode) ?? 0,
    inviteCode: asString(map.inviteCode) ?? '',
    createdAt: asInt(map.createdAt) ?? 0,
  };
}

function playHistoryItemFromJson(value: unknown): PlayHistoryItem | null {
  const map = asMap(value);
  if (!map) return null;
  const videoId = asIdString(map.videoId);
  if (!videoId) return null;
  const episodeNum = asInt(map.episodeNum) ?? 1;
  return {
    id: asIdString(map.id) ?? `${videoId}:${episodeNum}`,
    videoId,
    videoName: asString(map.videoName) ?? '',
    coverUrl: asString(map.coverUrl) ?? '',
    episodeNum,
    playProgress: asInt(map.playProgress) ?? 0,
    totalDuration: asInt(map.totalDuration) ?? 0,
    lastPlayTime: asInt(map.lastPlayTime) ?? 0,
    playStatus: asInt(map.playStatus) ?? 1,
    updateSchedule: asString(map.updateSchedule) ?? '',
    totalEpisodes: asInt(map.totalEpisodes) ?? 0,
    currentEpisodes: asInt(map.currentEpisodes) ?? 0,
  };
}

function commentPageFromData(
  data: Record<string, unknown> | null,
  page: number,
  pageSize: number,
  itemsKey: 'comments' | 'replies',
): CommentPage {
  const items: CommentItem[] = [];
  const seen = new Set<string>();
  for (const raw of asList(data?.[itemsKey])) {
    const item = commentItemFromJson(raw);
    if (!item || item.isDeleted || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  const info = asMap(data?.pageinfo);
  const total = Math.max(items.length, asInt(info?.total) ?? items.length);
  const serverPage = asInt(info?.page) ?? page;
  const serverSize = asInt(info?.pageSize) ?? pageSize;
  const serverPages = asInt(info?.pages) ?? 0;
  const pages = Math.max(
    1,
    serverPages > 0
      ? serverPages
      : Math.ceil(total / Math.max(1, serverSize)),
  );
  const currentPage = serverPage > 0 ? serverPage : page;
  return {
    items,
    page: currentPage,
    pageSize: serverSize > 0 ? serverSize : pageSize,
    total,
    pages,
    hasMore: currentPage < pages,
  };
}

function commentItemFromJson(value: unknown): CommentItem | null {
  const map = asMap(value);
  if (!map) return null;
  const id = asIdString(map.id);
  if (!id || asBool(map.isDeleted)) return null;
  const children: CommentItem[] = [];
  const seen = new Set<string>();
  for (const raw of asList(map.children)) {
    const child = commentItemFromJson(raw);
    if (!child || seen.has(child.id)) continue;
    seen.add(child.id);
    children.push(child);
  }
  const createdAt = asInt(map.createdAt) ?? 0;
  return {
    id,
    videoId: asIdString(map.videoId) ?? '',
    userId: asIdString(map.userId) ?? '',
    userNickname: asString(map.userNickname) ?? '',
    userAvatar: asString(map.userAvatar) ?? '',
    parentId: asIdString(map.parentId) ?? '0',
    rootId: asIdString(map.rootId) ?? '0',
    replyToUserId: asIdString(map.replyToUserId) ?? '0',
    replyToCommentId: asIdString(map.replyToCommentId) ?? '0',
    replyToUserNickname: asString(map.replyToUserNickname) ?? '',
    content: asString(map.content) ?? '',
    likeCount: asInt(map.likeCount) ?? 0,
    replyCount: asInt(map.replyCount) ?? 0,
    episodeNum: asInt(map.episodeNum) ?? 0,
    floorNumber: asInt(map.floorNumber) ?? 0,
    createdAt,
    updatedAt: asInt(map.updatedAt) ?? createdAt,
    liked: asBool(map.voteStatus) || asBool(map.liked),
    isTop: asBool(map.isTop),
    isDeleted: false,
    isVip: asBool(map.isVip),
    isSelf: asBool(map.isSelf),
    // 线上字段叫 reportableTarget，旧包可能叫 canReport，两个都认。
    canReport: asBool(map.canReport) || asBool(map.reportableTarget),
    canBlock: asBool(map.canBlock),
    authorType: asString(map.authorType) ?? '',
    children,
  };
}

function danmakuFeedFromData(
  data: Record<string, unknown> | null,
): DanmakuFeed {
  const items: DanmakuItem[] = [];
  const seen = new Set<string>();
  for (const raw of asList(data?.list)) {
    const item = danmakuItemFromJson(raw);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  items.sort((a, b) => a.timeMs - b.timeMs);
  return {
    items,
    total: Math.max(items.length, asInt(data?.total) ?? items.length),
    poolKey: asString(data?.poolKey) ?? '',
  };
}

function danmakuItemFromJson(value: unknown): DanmakuItem | null {
  const map = asMap(value);
  if (!map) return null;
  const id = asIdString(map.id);
  const text = (asString(map.text) ?? '').trim();
  if (!id || !text) return null;
  const rawType = asInt(map.type) ?? 0;
  const type: DanmakuType = rawType === 1 ? 1 : rawType === 2 ? 2 : 0;
  return {
    id,
    text,
    timeMs: Math.max(0, asInt(map.time) ?? 0),
    type,
    color: normalizeDanmakuColor(asString(map.color)),
    author: asString(map.author) ?? '',
    likes: asInt(map.likes) ?? 0,
    fontSize: asInt(map.fontSize) ?? 0,
    isSelf: asBool(map.isSelf),
    canReport: asBool(map.canReport) || asBool(map.reportableTarget),
    canBlock: asBool(map.canBlock),
  };
}

/** 弹幕颜色统一成 #RRGGBB；8 位色按 ARGB 处理（线上可能是 #AARRGGBB）。 */
function normalizeDanmakuColor(value: string | null): string {
  const text = (value ?? '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(text)) return text.toUpperCase();
  if (/^#[0-9a-fA-F]{8}$/.test(text)) return `#${text.slice(3).toUpperCase()}`;
  return '#FFFFFF';
}

function asBool(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    return value === '1' || value.toLowerCase() === 'true';
  }
  return false;
}

/** 接口 ID 多数是字符串；数字则转字符串（大整数有精度风险，日历实测为字符串）。 */
function asIdString(value: unknown): string | null {
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(Math.trunc(value));
  }
  return null;
}

export function asMap(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asMapList(value: unknown): Record<string, unknown>[] {
  return asList(value)
    .map(asMap)
    .filter((v): v is Record<string, unknown> => !!v);
}

export function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function asInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string') {
    const n = Number.parseInt(value, 10);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

export function asDouble(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const n = Number.parseFloat(value);
    return Number.isNaN(n) ? 0 : n;
  }
  return 0;
}

/**
 * blob URL 里的 m3u8 不能作为相对地址的 base（浏览器会解析失败），
 * 所以分段和密钥统一改成绝对地址。
 */
function absoluteUrl(value: string): string {
  if (!value) return value;
  const href = (globalThis as { location?: { href?: string } }).location?.href;
  if (!href) return value;
  try {
    return new URL(value, href).href;
  } catch {
    return value;
  }
}

function asStringList(value: unknown): string[] {
  return asList(value)
    .map((v) => (typeof v === 'string' ? v : null))
    .filter((v): v is string => !!v);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
