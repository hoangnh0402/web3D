'use client';

import Link from 'next/link';
import { use } from 'react';
import { AlertTriangle, FileText, Info, PencilLine, TableProperties } from 'lucide-react';
import { SKILL_LABELS } from '@lab-fourt/shared';
import { BaremCriteriaBreakdown, BaremOverview, BaremSevereWarnings } from '@/components/barem-report';
import { Meter } from '@/components/meter';
import { Notice, PageHead } from '@/components/ui';
import { ApiRequestError } from '@/lib/api';
import { useReport } from '@/lib/reports';
import { fmtDateTime } from '@/lib/sessions';

/** SCR-07 Báo cáo sau phiên (FR-RPT-01 đến FR-RPT-07, FR-SAFE-03, Barem Mục 11) */
export default function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const report = useReport(id);

  if (report.isError) {
    const running = report.error instanceof ApiRequestError && report.error.status === 409;
    return (
      <Notice tone={running ? 'warn' : 'danger'} icon={AlertTriangle}>
        {running ? (
          <>
            Phiên chưa kết thúc nên chưa có báo cáo. <Link href={`/session/${id}`}>Quay lại phiên</Link>
          </>
        ) : (
          <>
            Không tìm thấy báo cáo này. <Link href="/student/history">Về lịch sử thực hành</Link>
          </>
        )}
      </Notice>
    );
  }
  if (!report.data) return <p className="muted">Đang tải...</p>;
  const r = report.data;
  const minutes = r.endedAt ? Math.max(1, Math.round((new Date(r.endedAt).getTime() - new Date(r.startedAt).getTime()) / 60_000)) : null;
  const back = (
    <Link className="crumb" href="/student/history">
      ‹ Lịch sử thực hành
    </Link>
  );
  const transcriptLink = (
    <>
      <Link className="btn secondary" href={`/student/history/${id}/barem`}>
        <TableProperties size={17} aria-hidden />
        Xem chi tiết barem
      </Link>
      <Link className="btn secondary" href={`/student/history/${id}/transcript`}>
        <FileText size={17} aria-hidden />
        Xem transcript
      </Link>
    </>
  );

  if (r.status === 'PENDING' || r.status === 'PROCESSING') {
    return (
      <>
        {back}
        <PageHead
          title="Đang tạo báo cáo"
          sub="Quá trình này diễn ra ở nền. Bạn có thể rời trang, báo cáo sẽ nằm trong Lịch sử thực hành."
          actions={transcriptLink}
        />
        <section className="panel stack" aria-busy="true">
          <div className="typing" aria-hidden>
            <i />
            <i />
            <i />
          </div>
          <p className="muted">Hệ thống đang đọc lại toàn bộ hội thoại và đối chiếu đủ 18 tiêu chí Barem.</p>
        </section>
      </>
    );
  }

  if (r.status === 'FAILED') {
    return (
      <>
        {back}
        <PageHead title={`Báo cáo: ${r.caseTitle}`} actions={transcriptLink} />
        <Notice tone="warn" icon={AlertTriangle}>
          Chưa tạo được báo cáo cho phiên này. Hội thoại vẫn được lưu đầy đủ. Quản trị viên đã được ghi nhận và có thể chạy lại.
        </Notice>
      </>
    );
  }

  const rubric = r.rubric ?? null;

  return (
    <>
      {back}
      <PageHead
        title={`Báo cáo: ${r.caseTitle}`}
        sub={`Thân chủ ${r.clientName} · Phiên ${fmtDateTime(r.startedAt)}${minutes ? `, ${minutes} phút` : ''}, ${r.studentTurns} lượt của bạn.`}
        actions={
          <>
            {transcriptLink}
            <Link className="btn primary" href={`/student/history/${id}/reflection`}>
              <PencilLine size={17} aria-hidden />
              Viết phản tư
            </Link>
          </>
        }
      />
      {/* FR-RPT-07, FR-SAFE-03 */}
      <Notice icon={Info}>
        Đây là phản hồi học tập/tham khảo của AI theo Barem mô phỏng, không phải điểm học phần chính thức và không phải kết luận về năng lực
        nghề nghiệp. Đánh giá chính thức, đặc biệt về an toàn và đạo đức, cần giảng viên xem xét.
      </Notice>

      {rubric && <BaremSevereWarnings warnings={rubric.severeWarnings} sessionId={id} />}

      {rubric && (
        <BaremOverview
          rubricVersion={rubric.rubricVersion}
          aiSummary={rubric.aiSummary}
          lecturerSummary={rubric.lecturerSummary}
        />
      )}

      <div className="grid-2">
        {rubric ? (
          <BaremCriteriaBreakdown rubric={rubric} sessionId={id} />
        ) : (
          <section className="panel stack">
            <h2>Đánh giá theo kỹ năng</h2>
            <div>
              {r.scores.map((sc) => (
                <div className="skill" key={sc.skill}>
                  <div className="skill-top">
                    <h3>{SKILL_LABELS[sc.skill]}</h3>
                    <Meter level={sc.level} />
                  </div>
                  {sc.rationale && <p className="small muted">{sc.rationale}</p>}
                  {sc.evidence.map((e, i) =>
                    e.seq !== null ? (
                      <Link className="quote" key={i} href={`/student/history/${id}/transcript?luot=${e.seq}`}>
                        <span className="seq num">Lượt {e.seq}</span>
                        <span>{e.quote}</span>
                      </Link>
                    ) : null,
                  )}
                  {sc.needsReview && (
                    <p className="small" style={{ color: 'var(--warn)' }}>
                      Có dẫn chứng không khớp hội thoại nên đã bị loại. Kỹ năng này cần giảng viên xem lại.
                    </p>
                  )}
                  {sc.lecturerLevel !== null && (
                    <p className="small">
                      <b style={{ fontWeight: 500 }}>Giảng viên đánh giá:</b> mức {sc.lecturerLevel}
                      {sc.lecturerNote ? `. ${sc.lecturerNote}` : ''}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <aside className="stack lg">
          <section className="panel stack">
            <h2>Tóm tắt phiên</h2>
            <p className="small">{r.summary}</p>
          </section>
          {r.lecturerComment && (
            <section className="panel stack">
              <h2>Nhận xét của giảng viên</h2>
              <p className="small">{r.lecturerComment}</p>
            </section>
          )}
          <section className="panel stack">
            <h2>Điểm làm tốt</h2>
            <ul className="clean small">
              {r.strengths.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </section>
          <section className="panel stack">
            <h2>Ưu tiên cần cải thiện</h2>
            {r.improvements.map((x) => (
              <div key={x.point} className="small">
                {x.point}
                {x.alternativePhrase && <div className="alt">{x.alternativePhrase}</div>}
              </div>
            ))}
          </section>
          <section className="panel stack">
            <h2>Gợi ý luyện tập tiếp theo</h2>
            <ul className="clean small">
              {r.practiceGoals.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </section>
          {(rubric?.reliability.note || r.limitationNote || r.hasLowConfidence) && (
            <Notice tone="neutral" icon={AlertTriangle}>
              <div className="stack" style={{ gap: 6 }}>
                <b className="small" style={{ fontWeight: 600 }}>
                  Độ tin cậy và giới hạn đánh giá
                </b>
                {rubric?.reliability.note && <span className="small">{rubric.reliability.note}</span>}
                {r.limitationNote && <span className="small">{r.limitationNote}</span>}
                {r.hasLowConfidence && (
                  <span className="small">
                    Một số lượt có độ tin cậy nhận dạng giọng nói thấp, văn bản có thể khác lời nói thật.
                  </span>
                )}
              </div>
            </Notice>
          )}
        </aside>
      </div>
    </>
  );
}
