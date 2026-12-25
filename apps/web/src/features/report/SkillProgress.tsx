'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Target } from 'lucide-react';
import { ACTIVITIES, ACTIVITY_LABELS, PEDAGOGY_LEVELS, SKILL_LABELS, SKILL_LEVELS, type Activity, type ProgressEntry } from '@lab-fourt/shared';
import { Notice } from '@/components/ui';
import { useProgress } from '@/lib/reports';
import { fmtDateTime, libraryHref } from '@/lib/sessions';
import { progressOf, type SkillTrend } from './progress';

const levelText = (level: number, activity: Activity) => `${level}. ${(activity === 'PEDAGOGY' ? PEDAGOGY_LEVELS : SKILL_LEVELS)[level as 1 | 2 | 3 | 4]}`;
const changeText = (t: SkillTrend) =>
  t.change === null ? 'Cần thêm phiên để so sánh' : t.change === 0 ? 'Giữ nguyên so với phiên đầu' : `${t.change > 0 ? 'Tăng' : 'Giảm'} ${Math.abs(t.change)} mức so với phiên đầu`;

/** Đường mức 1 đến 4 qua các phiên. Điểm là liên kết tới báo cáo, rê chuột hoặc chuyển tiêu điểm thì hiện chi tiết. */
const Trend = ({ t, sessions, activity }: { t: SkillTrend; sessions: ProgressEntry[]; activity: Activity }) => {
  const x = (i: number) => (sessions.length === 1 ? 50 : (i / (sessions.length - 1)) * 100);
  const y = (level: number) => ((4 - level) / 3) * 100;
  const points = t.levels.flatMap((level, i) => (level === null ? [] : [{ i, level }]));
  return (
    <div className="trend">
      <div className="trend-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {[1, 2, 3, 4].map((l) => (
            <line key={l} className="grid" x1="0" x2="100" y1={y(l)} y2={y(l)} />
          ))}
          <polyline className="line" points={points.map((p) => `${x(p.i)},${y(p.level)}`).join(' ')} />
        </svg>
        {points.map((p) => {
          const s = sessions[p.i]!;
          return (
            <Link
              key={s.sessionId}
              href={`/student/history/${s.sessionId}`}
              className={`trend-dot ${x(p.i) > 60 ? 'right' : x(p.i) < 40 ? 'left' : ''}`}
              style={{ left: `${x(p.i)}%`, top: `${y(p.level)}%` }}
              aria-label={`${s.caseTitle}, ${fmtDateTime(s.endedAt)}: mức ${levelText(p.level, activity)}`}
            >
              <span className="tip" aria-hidden>
                <b>{levelText(p.level, activity)}</b>
                {s.caseTitle}
                <br />
                {fmtDateTime(s.endedAt)}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
};

/** Tiến bộ theo kỹ năng qua các phiên còn lưu, và kỹ năng nên luyện tiếp */
export const SkillProgress = () => {
  const progress = useProgress();
  const [picked, setPicked] = useState<Activity | null>(null);
  const entries = (progress.data ?? []).filter((e) => e.levels.some((l) => l.level !== null));
  if (!entries.length) return null;
  const available = ACTIVITIES.filter((a) => entries.some((e) => e.activity === a));
  const activity = picked ?? entries.at(-1)!.activity;
  const { sessions, trends, focus } = progressOf(entries, activity);
  const known = trends.filter((t) => t.latest !== null);
  const missing = trends.filter((t) => t.latest === null);
  return (
    <section className="panel stack" aria-label="Tiến bộ theo kỹ năng">
      <div className="panel-head">
        <div>
          <h2>Tiến bộ theo kỹ năng</h2>
          <p className="small muted">
            Mức 1 đến 4 qua {sessions.length} phiên gần nhất còn lưu, cũ ở bên trái. Mức do giảng viên chấm được ưu tiên hơn mức AI.
          </p>
        </div>
        {available.length > 1 && (
          <div className="chips" role="group" aria-label="Loại hoạt động">
            {available.map((a) => (
              <button key={a} type="button" className="chip" aria-pressed={activity === a} onClick={() => setPicked(a)}>
                {ACTIVITY_LABELS[a]}
              </button>
            ))}
          </div>
        )}
      </div>
      {focus && (
        <Notice icon={Target}>
          <div className="row between">
            <span>
              Nên luyện tiếp: <b style={{ fontWeight: 600 }}>{SKILL_LABELS[focus]}</b>, kỹ năng có mức thấp nhất trong các phiên gần đây.
            </span>
            <Link className="btn secondary sm" href={`${libraryHref(activity)}&ky-nang=${focus}`}>
              Chọn ca luyện kỹ năng này
            </Link>
          </div>
        </Notice>
      )}
      <div className="trend-grid">
        {known.map((t) => (
          <article key={t.skill}>
            <h3>{SKILL_LABELS[t.skill]}</h3>
            <p className="small">Gần nhất: {levelText(t.latest!, activity)}</p>
            <Trend t={t} sessions={sessions} activity={activity} />
            <p className="small muted">{changeText(t)}</p>
          </article>
        ))}
      </div>
      {!!missing.length && (
        <p className="small muted">Chưa đủ dữ liệu: {missing.map((t) => SKILL_LABELS[t.skill].toLocaleLowerCase('vi')).join(', ')}.</p>
      )}
      <details>
        <summary className="small">Xem dạng bảng</summary>
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th scope="col">Phiên</th>
                {trends.map((t) => (
                  <th key={t.skill} scope="col">
                    {SKILL_LABELS[t.skill]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sessions.map((s, i) => (
                <tr key={s.sessionId}>
                  <td>
                    {s.caseTitle}
                    <div className="small muted num">{fmtDateTime(s.endedAt)}</div>
                  </td>
                  {trends.map((t) => (
                    <td key={t.skill} className="num">
                      {t.levels[i] ?? 'Chưa đủ'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
};
