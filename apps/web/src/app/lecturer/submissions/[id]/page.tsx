'use client';

import Link from 'next/link';
import { use, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, TableProperties } from 'lucide-react';
import {
  BAREM_GROUPS,
  BAREM_LEVEL_DESCRIPTORS,
  BAREM_STATUS_LABELS,
  computeBaremSummary,
  COUNTERPART_LABELS,
  PEDAGOGY_LEVELS,
  PEDAGOGY_SKILL_HINTS,
  SKILL_LABELS,
  SKILL_LEVELS,
  type PedagogySkillCode,
  type BaremCriterionCode,
  type BaremCriterionStatus,
  type LecturerBaremItemInput,
  type SkillCode,
  type SubmissionReview,
} from '@lab-fourt/shared';
import { BaremOverview, BaremSevereWarnings, fmtScore } from '@/components/barem-report';
import { Meter } from '@/components/meter';
import { MsgLine } from '@/components/msg-line';
import { Notice, PageHead } from '@/components/ui';
import { ApiRequestError } from '@/lib/api';
import { useSaveReview, useSubmissionReview } from '@/lib/assignments';
import { fmtDateTime } from '@/lib/sessions';

type ChoiceValue = '' | '1' | '2' | '3' | '4' | 'INSUFFICIENT_DATA' | 'NOT_APPLICABLE';

const initialChoice = (status: BaremCriterionStatus | null, level: number | null): ChoiceValue => {
  if (status === 'INSUFFICIENT_DATA' || status === 'NOT_APPLICABLE') return status;
  if (level !== null) return String(level) as ChoiceValue;
  return '';
};

const choiceToItem = (code: BaremCriterionCode, choice: ChoiceValue, note: string): LecturerBaremItemInput => {
  if (choice === 'INSUFFICIENT_DATA' || choice === 'NOT_APPLICABLE') {
    return { code, status: choice, level: null, note };
  }
  if (choice === '1' || choice === '2' || choice === '3' || choice === '4') {
    return { code, status: 'SCORED', level: Number(choice), note };
  }
  return { code, status: null, level: null, note };
};

