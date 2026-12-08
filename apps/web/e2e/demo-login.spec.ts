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

test('ở trang đăng nhập của vai trò nào thì vào thẳng vai trò đó', async ({ page, context }) => {
  const options = await (await page.request.get('/api/auth/options')).json();
  test.skip(!options.demoLoginEnabled, 'API chưa bật DEMO_LOGIN_ENABLED');
  for (const [login, url] of [
    ['/login', /\/student$/],
    ['/login/giang-vien', /\/lecturer$/],
    ['/login/quan-tri', /\/admin$/],
  ] as const) {
    await context.clearCookies();
    await page.goto(login);
    await page.getByRole('button', { name: 'Đăng nhập trải nghiệm' }).click();
    await expect(page).toHaveURL(url);
  }
});
