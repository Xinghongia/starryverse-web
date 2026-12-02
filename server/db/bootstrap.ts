import type { DatabaseSync } from 'node:sqlite';
import { hashPassword, passwordProblem } from '../auth/password.js';
import {
  normalizeUsername,
} from '../auth/validation.js';
import { writeAudit } from '../audit.js';
import {
  countAdmins,
  createUser,
  findUserByUsernameNorm,
  setUserRole,
} from './repositories/users.js';

/**
 * 空库首次启动时用环境变量建管理员；已有管理员时不动。
 * 没配置就明确警告，绝不生成默认密码。
 */
export async function ensureAdminUser(db: DatabaseSync): Promise<void> {
  if (countAdmins(db) > 0) return;

  const username = process.env.ADMIN_USERNAME?.trim() ?? '';
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!username || !password) {
    console.warn(
      '[auth] 没有管理员账号；请设置 ADMIN_USERNAME 和 ADMIN_PASSWORD 后重启，否则后台无法使用',
    );
    return;
  }

  const usernameNorm = normalizeUsername(username);
  if (!usernameNorm) {
    console.warn('[auth] ADMIN_USERNAME 不合法：只允许 2–24 位字母、数字、下划线');
    return;
  }

  const existing = findUserByUsernameNorm(db, usernameNorm);
  if (existing) {
    if (existing.role !== 'admin') {
      setUserRole(db, existing.id, 'admin');
      writeAudit(db, {
        actorUsername: 'system',
        action: 'admin.bootstrap',
        targetType: 'user',
        targetId: existing.id,
        metadata: { promoted: true },
      });
      console.info(`[auth] 已把已有用户 ${existing.username} 提升为管理员`);
    }
    return;
  }

  const problem = passwordProblem(password);
  if (problem) {
    console.warn(`[auth] ADMIN_PASSWORD 不符合要求：${problem}`);
    return;
  }

  const passwordHash = await hashPassword(password);
  const user = createUser(db, {
    username,
    usernameNorm,
    nickname: username,
    passwordHash,
    role: 'admin',
    mustChangePassword: true,
  });
  writeAudit(db, {
    actorUserId: user.id,
    actorUsername: user.username,
    action: 'admin.bootstrap',
    targetType: 'user',
    targetId: user.id,
    metadata: { created: true },
  });
  console.info(`[auth] 已创建管理员 ${user.username}，请登录后修改初始密码`);
}
