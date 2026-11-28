'use client';

import Link from 'next/link';
import { use } from 'react';
import { AlertTriangle, FileText } from 'lucide-react';
import { Notice } from '@/components/ui';
import { RubricDetail } from '@/features/rubric/RubricDetail';
import { ApiRequestError } from '@/lib/api';
import { useReport } from '@/lib/reports';

/** Chi tiết chấm điểm theo barem của sinh viên, mở từ SCR-07 */
export default function StudentRubricPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const report = useReport(id);

  if (report.isError) {
    const running = report.error instanceof ApiRequestError && report.error.status === 409;
    return (
      <Notice tone={running ? 'warn' : 'danger'} icon={AlertTriangle}>
        {running ? (
          <>
            Phiên chưa kết thúc nên chưa có kết quả chấm. <Link href={`/session/${id}`}>Quay lại phiên</Link>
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
  return (
    <RubricDetail
      report={report.data}
      back={{ href: `/student/history/${id}`, label: 'Báo cáo sau phiên' }}
      turnHref={(seq) => `/student/history/${id}/transcript?luot=${seq}`}
      extraActions={
        <Link className="btn secondary" href={`/student/history/${id}/transcript`}>
          <FileText size={17} aria-hidden />
          Xem transcript
        </Link>
      }
    />
  );
}
