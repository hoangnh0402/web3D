'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { AlertTriangle, BookOpenCheck, ClipboardList, Info, Printer } from 'lucide-react';
import { RUBRIC, type ReportDto } from '@lab-fourt/shared';
import { Notice, PageHead } from '@/components/ui';
import { fmtDateTime } from '@/lib/sessions';
import { RubricReference } from './RubricReference';
import { RubricResult } from './RubricResult';

/** Trạng thái phần kết quả khi chưa có bảng chấm Markdown */
const ResultState = ({ report }: { report: ReportDto }) => {
  if (report.status === 'PENDING' || report.status === 'PROCESSING') {
    return (
      <section className="panel stack" aria-busy="true">
        <div className="typing" aria-hidden>
          <i />
          <i />
          <i />
        </div>
        <p className="muted">AI đang chấm theo barem. Trang tự cập nhật khi xong, bạn vẫn xem được barem gốc bên dưới.</p>
      </section>
    );
  }
  if (report.status === 'FAILED') {
    return (
      <Notice tone="warn" icon={AlertTriangle}>
        Chưa tạo được báo cáo cho phiên này nên chưa có bảng chấm chi tiết. Quản trị viên có thể chạy lại.
      </Notice>
    );
  }
  return (
    <Notice tone="neutral" icon={Info}>
      Dịch vụ AI chưa trả bảng chấm chi tiết theo barem cho phiên này. Bạn vẫn xem được barem gốc bên dưới.
    </Notice>
  );
};

/**
 * Trang chi tiết chấm điểm theo barem (sinh viên và giảng viên): bảng chấm AI trả về dạng Markdown hiển thị thành bảng,
 * kèm barem gốc để tra cứu. In được thành giấy hoặc PDF.
 */
export const RubricDetail = ({
  report,
  back,
  extraActions,
  turnHref,
}: {
  report: ReportDto;
  back: { href: string; label: string };
  extraActions?: ReactNode;
  turnHref?: (seq: number) => string;
}) => (
  <>
    <Link className="crumb no-print" href={back.href}>
      ‹ {back.label}
    </Link>
    <PageHead
      title="Chi tiết chấm điểm theo barem"
      sub={`${report.caseTitle}, phiên ${fmtDateTime(report.startedAt)}. Barem ${report.rubricVersion ?? RUBRIC.version}.`}
      actions={
        <span className="row no-print">
          {extraActions}
          <button type="button" className="btn primary" onClick={() => window.print()}>
            <Printer size={17} aria-hidden />
            In hoặc lưu PDF
          </button>
        </span>
      }
    />
    <nav className="chips no-print" aria-label="Mục trong trang">
      <a className="chip" href="#ket-qua">
        <ClipboardList size={15} aria-hidden /> Kết quả chấm
      </a>
      <a className="chip" href="#barem-goc">
        <BookOpenCheck size={15} aria-hidden /> Barem gốc
      </a>
    </nav>
    <Notice icon={Info}>
      Điểm do AI đề xuất chỉ là phản hồi học tập để tham khảo, không phải điểm học phần. Điểm chính thức do giảng viên phê duyệt.
    </Notice>
    <div id="ket-qua" className="rubric-anchor stack lg">
      <h2 className="rubric-part">Kết quả chấm</h2>
      {report.status === 'READY' && report.rubricMarkdown ? (
        <RubricResult markdown={report.rubricMarkdown} opts={{ turnHref }} />
      ) : (
        <ResultState report={report} />
      )}
    </div>
    <div id="barem-goc" className="rubric-anchor stack lg print-break">
      <h2 className="rubric-part">Barem gốc</h2>
      <RubricReference />
    </div>
  </>
);
