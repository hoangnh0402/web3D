import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** Thành phần chuyển từ prototype (docs/design/UI/prototype/src/ui.tsx), dùng chung lớp CSS của prototype */

export const Field = ({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) => (
  <div className="field">
    <label htmlFor={id}>{label}</label>
    {children}
    {error ? (
      <span id={`${id}-error`} className="hint" role="alert" style={{ color: 'var(--danger)' }}>
        {error}
      </span>
    ) : (
      hint && <span className="hint">{hint}</span>
    )}
  </div>
);

export const Notice = ({
  tone,
  icon: Icon,
  children,
}: {
  tone?: 'warn' | 'danger' | 'neutral';
  icon: LucideIcon;
  children: ReactNode;
}) => (
  <div className={`notice ${tone ?? ''}`} role={tone === 'danger' ? 'alert' : undefined}>
    <Icon size={17} aria-hidden />
    <div className="grow">{children}</div>
  </div>
);

/**
 * Biểu tượng SEELAB: con mắt ("See", nhìn thấy và thấu hiểu thân chủ) có mống mắt là bong bóng lời nói
 * (cuộc trò chuyện tham vấn). Nét trắng trên nền tròn gradient xanh của .brand-mark.
 * Giữ khớp với public/brand/seelab-mark.svg và app/icon.svg.
 */
export const SeelabGlyph = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden focusable="false">
    <path
      d="M5 24C9.8 16.4 16.3 12.6 24 12.6S38.2 16.4 43 24C38.2 31.6 31.7 35.4 24 35.4S9.8 31.6 5 24Z"
      stroke="#fff"
      strokeWidth="3.2"
      strokeLinejoin="round"
    />
    <path d="M24 16.6A7.4 7.4 0 1 1 18.4 28.9L16 30.4L17.3 27.1A7.4 7.4 0 0 1 24 16.6Z" fill="#fff" />
    <circle cx="24" cy="24" r="3.1" fill="#2F6FEB" />
    <circle cx="25.4" cy="22.6" r="1" fill="#fff" />
  </svg>
);

export const BrandMark = ({ small }: { small?: boolean }) => (
  <span className={`brand-mark ${small ? 'sm' : ''}`} aria-hidden>
    <SeelabGlyph size={small ? 26 : 56} />
  </span>
);

/** Chữ thương hiệu: SEE đậm màu xanh đậm, LAB xanh sáng hơn */
export const BrandName = () => (
  <b className="brand-name">
    SEE<span>LAB</span>
  </b>
);

/** Nền lá nhiệt đới hai lớp, đứng yên hoàn toàn để không gây xao nhãng */
export const Leaves = () => (
  <div className="leaves" aria-hidden>
    <i className="back" style={{ backgroundImage: 'url("/brand/leaves-back.svg")' }} />
    <i className="front" style={{ backgroundImage: 'url("/brand/leaves-front.svg")' }} />
  </div>
);

export const PageHead = ({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) => (
  <div className="page-head">
    <div className="grow">
      <h1>{title}</h1>
      {sub && <p className="sub">{sub}</p>}
    </div>
    {actions && <div className="row">{actions}</div>}
  </div>
);
