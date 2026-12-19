import type { Emotion, PedagogyAvatarKey, TalkSetting } from '@lab-fourt/shared';
import { FACES, lookOf, placeOf, type Look, type Place } from './characters';

/**
 * Ảnh minh họa phòng sư phạm dạng SVG, dùng cho thẻ ca, trang chuẩn bị và chế độ nhẹ 2D.
 * Vẽ bằng mã nên không cần tải tài sản nào và luôn khớp cảm xúc, bối cảnh của phiên.
 */

const W = 1600;
const H = 900;

const backdrop = (place: Place) => {
  if (place === 'office') {
    return `
      <rect width="${W}" height="${H}" fill="#EFE7DA"/>
      <rect y="640" width="${W}" height="260" fill="#C9A882"/>
      <rect x="120" y="140" width="420" height="300" rx="10" fill="#CFE3EE" stroke="#FFFFFF" stroke-width="16"/>
      <line x1="330" y1="140" x2="330" y2="440" stroke="#FFFFFF" stroke-width="10"/>
      <rect x="1080" y="120" width="380" height="440" fill="#B98D63"/>
      ${[0, 1, 2].map((i) => `<rect x="1095" y="${150 + i * 135}" width="350" height="12" fill="#8E6B49"/>`).join('')}
      ${Array.from({ length: 15 }, (_, i) => `<rect x="${1105 + (i % 5) * 66}" y="${168 + Math.floor(i / 5) * 135}" width="${30 + (i % 3) * 8}" height="100" rx="3" fill="${['#6C8EAD', '#C47A5A', '#8FB07A', '#D9B65C', '#9C7FB0'][i % 5]}"/>`).join('')}
      <circle cx="700" cy="230" r="54" fill="#FFFFFF" stroke="#8E7A66" stroke-width="8"/>
      <line x1="700" y1="230" x2="700" y2="196" stroke="#5A4A3A" stroke-width="6" stroke-linecap="round"/>
      <line x1="700" y1="230" x2="724" y2="242" stroke="#5A4A3A" stroke-width="6" stroke-linecap="round"/>`;
  }
  const board =
    place === 'classroom'
      ? `<rect x="360" y="110" width="880" height="330" rx="8" fill="#2F5A4C" stroke="#8B6A4A" stroke-width="16"/>
         <path d="M430 200 h260 M430 250 h340 M430 300 h200" stroke="#E8F0EA" stroke-width="7" stroke-linecap="round" opacity=".65"/>
         <rect x="380" y="440" width="840" height="14" fill="#A88A68"/>`
      : `<rect x="980" y="150" width="420" height="300" rx="10" fill="#F6EEDD" stroke="#C9B08C" stroke-width="10"/>
         ${[0, 1, 2].map((i) => `<rect x="${1010 + i * 128}" y="190" width="100" height="70" rx="6" fill="${['#F2B8A0', '#A9CBE0', '#BBD8A6'][i]}"/>`).join('')}
         <rect x="1010" y="290" width="356" height="16" rx="6" fill="#E3D3B5"/>
         <rect x="1010" y="320" width="300" height="16" rx="6" fill="#E3D3B5"/>`;
  const desks =
    place === 'classroom'
      ? [180, 520, 1080, 1420]
          .map(
            (x, i) => `<g opacity=".9">
          <rect x="${x - 120}" y="${560 + (i % 2) * 10}" width="240" height="22" rx="6" fill="#B98A5E"/>
          <rect x="${x - 110}" y="${582 + (i % 2) * 10}" width="14" height="70" fill="#8E6B49"/>
          <rect x="${x + 96}" y="${582 + (i % 2) * 10}" width="14" height="70" fill="#8E6B49"/>
          <circle cx="${x - 40}" cy="${500 + (i % 2) * 10}" r="30" fill="#3A2E28"/>
          <path d="M${x - 85} ${560 + (i % 2) * 10} q45 -60 90 0" fill="${['#F4F4EE', '#DCE6F2'][i % 2]}"/>
        </g>`,
          )
          .join('')
      : '';
  return `
    <rect width="${W}" height="${H}" fill="#F3EBDD"/>
    <rect y="620" width="${W}" height="280" fill="#CDAA7E"/>
    ${[0, 1, 2, 3, 4].map((i) => `<line x1="0" y1="${650 + i * 50}" x2="${W}" y2="${650 + i * 50}" stroke="#BE9A70" stroke-width="3"/>`).join('')}
    <rect x="40" y="130" width="230" height="320" rx="8" fill="#D6EAF2" stroke="#FFFFFF" stroke-width="14"/>
    <line x1="155" y1="130" x2="155" y2="450" stroke="#FFFFFF" stroke-width="8"/>
    ${board}
    ${desks}`;
};

