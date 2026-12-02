// SPDX-License-Identifier: GPL-3.0-only
/**
 * chapter_view_template HTML 解析。
 * 参考 jm-web（GPL-3.0）的 lib/photo.js，按本项目返回结构改写。
 */

const MAX_CHAPTER_IMAGES = Math.min(
  10_000,
  Math.max(1, Number(process.env.JM_MAX_CHAPTER_IMAGES) || 2_000),
);

export interface JmChapterSource {
  albumId: string;
  scrambleId: number;
  speed: string;
  imghost: string;
  jmid: string;
  cache: string;
  images: string[];
}

function extractObject(html: string, name: string): string | null {
  const match = new RegExp(`(?:const|var)\\s+${name}\\s*=\\s*`).exec(html);
  if (!match) return null;
  let index = match.index + match[0].length;
  while (index < html.length && /\s/.test(html[index]!)) index += 1;
  if (html[index] !== '{') return null;
  const start = index;
  let depth = 0;
  let inString: string | null = null;
  let escaped = false;
  for (; index < html.length; index += 1) {
    const char = html[index]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === inString) inString = null;
    } else if (char === '"' || char === "'") {
      inString = char;
    } else if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (!depth) return html.slice(start, index + 1);
    }
  }
  return null;
}

/** 单引号转双引号、无引号键名补引号、去掉尾逗号。 */
function lenientParse(text: string | null): Record<string, unknown> | null {
  if (!text) return null;
  let out = '';
  let inString: string | null = null;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (inString) {
      if (escaped) {
        out += char;
        escaped = false;
        continue;
      }
      if (char === '\\') {
        out += char;
        escaped = true;
        continue;
      }
      if (char === inString) {
        inString = null;
        out += '"';
        continue;
      }
      if (inString === "'" && char === '"') {
        out += '\\"';
        continue;
      }
      out += char;
      continue;
    }
    if (char === '"' || char === "'") {
      inString = char;
      out += '"';
      continue;
    }
    if (char === '{' || char === ',') {
      let next = index + 1;
      while (next < text.length && /\s/.test(text[next]!)) next += 1;
      if (char === ',' && (text[next] === '}' || text[next] === ']')) {
        index = next - 1;
        continue;
      }
      out += char;
      const keyMatch = /^[A-Za-z_$][\w$]*/.exec(text.slice(next));
      if (keyMatch) {
        let keyEnd = next + keyMatch[0].length;
        while (keyEnd < text.length && /\s/.test(text[keyEnd]!)) keyEnd += 1;
        if (text[keyEnd] === ':') {
          out += `${text.slice(index + 1, next)}"${keyMatch[0]}"`;
          index = keyEnd - 1;
          continue;
        }
      }
      continue;
    }
    out += char;
  }
  try {
    const parsed: unknown = JSON.parse(out);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function parseJmChapterHtml(html: string): JmChapterSource {
  const result = lenientParse(extractObject(html, 'result'));
  const config = lenientParse(extractObject(html, 'config'));
  const images: string[] = [];
  const rawImages = result?.images;
  if (Array.isArray(rawImages)) {
    if (rawImages.length > MAX_CHAPTER_IMAGES) {
      throw new Error(`章节图片数量超过 ${MAX_CHAPTER_IMAGES} 张上限`);
    }
    for (const item of rawImages) {
      const name = typeof item === 'string'
        ? item
        : item && typeof item === 'object' && !Array.isArray(item)
          ? String(
              (item as Record<string, unknown>).name ??
                (item as Record<string, unknown>).path ??
                (item as Record<string, unknown>).filename ??
                '',
            )
          : '';
      const clean = name.trim();
      // oxlint-disable-next-line no-control-regex
      if (!clean || clean.length > 512 || /[\u0000-\u001f\u007f]/.test(clean)) {
        continue;
      }
      images.push(clean);
    }
  }

  const albumMatch = /var\s+aid\s*=\s*(\d+)\s*;/.exec(html);
  const scrambleMatch = /var\s+scramble_id\s*=\s*(\d+)\s*;/.exec(html);
  const speedMatch = /var\s+speed\s*=\s*'([^']*)'/.exec(html);
  const imghost = typeof config?.imghost === 'string' ? config.imghost : '';
  const jmid = typeof config?.jmid === 'string' ? config.jmid : '';
  const cache = typeof config?.cache === 'string' ? config.cache : '';
  if (!images.length || !imghost || !jmid) {
    throw new Error('解析 JM 章节失败（上游可能返回了异常页面）');
  }
  return {
    albumId: albumMatch?.[1] ?? '',
    scrambleId: Number(scrambleMatch?.[1] ?? 0) || 0,
    speed: speedMatch?.[1] ?? '',
    imghost,
    jmid,
    cache,
    images,
  };
}
