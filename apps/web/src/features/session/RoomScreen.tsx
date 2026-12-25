'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  DoorOpen,
  Users,
  CloudOff,
  Loader2,
  Mic,
  MicOff,
  Radio,
  Send,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import {
  COUNTERPART_LABELS,
  TALK_SETTING_LABELS,
  type InputMode,
  type MessageDto,
  type SessionDetail,
  type SessionEvent,
  type TalkSetting,
} from '@lab-fourt/shared';
import { Modal } from '@/components/modal';
import { MsgLine } from '@/components/msg-line';
import { Notice } from '@/components/ui';
import { ApiRequestError } from '@/lib/api';
import { endSession, sendTurn, setRenderMode, transcribe } from '@/lib/sessions';
import { preloadRoom, RoomStage, useWebGL2 } from '@/features/room/RoomView';
import type { Activity } from '@/features/room/rig';
import { MAX_RECORD_SECONDS, useRecorder, type MicProblem } from './useRecorder';
import { useRealtimeVoice, type RealtimeUtterance } from './useRealtimeVoice';
import { useSessionStream } from './useSessionStream';
import { useSpeechPlayer } from './useSpeechPlayer';

type Phase = 'ready' | 'live' | 'recording' | 'transcribing' | 'confirm' | 'ai' | 'speaking' | 'offline' | 'error';

const stateText = (who: string): Record<Phase, string> => ({
  ready: 'Nhấn micro để nói hoặc nhập văn bản',
  live: 'Đang trò chuyện giọng nói trực tiếp — nói xong hệ thống tự gửi',
  recording: 'Đang ghi âm, nhấn để dừng',
  transcribing: 'Đang chuyển lời nói thành văn bản',
  confirm: 'Kiểm tra văn bản, sửa nếu cần rồi bấm Gửi',
  ai: `${who} đang trả lời`,
  speaking: `${who} đang nói`,
  offline: 'Mất kết nối. Nội dung của bạn vẫn được giữ, đang kết nối lại',
  error: `${who} chưa trả lời được. Lời của bạn đã được lưu`,
});
const STATE_TEXT = stateText('Thân chủ');

/** Lời mời mặc định, người học sửa được trước khi gửi */
const INVITE_TEXT = 'Cô muốn nghe ý kiến của em. Mình ra góc lớp nói chuyện riêng một chút nhé?';

const MIC_HELP: Record<Exclude<MicProblem, null>, string> = {
  denied: 'Trình duyệt chưa cho phép dùng micro. Mở cài đặt trang để cấp quyền, hoặc tiếp tục bằng văn bản.',
  unavailable: 'Không tìm thấy micro trên thiết bị này. Bạn vẫn có thể tiếp tục bằng văn bản.',
  insecure: 'Micro chỉ dùng được khi truy cập qua HTTPS. Bạn vẫn có thể tiếp tục bằng văn bản.',
};

/** Cảnh báo trước khi hết giờ (FR-SES-07) */
const WARN_BEFORE_MS = 2 * 60_000;
const INTRO_KEY = 'lf.room.introSeen';
const VOICE_MODE_KEY = 'lf.room.voiceMode';

// ---------- Trạng thái hội thoại ----------

interface Live {
  messages: MessageDto[];
  caption: string;
  aiBusy: boolean;
  error: string | null;
  safety: string | null;
}

type Action =
  | { type: 'load'; session: SessionDetail }
  | { type: 'event'; event: SessionEvent }
  | { type: 'upsert'; message: MessageDto }
  | { type: 'retrying' }
  | { type: 'dismiss-safety' };

const upsert = (list: MessageDto[], m: MessageDto) =>
  list.some((x) => x.seq === m.seq) ? list.map((x) => (x.seq === m.seq ? m : x)) : [...list, m].sort((a, b) => a.seq - b.seq);

const reducer = (s: Live, a: Action): Live => {
  switch (a.type) {
    case 'load':
      return {
        ...s,
        messages: a.session.messages,
        aiBusy: a.session.aiBusy,
        caption: a.session.aiBusy ? s.caption : '',
        error: a.session.awaitingRetry ? STATE_TEXT.error : null,
      };
    case 'upsert':
      return { ...s, messages: upsert(s.messages, a.message) };
    case 'retrying':
      return { ...s, error: null, aiBusy: true, caption: '' };
    case 'dismiss-safety':
      return { ...s, safety: null };
    case 'event': {
      const e = a.event;
      if (e.type === 'delta') return { ...s, caption: e.reset ? '' : s.caption + e.text };
      if (e.type === 'message') {
        return { ...s, messages: upsert(s.messages, e.message), caption: e.message.speaker === 'CLIENT' ? '' : s.caption };
      }
      if (e.type === 'busy') return { ...s, aiBusy: e.busy, error: e.busy ? null : s.error };
      if (e.type === 'turn-error') return { ...s, aiBusy: false, caption: '', error: e.message };
      if (e.type === 'safety') return { ...s, safety: e.guidance };
      return s;
    }
  }
};

