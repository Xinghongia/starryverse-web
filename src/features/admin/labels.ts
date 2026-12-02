export const ACTION_LABELS: Record<string, string> = {
  'auth.register': '注册账号',
  'auth.login': '登录',
  'auth.login_failed': '登录失败',
  'auth.logout': '退出登录',
  'auth.password_change': '修改密码',
  'auth.session_revoke': '下线设备',
  'profile.update': '修改个人资料',
  'profile.avatar_update': '更新头像',
  'profile.avatar_remove': '移除头像',
  'invite.create': '生成邀请码',
  'invite.redeem': '使用邀请码',
  'invite.revoke': '撤销邀请码',
  'admin.bootstrap': '初始化管理员',
  'admin.user_create': '新增用户',
  'admin.user_update': '修改用户',
  'admin.user_delete': '删除用户',
  'admin.user_batch': '批量操作用户',
  'admin.user_reset_password': '重置密码',
  'admin.user_sessions_revoke': '强制下线',
  'admin.collection_view': '查看云端数据',
  'admin.collection_delete': '删除云端数据',
  'admin.invite_update': '修改邀请码',
  'admin.invite_delete': '删除邀请码',
  'admin.invite_batch': '批量操作邀请码',
  'admin.logs_export': '导出日志',
  'admin.logs_cleanup': '清理日志',
  'admin.fanqie_device_replace': '更换番茄设备',
  'admin.binding_reveal': '查看上游凭据',
  'myuko.link': '绑定动漫共和国',
  'myuko.unlink': '解绑动漫共和国',
  'myuko.credentials_save': '保存动漫共和国账号密码',
  'myuko.credentials_delete': '删除动漫共和国账号密码',
  'jm.link': '绑定 JM',
  'jm.unlink': '解绑 JM',
  'jm.credentials_save': '保存 JM 账号密码',
  'jm.credentials_delete': '删除 JM 账号密码',
  'jm.web_register_start': 'JM 官网注册验证码',
  'jm.web_register_submit': 'JM 官网注册',
  'jm.web_recover': 'JM 找回密码',
  'wenku8.service_login': '登录文库8 服务账号',
  'wenku8.service_verify': '验证文库8 服务账号',
  'wenku8.service_clear': '清除文库8 服务账号',
  'wenku8.link': '绑定文库8 账号',
  'wenku8.unlink': '解绑文库8 账号',
  'wenku8.credentials_save': '保存文库8 账号密码',
  'wenku8.credentials_delete': '删除文库8 账号密码',
  'wenku8.register': '注册文库8 账号',
  'wenku8.recover': '文库8 找回密码',
  'wenku8.settings_update': '修改文库8 写回设置',
  'wenku8.writeback': '写回文库8 书架',
  'wenku8.import_shelf': '导入文库8 官方书架',
  'wenku8.official_shelf_remove': '删除文库8 官方书架条目',
};

export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export function formatAdminTime(value: number | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatAdminDate(value: number | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('zh-CN');
}

export type SessionDeviceKind = 'desktop' | 'mobile' | 'tablet';

/** 把冗长的 UA 压成「Chrome · Windows」这种可读设备名。 */
export function describeUserAgent(userAgent: string): {
  name: string;
  kind: SessionDeviceKind;
} {
  const ua = userAgent || '';
  let browser = '未知浏览器';
  if (/HeadlessChrome/i.test(ua)) browser = 'Chrome（无头）';
  else if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Chrome\//i.test(ua) || /CriOS\//i.test(ua)) browser = 'Chrome';
  else if (/Version\/.*Safari\//i.test(ua)) browser = 'Safari';
  else if (/MSIE|Trident/i.test(ua)) browser = 'IE';

  let system = '';
  let kind: SessionDeviceKind = 'desktop';
  if (/Android/i.test(ua)) {
    system = 'Android';
    kind = /Tablet/i.test(ua) ? 'tablet' : 'mobile';
  } else if (/iPhone|iPod/i.test(ua)) {
    system = 'iOS';
    kind = 'mobile';
  } else if (/iPad/i.test(ua)) {
    system = 'iPadOS';
    kind = 'tablet';
  } else if (/Windows NT/i.test(ua)) {
    system = 'Windows';
  } else if (/Mac OS X/i.test(ua)) {
    system = 'macOS';
  } else if (/CrOS/i.test(ua)) {
    system = 'ChromeOS';
  } else if (/Linux/i.test(ua)) {
    system = 'Linux';
  }

  return {
    name: system ? `${browser} · ${system}` : browser,
    kind,
  };
}

export function formatSessionIp(ip: string): string {
  const value = (ip || '').trim();
  if (!value) return '未知 IP';
  if (
    value === '::1' ||
    value === '127.0.0.1' ||
    value === '::ffff:127.0.0.1'
  ) {
    return '本机';
  }
  return value;
}

export const ROLE_LABELS = { admin: '管理员', user: '普通用户' } as const;
export const STATUS_LABELS = { active: '正常', disabled: '已停用' } as const;
export const INVITE_STATUS_LABELS = {
  unused: '未使用',
  used: '已使用',
  expired: '已过期',
  revoked: '已撤销',
} as const;
