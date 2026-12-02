export type JsonObject = Record<string, unknown>;

export function asObject(value: unknown): JsonObject | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function str(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

export function int(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value);
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function splitTags(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((entry) => str(entry)).filter(Boolean);
  }
  const text = str(value);
  return text
    ? text
        .split(/[,，、]/)
        .map((entry) => entry.trim())
        .filter(Boolean)
    : [];
}

export interface FanqieBookCard {
  id: string;
  title: string;
  author: string;
  cover: string;
  abstract: string;
  category: string;
  creationStatus: number;
  wordNumber: number;
  readCount: string;
  score: string;
  rankScore: string;
  subInfo: string;
  lastChapterTitle: string;
  tags: string[];
  /** 番茄畅听的听书条目：上游 word_number 为 0，作者名带「（主播：…）」。 */
  isAudio: boolean;
}

/** 有声书作者字段会写成「原作者（主播：番茄畅听）」；展示时只留原作者。 */
export function cleanAuthorName(value: string): string {
  return value
    .replace(/\s*[（(]\s*主播\s*[:：][^）)]*[）)]\s*/g, '')
    .trim();
}

function hasNarrator(value: string): boolean {
  return /[（(]\s*主播\s*[:：]/.test(value);
}

export function isAudioBook(book: JsonObject, rawAuthor: string): boolean {
  if (str(book.genre) === '4') return true;
  if (hasNarrator(rawAuthor)) return true;
  const source = `${str(book.source)} ${str(book.media_name)}`;
  return source.includes('番茄畅听');
}

export function normalizeBookCard(value: unknown): FanqieBookCard | null {
  const book = asObject(value);
  if (!book) return null;
  const id = str(book.book_id) || str(book.id);
  const title = str(book.book_name) || str(book.title);
  if (!id || !title) return null;
  const tags = splitTags(book.tags);
  const rawAuthor =
    str(book.author) || str(asObject(book.author_info)?.user_name);
  return {
    id,
    title,
    author: cleanAuthorName(str(book.original_author) || rawAuthor),
    cover:
      str(book.detail_page_thumb_url) ||
      str(book.thumb_url) ||
      str(book.expand_thumb_url) ||
      str(book.cover),
    abstract: str(book.abstract) || str(book.book_abstract),
    category: splitTags(book.category)[0] || tags[0] || '',
    creationStatus: int(book.creation_status, -1),
    wordNumber: int(book.word_number) || int(book.word_count),
    readCount: str(book.read_count),
    score: str(book.score),
    rankScore: str(book.rank_score),
    subInfo: str(book.sub_info),
    lastChapterTitle: str(book.last_chapter_title),
    tags,
    isAudio: isAudioBook(book, rawAuthor),
  };
}

/**
 * 在首页/榜单的嵌套 cell 里递归找书：cell 可能直接带 `book_data`，
 * 也可能把书藏在下一层 `cell_data` 里。按 book_id 去重，保持出现顺序。
 */
export function collectBooks(
  node: unknown,
  depth = 0,
  seen = new Set<string>(),
): FanqieBookCard[] {
  if (depth > 10 || !node || typeof node !== 'object') return [];
  if (Array.isArray(node)) {
    return node.flatMap((child) => collectBooks(child, depth + 1, seen));
  }
  const object = node as JsonObject;
  const output: FanqieBookCard[] = [];
  const push = (value: unknown): void => {
    const card = normalizeBookCard(value);
    if (!card || seen.has(card.id)) return;
    seen.add(card.id);
    output.push(card);
  };
  const bookData = object.book_data;
  if (Array.isArray(bookData)) {
    for (const entry of bookData) push(entry);
  } else if (bookData && typeof bookData === 'object') {
    push(bookData);
  } else if (object.book_name && object.book_id) {
    push(object);
  }
  for (const [key, value] of Object.entries(object)) {
    if (key === 'book_data') continue;
    if (value && typeof value === 'object') {
      output.push(...collectBooks(value, depth + 1, seen));
    }
  }
  return output;
}
