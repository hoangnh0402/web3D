import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { EMOTIONS } from '@lab-fourt/shared';
import { describe, expect, it } from 'vitest';
import { COUNSEL_ROOMS, counselRoomOf } from './counsel-rooms';
import { PLACES } from './places';
import { roomImage } from './RoomView';

const has = (url: string) => existsSync(join(process.cwd(), 'public', url));

describe('Các phòng tham vấn', () => {
  it('mỗi thân chủ luôn ở cùng một phòng, chưa có tên thì dùng phòng gốc', () => {
    expect(counselRoomOf('Hà Linh')).toBe(counselRoomOf(' Hà Linh '));
    expect(counselRoomOf('')).toBe('counsel');
  });

  it.each(COUNSEL_ROOMS)('phòng %s có đủ ảnh nền, đầu dò ánh sáng và ảnh tĩnh mọi cảm xúc', (room) => {
    expect(has(PLACES[room].plate)).toBe(true);
    expect(has(PLACES[room].probe)).toBe(true);
    for (const v of ['a', 'b', 'c'] as const) for (const e of EMOTIONS) expect(has(roomImage(v, e, null, '', room)), `${v} ${e}`).toBe(true);
  });
});
