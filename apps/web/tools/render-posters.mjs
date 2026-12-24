// Chụp ảnh tĩnh của ba thân chủ trong từng phòng tham vấn, mọi cảm xúc, cho thẻ ca và chế độ nhẹ 2D (public/rooms).
// Cần `pnpm dev` đang chạy với DEMO_LOGIN_ENABLED=true. Chạy từ apps/web:
//   node tools/render-posters.mjs [thư_mục_ra] [phòng ...]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve('next/package.json'))('sharp');
const [out = 'public/rooms', ...only] = process.argv.slice(2);
const URL = process.env.WEB_URL ?? 'http://localhost:3000';
// Đúng thứ tự nút trên trang xem thử
const ROOMS = ['counsel', 'garden', 'library', 'school', 'evening'];
const VARIANTS = ['a', 'b', 'c'];
const EMOTIONS = ['neutral', 'anxious', 'sad', 'tense', 'relieved', 'hesitant'];

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge', args: ['--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 1600, height: 1300 }, locale: 'vi-VN' });
const first = await context.newPage();
await first.goto(`${URL}/login`);
await first.getByRole('button', { name: 'Đăng nhập trải nghiệm' }).click();
await first.waitForURL(/\/student$/);
await first.close();

const jobs = ROOMS.flatMap((room, r) => (only.length && !only.includes(room) ? [] : VARIANTS.map((variant, v) => ({ room, r, variant, v }))));
const work = async () => {
  const page = await context.newPage();
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    await page.goto(`${URL}/student/room-preview`);
    const pick = (group, i) => page.locator(`[aria-label="${group}"] button`).nth(i).click();
    await pick('Nhân vật', job.v);
    await pick('Phòng', job.r);
    // Khung 1280x860 cố định, nằm bên phải thanh bên
    await page.addStyleTag({ content: '[data-testid="room-preview"]{position:fixed!important;inset:0 auto auto 320px;width:1280px;height:860px;aspect-ratio:auto!important;border-radius:0!important;border:0!important;z-index:9999}' });
    for (const [i, emotion] of EMOTIONS.entries()) {
      // Nút nằm dưới khung ảnh nên bấm bằng mã
      await page.locator(`[aria-label="Cảm xúc"] button`).nth(i).evaluate((b) => b.click());
      await page.locator('.scene-wrap[data-ready]').waitFor();
      await page.waitForTimeout(3200);
      const shot = await page.screenshot({ clip: { x: 320, y: 0, width: 1280, height: 860 } });
      const name = `${job.room === 'counsel' ? 'room' : job.room}-${job.variant}-${emotion}.jpg`;
      await sharp(shot).jpeg({ quality: 78, mozjpeg: true }).toFile(join(out, name));
    }
    console.log(job.room, job.variant);
  }
};
await Promise.all([1, 2, 3, 4].map(work));
await browser.close();
