'use client';

import { useId, useRef, useState } from 'react';
import { ChevronDown, KeyRound, Sparkles } from 'lucide-react';
import { ROLES, type Role } from '@lab-fourt/shared';
import { ApiRequestError } from '@/lib/api';
import { useAuthOptions, useDemoLogin } from '@/lib/auth';
import { useDismiss } from '@/lib/use-dismiss';
import { PORTAL } from './role-portals';
import { Notice } from './ui';

/**
 * Nút Đăng nhập trải nghiệm. Ẩn khi máy chủ không bật DEMO_LOGIN_ENABLED.
 * Có `role` (trang đăng nhập của một vai trò): bấm là vào thẳng vai trò đó.
 * Không có (trang chủ): bấm mở menu nổi ba vai trò, không đẩy nội dung bên dưới.
 */
export const DemoLogin = ({ role: fixed }: { role?: Role }) => {
  const options = useAuthOptions();
  const demo = useDemoLogin();
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useDismiss(open, box, setOpen);
  if (!options.data?.demoLoginEnabled) return null;
  const busy = demo.isPending || demo.isSuccess;
  const error = demo.error && (
    <Notice tone="danger" icon={KeyRound}>
      {demo.error instanceof ApiRequestError ? demo.error.message : 'Chưa vào được, vui lòng thử lại'}
    </Notice>
  );
  if (fixed) {
    return (
      <div className="demo-login stack">
        <button
          type="button"
          className="btn secondary lg"
          disabled={busy}
          aria-busy={busy || undefined}
          onClick={() => demo.mutate({ role: fixed })}
        >
          <Sparkles size={17} aria-hidden />
          {busy ? 'Đang vào...' : 'Đăng nhập trải nghiệm'}
        </button>
        {error}
      </div>
    );
  }
  return (
    <div className="demo-login" ref={box}>
      <button
        type="button"
        className="btn secondary lg"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        <Sparkles size={17} aria-hidden />
        Đăng nhập trải nghiệm
        <ChevronDown size={16} aria-hidden className={`pub-chev ${open ? 'up' : ''}`} />
      </button>
      {open && (
        <div id={id} className="pub-menu">
          <div className="role-quick" role="group" aria-label="Chọn vai trò trải nghiệm">
            {ROLES.map((role) => {
              const { icon: Icon, card, hint } = PORTAL[role];
              return (
                <button key={role} type="button" disabled={busy} onClick={() => demo.mutate({ role })}>
                  <Icon size={19} aria-hidden />
                  <div>
                    <b>{card}</b>
                    <span>{busy && demo.variables?.role === role ? 'Đang vào...' : hint}</span>
                  </div>
                </button>
              );
            })}
          </div>
          {error}
        </div>
      )}
    </div>
  );
};
