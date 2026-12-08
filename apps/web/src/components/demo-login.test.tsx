import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoLogin } from './demo-login';

const state = vi.hoisted(() => ({ enabled: true, mutate: vi.fn() }));
vi.mock('@/lib/auth', () => ({
  useAuthOptions: () => ({ data: { registrationEnabled: true, rememberDays: 30, demoLoginEnabled: state.enabled } }),
  useDemoLogin: () => ({ mutate: state.mutate, isPending: false, isSuccess: false, error: null }),
}));

describe('DemoLogin', () => {
  beforeEach(() => {
    state.enabled = true;
    state.mutate.mockClear();
  });

  it('bấm nút thì hiện ba vai trò, chọn vai trò thì đăng nhập đúng vai trò đó', async () => {
    render(<DemoLogin />);
    expect(screen.queryByRole('button', { name: /Quản trị viên/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập trải nghiệm' }));
    for (const [name, role] of [
      [/Sinh viên/, 'STUDENT'],
      [/Giảng viên/, 'LECTURER'],
      [/Quản trị viên/, 'ADMIN'],
    ] as const) {
      await userEvent.click(screen.getByRole('button', { name }));
      expect(state.mutate).toHaveBeenLastCalledWith({ role });
    }
  });

  it('ở trang đăng nhập của một vai trò thì bấm là vào thẳng vai trò đó, không hiện lựa chọn', async () => {
    render(<DemoLogin role="LECTURER" />);
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập trải nghiệm' }));
    expect(state.mutate).toHaveBeenCalledWith({ role: 'LECTURER' });
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('máy chủ không bật thì không hiện nút', () => {
    state.enabled = false;
    render(<DemoLogin />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
