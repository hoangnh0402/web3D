import { useEffect, type RefObject } from 'react';

/** Đóng menu nổi khi bấm ra ngoài `box` hoặc nhấn Esc. `close` nên là hàm ổn định. */
export const useDismiss = (open: boolean, box: RefObject<HTMLElement | null>, close: (open: false) => void) => {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, box, close]);
};
