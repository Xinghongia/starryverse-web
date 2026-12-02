/**
 * 动漫共和国接口协议库（TypeScript）。
 *
 * 用法：
 * ```ts
 * const client = new ApiClient({
 *   store: new LocalStorageStore('myuko:'),
 *   baseUrl: '/myuko', // Vite dev proxy 或自建反代
 * });
 * const api = new MyukoApi(client);
 * const modules = await api.videoModules(RECOMMEND_CATEGORY_ID);
 * ```
 */
export { ApiClient, ApiError, ApiResult, LocalStorageStore, MemoryStore, StorageKeys } from './api/api-client';
export type { ApiClientOptions, KeyValueStore } from './api/api-client';
export { ApiConfig } from './api/api-config';
export type { BootstrapSecrets } from './api/api-config';
export { MyukoApi, RECOMMEND_CATEGORY_ID, qualityHeight, videoSummaryFromJson } from './api/api';
export type {
  BrowseFilter,
  BrowsePage,
  CalendarDay,
  CalendarGroup,
  CalendarVideo,
  ChannelTab,
  CommentItem,
  CommentLikeState,
  CommentPage,
  CommentReportReason,
  CommentSort,
  DanmakuFeed,
  DanmakuItem,
  DanmakuMode,
  DanmakuSendResult,
  DanmakuType,
  DefaultAvatar,
  EmailWhitelistItem,
  FavoriteItem,
  FavoritePage,
  FilterDimension,
  FilterOption,
  HomeBanner,
  PasswordPolicy,
  PlayHistoryItem,
  PlayHistoryPage,
  PlaySource,
  PlayerSource,
  QualityList,
  QualityOption,
  RegisterOutcome,
  SearchPage,
  UserInfo,
  VerifyCodeResult,
  VideoDetail,
  VideoEpisode,
  VideoModule,
  VideoSummary,
} from './api/api';
export { SESSION_EVENT } from './api/session-events';
export { sessionDisplayName, sessionFromJson, sessionFromLoginData } from './api/session';
export type { Session } from './api/session';

export { bootstrapVersion, decryptBootstrap, decryptBootstrapConfig, deriveCandidates, parseBootstrap } from './protocol/bootstrap';
export type { BootstrapPayload } from './protocol/bootstrap';
export { desktopProfile, displayName as deviceDisplayName, randomDeviceId } from './protocol/device-profile';
export type { DeviceProfile } from './protocol/device-profile';
export * as esdkAlgo from './protocol/esdk-algo';
export { decrypt as esdkDecrypt, deriveCode, deriveDeviceKey, encrypt as esdkEncrypt } from './protocol/esdk-v3';
export { maesDecrypt, maesEncrypt, mbase64Decode, mbase64Encode, sign as fingerprintSign } from './protocol/fingerprint';
export { buildFingerprintHeaders } from './protocol/fingerprint-headers';
export { rsaPkcs1Encrypt } from './protocol/rsa';
export * from './protocol/int-utils';
