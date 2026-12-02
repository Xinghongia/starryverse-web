import { useCallback, useEffect, useRef } from 'react';
import type { CommentItem, CommentSort } from '../../../lib/myuko';
import { useCommentPager } from './useCommentPager';
import { replyTargetIds } from './useComments';

export function useReplies({
  videoId,
  root,
  episodeNum,
  onReplyCountChange,
}: {
  videoId: string;
  root: CommentItem;
  episodeNum: number;
  onReplyCountChange: (delta: number) => void;
}) {
  const episodeRef = useRef(episodeNum);
  useEffect(() => {
    episodeRef.current = episodeNum;
  }, [episodeNum]);

  const fetchPage = useCallback(
    async (page: number, sort: CommentSort) => {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      return myukoApi.commentReplies({ rootId: root.id, page, sort, pageSize: 20 });
    },
    [root.id],
  );
  const pager = useCommentPager(fetchPage, root.id);

  const post = async (content: string, target: CommentItem) => {
    const { myukoApi } = await import('../../../lib/myuko/browser');
    const item = await myukoApi.commentCreate({
      videoId,
      episodeNum: Math.max(1, episodeRef.current),
      content,
      ...replyTargetIds(target),
    });
    if (item) pager.insertPosted(item);
    else pager.refresh();
    onReplyCountChange(1);
    return item;
  };

  const remove = async (item: CommentItem) => {
    await pager.removeItem(item);
    onReplyCountChange(-1);
  };

  return { ...pager, post, remove };
}
