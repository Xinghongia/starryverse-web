/** 文库8 详情页的字数自带“字”，列表卡片的字数可能没有。 */
export function formatLightNovelWordCount(value: string): string {
  const text = value.trim();
  if (!text) return '';
  return text.endsWith('字') ? text : `${text}字`;
}
