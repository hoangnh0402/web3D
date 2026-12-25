import { AlertTriangle, CheckCircle2, Info, Lightbulb } from 'lucide-react';
import { highlight, type NoteTone, type TurnNote } from './annotate';

const TONES: Record<NoteTone, { label: string; badge: string; icon: typeof Info }> = {
  good: { label: 'Làm tốt', badge: 'ok', icon: CheckCircle2 },
  improve: { label: 'Nên thử cách khác', badge: 'warn', icon: Lightbulb },
  note: { label: 'Ghi nhận', badge: '', icon: Info },
  alert: { label: 'Cần giảng viên xem', badge: 'danger', icon: AlertTriangle },
};

/** Nhận xét của báo cáo đặt ngay dưới lượt nói. Mỗi loại có chữ và biểu tượng, không chỉ dựa vào màu. */
export const TurnNotes = ({ notes }: { notes: TurnNote[] }) => (
  <ul className="turn-notes" aria-label="Nhận xét về lượt nói này">
    {notes.map((n) => {
      const { label, badge, icon: Icon } = TONES[n.tone];
      return (
        <li key={n.label}>
          <details>
            <summary>
              <span className={`badge ${badge}`}>
                <Icon size={13} aria-hidden />
                {label}
              </span>
              <span>{n.label}</span>
            </summary>
            <p>{n.rationale}</p>
            {n.tip && (
              <p>
                <b>Gợi ý:</b> {n.tip}
              </p>
            )}
          </details>
        </li>
      );
    })}
  </ul>
);

export const QuotedText = ({ text, quotes }: { text: string; quotes: string[] }) => (
  <>{highlight(text, quotes).map((p, i) => (p.mark ? <mark key={i}>{p.text}</mark> : p.text))}</>
);