/** Biểu mẫu khởi tạo một lần từ dữ liệu đã tải */
const ReviewForm = ({ id, data }: { id: string; data: SubmissionReview }) => {
  const save = useSaveReview(id);
  const rubric = data.report.rubric ?? null;
  const ped = data.report.activity === 'PEDAGOGY';
  const [focus, setFocus] = useState<number | null>(null);
  const [comment, setComment] = useState(data.report.lecturerComment ?? '');

  // Trạng thái chấm theo Barem 18 tiêu chí (khi phiên có báo cáo Barem)
  const [baremChoices, setBaremChoices] = useState<Record<string, ChoiceValue>>(() =>
    Object.fromEntries((rubric?.criteria ?? []).map((c) => [c.code, initialChoice(c.lecturerStatus, c.lecturerLevel)])),
  );
  const [baremNotes, setBaremNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries((rubric?.criteria ?? []).map((c) => [c.code, c.lecturerNote ?? ''])),
  );

  // Dự phòng cho phiên cũ chưa có báo cáo Barem 18 tiêu chí
  const [levels, setLevels] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(data.report.scores.map((s) => [s.skill, s.lecturerLevel])),
  );
  const [notes, setNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(data.report.scores.map((s) => [s.skill, s.lecturerNote ?? ''])),
  );

  const liveLecturerSummary = useMemo(() => {
    if (!rubric) return null;
    const anyChanged = rubric.criteria.some((c) => (baremChoices[c.code] ?? '') !== '');
    if (!anyChanged) return null;
    return computeBaremSummary(
      rubric.criteria.map((c) => {
        const ch = baremChoices[c.code] ?? '';
        if (ch === 'INSUFFICIENT_DATA' || ch === 'NOT_APPLICABLE') return { code: c.code, status: ch, level: null };
        if (ch === '1' || ch === '2' || ch === '3' || ch === '4') return { code: c.code, status: 'SCORED', level: Number(ch) };
        return { code: c.code, status: c.status, level: c.level };
      }),
    );
  }, [rubric, baremChoices]);

  const ready = data.report.status === 'READY';
  const store = () => {
    if (rubric) {
      save.mutate({
        comment,
        scores: [],
        rubricItems: rubric.criteria.map((c) => choiceToItem(c.code, baremChoices[c.code] ?? '', baremNotes[c.code] ?? '')),
      });
    } else {
      save.mutate({
        comment,
        scores: data.report.scores.map((s) => ({
          skill: s.skill as SkillCode,
          level: levels[s.skill] ?? null,
          note: notes[s.skill] ?? '',
        })),
      });
    }
  };

  return (
    <>
      <PageHead
        title={data.studentName}
        sub={`${data.assignmentTitle}, nộp lúc ${fmtDateTime(data.submittedAt)}${data.isLate ? ' (trễ hạn)' : ''}.`}
        actions={
          <>
            <Link className="btn secondary" href={`/lecturer/submissions/${id}/barem`}>
              <TableProperties size={17} aria-hidden />
              Xem chi tiết barem
            </Link>
            <button type="button" className="btn primary" disabled={!ready || save.isPending} onClick={store}>
              {save.isPending ? 'Đang lưu...' : 'Lưu nhận xét'}
            </button>
          </>
        }
      />
      {!ready && (
        <Notice tone="warn" icon={AlertTriangle}>
          Báo cáo AI của phiên này chưa sẵn sàng nên chưa đánh giá được. Bạn vẫn đọc được transcript.
        </Notice>
      )}
      {save.error && (
        <Notice tone="danger" icon={AlertTriangle}>
          {save.error instanceof ApiRequestError ? save.error.message : 'Chưa lưu được, hãy thử lại.'}
        </Notice>
      )}
      {save.isSuccess && (
        <p className="small muted" role="status">
          <CheckCircle2 size={14} aria-hidden style={{ verticalAlign: -2, marginRight: 6 }} />
          Đã lưu đánh giá giảng viên (không ghi đè bản đề xuất AI ban đầu). Sinh viên sẽ thấy điểm và nhận xét kèm tên bạn.
        </p>
      )}

      {rubric && <BaremSevereWarnings warnings={rubric.severeWarnings} onFocusSeq={(seq) => setFocus(seq)} />}

      {rubric && (
        <BaremOverview
          rubricVersion={rubric.rubricVersion}
          aiSummary={rubric.aiSummary}
          lecturerSummary={liveLecturerSummary ?? rubric.lecturerSummary}
        />
      )}

      <div className="review">
        <section className="panel stack">
          <h2>Transcript</h2>
          <div className="log">
            {data.messages.map((m) => (
              <MsgLine key={m.seq} m={m} focus={focus === m.seq} clientName={ped ? `${COUNTERPART_LABELS[data.report.counterpartRole]} ${data.report.clientName}` : data.report.clientName}
                you={ped ? 'Sinh viên (giáo viên)' : 'Sinh viên'}
              />
            ))}
          </div>
        </section>
        <div className="stack lg">
          {rubric ? (
            BAREM_GROUPS.map((group) => (
              <section className="panel stack" key={group.code}>
                <div className="panel-head">
                  <h2>{group.name}</h2>
                  <span className="badge brand num">Tối đa {group.maxPoints}đ</span>
                </div>
                <p className="small muted">
                  Đề xuất AI được giữ nguyên. Chọn mức 1–4, Chưa đủ dữ liệu hoặc Không áp dụng (N/A) để điều chỉnh điểm chính thức.
                </p>
                <div>
                  {rubric.criteria
                    .filter((c) => c.group === group.code)
                    .map((c) => (
                      <div className="skill" key={c.code}>
                        <div className="skill-top">
                          <h3>{c.name}</h3>
                          <span className="small muted num">Trọng số {fmtScore(c.effectiveWeight)}đ</span>
                        </div>
                        <div className="compare">
                          <div>
                            <div className="small muted">
                              AI đề xuất ({BAREM_STATUS_LABELS[c.status]}
                              {c.score !== null ? ` · ${fmtScore(c.score)}đ` : ''})
                            </div>
                            <Meter level={c.level} compact />
                          </div>
                          <div className="field">
                            <label htmlFor={`lv-${c.code}`} className="small">
                              Giảng viên đánh giá
                            </label>
                            <select
                              id={`lv-${c.code}`}
                              className="select"
                              value={baremChoices[c.code] ?? ''}
                              onChange={(e) => setBaremChoices((prev) => ({ ...prev, [c.code]: e.target.value as ChoiceValue }))}
                            >
                              <option value="">Giữ đề xuất AI</option>
                              {([1, 2, 3, 4] as const).map((n) => (
                                <option key={n} value={String(n)}>
                                  Mức {n} — {BAREM_LEVEL_DESCRIPTORS[n].shortLabel}
                                </option>
                              ))}
                              <option value="INSUFFICIENT_DATA">Chưa đủ dữ liệu</option>
                              <option value="NOT_APPLICABLE">Không áp dụng (N/A)</option>
                            </select>
                          </div>
                        </div>
                        {c.rationale && <p className="small muted">{c.rationale}</p>}
                        {c.needsReview && (
                          <p className="small" style={{ color: 'var(--warn)' }}>
                            Tiêu chí này thiếu minh chứng hoặc có trích dẫn không khớp transcript, cần giảng viên rà soát.
                          </p>
                        )}
                        {c.evidence.map((e, i) =>
                          e.seq !== null ? (
                            <button type="button" className="quote" key={i} onClick={() => setFocus(e.seq)}>
                              <span className="seq num">Lượt {e.seq}</span>
                              <span>{e.quote}</span>
                            </button>
                          ) : null,
                        )}
                        <label className="sr-only" htmlFor={`note-${c.code}`}>
                          Ghi chú cho {c.name}
                        </label>
                        <input
                          id={`note-${c.code}`}
                          className="input"
                          placeholder="Ghi chú / lý do điều chỉnh (không bắt buộc)"
                          maxLength={1000}
                          value={baremNotes[c.code] ?? ''}
                          onChange={(e) => setBaremNotes((prev) => ({ ...prev, [c.code]: e.target.value }))}
                        />
                      </div>
                    ))}
                </div>
              </section>
            ))
          ) : (
            <section className="panel stack">
              <h2>{ped ? 'Đánh giá theo tiêu chí sư phạm' : 'Đánh giá theo kỹ năng'}</h2>
              <p className="small muted">Đề xuất của AI được giữ nguyên. Mức bạn chọn lưu riêng và hiển thị cho sinh viên.</p>
              <div>
                {data.report.scores.map((sc) => (
                  <div className="skill" key={sc.skill}>
                    <h3>{SKILL_LABELS[sc.skill]}</h3>
                    {ped && sc.skill in PEDAGOGY_SKILL_HINTS && (
                      <p className="small muted">{PEDAGOGY_SKILL_HINTS[sc.skill as PedagogySkillCode]}</p>
                    )}
                    <div className="compare">
                      <div>
                        <div className="small muted">AI đề xuất</div>
                        <Meter level={sc.level} compact pedagogy={ped} />
                      </div>
                      <div className="field">
                        <label htmlFor={`lv-${sc.skill}`} className="small">
                          Giảng viên đánh giá
                        </label>
                        <select
                          id={`lv-${sc.skill}`}
                          className="select"
                          value={levels[sc.skill] ?? ''}
                          onChange={(e) => setLevels((l) => ({ ...l, [sc.skill]: e.target.value ? Number(e.target.value) : null }))}
                        >
                          <option value="">Chưa đánh giá</option>
                          {Object.entries(ped ? PEDAGOGY_LEVELS : SKILL_LEVELS).map(([n, name]) => (
                            <option key={n} value={n}>
                              {n}. {name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {sc.needsReview && (
                      <p className="small" style={{ color: 'var(--warn)' }}>
                        Có dẫn chứng của AI không khớp hội thoại và đã bị loại.
                      </p>
                    )}
                    {sc.evidence.map((e, i) =>
                      e.seq !== null ? (
                        <button type="button" className="quote" key={i} onClick={() => setFocus(e.seq)}>
                          <span className="seq num">Lượt {e.seq}</span>
                          <span>{e.quote}</span>
                        </button>
                      ) : null,
                    )}
                    <label className="sr-only" htmlFor={`note-${sc.skill}`}>
                      Ghi chú cho {SKILL_LABELS[sc.skill]}
                    </label>
                    <input
                      id={`note-${sc.skill}`}
                      className="input"
                      placeholder="Ghi chú (không bắt buộc)"
                      maxLength={1000}
                      value={notes[sc.skill] ?? ''}
                      onChange={(e) => setNotes((n) => ({ ...n, [sc.skill]: e.target.value }))}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}
          {data.reflection && (
            <section className="panel stack">
              <h2>Phản tư của sinh viên</h2>
              {data.reflection.questions.map((q, i) => (
                <div key={q} className="small">
                  <b style={{ fontWeight: 600 }}>{q}</b>
                  <p>{data.reflection?.answers[i]}</p>
                </div>
              ))}
              <p className="small">
                <b style={{ fontWeight: 600 }}>Mục tiêu lần sau:</b> {data.reflection.nextGoal}
              </p>
            </section>
          )}
          <section className="panel stack">
            <label htmlFor="review-comment">
              <h2>Nhận xét chung / định hướng thực hành tiếp</h2>
            </label>
            <textarea id="review-comment" className="textarea" maxLength={4000} value={comment} onChange={(e) => setComment(e.target.value)} />
            {data.reviewedAt && (
              <p className="small muted">
                Lần lưu gần nhất: {data.reviewedBy}, {fmtDateTime(data.reviewedAt)}
              </p>
            )}
          </section>
        </div>
      </div>
    </>
  );
};

/** SCR-15 Xem xét bài nộp (FR-LEC-02, FR-LEC-03, Barem Mục 13) */
export default function SubmissionReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const review = useSubmissionReview(id);
  if (review.isError) {
    return (
      <Notice tone="danger" icon={AlertTriangle}>
        Không tìm thấy bài nộp trong phạm vi của bạn, hoặc sinh viên đã rút bài. <Link href="/lecturer">Về tổng quan</Link>
      </Notice>
    );
  }
  if (!review.data) return <p className="muted">Đang tải...</p>;
  return (
    <>
      <Link className="crumb" href="/lecturer">
        ‹ Tổng quan
      </Link>
      <ReviewForm id={id} data={review.data} />
    </>
  );
}
