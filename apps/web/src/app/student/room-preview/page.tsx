'use client';

import { useState } from 'react';
import {
  AVATAR_KEYS,
  AVATAR_LABELS,
  EMOTIONS,
  EMOTION_LABELS,
  TALK_SETTINGS,
  TALK_SETTING_LABELS,
  isPedagogyAvatar,
  type AvatarKey,
  type Emotion,
  type TalkSetting,
} from '@lab-fourt/shared';
import { PageHead } from '@/components/ui';
import { RoomView } from '@/features/room/RoomView';

/** Xem thử phòng 3D với từng nhân vật và cảm xúc, trước khi có phiên thực hành thật */
export default function RoomPreviewPage() {
  const [variant, setVariant] = useState<AvatarKey>('a');
  const [emotion, setEmotion] = useState<Emotion>('NEUTRAL');
  const [setting, setSetting] = useState<TalkSetting>('CLASS');
  // Chỉ học sinh mới có hai bối cảnh trước lớp và trao đổi riêng
  const student = isPedagogyAvatar(variant) && variant.startsWith('k');

  return (
    <>
      <PageHead title="Xem thử phòng thực hành" sub="Kéo chuột hoặc dùng phím mũi tên để xoay góc nhìn." />
      <div className="stack">
        <div className="chips" role="group" aria-label="Nhân vật">
          {AVATAR_KEYS.map((k) => (
            <button key={k} type="button" className="chip" aria-pressed={variant === k} onClick={() => setVariant(k)}>
              {AVATAR_LABELS[k]}
            </button>
          ))}
        </div>
        <div className="chips" role="group" aria-label="Cảm xúc">
          {EMOTIONS.map((e) => (
            <button key={e} type="button" className="chip" aria-pressed={emotion === e} onClick={() => setEmotion(e)}>
              {EMOTION_LABELS[e]}
            </button>
          ))}
        </div>
        {student && (
          <div className="chips" role="group" aria-label="Bối cảnh">
            {TALK_SETTINGS.map((s) => (
              <button key={s} type="button" className="chip" aria-pressed={setting === s} onClick={() => setSetting(s)}>
                {TALK_SETTING_LABELS[s]}
              </button>
            ))}
          </div>
        )}
      </div>
      <section
        className="panel"
        data-testid="room-preview"
        style={{ padding: 0, overflow: 'hidden', aspectRatio: '16 / 10', position: 'relative' }}
      >
        {/* key buộc dựng lại khi đổi nhân vật để giải phóng mô hình cũ */}
        <RoomView key={variant} variant={variant} emotion={emotion} setting={student ? setting : null} />
      </section>
    </>
  );
}
