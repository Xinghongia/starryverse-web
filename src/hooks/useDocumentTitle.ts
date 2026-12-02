import { useEffect } from 'react';

const SITE_NAME = '漫天星';

export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE_NAME}` : `${SITE_NAME} · 放映室`;
  }, [title]);
}
