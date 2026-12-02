import { useCallback, useEffect, useRef } from 'react';
import type { CommentItem, CommentSort } from '../../../lib/myuko';
import { useCommentPager } from './useCommentPager';

export function useComments(videoId: string, episodeNum: number) {
  const episodeRef = useRef(episodeNum);
  useEffect(() => {
    episodeRef.current = episodeNum;
  }, [episodeNum]);

  const fetchPage = useCallback(
    async (page: number, sort: CommentSort) => {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      return myukoApi.commentList({ videoId, page, sort, pageSize: 10 });
    },
    [videoId],
  );
  const pager = useCommentPager(fetchPage, videoId);

  const post = async (content: string, target: CommentItem | null) => {
    const { myukoApi } = await import('../../../lib/myuko/browser');
    const ids = target
      ? replyTargetIds(target)
      : {
          parentId: '0',
          rootId: '0',
          replyToUserId: '0',
          replyToCommentId: '0',
        };
    const item = await myukoApi.commentCreate({
      videoId,
      episodeNum: Math.max(1, episodeRef.current),
      content,
      ...ids,
    });
    if (target) {
      pager.noteReplyAdded(target.id);
    } else if (item) {
      pager.insertPosted(item);
    } else {
      pager.refresh();
    }
    return item;
  };

  return { ...pager, post };
}

/** 回复时提交的四个目标 ID；顶层评论的 rootId 为 "0" 时用自身。 */
export function replyTargetIds(target: CommentItem) {
  return {
    parentId: target.id,
    rootId: target.rootId && target.rootId !== '0' ? target.rootId : target.id,
    replyToUserId: target.userId || '0',
    replyToCommentId: target.id,
  };
}
