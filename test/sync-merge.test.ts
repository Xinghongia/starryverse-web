import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../server/db/database.js';
import {
  applyCollectionChange,
  countCollectionsForUser,
  enforceCollectionCaps,
  listCollectionChanges,
  purgeOldTombstones,
} from '../server/db/repositories/collections.js';
import { createUser } from '../server/db/repositories/users.js';

const tempDirs: string[] = [];
const databases: ReturnType<typeof openDatabase>[] = [];

function setup(): { db: ReturnType<typeof openDatabase>; userId: number } {
  const dir = mkdtempSync(path.join(tmpdir(), 'anime-republic-sync-'));
  tempDirs.push(dir);
  const db = openDatabase(path.join(dir, 'app.sqlite'));
  databases.push(db);
  const user = createUser(db, {
    username: 'sync-user',
    usernameNorm: 'sync-user',
    nickname: '同步测试',
    passwordHash: 'scrypt$fake',
  });
  return { db, userId: user.id };
}

afterEach(() => {
  for (const db of databases.splice(0)) db.close();
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('云端集合合并', () => {
  it('漫画收藏和历史按时间合并，删除后旧数据不复活', () => {
    const { db, userId } = setup();
    const favorite = {
      kind: 'manga_favorites' as const,
      key: '1216570',
      payload: { albumId: '1216570', title: '漫画' },
    };
    expect(
      applyCollectionChange(db, userId, {
        ...favorite,
        updatedAt: 1000,
        deleted: false,
      }),
    ).toBe(true);
    expect(countCollectionsForUser(db, userId).manga_favorites).toBe(1);

    expect(
      applyCollectionChange(db, userId, {
        kind: 'manga_history',
        key: '1216570',
        updatedAt: 2000,
        deleted: false,
        payload: {
          albumId: '1216570',
          chapterId: '11',
          chapterIndex: 1,
          page: 5,
          updatedAt: 2000,
        },
      }),
    ).toBe(true);
    // 同一时间的历史平局取章节/页数更大者。
    expect(
      applyCollectionChange(db, userId, {
        kind: 'manga_history',
        key: '1216570',
        updatedAt: 2000,
        deleted: false,
        payload: {
          albumId: '1216570',
          chapterId: '11',
          chapterIndex: 1,
          page: 3,
          updatedAt: 2000,
        },
      }),
    ).toBe(false);
    expect(
      applyCollectionChange(db, userId, {
        kind: 'manga_history',
        key: '1216570',
        updatedAt: 2000,
        deleted: false,
        payload: {
          albumId: '1216570',
          chapterId: '12',
          chapterIndex: 2,
          page: 1,
          updatedAt: 2000,
        },
      }),
    ).toBe(true);

    applyCollectionChange(db, userId, {
      ...favorite,
      updatedAt: 3000,
      deleted: true,
      payload: null,
    });
    expect(countCollectionsForUser(db, userId).manga_favorites).toBe(0);
    // 删除之后更旧的导入不能复活。
    expect(
      applyCollectionChange(db, userId, {
        ...favorite,
        updatedAt: 2500,
        deleted: false,
      }),
    ).toBe(false);
    expect(
      applyCollectionChange(db, userId, {
        ...favorite,
        updatedAt: 4000,
        deleted: false,
      }),
    ).toBe(true);
    expect(countCollectionsForUser(db, userId).manga_favorites).toBe(1);
  });

  it('新时间胜、删除胜、旧数据不复活、后写可以重新出现', () => {
    const { db, userId } = setup();
    const base = {
      kind: 'shelf' as const,
      key: 'novel:1',
      payload: { title: '第一版' },
    };
    applyCollectionChange(db, userId, { ...base, updatedAt: 1000, deleted: false });
    applyCollectionChange(db, userId, {
      ...base,
      updatedAt: 2000,
      deleted: false,
      payload: { title: '第二版' },
    });
    expect(countCollectionsForUser(db, userId).shelf).toBe(1);

    applyCollectionChange(db, userId, {
      ...base,
      updatedAt: 3000,
      deleted: true,
      payload: null,
    });
    expect(countCollectionsForUser(db, userId).shelf).toBe(0);

    // 旧设备带着 2000 的活动记录回来，不能把 3000 的删除覆盖掉。
    applyCollectionChange(db, userId, {
      ...base,
      updatedAt: 2000,
      deleted: false,
      payload: { title: '旧设备' },
    });
    const tombstone = listCollectionChanges(db, userId, 0, 100).items.find(
      (item) => item.key === 'novel:1',
    );
    expect(tombstone?.deleted).toBe(true);

    // 用户在删除后又重新加入，时间更新，允许复活。
    applyCollectionChange(db, userId, {
      ...base,
      updatedAt: 4000,
      deleted: false,
      payload: { title: '重新加入' },
    });
    const revived = listCollectionChanges(db, userId, 0, 100).items.find(
      (item) => item.key === 'novel:1',
    );
    expect(revived?.deleted).toBe(false);
    expect(revived?.payload).toMatchObject({ title: '重新加入' });
  });

  it('平局时删除胜，历史/进度取更大进度', () => {
    const { db, userId } = setup();
    applyCollectionChange(db, userId, {
      kind: 'anime_history',
      key: 'video:1',
      updatedAt: 1000,
      deleted: false,
      payload: { videoName: '动画', positionMs: 5000 },
    });
    applyCollectionChange(db, userId, {
      kind: 'anime_history',
      key: 'video:1',
      updatedAt: 1000,
      deleted: false,
      payload: { videoName: '动画', positionMs: 9000 },
    });
    const history = listCollectionChanges(db, userId, 0, 100).items.find(
      (item) => item.key === 'video:1',
    );
    expect(history?.payload).toMatchObject({ positionMs: 9000 });

    applyCollectionChange(db, userId, {
      kind: 'novel_progress',
      key: 'book:1',
      updatedAt: 1000,
      deleted: false,
      payload: { bookTitle: '小说', index: 2 },
    });
    applyCollectionChange(db, userId, {
      kind: 'novel_progress',
      key: 'book:1',
      updatedAt: 1000,
      deleted: false,
      payload: { bookTitle: '小说', index: 5 },
    });
    const progress = listCollectionChanges(db, userId, 0, 100).items.find(
      (item) => item.key === 'book:1',
    );
    expect(progress?.payload).toMatchObject({ index: 5 });

    applyCollectionChange(db, userId, {
      kind: 'novel_progress',
      key: 'book:1',
      updatedAt: 1000,
      deleted: true,
      payload: null,
    });
    const deleted = listCollectionChanges(db, userId, 0, 100).items.find(
      (item) => item.key === 'book:1',
    );
    expect(deleted?.deleted).toBe(true);

    applyCollectionChange(db, userId, {
      kind: 'audio_progress',
      key: 'audio:1',
      updatedAt: 1000,
      deleted: false,
      payload: { title: '听书', chapterId: 'c1', index: 1 },
    });
    applyCollectionChange(db, userId, {
      kind: 'audio_progress',
      key: 'audio:1',
      updatedAt: 1000,
      deleted: false,
      payload: { title: '听书', chapterId: 'c3', index: 3 },
    });
    const audio = listCollectionChanges(db, userId, 0, 100).items.find(
      (item) => item.key === 'audio:1',
    );
    expect(audio?.payload).toMatchObject({ chapterId: 'c3', index: 3 });
  });

  it('超过上限时把最旧记录变成墓碑，旧墓碑会清理', () => {
    const { db, userId } = setup();
    for (let index = 0; index < 305; index += 1) {
      applyCollectionChange(db, userId, {
        kind: 'shelf',
        key: `novel:${index}`,
        updatedAt: 1000 + index,
        deleted: false,
        payload: { title: `书 ${index}` },
      });
    }
    enforceCollectionCaps(db, userId, 99_000);
    expect(countCollectionsForUser(db, userId).shelf).toBe(300);
    const changes = listCollectionChanges(db, userId, 0, 500).items;
    const deleted = changes.filter((item) => item.deleted);
    expect(deleted).toHaveLength(5);
    expect(deleted.map((item) => item.key)).toContain('novel:0');

    purgeOldTombstones(db, userId, 100_000_000_000);
    const afterPurge = listCollectionChanges(db, userId, 0, 500).items;
    expect(afterPurge.some((item) => item.deleted)).toBe(false);
  });
});
