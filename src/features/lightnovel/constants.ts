export const LIGHTNOVEL_LIBRARIES = [
  { id: '1', label: '电击文库' },
  { id: '2', label: '富士见文库' },
  { id: '3', label: '角川文库' },
  { id: '4', label: 'MF文库J' },
  { id: '5', label: 'Fami通文库' },
  { id: '6', label: 'GA文库' },
  { id: '7', label: 'HJ文库' },
  { id: '8', label: '一迅社' },
  { id: '9', label: '集英社' },
  { id: '10', label: '小学馆' },
  { id: '11', label: '讲谈社' },
  { id: '12', label: '少女文库' },
  { id: '13', label: '其他文库' },
  { id: '14', label: '游戏剧本' },
] as const;

export function libraryIdForCategory(category: string): string {
  return (
    LIGHTNOVEL_LIBRARIES.find((item) => item.label === category)?.id ?? ''
  );
}