const hairBack = (l: Look, cx: number, cy: number, r: number) => {
  // Tóc dài vẽ sau thân áo nên phần dưới khuất sau vai
  if (l.hairStyle === 'long') return `<rect x="${cx - r * 1.08}" y="${cy - r * 0.3}" width="${r * 2.16}" height="${r * 2.1}" rx="${r * 0.9}" fill="${l.hair}"/>`;
  if (l.hairStyle === 'ponytail') return `<ellipse cx="${cx + r * 0.95}" cy="${cy + r * 0.35}" rx="${r * 0.28}" ry="${r * 0.62}" fill="${l.hair}"/>`;
  if (l.hairStyle === 'bun') return `<circle cx="${cx}" cy="${cy - r * 1.02}" r="${r * 0.36}" fill="${l.hair}"/>`;
  return '';
};

const character = (l: Look, emotion: Emotion, place: Place) => {
  const f = FACES[emotion];
  // Học sinh nhỏ đứng thấp hơn trong khung; người lớn ngồi sau bàn
  const scale = { child: 0.82, teen: 0.92, senior: 1, adult: 1.02 }[l.kind];
  const cx = place === 'corner' ? 720 : 800;
  const headR = 92 * scale;
  const cy = 330 + (1 - scale) * 260 + f.nod * 80;
  const shoulderY = cy + headR * 1.25;
  const bodyW = 300 * scale;
  const mouthY = cy + headR * 0.45;
  const mouthW = headR * 0.42;
  const curve = f.mouth * headR * 0.35;
  const eyeY = cy + headR * 0.02;
  const eyeDx = headR * 0.36;
  const eyeH = 9 * f.eyes * scale;
  const browY = eyeY - headR * 0.3;
  const browTilt = f.brow * 14;
  const tilt = (f.tilt * 180) / Math.PI;
  const jacket = l.jacket
    ? `<path d="M${cx - bodyW / 2} ${H} L${cx - bodyW / 2} ${shoulderY + 70} Q${cx - bodyW / 2} ${shoulderY} ${cx - bodyW / 2 + 70} ${shoulderY} L${cx - 40} ${shoulderY} L${cx - 10} ${H} Z" fill="${l.jacket}"/>
       <path d="M${cx + bodyW / 2} ${H} L${cx + bodyW / 2} ${shoulderY + 70} Q${cx + bodyW / 2} ${shoulderY} ${cx + bodyW / 2 - 70} ${shoulderY} L${cx + 40} ${shoulderY} L${cx + 10} ${H} Z" fill="${l.jacket}"/>`
    : '';
  const scarf = l.scarf
    ? `<path d="M${cx - 60 * scale} ${shoulderY + 6} L${cx} ${shoulderY + 60 * scale} L${cx + 60 * scale} ${shoulderY + 6} Z" fill="#D93A2E"/>
       <path d="M${cx - 8} ${shoulderY + 50 * scale} l-26 ${90 * scale} l30 -10 z M${cx + 8} ${shoulderY + 50 * scale} l26 ${90 * scale} l-30 -10 z" fill="#C8312A"/>`
    : '';
  const glasses = l.glasses
    ? `<g fill="none" stroke="#3A3A3A" stroke-width="5"><circle cx="${cx - eyeDx}" cy="${eyeY}" r="${headR * 0.2}"/><circle cx="${cx + eyeDx}" cy="${eyeY}" r="${headR * 0.2}"/><line x1="${cx - eyeDx + headR * 0.2}" y1="${eyeY}" x2="${cx + eyeDx - headR * 0.2}" y2="${eyeY}"/></g>`
    : '';
  const fringe =
    l.hairStyle === 'short'
      ? `<path d="M${cx - headR} ${cy - headR * 0.05} Q${cx - headR} ${cy - headR * 1.15} ${cx} ${cy - headR * 1.12} Q${cx + headR} ${cy - headR * 1.15} ${cx + headR} ${cy - headR * 0.05} Q${cx + headR * 0.6} ${cy - headR * 0.6} ${cx - headR * 0.2} ${cy - headR * 0.55} Q${cx - headR * 0.7} ${cy - headR * 0.5} ${cx - headR} ${cy - headR * 0.05} Z" fill="${l.hair}"/>`
      : `<path d="M${cx - headR * 1.04} ${cy + headR * 0.1} Q${cx - headR * 1.1} ${cy - headR * 1.18} ${cx} ${cy - headR * 1.14} Q${cx + headR * 1.1} ${cy - headR * 1.18} ${cx + headR * 1.04} ${cy + headR * 0.1} Q${cx + headR * 0.7} ${cy - headR * 0.55} ${cx} ${cy - headR * 0.62} Q${cx - headR * 0.7} ${cy - headR * 0.55} ${cx - headR * 1.04} ${cy + headR * 0.1} Z" fill="${l.hair}"/>`;
  return `
    <g>
      <g transform="rotate(${tilt} ${cx} ${cy + headR})">${hairBack(l, cx, cy, headR)}</g>
      <path d="M${cx - bodyW / 2} ${H} L${cx - bodyW / 2} ${shoulderY + 80} Q${cx - bodyW / 2} ${shoulderY} ${cx - bodyW / 2 + 80} ${shoulderY} L${cx + bodyW / 2 - 80} ${shoulderY} Q${cx + bodyW / 2} ${shoulderY} ${cx + bodyW / 2} ${shoulderY + 80} L${cx + bodyW / 2} ${H} Z" fill="${l.top}" stroke="#D9D4C8" stroke-width="3"/>
      <path d="M${cx - 36 * scale} ${shoulderY} L${cx} ${shoulderY + 34 * scale} L${cx + 36 * scale} ${shoulderY}" fill="none" stroke="#C9C3B6" stroke-width="5"/>
      ${jacket}
      ${scarf}
      <rect x="${cx - 26 * scale}" y="${cy + headR * 0.75}" width="${52 * scale}" height="${headR * 0.6}" fill="${l.skin}"/>
      <g transform="rotate(${tilt} ${cx} ${cy + headR})">
        <circle cx="${cx}" cy="${cy}" r="${headR}" fill="${l.skin}"/>
        <ellipse cx="${cx - headR}" cy="${cy + headR * 0.1}" rx="${headR * 0.14}" ry="${headR * 0.2}" fill="${l.skin}"/>
        <ellipse cx="${cx + headR}" cy="${cy + headR * 0.1}" rx="${headR * 0.14}" ry="${headR * 0.2}" fill="${l.skin}"/>
        ${fringe}
        <ellipse cx="${cx - eyeDx}" cy="${eyeY}" rx="${9 * scale}" ry="${eyeH}" fill="#2A2320"/>
        <ellipse cx="${cx + eyeDx}" cy="${eyeY}" rx="${9 * scale}" ry="${eyeH}" fill="#2A2320"/>
        <line x1="${cx - eyeDx - 22 * scale}" y1="${browY - browTilt * -0.5}" x2="${cx - eyeDx + 22 * scale}" y2="${browY + browTilt * 0.5}" stroke="${l.hair}" stroke-width="${7 * scale}" stroke-linecap="round"/>
        <line x1="${cx + eyeDx - 22 * scale}" y1="${browY + browTilt * 0.5}" x2="${cx + eyeDx + 22 * scale}" y2="${browY - browTilt * -0.5}" stroke="${l.hair}" stroke-width="${7 * scale}" stroke-linecap="round"/>
        <ellipse cx="${cx - headR * 0.55}" cy="${cy + headR * 0.32}" rx="${headR * 0.16}" ry="${headR * 0.09}" fill="#E8826E" opacity="${f.blush}"/>
        <ellipse cx="${cx + headR * 0.55}" cy="${cy + headR * 0.32}" rx="${headR * 0.16}" ry="${headR * 0.09}" fill="#E8826E" opacity="${f.blush}"/>
        <path d="M${cx - mouthW / 2} ${mouthY} Q${cx} ${mouthY + curve} ${cx + mouthW / 2} ${mouthY}" fill="none" stroke="#7A3B33" stroke-width="${6 * scale}" stroke-linecap="round"/>
        ${glasses}
      </g>
    </g>`;
};

