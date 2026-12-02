import type { DatabaseSync } from 'node:sqlite';

export interface GallerySettings {
  enabled: boolean;
  ageConfirmedAt: number | null;
}

export function readGallerySettings(
  db: DatabaseSync,
  userId: number,
): GallerySettings {
  const row = db
    .prepare(
      `SELECT gallery_nsfw, gallery_age_confirmed_at
         FROM users WHERE id = ?`,
    )
    .get(userId) as
    | { gallery_nsfw: number; gallery_age_confirmed_at: number | null }
    | undefined;
  return {
    enabled: row?.gallery_nsfw === 1,
    ageConfirmedAt: row?.gallery_age_confirmed_at ?? null,
  };
}

export function updateGallerySettings(
  db: DatabaseSync,
  userId: number,
  changes: { enabled?: boolean; ageConfirmedAt?: number },
): void {
  const sets: string[] = [];
  const values: (number | null)[] = [];
  if (changes.enabled !== undefined) {
    sets.push('gallery_nsfw = ?');
    values.push(changes.enabled ? 1 : 0);
  }
  if (changes.ageConfirmedAt !== undefined) {
    sets.push('gallery_age_confirmed_at = ?');
    values.push(changes.ageConfirmedAt);
  }
  if (!sets.length) return;
  sets.push('updated_at = ?');
  values.push(Date.now());
  values.push(userId);
  db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...values);
}
