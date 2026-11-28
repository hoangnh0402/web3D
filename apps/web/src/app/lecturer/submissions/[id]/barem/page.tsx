'use client';

import Link from 'next/link';
import { use } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Notice } from '@/components/ui';
import { RubricDetail } from '@/features/rubric/RubricDetail';
import { useSubmissionReview } from '@/lib/assignments';

/** Chi tiết chấm điểm theo barem của một bài nộp, mở từ SCR-15 */
export default function LecturerRubricPage({ params }: { params: Promise<{ id: string }> }) {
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
    <RubricDetail
      report={review.data.report}
      back={{ href: `/lecturer/submissions/${id}`, label: `Bài nộp của ${review.data.studentName}` }}
    />
  );
}
