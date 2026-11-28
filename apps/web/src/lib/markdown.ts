/**
 * Bộ đọc Markdown tối giản cho bảng chấm chi tiết do AI trả (docs/tich-hop/barem-markdown.md).
 * Hỗ trợ tiêu đề, đoạn văn, danh sách, trích dẫn, đường kẻ và bảng kiểu GFM; trong dòng có đậm, nghiêng, mã, xuống dòng <br>.
 * Không sinh HTML: kết quả là cây dữ liệu để React dựng, mọi thẻ HTML khác hiện nguyên văn nên không chèn được mã.
 */

export type Align = 'left' | 'center' | 'right' | null;

export type MdBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; start: number; items: string[] }
  | { type: 'quote'; text: string }
  | { type: 'hr' }
  | { type: 'table'; header: string[]; align: Align[]; rows: string[][] };

export type MdInline =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: MdInline[] }
  | { type: 'em'; children: MdInline[] }
  | { type: 'code'; value: string }
  | { type: 'br' };

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const BULLET = /^\s*[-*+•]\s+(.*)$/;
const ORDERED = /^\s*(\d{1,4})[.)]\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** Tách một dòng bảng thành các ô, giữ được dấu | đã thoát bằng \| */
export const splitRow = (line: string): string[] => {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
};

const alignOf = (cell: string): Align => {
  const c = cell.trim();
  const l = c.startsWith(':');
  const r = c.endsWith(':');
  return l && r ? 'center' : r ? 'right' : l ? 'left' : null;
};

const isTableStart = (lines: string[], i: number) =>
  lines[i]!.includes('|') && i + 1 < lines.length && SEPARATOR.test(lines[i + 1]!) && lines[i + 1]!.includes('-');

const startsBlock = (lines: string[], i: number) => {
  const l = lines[i]!;
  return HEADING.test(l) || HR.test(l) || BULLET.test(l) || ORDERED.test(l) || QUOTE.test(l) || isTableStart(lines, i);
};

export const parseMarkdown = (source: string): MdBlock[] => {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MdBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      blocks.push({ type: 'heading', level: h[1]!.length, text: h[2]! });
      i++;
      continue;
    }
    if (isTableStart(lines, i)) {
      const header = splitRow(line);
      const align = splitRow(lines[i + 1]!).map(alignOf);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i]!.trim() && lines[i]!.includes('|')) {
        const cells = splitRow(lines[i]!);
        // Thiếu ô thì bù trống, thừa ô thì bỏ, để bảng luôn thẳng cột
        rows.push(header.map((_, k) => cells[k] ?? ''));
        i++;
      }
      blocks.push({ type: 'table', header, align: header.map((_, k) => align[k] ?? null), rows });
      continue;
    }
    if (HR.test(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }
    if (QUOTE.test(line)) {
      const parts: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i]!)) {
        parts.push(QUOTE.exec(lines[i]!)![1]!);
        i++;
      }
      blocks.push({ type: 'quote', text: parts.join(' ').trim() });
      continue;
    }
    const firstOrdered = ORDERED.exec(line);
    if (firstOrdered || BULLET.test(line)) {
      const ordered = !!firstOrdered;
      const re = ordered ? ORDERED : BULLET;
      const items: string[] = [];
      while (i < lines.length) {
        const l = lines[i]!;
        const m = re.exec(l);
        if (m) items.push((ordered ? m[2] : m[1])!.trim());
        // Dòng thụt lề ngay sau một mục là phần tiếp của mục đó
        else if (l.trim() && /^\s+/.test(l) && items.length && !startsBlock(lines, i)) items[items.length - 1] += ` ${l.trim()}`;
        else break;
        i++;
      }
      blocks.push({ type: 'list', ordered, start: ordered ? Number(firstOrdered![1]) : 1, items });
      continue;
    }
    const parts: string[] = [];
    while (i < lines.length && lines[i]!.trim() && (parts.length === 0 || !startsBlock(lines, i))) {
      parts.push(lines[i]!.trim());
      i++;
    }
    blocks.push({ type: 'paragraph', text: parts.join(' ') });
  }
  return blocks;
};

const BR = /^<br\s*\/?>/i;

/** Đọc phần trong dòng: **đậm**, __đậm__, *nghiêng*, _nghiêng_, `mã`, <br>, ký tự thoát bằng \ */
export const parseInline = (text: string): MdInline[] => {
  const out: MdInline[] = [];
  let buf = '';
  const flush = () => {
    if (buf) out.push({ type: 'text', value: buf });
    buf = '';
  };
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const ch = text[i]!;
    if (ch === '\\' && i + 1 < text.length && /[\\`*_|<>#[\]()-]/.test(text[i + 1]!)) {
      buf += text[i + 1];
      i += 2;
      continue;
    }
    const br = BR.exec(rest);
    if (br) {
      flush();
      out.push({ type: 'br' });
      i += br[0].length;
      continue;
    }
    if (ch === '`') {
      const end = text.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: 'code', value: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if ((ch === '*' || ch === '_') && text[i + 1] === ch) {
      const mark = ch + ch;
      const end = text.indexOf(mark, i + 2);
      if (end > i + 2) {
        flush();
        out.push({ type: 'strong', children: parseInline(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    if (ch === '*' || ch === '_') {
      // Dấu _ giữa chữ (ten_bien) không phải nghiêng
      const prev = text[i - 1];
      const openOk = text[i + 1] && text[i + 1] !== ' ' && (ch === '*' || !prev || !/[\p{L}\p{N}]/u.test(prev));
      const end = openOk ? text.indexOf(ch, i + 1) : -1;
      if (end > i + 1 && text[end - 1] !== ' ') {
        flush();
        out.push({ type: 'em', children: parseInline(text.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }
    buf += ch;
    i++;
  }
  flush();
  return out;
};

/** Chữ thuần của một đoạn trong dòng, dùng để so khớp nội dung ô (trạng thái, mức) */
export const plainText = (text: string): string =>
  parseInline(text)
    .map(function walk(n: MdInline): string {
      return n.type === 'text' || n.type === 'code' ? n.value : n.type === 'br' ? ' ' : n.children.map(walk).join('');
    })
    .join('')
    .trim();
