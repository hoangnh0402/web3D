'use client';

import Link from 'next/link';
import { use, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, Mic } from 'lucide-react';
import { COUNTERPART_LABELS } from '@lab-fourt/shared';
import { MsgLine } from '@/components/msg-line';
import { Notice, PageHead } from '@/components/ui';
import { annotate, type NoteTone } from '@/features/report/annotate';
import { QuotedText, TurnNotes } from '@/features/report/TurnNotes';
import { useReport } from '@/lib/reports';
import { fmtDateTime, useSession } from '@/lib/sessions';

type View = 'all' | 'good' | 'improve' | 'plain';
const SHOWN: Record<View, readonly NoteTone[]> = {
  all: ['good', 'improve', 'note', 'alert'],
  good: ['good'],
  improve: ['improve', 'alert'],
  plain: [],
};

/** SCR-08 Transcript, có phân biệt người nói (FR-RPT-08) và nhảy tới lượt được trích dẫn (FR-RPT-05) */
export default function TranscriptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const focus = Number(useSearchParams().get('luot')) || null;
  const session = useSession(id);
  const report = useReport(id, session.data?.status === 'ENDED');
  const notes = useMemo(() => (report.data ? annotate(report.data) : null), [report.data]);
  const [view, setView] = useState<View>('all');

  if (session.isError) {
    return (
      <Notice tone="danger" icon={AlertTriangle}>
        Không tìm thấy phiên này. <Link href="/student/history">Về lịch sử thực hành</Link>
      </Notice>
    );
  }
  if (!session.data) return <p className="muted">Đang tải...</p>;
  const s = session.data;
  const shown = (seq: number) => (notes?.get(seq) ?? []).filter((n) => SHOWN[view].includes(n.tone));
  const count = (v: View) => [...(notes?.values() ?? [])].filter((list) => list.some((n) => SHOWN[v].includes(n.tone))).length;

  return (
    <>
      <Link className="crumb" href={`/student/history/${id}`}>
        ‹ Báo cáo
      </Link>
      <PageHead title="Transcript" sub={`${s.case.title}, ${s.case.activity === 'PEDAGOGY' ? COUNTERPART_LABELS[s.case.counterpartRole].toLowerCase() : 'thân chủ'} ${s.case.clientName}, phiên ${fmtDateTime(s.startedAt)}.`} />
      <Notice tone="neutral" icon={Mic}>
        <span className="small">
          Lượt có biểu tượng micro được chuyển từ giọng nói sang văn bản, nên có thể khác đôi chút so với lời nói thật. Thân chủ do AI
          đóng vai trong môi trường mô phỏng.
        </span>
      </Notice>
      {!!notes?.size && (
        <div className="stack" style={{ gap: 8 }}>
          <div className="chips" role="group" aria-label="Chú thích hiển thị">
            {(
              [
                ['all', `Mọi chú thích (${count('all')} lượt)`],
                ['good', `Làm tốt (${count('good')})`],
                ['improve', `Nên thử cách khác (${count('improve')})`],
                ['plain', 'Ẩn chú thích'],
              ] as const
            ).map(([v, label]) => (
              <button key={v} type="button" className="chip" aria-pressed={view === v} onClick={() => setView(v)}>
                {label}
              </button>
            ))}
          </div>
          <p className="small muted">Chú thích lấy từ báo cáo của phiên. Phần tô sáng là câu được trích; bấm vào từng chú thích để đọc nhận xét.</p>
        </div>
      )}
      <section className="panel stack" style={{ maxWidth: 760 }} aria-label="Hội thoại">
        {s.messages.map((m) => {
          const list = shown(m.seq);
          return (
          <MsgLine key={m.seq} m={m} clientName={s.case.activity === 'PEDAGOGY' ? `${COUNTERPART_LABELS[s.case.counterpartRole]} ${s.case.clientName}` : s.case.clientName} focus={focus === m.seq} text={list.length ? <QuotedText text={m.content} quotes={list.map((n) => n.quote)} /> : undefined}>
            {!!list.length && <TurnNotes notes={list} />}
          </MsgLine>
          );
        })}
      </section>
    </>
  );
}
