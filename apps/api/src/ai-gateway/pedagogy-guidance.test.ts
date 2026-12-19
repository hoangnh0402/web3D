import { describe, expect, it } from 'vitest';
import { PEDAGOGY_SKILL_CODES } from '@lab-fourt/shared';
import {
  buildLocalPedagogyAssessment,
  derivePedagogyEmotion,
  matchReaction,
  parsePedagogyAssessment,
  simplePedagogyTurn,
} from './pedagogy-guidance';
import type { ClientTurnRequest } from './ai-gateway.types';

const profile = {
  activity: 'PEDAGOGY',
  counterpartRole: 'STUDENT',
  clientName: 'Minh',
  canTalkPrivately: true,
  privateTalkResponse: 'Dạ... vâng ạ.',
  hiddenInformation: [{ id: 'h1', content: 'Tối qua bố mẹ em cãi nhau, em không ngủ được.' }],
  reactions: [{ teacherMove: 'quát em đứng dậy trước lớp', response: 'Em có làm gì đâu!', keep: '' }],
};

const turn = (content: string, scene?: ClientTurnRequest['scene']): ClientTurnRequest => ({
  requestId: 'r',
  sessionId: 's',
  caseProfile: profile,
  clientState: {},
  history: [{ seq: 1, speaker: 'CLIENT', content: 'Dạ.' }],
  utterance: { seq: 2, content, inputMode: 'TEXT' },
  ...(scene ? { scene } : {}),
});

describe('pedagogy guidance', () => {
  it('không coi "chưa" hay "như" là lời quy kết', () => {
    const { emotion } = derivePedagogyEmotion('Em chưa làm bài như cô dặn à?', 'Dạ.', {}, 2, false);
    expect(emotion).not.toBe('TENSE');
    expect(derivePedagogyEmotion('Em hư quá!', 'Dạ.', {}, 2, false).emotion).toBe('TENSE');
  });

  it('khớp hướng phản ứng của ca theo độ trùng từ', () => {
    expect(matchReaction(profile.reactions, 'Minh, em đứng dậy trước lớp ngay!')?.response).toBe('Em có làm gì đâu!');
    expect(matchReaction(profile.reactions, 'Em có ổn không?')).toBeNull();
  });

  it('trước lớp chưa kể chuyện riêng, trao đổi riêng thì kể', () => {
    const inClass = simplePedagogyTurn(turn('Có chuyện gì vậy em?', { setting: 'CLASS', invite: null }));
    expect(inClass.text).not.toContain('bố mẹ');
    const inPrivate = simplePedagogyTurn(turn('Có chuyện gì vậy em?', { setting: 'PRIVATE', invite: null }));
    expect(inPrivate.text).toContain('bố mẹ');
  });

  it('nói đúng lời đồng ý khi backend chấp nhận lời mời trao đổi riêng', () => {
    expect(simplePedagogyTurn(turn('Em ra đây cô hỏi chút nhé.', { setting: 'CLASS', invite: 'ACCEPT' })).text).toBe('Dạ... vâng ạ.');
  });

  it('thiếu tiêu chí thì để "Chưa đủ dữ liệu", không quy thành điểm thấp', () => {
    const r = parsePedagogyAssessment({ summary: 'x', scores: [{ skill: 'PED_INQUIRY', level: 3, rationale: 'ok', evidence: [] }] });
    expect(r.scores.map((s) => s.skill)).toEqual([...PEDAGOGY_SKILL_CODES]);
    expect(r.scores.find((s) => s.skill === 'PED_INQUIRY')?.level).toBe(3);
    expect(r.scores.find((s) => s.skill === 'PED_SAFETY')?.level).toBeNull();
  });

  it('đánh giá cục bộ không chấm khi phiên chưa có lượt nào', () => {
    const r = buildLocalPedagogyAssessment([], '');
    expect(r.scores.every((s) => s.level === null)).toBe(true);
  });
});
