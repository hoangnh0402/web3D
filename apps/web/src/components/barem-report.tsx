'use client';

import Link from 'next/link';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import {
  BAREM_GROUPS,
  BAREM_LEVEL_DESCRIPTORS,
  BAREM_STATUS_LABELS,
  type BaremCriterionEvaluationDto,
  type BaremCriterionStatus,
  type BaremScoreSummaryDto,
  type BaremSevereWarningDto,
  type RubricReportDto,
} from '@lab-fourt/shared';
import { Meter } from '@/components/meter';
import { Notice } from '@/components/ui';

export const fmtScore = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toFixed(2).replace('.', ','));

const statusTone = (status: BaremCriterionStatus) => {
  if (status === 'SCORED') return 'ok';
  if (status === 'NEEDS_REVIEW') return 'warn';
  return '';
};

const levelShort = (level: number | null) =>
  level ? `${level}. ${BAREM_LEVEL_DESCRIPTORS[level as 1 | 2 | 3 | 4].shortLabel}` : 'Không gán mức';

/** Khối cảnh báo hành vi nghiêm trọng hiển thị độc lập, không bị che bởi tổng điểm (Mục 9, BR-07) */
export const BaremSevereWarnings = ({
  warnings,
  sessionId,
  onFocusSeq,
}: {
  warnings: BaremSevereWarningDto[];
  sessionId?: string;
  onFocusSeq?: (seq: number) => void;
}) => {
  if (!warnings.length) return null;
  return (
    <Notice tone="danger" icon={ShieldAlert}>
      <div className="stack" style={{ gap: 8, width: '100%' }}>
        <div className="row between">
          <b style={{ fontWeight: 700 }}>Cảnh báo hành vi nghiêm trọng ({warnings.length}) — Cần giảng viên xem xét</b>
          <span className="badge danger">Hiển thị độc lập với tổng điểm</span>
        </div>
        {warnings.map((w, idx) => (
          <div key={`${w.type}-${idx}`} className="stack" style={{ gap: 4 }}>
            <div className="small">
              <b style={{ fontWeight: 600 }}>{w.label}:</b> {w.reason}
            </div>
            {w.evidence.length > 0 ? (
              <div className="stack" style={{ gap: 4 }}>
                {w.evidence.map((e, i) =>
                  e.seq !== null ? (
                    onFocusSeq ? (
                      <button type="button" className="quote" key={i} onClick={() => onFocusSeq(e.seq!)}>
                        <span className="seq num">Lượt {e.seq}</span>
                        <span>{e.quote}</span>
                      </button>
                    ) : sessionId ? (
                      <Link className="quote" key={i} href={`/student/history/${sessionId}/transcript?luot=${e.seq}`}>
                        <span className="seq num">Lượt {e.seq}</span>
                        <span>{e.quote}</span>
                      </Link>
                    ) : null
                  ) : null,
                )}
              </div>
            ) : (
              <span className="small">Cần giảng viên đối chiếu trực tiếp trên transcript.</span>
            )}
          </div>
        ))}
      </div>
    </Notice>
  );
};

