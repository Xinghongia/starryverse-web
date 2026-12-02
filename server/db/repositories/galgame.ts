import type { DatabaseSync } from 'node:sqlite';

export interface GalgameSettings {
  enabled: boolean;
  ageConfirmedAt: number | null;
}

export function readGalgameSettings(
  db: DatabaseSync,
  userId: number,
): GalgameSettings {
  const row = db
    .prepare(
      `SELECT galgame_nsfw, galgame_age_confirmed_at
         FROM users WHERE id = ?`,
    )
    .get(userId) as
    | { galgame_nsfw: number; galgame_age_confirmed_at: number | null }
    | undefined;
  return {
    enabled: row?.galgame_nsfw === 1,
    ageConfirmedAt: row?.galgame_age_confirmed_at ?? null,
  };
}

export function updateGalgameSettings(
  db: DatabaseSync,
  userId: number,
  changes: { enabled?: boolean; ageConfirmedAt?: number },
): void {
  const sets: string[] = [];
  const values: (number | null)[] = [];
  if (changes.enabled !== undefined) {
    sets.push('galgame_nsfw = ?');
    values.push(changes.enabled ? 1 : 0);
  }
  if (changes.ageConfirmedAt !== undefined) {
    sets.push('galgame_age_confirmed_at = ?');
    values.push(changes.ageConfirmedAt);
  }
  if (!sets.length) return;
  sets.push('updated_at = ?');
  values.push(Date.now());
  values.push(userId);
  db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...values);
}
