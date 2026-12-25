import { BAREM_STATUS_LABELS, SKILL_LABELS, type ReportDto } from '@lab-fourt/shared';

/** good: đạt yêu cầu trở lên; improve: nên thử cách khác; note: chưa chấm mức; alert: cần giảng viên xem */
export type NoteTone = 'good' | 'improve' | 'note' | 'alert';

export interface TurnNote {
  label: string;
  tone: NoteTone;
  level: number | null;
  quote: string;
  rationale: string;
  tip: string | null;
}

const toneOf = (level: number | null): NoteTone => (level === null ? 'note' : level >= 3 ? 'good' : 'improve');

/**
 * Gom nhận xét của báo cáo theo từng lượt nói, để đọc ngay cạnh câu được nhận xét.
 * Chỉ dùng dẫn chứng máy chủ đã đối chiếu với hội thoại, không tự suy ra nhận xét mới.
 */
export const annotate = (report: ReportDto): Map<number, TurnNote[]> => {
  const turns = new Map<number, TurnNote[]>();
  const add = (evidence: readonly { seq: number | null; quote: string }[], note: Omit<TurnNote, 'quote'>) => {
    for (const { seq, quote } of evidence) {
      if (seq === null) continue;
      const list = turns.get(seq) ?? [];
      // Một tiêu chí có thể trích hai đoạn của cùng một lượt: chỉ hiện nhận xét một lần
      if (!list.some((n) => n.label === note.label)) turns.set(seq, [...list, { ...note, quote }]);
    }
  };
  if (report.status !== 'READY') return turns;
  // Điều cần chú ý đứng trước, điều đã làm tốt đứng sau
  const sorted = () => {
    const order: NoteTone[] = ['alert', 'improve', 'good', 'note'];
    turns.forEach((list) => list.sort((a, b) => order.indexOf(a.tone) - order.indexOf(b.tone)));
    return turns;
  };
  if (report.rubric) {
    for (const w of report.rubric.severeWarnings) add(w.evidence, { label: w.label, tone: 'alert', level: null, rationale: w.reason, tip: null });
    for (const c of report.rubric.criteria) {
      const status = c.lecturerStatus ?? c.status;
      const level = status === 'NOT_APPLICABLE' || status === 'INSUFFICIENT_DATA' ? null : (c.lecturerLevel ?? c.level);
      add(c.evidence, {
        label: c.name.replace(/^\d+\.\s*/, ''),
        tone: toneOf(level),
        level,
        rationale: c.lecturerNote || c.rationale || BAREM_STATUS_LABELS[status],
        tip: c.improvementSuggestion,
      });
    }
    return sorted();
  }
  for (const s of report.scores) {
    const level = s.lecturerLevel ?? s.level;
    add(s.evidence, { label: SKILL_LABELS[s.skill], tone: toneOf(level), level, rationale: s.lecturerNote || s.rationale || '', tip: null });
  }
  return sorted();
};

/** Cắt lời nói thành các đoạn, đánh dấu phần được trích. Không tìm thấy đúng nguyên văn thì để nguyên cả câu. */
export const highlight = (text: string, quotes: readonly string[]): { text: string; mark: boolean }[] => {
  const marked = new Uint8Array(text.length);
  const haystack = text.toLocaleLowerCase('vi');
  // Chuỗi đổi độ dài khi chuyển chữ thường thì vị trí không còn khớp, bỏ qua tô sáng
  if (haystack.length === text.length) {
    for (const q of quotes) {
      const needle = q.trim().toLocaleLowerCase('vi');
      const at = needle ? haystack.indexOf(needle) : -1;
      if (at >= 0) marked.fill(1, at, at + needle.length);
    }
  }
  const parts: { text: string; mark: boolean }[] = [];
  for (let i = 0; i < text.length; ) {
    let j = i;
    while (j < text.length && marked[j] === marked[i]) j++;
    parts.push({ text: text.slice(i, j), mark: marked[i] === 1 });
    i = j;
  }
  return parts;
};