const useNow = () => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return now;
};

const clock = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

// ---------- Màn hình ----------

/** SCR-06 Phòng tham vấn (docs/srs/05 mục 2). Hội thoại là HTML nằm ngoài vùng 3D. */
export const RoomScreen = ({ session, onResync }: { session: SessionDetail; onResync: () => void }) => {
  const router = useRouter();
  const qc = useQueryClient();
  const c = session.case;
  const ped = c.pedagogy;
  // Tên vai hiển thị: "Thân chủ Minh Anh", "Học sinh Minh", "Phụ huynh Anh Quân"
  const roleLabel = COUNTERPART_LABELS[c.counterpartRole];
  const texts = ped ? stateText(roleLabel) : STATE_TEXT;
  const [showTask, setShowTask] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [live, dispatch] = useReducer(reducer, {
    messages: session.messages,
    caption: '',
    aiBusy: session.aiBusy,
    error: session.awaitingRetry ? STATE_TEXT.error : null,
    safety: null,
  });
  const [draft, setDraft] = useState('');
  const [voice, setVoice] = useState<{ text: string; confidence: number | null } | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const [intro, setIntro] = useState(false);
  const webglOk = useWebGL2();
  const [chosenView, setChosenView] = useState<'3D' | '2D'>(session.renderMode === 'LITE_2D' ? '2D' : '3D');
  const [gfxNote, setGfxNote] = useState('');
  const [lowFps, setLowFps] = useState(false);
  const lastAttempt = useRef<{ clientTurnId: string; content: string } | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const autoEnded = useRef(false);
  const ttsEnabled = Boolean(session.ttsEnabled);
  const realtimeSttEnabled = Boolean(session.realtimeSttEnabled);
  const [voiceMode, setVoiceMode] = useState<'realtime' | 'review'>(realtimeSttEnabled ? 'realtime' : 'review');
  const speech = useSpeechPlayer(session.id, ttsEnabled);
  const seenClientSeq = useRef(
    Math.max(0, ...session.messages.filter((m) => m.speaker === 'CLIENT').map((m) => m.seq)),
  );
  const realtimeStopRef = useRef<() => void>(() => undefined);
  const now = useNow();

  useEffect(() => {
    if (!realtimeSttEnabled) return;
    try {
      const saved = localStorage.getItem(VOICE_MODE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc tùy chọn chế độ giọng nói từ trình duyệt sau khi mount
      if (saved === 'review' || saved === 'realtime') setVoiceMode(saved);
    } catch {
      // Bỏ qua lỗi bộ nhớ cục bộ
    }
  }, [realtimeSttEnabled]);

  // Tải lại phiên từ máy chủ (sau khi kết nối lại) thì thay trạng thái cục bộ và không tự đọc lại tin cũ
  useEffect(() => {
    const maxSeq = Math.max(0, ...session.messages.filter((m) => m.speaker === 'CLIENT').map((m) => m.seq));
    seenClientSeq.current = Math.max(seenClientSeq.current, maxSeq);
    dispatch({ type: 'load', session });
  }, [session]);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc lựa chọn đã lưu sau khi mount
      if (!localStorage.getItem(INTRO_KEY)) setIntro(true);
    } catch {
      // Không đọc được bộ nhớ trình duyệt thì bỏ qua hướng dẫn
    }
  }, []);

  const goToSummary = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['sessions'] });
    router.replace(`/student/history/${session.id}`);
  }, [qc, router, session.id]);

  const stream = useSessionStream(
    session.id,
    session.status === 'IN_PROGRESS',
    (event) => {
      if (event.type === 'ended') {
        realtimeStopRef.current();
        speech.stop();
        goToSummary();
        return;
      }
      dispatch({ type: 'event', event });
      if (event.type === 'message' && event.message.speaker === 'CLIENT' && event.message.seq > seenClientSeq.current) {
        seenClientSeq.current = event.message.seq;
        void speech.play(event.message.seq, { auto: true });
      }
    },
    onResync,
  );

  // Tin nhắn mới thì cuộn mượt. Chữ AI trả dần về hàng chục lần mỗi giây, mỗi lần lại bắt đầu một hiệu ứng
  // cuộn mượt mới chồng lên hiệu ứng cũ làm khung hội thoại giật, nên lúc đó cuộn tức thì.
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [live.messages]);
  useEffect(() => {
    if (live.caption) logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [live.caption]);

  const recorder = useRecorder(async (blob) => {
    setTranscribing(true);
    setNotice(null);
    try {
      const r = await transcribe(session.id, blob);
      setDraft(r.text);
      setVoice({ text: r.text, confidence: r.confidence });
    } catch (err) {
      setNotice(err instanceof ApiRequestError ? err.message : 'Chưa nhận dạng được giọng nói. Hãy nói lại hoặc nhập văn bản.');
    } finally {
      setTranscribing(false);
    }
  });

  // ---------- Thời gian ----------
  const deadline = new Date(session.deadline).getTime();
  const elapsed = now - new Date(session.startedAt).getTime();
  const remaining = deadline - now;

  const finish = useCallback(async () => {
    setEnding(true);
    realtimeStopRef.current();
    recorder.cancel();
    speech.stop();
    try {
      await endSession(session.id);
    } catch {
      // Phiên có thể đã được máy chủ kết thúc; vẫn chuyển sang trang tóm tắt
    }
    goToSummary();
  }, [goToSummary, recorder, session.id, speech]);

  // Hết giờ thì tự kết thúc và lưu
  useEffect(() => {
    if (remaining <= 0 && !autoEnded.current && session.status === 'IN_PROGRESS') {
      autoEnded.current = true;
      void finish();
    }
  }, [remaining, finish, session.status]);

  // ---------- Gửi lượt ----------
  const submit = useCallback(
    async (turn: {
      clientTurnId: string;
      content: string;
      inputMode: InputMode;
      sttConfidence?: number;
      sttEdited?: boolean;
      intent?: 'INVITE_PRIVATE';
    }) => {
      setSending(true);
      setNotice(null);
      try {
        const message = await sendTurn(session.id, turn);
        dispatch({ type: 'upsert', message });
        return true;
      } catch (err) {
        setNotice(err instanceof ApiRequestError ? err.message : 'Chưa gửi được. Nội dung của bạn vẫn còn, hãy thử lại.');
        return false;
      } finally {
        setSending(false);
      }
    },
    [session.id],
  );

  const handleRealtimeUtterance = useCallback(
    (u: RealtimeUtterance) => {
      const content = u.text.trim();
      if (!content) return;
      speech.unlock();
      speech.stop();
      void submit({
        clientTurnId: crypto.randomUUID(),
        content,
        inputMode: 'VOICE',
        ...(u.confidence !== undefined ? { sttConfidence: u.confidence } : {}),
        sttEdited: false,
      });
    },
    [speech, submit],
  );

  const speakingNow = speech.loadingSeq !== null || speech.playingSeq !== null;
  const realtimePaused = live.aiBusy || sending || speakingNow || Boolean(live.error) || stream === 'reconnecting' || ending;
  const realtime = useRealtimeVoice(session.id, realtimeSttEnabled, realtimePaused, handleRealtimeUtterance);
  useEffect(() => {
    realtimeStopRef.current = realtime.stop;
  }, [realtime.stop]);

  const useRealtimeMode = realtimeSttEnabled && voiceMode === 'realtime';
  const micProblem = useRealtimeMode ? realtime.problem : recorder.problem;

  const phase: Phase = recorder.recording
    ? 'recording'
    : transcribing
      ? 'transcribing'
      : live.aiBusy
        ? 'ai'
        : live.error
          ? 'error'
          : stream === 'reconnecting'
            ? 'offline'
            : speakingNow
              ? 'speaking'
              : realtime.active
                ? 'live'
                : voice && draft
                  ? 'confirm'
                  : 'ready';
  const inputLocked = phase === 'ai' || phase === 'recording' || phase === 'transcribing' || sending;
  const canSend =
    !!draft.trim() &&
    (phase === 'ready' || phase === 'live' || phase === 'confirm' || phase === 'speaking' || phase === 'offline') &&
    !sending;

  const send = async () => {
    const content = draft.trim();
    if (!canSend) return;
    speech.unlock();
    speech.stop();
    // Bấm Gửi lại cùng nội dung sau khi mất mạng thì dùng lại mã lượt cũ để không tạo lượt trùng
    const clientTurnId =
      lastAttempt.current?.content === content ? lastAttempt.current.clientTurnId : crypto.randomUUID();
    lastAttempt.current = { clientTurnId, content };
    const ok = await submit({
      clientTurnId,
      content,
      inputMode: voice ? 'VOICE' : 'TEXT',
      ...(voice ? { sttConfidence: voice.confidence ?? undefined, sttEdited: content !== voice.text.trim() } : {}),
      ...(inviting ? { intent: 'INVITE_PRIVATE' as const } : {}),
    });
    if (ok) {
      setDraft('');
      setVoice(null);
      setInviting(false);
      lastAttempt.current = null;
    }
  };

  /** Thử lại lượt cuối chưa có phản hồi bằng chính mã lượt đã lưu (FR-CONV-08) */
  const retry = async () => {
    const last = live.messages.at(-1);
    if (!last || last.speaker !== 'STUDENT' || !last.clientTurnId) return;
    speech.unlock();
    speech.stop();
    dispatch({ type: 'retrying' });
    const ok = await submit({
      clientTurnId: last.clientTurnId,
      content: last.content,
      inputMode: last.inputMode ?? 'TEXT',
      ...(last.sttConfidence !== null ? { sttConfidence: last.sttConfidence } : {}),
      sttEdited: last.sttEdited,
    });
    if (!ok) onResync();
  };

  const toggleMic = () => {
    if (micProblem || phase === 'transcribing' || phase === 'offline') return;
    speech.unlock();
    if (useRealtimeMode) {
      if (realtime.active) {
        // Nếu nhân vật đang nói mà người dùng bấm mic: ngắt lời nhân vật để nói ngay; ngược lại tắt micro trực tiếp
        if (speakingNow) {
          speech.stop();
        } else {
          realtime.stop();
        }
      } else {
        if (phase === 'ai') return;
        speech.stop();
        void realtime.start();
      }
      return;
    }
    if (phase === 'ai') return;
    if (recorder.recording) recorder.stop();
    else {
      speech.stop();
      void recorder.start();
    }
  };

  const switchVoiceMode = (mode: 'realtime' | 'review') => {
    if (mode === voiceMode) return;
    if (realtime.active) realtime.stop();
    if (recorder.recording) recorder.cancel();
    setVoiceMode(mode);
    try {
      localStorage.setItem(VOICE_MODE_KEY, mode);
    } catch {
      // Bỏ qua lỗi bộ nhớ cục bộ
    }
  };

  // ---------- Hiển thị ----------
  const view: '3D' | '2D' = webglOk === false ? '2D' : chosenView;
  const switchView = (v: '3D' | '2D') => {
    if (v === '3D' && webglOk === false) return;
    setChosenView(v);
    setLowFps(false);
    setGfxNote('');
    void setRenderMode(session.id, v === '3D' ? 'THREE_D' : 'LITE_2D').catch(() => undefined);
  };
  const onLost = useCallback(() => {
    setChosenView('2D');
    setGfxNote('Phòng 3D gặp lỗi đồ họa, hệ thống đã chuyển sang chế độ nhẹ. Hội thoại không bị ảnh hưởng.');
  }, []);
  // Phòng 3D tự hạ mức đồ họa trước; chỉ gọi tới đây khi đã ở mức thấp nhất mà vẫn chậm
  const onFps = useCallback(() => setLowFps(true), []);

  const lastClient = [...live.messages].reverse().find((m) => m.speaker === 'CLIENT');
  // Ngữ cảnh hiện tại lấy theo lượt gần nhất có ghi ngữ cảnh, để nhãn chỉ đổi khi học sinh thực sự đồng ý
  const setting: TalkSetting | null = [...live.messages].reverse().find((m) => m.setting)?.setting ?? session.setting;
  const canInvite = !!ped?.canTalkPrivately && setting === 'CLASS';
  // Tải sẵn góc trao đổi riêng trong lúc trò chuyện trước lớp, để học sinh nhận lời là chuyển cảnh ngay.
  // Đợi 6 giây cho phòng hiện tại hiện xong, không tranh mạng với nó.
  useEffect(
    () => (canInvite && view === '3D' ? preloadRoom(c.avatarKey, 'PRIVATE', c.clientName, 6000) : undefined),
    [canInvite, view, c.avatarKey, c.clientName],
  );
  const invite = () => {
    setInviting(true);
    setDraft((d) => d || INVITE_TEXT);
    window.setTimeout(() => document.getElementById('composer-input')?.focus(), 0);
  };
  const emotion = lastClient?.emotion ?? 'NEUTRAL';
  const caption = live.caption || (phase === 'ai' ? '' : (lastClient?.content ?? ''));
  const activity: Activity =
    speech.playingSeq !== null
      ? 'responding'
      : phase === 'ai'
        ? live.caption
          ? 'responding'
          : 'thinking'
        : phase === 'recording' || phase === 'live' || phase === 'confirm' || phase === 'transcribing' || draft
          ? 'listening'
          : 'idle';
  const studentTurns = live.messages.filter((m) => m.speaker === 'STUDENT').length;
  const closeIntro = () => {
    setIntro(false);
    try {
      localStorage.setItem(INTRO_KEY, '1');
    } catch {
      // Không lưu được thì lần sau hiện lại hướng dẫn
    }
  };

  return (
    <>
      <div className="room">
        <section className="stage" aria-label={ped ? 'Phòng tình huống sư phạm' : 'Phòng tham vấn'}>
          {webglOk !== null && (
            <RoomStage
              variant={c.avatarKey}
              emotion={emotion}
              activity={activity}
              speechLevelRef={speech.speechLevelRef}
              view={view}
              onLost={onLost}
              onFps={onFps}
              setting={setting}
              seed={c.clientName}
              label={ped ? `${roleLabel} ${c.clientName}, ${setting ? TALK_SETTING_LABELS[setting].toLowerCase() : 'trong phòng làm việc'}` : `Thân chủ ${c.clientName} trong phòng tham vấn`}
            />
          )}
          <div className="stage-top">
            <div className="row" style={{ gap: 6 }}>
              {/* FR-SES-10: nhãn môi trường mô phỏng luôn hiển thị */}
              <span className="glass">
                <span className="dot" aria-hidden />
                Môi trường mô phỏng
              </span>
              <span className="glass num" aria-label={`Đã dùng ${clock(elapsed)} trên ${c.maxDurationMin} phút`}>
                {clock(elapsed)} / {c.maxDurationMin}:00
              </span>
              {setting && (
                <span className={`glass setting-badge ${setting === 'PRIVATE' ? 'private' : ''}`} role="status">
                  {setting === 'PRIVATE' ? <DoorOpen size={14} aria-hidden /> : <Users size={14} aria-hidden />}
                  {TALK_SETTING_LABELS[setting]}
                </span>
              )}
            </div>
            <div className="seg" role="group" aria-label="Chế độ hiển thị">
              <button type="button" aria-pressed={view === '3D'} disabled={webglOk === false} onClick={() => switchView('3D')}>
                3D
              </button>
              <button type="button" aria-pressed={view === '2D'} onClick={() => switchView('2D')}>
                2D
              </button>
            </div>
          </div>

          {phase === 'offline' && (
            <div className="room-offline" role="status">
              <WifiOff size={13} aria-hidden style={{ verticalAlign: -2, marginRight: 6 }} />
              Mất kết nối, đang kết nối lại
            </div>
          )}
          {remaining > 0 && remaining <= WARN_BEFORE_MS && (
            <div className="banner">
              <Notice tone="warn" icon={AlertTriangle}>
                Phiên còn khoảng {Math.ceil(remaining / 60_000)} phút. Hết giờ hệ thống sẽ tự kết thúc và lưu hội thoại.
              </Notice>
            </div>
          )}
          {lowFps && view === '3D' && !gfxNote && (
            <div className="banner">
              <Notice tone="warn" icon={AlertTriangle}>
                <div className="row between">
                  <span>Phòng 3D đang chạy chậm trên thiết bị này.</span>
                  <button type="button" className="btn secondary sm" onClick={() => switchView('2D')}>
                    Chuyển sang chế độ nhẹ
                  </button>
                </div>
              </Notice>
            </div>
          )}
          {(gfxNote || webglOk === false) && (
            <div className="banner">
              <Notice tone="warn" icon={AlertTriangle}>
                <div className="row between">
                  <span>{gfxNote || 'Thiết bị này chưa hỗ trợ phòng 3D, bạn đang dùng chế độ nhẹ.'}</span>
                  {gfxNote && (
                    <button type="button" className="icon-btn" aria-label="Đóng thông báo" onClick={() => setGfxNote('')}>
                      <X size={15} />
                    </button>
                  )}
                </div>
              </Notice>
            </div>
          )}
          {live.safety && (
            <div className="safety" role="alert">
              <ShieldAlert size={22} color="var(--danger)" aria-hidden style={{ flex: 'none' }} />
              <div className="stack" style={{ gap: 6 }}>
                <h3>Tín hiệu cần chú ý về an toàn</h3>
                <p className="small">{live.safety}</p>
                <div>
                  <button type="button" className="btn secondary sm" onClick={() => dispatch({ type: 'dismiss-safety' })}>
                    Tôi đã đọc
                  </button>
                </div>
              </div>
            </div>
          )}
          <div className="caption" aria-live="polite">
            <b>{ped ? `${roleLabel} ${c.clientName}` : c.clientName}</b>
            {phase === 'ai' && !live.caption ? (
              <span className="typing" aria-label={`${ped ? roleLabel : 'Thân chủ'} đang suy nghĩ`}>
                <i />
                <i />
                <i />
              </span>
            ) : phase === 'error' ? (
              <p className="muted">{ped ? roleLabel : 'Thân chủ'} chưa trả lời được.</p>
            ) : (
              <p>{caption}</p>
            )}
          </div>
          {intro && (
            <div className="intro">
              <div className="card" role="dialog" aria-label={ped ? 'Làm quen với phòng sư phạm' : 'Làm quen với phòng tham vấn'}>
                <h2>{ped ? 'Làm quen với phòng sư phạm' : 'Làm quen với phòng tham vấn'}</h2>
                {ped ? (
                  <ol className="small">
                    <li>Bạn là giáo viên, đứng đối diện {roleLabel.toLowerCase()}. Kéo chuột hoặc dùng phím mũi tên để xoay góc nhìn.</li>
                    <li>Nhấn micro để nói hoặc nhập văn bản. Nhân vật trả lời bằng chữ{ttsEnabled ? ' kèm giọng nói' : ''} trên màn hình.</li>
                    <li>Bấm Xem nhiệm vụ để đọc lại sự việc mà không rời phiên.{ped.canTalkPrivately ? ' Bấm Mời trao đổi riêng khi muốn nói chuyện riêng với học sinh.' : ''}</li>
                    <li>Khi đã có hướng xử lý, bấm Kết thúc phiên để xem nhận xét.</li>
                  </ol>
                ) : (
                  <ol className="small">
                    <li>Thân chủ ngồi chếch đối diện bạn. Kéo chuột, vuốt hoặc dùng phím mũi tên để xoay góc nhìn.</li>
                    <li>Nhấn micro để nói hoặc nhập văn bản ở khung hội thoại.</li>
                    <li>Thân chủ trả lời bằng chữ{ttsEnabled ? ' kèm giọng nói' : ''} trên màn hình.</li>
                    <li>Khi xong, bấm Kết thúc phiên. Hết giờ hệ thống sẽ tự lưu.</li>
                  </ol>
                )}
                <button type="button" className="btn primary" onClick={closeIntro}>
                  Bắt đầu trò chuyện
                </button>
              </div>
            </div>
          )}
        </section>

        <section className={ped ? 'talk with-tools' : 'talk'} aria-label="Hội thoại">
          <div className="talk-head">
            <div>
              <b>{c.title}</b>
              <div className="small muted">
                {roleLabel} {c.clientName}
                {c.grade ? `, lớp ${c.grade}` : ''}
              </div>
            </div>
            <div className="talk-head-actions">
              {ttsEnabled && (
                <button
                  type="button"
                  className="btn secondary sm"
                  aria-pressed={speech.muted}
                  aria-label={speech.muted ? 'Bật giọng nói nhân vật' : 'Tắt giọng nói nhân vật'}
                  onClick={() => {
                    speech.unlock();
                    speech.toggleMute();
                  }}
                >
                  {speech.muted ? <VolumeX size={15} aria-hidden /> : <Volume2 size={15} aria-hidden />}
                  {speech.muted ? 'Đang tắt tiếng' : 'Giọng nói'}
                </button>
              )}
              <button type="button" className="btn secondary sm" onClick={() => setConfirmEnd(true)}>
                <Square size={15} aria-hidden />
                Kết thúc phiên
              </button>
            </div>
          </div>
          {ped && (
            <div className="talk-tools" role="toolbar" aria-label="Thao tác phòng sư phạm">
              <button type="button" className="btn ghost sm" onClick={() => setShowTask(true)}>
                <ClipboardList size={15} aria-hidden />
                Xem nhiệm vụ
              </button>
              {canInvite && (
                <button type="button" className="btn ghost sm" onClick={invite} disabled={inputLocked} aria-pressed={inviting}>
                  <DoorOpen size={15} aria-hidden />
                  Mời trao đổi riêng
                </button>
              )}
            </div>
          )}
          <div className="talk-log" ref={logRef} aria-live="polite" aria-relevant="additions">
            {live.messages.map((m) => (
              <MsgLine
                key={m.seq}
                m={m}
                clientName={ped ? `${roleLabel} ${c.clientName}` : c.clientName}
                you={ped ? 'Bạn (giáo viên)' : 'Bạn'}
                audio={
                  ttsEnabled && m.speaker === 'CLIENT'
                    ? {
                        playing: speech.playingSeq === m.seq,
                        loading: speech.loadingSeq === m.seq,
                        onToggle: () => {
                          speech.unlock();
                          if (speech.playingSeq === m.seq) speech.stop();
                          else void speech.play(m.seq);
                        },
                      }
                    : undefined
                }
              />
            ))}
            {live.caption && phase === 'ai' && (
              <div className="msg client">
                <div className="who-line">
                  <span>{ped ? `${roleLabel} ${c.clientName}` : c.clientName}</span>
                </div>
                <div className="text">{live.caption}</div>
              </div>
            )}
          </div>
          <div className="composer">
            {phase === 'error' && (
              <div className="row between">
                <span className="small">
                  <CloudOff size={14} aria-hidden style={{ verticalAlign: -2, marginRight: 6 }} />
                  {ped ? live.error?.replace(/^Thân chủ/, roleLabel) : live.error}
                </span>
                <button type="button" className="btn secondary sm" onClick={retry} disabled={sending}>
                  Thử lại
                </button>
              </div>
            )}
            {notice && (
              <Notice tone="warn" icon={AlertTriangle}>
                <span className="small">{notice}</span>
              </Notice>
            )}
            {speech.error && (
              <Notice tone="warn" icon={VolumeX}>
                <div className="row between" style={{ gap: 8 }}>
                  <span className="small">{speech.error}</span>
                  <button type="button" className="icon-btn" aria-label="Đóng thông báo giọng nói" onClick={speech.clearError}>
                    <X size={14} />
                  </button>
                </div>
              </Notice>
            )}
            {micProblem && (
              <Notice tone="warn" icon={MicOff}>
                <span className="small">{MIC_HELP[micProblem]}</span>
              </Notice>
            )}
            {realtime.error && (
              <Notice tone="warn" icon={AlertTriangle}>
                <div className="row between" style={{ gap: 8 }}>
                  <span className="small">{realtime.error}</span>
                  <button type="button" className="icon-btn" aria-label="Đóng thông báo giọng nói trực tiếp" onClick={realtime.clearError}>
                    <X size={14} />
                  </button>
                </div>
              </Notice>
            )}
            {realtimeSttEnabled && (
              <div className="voice-mode-bar" role="group" aria-label="Chế độ nhập giọng nói">
                <button
                  type="button"
                  className={`voice-mode-pill ${useRealtimeMode ? 'active' : ''}`}
                  aria-pressed={useRealtimeMode}
                  onClick={() => switchVoiceMode('realtime')}
                >
                  <Radio size={12} aria-hidden />
                  Nói trực tiếp (tự gửi)
                </button>
                <button
                  type="button"
                  className={`voice-mode-pill ${!useRealtimeMode ? 'active' : ''}`}
                  aria-pressed={!useRealtimeMode}
                  onClick={() => switchVoiceMode('review')}
                >
                  <Mic size={12} aria-hidden />
                  Ghi âm rồi sửa chữ
                </button>
              </div>
            )}
            {realtime.active && (
              <div className={`realtime-live-box ${realtimePaused ? 'paused' : ''}`} aria-live="polite">
                <div className="row between" style={{ gap: 8 }}>
                  <span className="row" style={{ gap: 6, fontSize: 12.5, fontWeight: 500 }}>
                    {realtime.connecting ? (
                      <>
                        <Loader2 size={13} aria-hidden style={{ animation: 'spin 1s linear infinite' }} />
                        Đang kết nối giọng nói trực tiếp...
                      </>
                    ) : realtimePaused ? (
                      <>
                        <Volume2 size={13} aria-hidden />
                        Đang tạm ngừng micro để tránh vọng tiếng...
                      </>
                    ) : (
                      <>
                        <span className="live-dot" aria-hidden />
                        Đang nghe trực tiếp — cứ nói tự nhiên
                      </>
                    )}
                  </span>
                  <div className="row" style={{ gap: 6 }}>
                    {!realtimePaused && realtime.liveText && (
                      <button type="button" className="msg-audio-btn playing" onClick={realtime.flushNow}>
                        <Send size={11} aria-hidden />
                        Gửi ngay
                      </button>
                    )}
                    {speakingNow && (
                      <button type="button" className="msg-audio-btn" onClick={speech.stop}>
                        <Mic size={11} aria-hidden />
                        Ngắt lời để nói
                      </button>
                    )}
                    <button type="button" className="msg-audio-btn" onClick={realtime.stop}>
                      <Square size={10} aria-hidden />
                      Tắt mic
                    </button>
                  </div>
                </div>
                {realtime.liveText && <p className="realtime-live-text">{realtime.liveText}</p>}
              </div>
            )}
            {phase !== 'error' && !realtime.active && (
              <div className="composer-state state" aria-live="polite">
                {phase === 'recording' && (
                  <>
                    <span className="wave" aria-hidden>
                      {Array.from({ length: 9 }).map((_, i) => (
                        <i key={i} />
                      ))}
                    </span>
                    <span className="num">
                      {clock(recorder.seconds * 1000)} / {clock(MAX_RECORD_SECONDS * 1000)}
                    </span>
                  </>
                )}
                {(phase === 'transcribing' || phase === 'ai' || (phase === 'speaking' && speech.loadingSeq !== null)) && (
                  <Loader2 size={14} aria-hidden style={{ animation: 'spin 1s linear infinite' }} />
                )}
                {phase === 'speaking' && speech.playingSeq !== null && <Volume2 size={14} aria-hidden />}
                {phase === 'confirm' && <CheckCircle2 size={14} aria-hidden />}
                <span>
                  {inviting && phase === 'ready'
                    ? 'Lời mời trao đổi riêng, sửa nếu cần rồi bấm Gửi'
                    : phase === 'speaking' && speech.loadingSeq !== null
                      ? 'Đang tạo giọng nói'
                      : phase === 'ready' && useRealtimeMode
                        ? 'Nhấn micro để trò chuyện giọng nói trực tiếp, hoặc nhập văn bản'
                        : texts[phase]}
                </span>
                {phase === 'speaking' && (
                  <button type="button" className="msg-audio-btn" onClick={speech.stop}>
                    <Square size={10} aria-hidden />
                    Dừng phát
                  </button>
                )}
              </div>
            )}
            <div className="inputs">
              <button
                type="button"
                className={`mic ${phase === 'recording' || realtime.active ? 'rec' : ''}`}
                aria-label={
                  useRealtimeMode
                    ? realtime.active
                      ? speakingNow
                        ? 'Ngắt lời nhân vật để nói'
                        : 'Tắt trò chuyện giọng nói trực tiếp'
                      : 'Bắt đầu trò chuyện giọng nói trực tiếp'
                    : phase === 'recording'
                      ? 'Dừng ghi âm'
                      : 'Nhấn để nói'
                }
                aria-disabled={!!micProblem || (!realtime.active && phase === 'ai') || phase === 'transcribing' || phase === 'offline' || undefined}
                onClick={toggleMic}
              >
                {micProblem ? (
                  <MicOff size={20} />
                ) : phase === 'recording' || (realtime.active && !speakingNow) ? (
                  <Square size={18} />
                ) : useRealtimeMode ? (
                  <Radio size={20} />
                ) : (
                  <Mic size={20} />
                )}
              </button>
              <textarea
                id="composer-input"
                aria-label="Nhập lời nói của bạn"
                placeholder="Nhập lời nói của bạn"
                value={draft}
                maxLength={2000}
                disabled={inputLocked}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (!e.target.value.trim()) setInviting(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              <button type="button" className="send" aria-label="Gửi" aria-disabled={!canSend || undefined} onClick={() => void send()}>
                <Send size={18} />
              </button>
            </div>
          </div>
        </section>
      </div>

      {confirmEnd && (
        <Modal
          title={ped ? 'Bạn muốn kết thúc phiên và xem nhận xét?' : 'Kết thúc phiên?'}
          onClose={() => setConfirmEnd(false)}
          footer={
            <>
              <button type="button" className="btn secondary" onClick={() => setConfirmEnd(false)}>
                {ped ? 'Tiếp tục' : 'Tiếp tục trò chuyện'}
              </button>
              <button type="button" className="btn primary" onClick={() => void finish()} disabled={ending}>
                {ending ? 'Đang lưu...' : ped ? 'Kết thúc' : 'Kết thúc phiên'}
              </button>
            </>
          }
        >
          <p>
            {ped
              ? 'Hội thoại sẽ được khóa và hệ thống bắt đầu tạo nhận xét. Nội dung bạn đang soạn vẫn được giữ nếu chọn Tiếp tục.'
              : 'Hội thoại sẽ được lưu và hệ thống bắt đầu tạo báo cáo. Bạn không thể tiếp tục phiên này sau khi kết thúc.'}
          </p>
          {studentTurns < 3 && (
            <Notice tone="warn" icon={AlertTriangle}>
              Phiên còn ngắn nên một số {ped ? 'tiêu chí' : 'kỹ năng'} có thể chưa đủ dữ liệu để đánh giá.
            </Notice>
          )}
        </Modal>
      )}

      {showTask && ped && (
        <Modal
          title="Nhiệm vụ của bạn"
          onClose={() => setShowTask(false)}
          footer={
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setShowTask(false);
                window.setTimeout(() => document.getElementById('composer-input')?.focus(), 0);
              }}
            >
              Quay lại trò chuyện
            </button>
          }
        >
          <div className="stack" style={{ gap: 10 }}>
            <p className="situation">{ped.situation}</p>
            {ped.location && <p className="small muted">{ped.location}</p>}
            <p>
              <b style={{ fontWeight: 600 }}>{ped.learnerRole}.</b> {ped.task}
            </p>
          </div>
        </Modal>
      )}
    </>
  );
};
