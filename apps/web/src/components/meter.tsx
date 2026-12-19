import { PEDAGOGY_LEVELS, SKILL_LEVELS } from '@lab-fourt/shared';

/** Thang 4 mức của rubric. null là chưa đủ dữ liệu (FR-RPT-04). pedagogy: dùng tên mức của phòng sư phạm. */
export const Meter = ({ level, compact, pedagogy }: { level: number | null | undefined; compact?: boolean; pedagogy?: boolean }) => {
  const label = (l: number) => (pedagogy ? PEDAGOGY_LEVELS : SKILL_LEVELS)[l as keyof typeof SKILL_LEVELS];
  return (
  <span className="meter" aria-label={level ? `Mức ${level}: ${label(level)}` : 'Chưa đủ dữ liệu'}>
    <span className="bars" aria-hidden>
      {[1, 2, 3, 4].map((i) => (
        <i key={i} className={level && i <= level ? `on l${level}` : ''} />
      ))}
    </span>
    {!compact && <span className="lv">{level ? `${level}. ${label(level)}` : 'Chưa đủ dữ liệu'}</span>}
  </span>
  );
};
