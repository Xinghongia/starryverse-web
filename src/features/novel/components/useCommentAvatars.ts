import { useEffect, useMemo, useRef, useState } from 'react';
import { getUserAvatars } from '../../../lib/fanqie/api';

/**
 * 段评/回复接口给的是 HEIC 头像，Chrome 解不了。按 userId 批量换成
 * 用户资料接口返回的 JPEG/PNG；失败就继续用原来的首字头像。
 */
export function useCommentAvatars(
  users: { userId?: string }[],
): Record<string, string> {
  const signature = useMemo(
    () =>
      [...new Set(users.map((user) => user.userId).filter(Boolean))]
        .sort()
        .join(','),
    [users],
  );
  const ids = useMemo(
    () =>
      signature
        ? signature.split(',').filter((id) => /^\d{1,32}$/.test(id))
        : [],
    [signature],
  );
  const [avatars, setAvatars] = useState<Record<string, string>>({});
  const requested = useRef(new Set<string>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const fresh = ids.filter((id) => !requested.current.has(id));
    if (!fresh.length) return;
    for (const id of fresh) requested.current.add(id);
    let cancelled = false;
    getUserAvatars(fresh)
      .then((map) => {
        if (cancelled || !mounted.current) return;
        setAvatars((current) => ({ ...current, ...map }));
      })
      .catch(() => {
        for (const id of fresh) requested.current.delete(id);
      });
    return () => {
      cancelled = true;
    };
  }, [ids]);

  return avatars;
}