/** Tổng quan điểm theo Barem (thang 100 thô/chuẩn hóa, thang 10, xếp loại và bảng nhóm A/75, B/15, C/10) */
export const BaremOverview = ({
  rubricVersion,
  aiSummary,
  lecturerSummary,
}: {
  rubricVersion: string;
  aiSummary: BaremScoreSummaryDto;
  lecturerSummary?: BaremScoreSummaryDto | null;
}) => {
  const effectiveAi = aiSummary.hasUnscoredCriteria ? aiSummary.normalizedTotal : aiSummary.rawTotal;
  const effectiveLec = lecturerSummary
    ? lecturerSummary.hasUnscoredCriteria
      ? lecturerSummary.normalizedTotal
      : lecturerSummary.rawTotal
    : null;

  return (
    <section className="panel stack">
      <div className="panel-head">
        <div>
          <h2>Tổng hợp điểm theo Barem</h2>
          <p className="small muted">
            Phiên bản barem {rubricVersion}. Điểm AI là phản hồi tham khảo; điểm chính thức do giảng viên phê duyệt.
          </p>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <span className="badge brand">Đã chấm {aiSummary.counts.scored}/{aiSummary.counts.total} tiêu chí</span>
          {aiSummary.counts.insufficientData > 0 && (
            <span className="badge">Chưa đủ dữ liệu: {aiSummary.counts.insufficientData}</span>
          )}
          {aiSummary.counts.notApplicable > 0 && <span className="badge">N/A: {aiSummary.counts.notApplicable}</span>}
          {aiSummary.counts.needsReview > 0 && <span className="badge warn">Cần xem xét: {aiSummary.counts.needsReview}</span>}
        </div>
      </div>

      <div className="stats">
        <div className="stat">
          <h3>Điểm AI (tham khảo)</h3>
          <div className="big num">
            {fmtScore(effectiveAi)}
            <small> / 100</small>
          </div>
          <span className="small">
            Thang 10: <b className="num">{fmtScore(aiSummary.scale10)}</b> · {aiSummary.classification.label}
          </span>
          {aiSummary.hasUnscoredCriteria && (
            <span className="small muted">
              Điểm thô: {fmtScore(aiSummary.rawTotal)} / mẫu số trọng số {fmtScore(aiSummary.scoredWeight)} (đã chuẩn hóa về 100)
            </span>
          )}
        </div>

        <div className="stat">
          <h3>Điểm giảng viên (chính thức)</h3>
          {lecturerSummary ? (
            <>
              <div className="big num">
                {fmtScore(effectiveLec)}
                <small> / 100</small>
              </div>
              <span className="small">
                Thang 10: <b className="num">{fmtScore(lecturerSummary.scale10)}</b> · {lecturerSummary.classification.label}
              </span>
              {lecturerSummary.hasUnscoredCriteria && (
                <span className="small muted">
                  Điểm thô: {fmtScore(lecturerSummary.rawTotal)} / mẫu số trọng số {fmtScore(lecturerSummary.scoredWeight)}
                </span>
              )}
            </>
          ) : (
            <>
              <div className="big num">—</div>
              <span className="small muted">Chờ giảng viên xem xét và xác nhận.</span>
            </>
          )}
        </div>

        <div className="stat">
          <h3>Phạm vi đánh giá</h3>
          <div className="big num">
            {aiSummary.counts.scored}
            <small> / {aiSummary.counts.total}</small>
          </div>
          <span className="small">Tiêu chí có minh chứng đủ để chấm mức 1–4.</span>
          <span className="small muted">Thiếu dữ liệu không tự động quy về 0 điểm.</span>
        </div>
      </div>

      <div className="table-wrap">
        <table className="t">
          <thead>
            <tr>
              <th scope="col">Nhóm đánh giá</th>
              <th scope="col">Tối đa</th>
              <th scope="col">Điểm AI</th>
              <th scope="col">Tiêu chí đã chấm</th>
              {lecturerSummary && <th scope="col">Điểm giảng viên</th>}
            </tr>
          </thead>
          <tbody>
            {aiSummary.groups.map((g) => {
              const lecG = lecturerSummary?.groups.find((x) => x.code === g.code);
              return (
                <tr key={g.code}>
                  <td className="wrap">{g.name}</td>
                  <td className="num">{g.maxPoints}</td>
                  <td className="num">
                    {fmtScore(g.rawScore)} / {fmtScore(g.scoredWeight)}
                  </td>
                  <td className="num">
                    {g.scoredCount}/{g.totalCount}
                  </td>
                  {lecturerSummary && (
                    <td className="num">
                      {lecG ? `${fmtScore(lecG.rawScore)} / ${fmtScore(lecG.scoredWeight)}` : '—'}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

/** Danh sách đầy đủ 18 tiêu chí Barem chia theo 3 nhóm A, B, C cho trang Báo cáo sinh viên */
export const BaremCriteriaBreakdown = ({
  rubric,
  sessionId,
}: {
  rubric: RubricReportDto;
  sessionId: string;
}) => (
  <div className="stack lg">
    {BAREM_GROUPS.map((group) => {
      const items = rubric.criteria.filter((c) => c.group === group.code);
      const summary = rubric.aiSummary.groups.find((g) => g.code === group.code);
      return (
        <section className="panel stack" key={group.code}>
          <div className="panel-head">
            <div>
              <h2>{group.name}</h2>
              <p className="small muted">{group.description}</p>
            </div>
            {summary && (
              <span className="badge brand num">
                {fmtScore(summary.rawScore)} / {group.maxPoints} điểm
              </span>
            )}
          </div>
          <div>
            {items.map((c: BaremCriterionEvaluationDto) => (
              <div className="skill" key={c.code}>
                <div className="skill-top">
                  <div>
                    <h3>{c.name}</h3>
                    <span className="small muted num">
                      Trọng số: {fmtScore(c.effectiveWeight)}đ
                      {c.group === 'A' ? ` (bảng gốc ${c.specWeight})` : ''} · Điểm AI:{' '}
                      {c.score !== null ? `${fmtScore(c.score)} / ${fmtScore(c.effectiveWeight)}đ` : 'Chưa chấm'}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <span className={`badge ${statusTone(c.status)}`}>{BAREM_STATUS_LABELS[c.status]}</span>
                    <Meter level={c.level} />
                  </div>
                </div>
                {c.rationale && <p className="small muted">{c.rationale}</p>}
                {c.evidence.length > 0 ? (
                  c.evidence.map((e, i) =>
                    e.seq !== null ? (
                      <Link className="quote" key={i} href={`/student/history/${sessionId}/transcript?luot=${e.seq}`}>
                        <span className="seq num">Lượt {e.seq}</span>
                        <span>{e.quote}</span>
                      </Link>
                    ) : null,
                  )
                ) : (
                  <p className="small muted">Chưa có trích đoạn hội thoại làm căn cứ cho tiêu chí này.</p>
                )}
                {c.improvementSuggestion && (
                  <div className="alt">
                    <b style={{ fontWeight: 600 }}>Gợi ý cải thiện:</b> {c.improvementSuggestion}
                  </div>
                )}
                {c.needsReview && (
                  <p className="small" style={{ color: 'var(--warn)' }}>
                    <AlertTriangle size={13} aria-hidden style={{ verticalAlign: -2, marginRight: 4 }} />
                    Minh chứng chưa đầy đủ hoặc có trích dẫn không khớp transcript nên tiêu chí này cần giảng viên xem lại.
                  </p>
                )}
                {(c.lecturerStatus !== null || c.lecturerLevel !== null || c.lecturerNote) && (
                  <p className="small">
                    <b style={{ fontWeight: 600 }}>Giảng viên đánh giá:</b>{' '}
                    {c.lecturerStatus ? BAREM_STATUS_LABELS[c.lecturerStatus] : ''}
                    {c.lecturerLevel !== null ? ` — ${levelShort(c.lecturerLevel)}` : ''}
                    {c.lecturerScore !== null ? ` (${fmtScore(c.lecturerScore)}đ)` : ''}
                    {c.lecturerNote ? `. ${c.lecturerNote}` : ''}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      );
    })}
  </div>
);
