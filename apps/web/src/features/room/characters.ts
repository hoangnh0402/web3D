import type { Emotion, PedagogyAvatarKey, TalkSetting } from '@lab-fourt/shared';

/**
 * Nhân vật minh họa của phòng sư phạm. Dựng bằng hình khối đơn giản theo phong cách thân thiện (R-12),
 * dùng chung cho cảnh 3D và ảnh 2D để hai chế độ trông giống nhau.
 * seed (tên nhân vật) đổi nhẹ màu da, tóc và áo để các ca cùng lứa tuổi không giống hệt nhau.
 */
export interface Look {
  kind: 'child' | 'teen' | 'senior' | 'adult';
  female: boolean;
  /** Chiều cao, mét */
  height: number;
  skin: string;
  hair: string;
  /** Kiểu tóc: ngắn, buộc đuôi ngựa, tóc dài, búi */
  hairStyle: 'short' | 'ponytail' | 'long' | 'bun';
  top: string;
  bottom: string;
  /** Khăn quàng đỏ của học sinh tiểu học */
  scarf: boolean;
  /** Áo khoác ngoài của người lớn */
  jacket: string | null;
  /** Kính của đồng nghiệp lớn tuổi */
  glasses: boolean;
}

/** Bối cảnh: lớp học cho học sinh, phòng tiếp phụ huynh hoặc phòng giáo viên cho người lớn */
export type Place = 'classroom' | 'corner' | 'office';

const SKINS = ['#F2C9A6', '#E8B892', '#D9A57E'];
const HAIRS = ['#2B211C', '#3A2A22', '#1E1A18'];
const ADULT_TOPS = ['#5B7DB1', '#8C6A9E', '#4F8A7B', '#B26B4F'];
const JACKETS = ['#3E4A5C', '#6B5A4A', '#4A5A4E'];

export const hash = (s: string) => {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  return h >>> 0;
};

export const lookOf = (key: PedagogyAvatarKey, seed = ''): Look => {
  const h = hash(`${key}:${seed}`);
  const pick = <T,>(list: T[], shift: number) => list[(h >>> shift) % list.length]!;
  const female = key.endsWith('f');
  const base = { female, skin: pick(SKINS, 0), hair: pick(HAIRS, 3), glasses: false, jacket: null as string | null };
  switch (key.slice(0, 2)) {
    case 'k1':
      return { ...base, kind: 'child', height: 1.3, hairStyle: female ? 'ponytail' : 'short', top: '#F7F7F2', bottom: '#2F4A7A', scarf: true };
    case 'k2':
      return { ...base, kind: 'teen', height: 1.52, hairStyle: female ? pick(['ponytail', 'long'] as const, 5) : 'short', top: '#F7F7F2', bottom: '#27365A', scarf: false };
    case 'k3':
      return { ...base, kind: 'senior', height: 1.64, hairStyle: female ? 'long' : 'short', top: '#F4F6FA', bottom: '#2A2F3A', scarf: false };
    case 'pa':
      return { ...base, kind: 'adult', height: female ? 1.6 : 1.7, hairStyle: female ? 'bun' : 'short', top: pick(ADULT_TOPS, 7), bottom: '#3A3A40', scarf: false };
    default:
      return {
        ...base,
        kind: 'adult',
        height: female ? 1.6 : 1.72,
        hairStyle: female ? 'bun' : 'short',
        top: female ? '#E9E2D6' : '#DCE3EC',
        bottom: '#33363D',
        scarf: false,
        jacket: pick(JACKETS, 9),
        glasses: !female,
      };
  }
};

export const placeOf = (key: PedagogyAvatarKey, setting: TalkSetting | null): Place =>
  key.startsWith('pa') || key.startsWith('co') ? 'office' : setting === 'PRIVATE' ? 'corner' : 'classroom';

export const PLACE_LABELS: Record<Place, string> = {
  classroom: 'trong lớp học',
  corner: 'ở góc lớp, trao đổi riêng',
  office: 'trong phòng làm việc',
};

/** Nét mặt theo cảm xúc: độ cong miệng (âm là buồn), độ nghiêng lông mày (dương là cau), độ mở mắt */
export interface Face {
  mouth: number;
  brow: number;
  eyes: number;
  /** Cúi đầu, radian */
  nod: number;
  /** Nghiêng đầu, radian */
  tilt: number;
  /** Má hồng khi ngại hoặc giận */
  blush: number;
}

export const FACES: Record<Emotion, Face> = {
  NEUTRAL: { mouth: 0.15, brow: 0, eyes: 1, nod: 0, tilt: 0, blush: 0.1 },
  RELIEVED: { mouth: 0.6, brow: -0.15, eyes: 0.9, nod: 0, tilt: 0.06, blush: 0.25 },
  HESITANT: { mouth: -0.05, brow: -0.25, eyes: 0.85, nod: 0.14, tilt: -0.08, blush: 0.3 },
  ANXIOUS: { mouth: -0.2, brow: -0.4, eyes: 1.15, nod: 0.06, tilt: 0.04, blush: 0.15 },
  SAD: { mouth: -0.5, brow: -0.5, eyes: 0.7, nod: 0.22, tilt: -0.05, blush: 0.1 },
  TENSE: { mouth: -0.15, brow: 0.35, eyes: 0.9, nod: -0.04, tilt: 0, blush: 0.15 },
  ANGRY: { mouth: -0.4, brow: 0.7, eyes: 0.95, nod: -0.08, tilt: 0, blush: 0.55 },
};
