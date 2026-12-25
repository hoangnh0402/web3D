import { skillsFor, type Activity, type ProgressEntry, type SkillCode } from '@lab-fourt/shared';

/** Số phiên gần nhất được vẽ; nhiều hơn thì các điểm dính vào nhau */
export const MAX_POINTS = 12;

export interface SkillTrend {
  skill: SkillCode;
  /** Mức theo thứ tự phiên, null là phiên đó chưa đủ dữ liệu */
  levels: (number | null)[];
  latest: number | null;
  /** Chênh lệch giữa lần gần nhất và lần đầu có mức. null khi chưa đủ hai lần. */
  change: number | null;
}

export interface Progress {
  sessions: ProgressEntry[];
  trends: SkillTrend[];
  /** Kỹ năng nên luyện tiếp: trung bình ba lần gần nhất thấp nhất và chưa vững ở mức 3 */
  focus: SkillCode | null;
}

/** Phiên quá ngắn, không kỹ năng nào đủ dữ liệu, thì không chiếm chỗ trên biểu đồ */
export const progressOf = (entries: readonly ProgressEntry[], activity: Activity): Progress => {
  const sessions = entries.filter((e) => e.activity === activity && e.levels.some((l) => l.level !== null)).slice(-MAX_POINTS);
  const trends = skillsFor(activity).map((skill): SkillTrend => {
    const levels = sessions.map((s) => s.levels.find((l) => l.skill === skill)?.level ?? null);
    const known = levels.filter((l): l is number => l !== null);
    return { skill, levels, latest: known.at(-1) ?? null, change: known.length > 1 ? known.at(-1)! - known[0]! : null };
  });
  const recent = trends
    .map((t) => ({ skill: t.skill, known: t.levels.filter((l): l is number => l !== null).slice(-3) }))
    .filter((t) => t.known.length)
    .map((t) => ({ skill: t.skill, mean: t.known.reduce((a, b) => a + b, 0) / t.known.length }))
    .sort((a, b) => a.mean - b.mean)[0];
  return { sessions, trends, focus: recent && recent.mean < 3 ? recent.skill : null };
};
