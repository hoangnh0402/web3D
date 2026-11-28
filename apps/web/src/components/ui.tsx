import type { ReactNode } from 'react';
import Image from 'next/image';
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

/** Kích thước gốc của ảnh thương hiệu trong public/brand, tách từ knowledge_base/seelab_*.pdf */
const MARK = { src: '/brand/seelab-mark.png', w: 599, h: 562 };
const WORDMARK = { src: '/brand/seelab-wordmark.png', w: 878, h: 217 };

/**
 * Biểu tượng SEELAB: chữ S tạo từ con mắt ("See", nhìn thấy và thấu hiểu thân chủ), bong bóng lời nói
 * (cuộc trò chuyện tham vấn) và sóng âm (lắng nghe). Bản lớn đặt trong đĩa trắng, bản nhỏ đứng trơn.
 */
export const BrandMark = ({ small, size, priority }: { small?: boolean; size?: number; priority?: boolean }) => {
  const w = size ?? (small ? 36 : 60);
  return (
    <span className={`brand-mark ${small ? 'sm' : ''}`} aria-hidden>
      <Image src={MARK.src} alt="" width={w} height={Math.round((w * MARK.h) / MARK.w)} priority={priority} />
    </span>
  );
};

/** Chữ "seelab" theo logo gốc. Người dùng trình đọc màn hình nghe "SEELAB". */
export const BrandName = ({ height = 22, priority }: { height?: number; priority?: boolean }) => (
  <b className="brand-name">
    <Image
      src={WORDMARK.src}
      alt="SEELAB"
      width={Math.round((height * WORDMARK.w) / WORDMARK.h)}
      height={height}
      priority={priority}
    />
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
