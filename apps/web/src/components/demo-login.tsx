'use client';

import { useId, useState } from 'react';
import { ChevronDown, KeyRound, Sparkles } from 'lucide-react';
import { ROLES } from '@lab-fourt/shared';
import { ApiRequestError } from '@/lib/api';
import { useAuthOptions, useDemoLogin } from '@/lib/auth';
import { PORTAL } from './role-portals';
import { Notice } from './ui';

/** Nút Đăng nhập trải nghiệm, bấm vào mở ba vai trò. Ẩn khi máy chủ không bật DEMO_LOGIN_ENABLED. */
export const DemoLogin = () => {
  const options = useAuthOptions();
  const demo = useDemoLogin();
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!options.data?.demoLoginEnabled) return null;
  const busy = demo.isPending || demo.isSuccess;
  return (
    <div className="demo-login">
      <button type="button" className="btn secondary lg" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        <Sparkles size={17} aria-hidden />
        Đăng nhập trải nghiệm
        <ChevronDown size={16} aria-hidden className={`pub-chev ${open ? 'up' : ''}`} />
      </button>
      {open && (
        <div id={id} className="role-quick" role="group" aria-label="Chọn vai trò trải nghiệm">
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
      )}
      {demo.error && (
        <Notice tone="danger" icon={KeyRound}>
          {demo.error instanceof ApiRequestError ? demo.error.message : 'Chưa vào được, vui lòng thử lại'}
        </Notice>
      )}
    </div>
  );
};
