/** 接口里的 updateSchedule 形如 `8#周三21:00更`，展示时只保留星期和时间。 */
export function formatSchedule(value: string): string {
  if (!value) return '更新中';
  const match = value.match(/^(\d+)\s*[#|]?\s*(周[一二三四五六日天])\s*(\d{1,2}:\d{2})/);
  if (match) return `${match[2]} ${match[3]}`;
  return value.replace(/更$/, '');
}
