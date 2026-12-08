import { expect, test } from '@playwright/test';

/** Đăng nhập trải nghiệm: cần API chạy với DEMO_LOGIN_ENABLED=true và đã seed tài khoản mẫu */
test('vào thẳng cả ba vai trò từ trang chủ, không cần mật khẩu', async ({ page }) => {
  const options = await (await page.request.get('/api/auth/options')).json();
  test.skip(!options.demoLoginEnabled, 'API chưa bật DEMO_LOGIN_ENABLED');
  for (const [name, url] of [
    [/^Sinh viên/, /\/student$/],
    [/^Giảng viên/, /\/lecturer$/],
    [/^Quản trị viên/, /\/admin$/],
  ] as const) {
    await page.goto('/');
    await page.getByRole('button', { name: 'Đăng nhập trải nghiệm' }).click();
    await page.getByRole('group', { name: 'Chọn vai trò trải nghiệm' }).getByRole('button', { name }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole('heading').first()).toBeVisible();
  }
});