const foreground = (place: Place) =>
  place === 'office'
    ? `<rect x="0" y="760" width="${W}" height="140" fill="#9C7752"/><rect x="0" y="752" width="${W}" height="16" fill="#B78E63"/>
       <rect x="980" y="700" width="160" height="60" rx="6" fill="#F4F1EA"/><rect x="1000" y="690" width="120" height="14" rx="4" fill="#E0D9CC"/>
       <rect x="420" y="710" width="90" height="50" rx="10" fill="#FFFFFF"/><rect x="510" y="722" width="22" height="26" rx="10" fill="none" stroke="#FFFFFF" stroke-width="7"/>`
    : `<rect x="0" y="780" width="${W}" height="120" fill="#B98A5E"/><rect x="0" y="770" width="${W}" height="18" fill="#C99B6D"/>
       <rect x="560" y="725" width="220" height="50" rx="4" fill="#FFFFFF" transform="rotate(-4 670 750)"/>
       <rect x="590" y="740" width="140" height="6" fill="#C7D3E0" transform="rotate(-4 670 750)"/>`;

/** SVG thô, dùng trực tiếp trong trang hoặc mã hóa thành data URI */
export const classroomSvg = (key: PedagogyAvatarKey, emotion: Emotion = 'NEUTRAL', setting: TalkSetting | null = null, seed = '') => {
  const place = placeOf(key, setting);
  const look = lookOf(key, seed);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${backdrop(place)}${character(look, emotion, place)}${foreground(place)}</svg>`;
};

const cache = new Map<string, string>();
/** Ảnh dạng data URI cho thuộc tính backgroundImage */
export const classroomImage = (key: PedagogyAvatarKey, emotion: Emotion = 'NEUTRAL', setting: TalkSetting | null = null, seed = '') => {
  const id = `${key}|${emotion}|${setting}|${seed}`;
  let url = cache.get(id);
  if (!url) {
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(classroomSvg(key, emotion, setting, seed))}`;
    if (cache.size > 200) cache.clear();
    cache.set(id, url);
  }
  return url;
};
