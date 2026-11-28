import type { ReactNode } from 'react';
import { Ear, HeartHandshake, MessageCircleQuestionMark } from 'lucide-react';
import { BrandMark, BrandName, Leaves } from './ui';

/** Ba kỹ năng nền của buổi tham vấn, bay quanh biểu tượng như những bong bóng lời nói */
const SKILLS = [
  { icon: Ear, label: 'Lắng nghe tích cực' },
  { icon: HeartHandshake, label: 'Thấu cảm' },
  { icon: MessageCircleQuestionMark, label: 'Câu hỏi mở' },
];

/**
 * Bố cục hai cột của SCR-01 và SCR-02: bảng thương hiệu bên trái (biểu tượng lớn, sóng lan toả như đang lắng nghe),
 * biểu mẫu bên phải.
 */
export const AuthLayout = ({ title, lead, children }: { title: string; lead: string; children: ReactNode }) => (
  <div className="login">
    <Leaves />
    <section className="login-art">
      <div className="login-stage" aria-hidden>
        <span className="login-ripple" />
        <span className="login-ripple" />
        <span className="login-ripple" />
        <span className="login-halo">
          <BrandMark size={172} priority />
        </span>
        {SKILLS.map(({ icon: Icon, label }, i) => (
          <span key={label} className={`login-chip c${i + 1}`}>
            <Icon size={15} />
            {label}
          </span>
        ))}
      </div>
      <div className="login-copy">
        <BrandName height={46} priority />
        <small className="login-tag">Phòng thực hành tham vấn ảo</small>
        <h1>{title}</h1>
        <p>{lead}</p>
      </div>
    </section>
    <section className="login-form">
      <div>{children}</div>
    </section>
  </div>
);
