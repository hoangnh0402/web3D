'use client';

import { useState } from 'react';
import { AlertTriangle, BookCheck, Check, Info, Plus, Trash2 } from 'lucide-react';
import {
  ACTIVITIES,
  ACTIVITY_LABELS,
  AVATAR_LABELS,
  CASE_COMPONENTS,
  COUNSELING_AVATAR_KEYS,
  COUNTERPART_LABELS,
  PEDAGOGY_AVATAR_KEYS,
  caseEditorSchema,
  EMOTIONS,
  EMOTION_LABELS,
  missingForPublish,
  SKILL_LABELS,
  skillsFor,
  type Activity,
  type CaseEditorData,
  type SkillCode,
} from '@lab-fourt/shared';
import { Field, Notice } from '@/components/ui';
import { DIFFICULTY_LABELS } from '@/lib/sessions';
import { roomImage } from '@/features/room/RoomView';

const CLIENTS: Record<string, string> = { a: 'Nhân vật nữ, tóc ngang vai', b: 'Nhân vật nam', c: 'Nhân vật nữ, tóc dài' };
const avatarsFor = (a: Activity) => (a === 'PEDAGOGY' ? PEDAGOGY_AVATAR_KEYS : COUNSELING_AVATAR_KEYS);
const PED_ROLES = ['STUDENT', 'PARENT', 'COLLEAGUE'] as const;
/** Nhân vật mặc định khi đổi vai, để ảnh minh họa khớp với vai */
const AVATAR_FOR_ROLE: Record<(typeof PED_ROLES)[number], CaseEditorData['avatarKey']> = { STUDENT: 'k2m', PARENT: 'paf', COLLEAGUE: 'cof' };
type ComponentKey = (typeof CASE_COMPONENTS)[number]['key'];

/** Ô nhập nhiều dòng, mỗi dòng một mục */
const Lines = ({ id, label, hint, value, onChange }: { id: string; label: string; hint?: string; value: string[]; onChange: (v: string[]) => void }) => (
  <Field id={id} label={label} hint={hint ?? 'Mỗi dòng một mục.'}>
    <textarea id={id} className="textarea" rows={6} value={value.join('\n')} onChange={(e) => onChange(e.target.value.split('\n'))} />
  </Field>
);

/**
 * Trình soạn ca 8 bước (SCR-12), cùng bố cục với prototype.
 * Dữ liệu chỉ lưu khi bấm Lưu nháp; xuất bản cần đủ 8 thành phần (FR-CASE-05).
 */
export const CaseEditor = ({
  initial,
  status,
  saving,
  publishing,
  error,
  onSave,
  onPublish,
  hasDraft = true,
}: {
  initial: CaseEditorData;
  status?: string;
  saving: boolean;
  publishing?: boolean;
  error?: string | null;
  onSave: (d: CaseEditorData) => void;
  onPublish?: (d: CaseEditorData, dirty: boolean) => void;
  /** Có bản nháp chưa xuất bản. Không có nháp và không sửa gì thì không có gì để xuất bản. */
  hasDraft?: boolean;
}) => {
  const [d, setD] = useState<CaseEditorData>(initial);
  const [step, setStep] = useState(0);
  const set = <K extends keyof CaseEditorData>(key: K, value: CaseEditorData[K]) => setD((x) => ({ ...x, [key]: value }));
  const missing = missingForPublish(caseEditorSchema.parse(d));
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  const cur = CASE_COMPONENTS[step]!;
  const ped = d.activity === 'PEDAGOGY';
  // Lời hướng dẫn từng bước viết cho thân chủ, đổi sang nhân vật với tình huống sư phạm
  const help = ped ? cur.help.replaceAll('thân chủ', 'nhân vật') : cur.help;
  const filled = (key: ComponentKey) => !missing.includes(CASE_COMPONENTS.find((c) => c.key === key)!.label);

  const body: Record<ComponentKey, React.ReactNode> = {
    background: (
      <Field id="c-background" label={cur.label} hint={help}>
        <textarea id="c-background" className="textarea" rows={6} value={d.background} onChange={(e) => set('background', e.target.value)} />
      </Field>
    ),
    mainIssue: (
      <Field id="c-issue" label={cur.label} hint={help}>
        <textarea id="c-issue" className="textarea" rows={6} value={d.mainIssue} onChange={(e) => set('mainIssue', e.target.value)} />
      </Field>
    ),
    learningObjectives: <Lines id="c-goals" label={cur.label} hint={help} value={d.learningObjectives} onChange={(v) => set('learningObjectives', v)} />,
    traits: (
      <>
        <Lines id="c-traits" label="Nét tính cách" hint="Mỗi dòng một nét, ví dụ: dè dặt, lo lắng." value={d.traits} onChange={(v) => set('traits', v)} />
        <Field id="c-speech" label="Cách giao tiếp" hint="Ví dụ: nói ngắn, hay ngập ngừng ở đầu phiên.">
          <input id="c-speech" className="input" value={d.speechStyle} onChange={(e) => set('speechStyle', e.target.value)} />
        </Field>
      </>
    ),
    hiddenInformation: (
      <div className="stack">
        <p className="small muted">{help}</p>
        {d.hiddenInformation.map((h, i) => (
          <div key={i} className="grid-2-eq" style={{ alignItems: 'end' }}>
            <Field id={`c-hidden-${i}`} label={`Chi tiết ${i + 1}`}>
              <input
                id={`c-hidden-${i}`}
                className="input"
                value={h.content}
                onChange={(e) => set('hiddenInformation', d.hiddenInformation.map((x, k) => (k === i ? { ...x, content: e.target.value } : x)))}
              />
            </Field>
            <div className="row" style={{ alignItems: 'end' }}>
              <div className="grow">
                <Field id={`c-unlock-${i}`} label="Xuất hiện khi">
                  <input
                    id={`c-unlock-${i}`}
                    className="input"
                    value={h.unlockCondition}
                    onChange={(e) =>
                      set('hiddenInformation', d.hiddenInformation.map((x, k) => (k === i ? { ...x, unlockCondition: e.target.value } : x)))
                    }
                  />
                </Field>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Xóa chi tiết ${i + 1}`}
                onClick={() => set('hiddenInformation', d.hiddenInformation.filter((_, k) => k !== i))}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
        <div>
          <button
            type="button"
            className="btn secondary sm"
            onClick={() => set('hiddenInformation', [...d.hiddenInformation, { content: '', unlockCondition: '' }])}
          >
            <Plus size={15} aria-hidden />
            Thêm chi tiết
          </button>
        </div>
      </div>
    ),
    emotionalArc: (
      <Field id="c-arc" label={cur.label} hint={help}>
        <textarea id="c-arc" className="textarea" rows={6} value={d.emotionalArc} onChange={(e) => set('emotionalArc', e.target.value)} />
      </Field>
    ),
    safetyBoundaries: <Lines id="c-safety" label={cur.label} hint={help} value={d.safetyBoundaries} onChange={(v) => set('safetyBoundaries', v)} />,
    assessmentCriteria: (
      <div className="stack">
        <p className="small muted">{help} Kỹ năng lấy theo danh sách kỹ năng trọng tâm ở trên.</p>
        {!d.skills.length && <p className="small">Hãy chọn kỹ năng trọng tâm trước.</p>}
        {d.skills.map((skill) => {
          const row = d.assessmentCriteria.find((c) => c.skill === skill);
          return (
            <Lines
              key={skill}
              id={`c-crit-${skill}`}
              label={SKILL_LABELS[skill]}
              hint="Mỗi dòng một hành vi quan sát được."
              value={row?.observableBehaviors ?? []}
              onChange={(v) =>
                set('assessmentCriteria', [
                  ...d.assessmentCriteria.filter((c) => c.skill !== skill),
                  { skill, observableBehaviors: v },
                ])
              }
            />
          );
        })}
      </div>
    ),
  };

  const toggleSkill = (s: SkillCode) => set('skills', d.skills.includes(s) ? d.skills.filter((x) => x !== s) : [...d.skills, s]);
  // Đổi hoạt động thì bỏ kỹ năng và nhân vật không thuộc hoạt động mới
  const changeActivity = (activity: Activity) => {
    const skills = skillsFor(activity);
    const avatars: readonly string[] = avatarsFor(activity);
    setD((x) => ({
      ...x,
      activity,
      counterpartRole: activity === 'PEDAGOGY' ? 'STUDENT' : 'CLIENT',
      avatarKey: avatars.includes(x.avatarKey) ? x.avatarKey : activity === 'PEDAGOGY' ? 'k2m' : 'a',
      skills: x.skills.filter((k) => skills.includes(k)),
      assessmentCriteria: x.assessmentCriteria.filter((c) => skills.includes(c.skill)),
    }));
  };
  const changeRole = (role: (typeof PED_ROLES)[number]) =>
    setD((x) => ({
      ...x,
      counterpartRole: role,
      avatarKey: x.avatarKey.startsWith(role === 'STUDENT' ? 'k' : role === 'PARENT' ? 'pa' : 'co') ? x.avatarKey : AVATAR_FOR_ROLE[role],
      canTalkPrivately: role === 'STUDENT' && x.canTalkPrivately,
    }));
  const setReaction = (i: number, patch: Partial<CaseEditorData['reactions'][number]>) =>
    set('reactions', d.reactions.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  return (
    <div className="stack lg">
      <div className="row">
        <button type="button" className="btn secondary" disabled={saving || !d.title.trim()} onClick={() => onSave(d)}>
          {saving ? 'Đang lưu...' : 'Lưu nháp'}
        </button>
        {onPublish && (
          <button
            type="button"
            className="btn primary"
            disabled={!!missing.length || publishing || saving || (!dirty && !hasDraft)}
            onClick={() => onPublish(d, dirty)}
            title={missing.length ? `Còn thiếu: ${missing.join(', ')}` : undefined}
          >
            <BookCheck size={17} aria-hidden />
            {publishing ? 'Đang xuất bản...' : dirty ? 'Lưu và xuất bản' : 'Xuất bản'}
          </button>
        )}
        {status && <span className="small muted">{status}</span>}
        {dirty && <span className="small muted">Có thay đổi chưa lưu</span>}
      </div>
      {error && (
        <Notice tone="danger" icon={AlertTriangle}>
          {error}
        </Notice>
      )}
      <section className="panel stack">
        <div className="field">
          <span className="lbl">Loại hoạt động</span>
          <div className="chips" role="group" aria-label="Loại hoạt động">
            {ACTIVITIES.map((a) => (
              <button key={a} type="button" className="chip" aria-pressed={d.activity === a} onClick={() => a !== d.activity && changeActivity(a)}>
                {ACTIVITY_LABELS[a]}
              </button>
            ))}
          </div>
        </div>
        <div className="grid-2-eq">
          <Field id="c-title" label="Tên ca">
            <input id="c-title" className="input" maxLength={200} value={d.title} onChange={(e) => set('title', e.target.value)} />
          </Field>
          {ped && (
            <Field id="c-role" label="AI đóng vai">
              <select id="c-role" className="select" value={d.counterpartRole} onChange={(e) => changeRole(e.target.value as (typeof PED_ROLES)[number])}>
                {PED_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {COUNTERPART_LABELS[r]}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field id="c-client" label={ped ? 'Tên nhân vật' : 'Tên thân chủ'}>
            <input id="c-client" className="input" maxLength={100} value={d.clientName} onChange={(e) => set('clientName', e.target.value)} />
          </Field>
          {ped && (
            <Field id="c-grade" label="Lớp" hint="Bỏ trống nếu không gắn với lớp nào.">
              <input
                id="c-grade"
                className="input num"
                type="number"
                min={1}
                max={12}
                value={d.grade ?? ''}
                onChange={(e) => set('grade', e.target.value ? Number(e.target.value) : null)}
              />
            </Field>
          )}
          <Field id="c-topic" label="Nhóm chủ đề" hint="Dùng để lọc trong thư viện.">
            <input id="c-topic" className="input" maxLength={100} value={d.topicGroup} onChange={(e) => set('topicGroup', e.target.value)} />
          </Field>
          <Field id="c-age" label={ped ? 'Tuổi nhân vật' : 'Tuổi thân chủ'}>
            <input
              id="c-age"
              className="input num"
              type="number"
              min={10}
              max={100}
              value={d.clientAge ?? ''}
              onChange={(e) => set('clientAge', e.target.value ? Number(e.target.value) : null)}
            />
          </Field>
          <Field id="c-diff" label="Độ khó">
            <select id="c-diff" className="select" value={d.difficulty} onChange={(e) => set('difficulty', Number(e.target.value))}>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {DIFFICULTY_LABELS[n]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="c-mins" label="Thời lượng tối đa (phút)">
            <input
              id="c-mins"
              className="input num"
              type="number"
              min={5}
              max={90}
              value={d.maxDurationMin}
              onChange={(e) => set('maxDurationMin', Number(e.target.value))}
            />
          </Field>
          <Field id="c-avatar" label="Nhân vật 3D">
            <select id="c-avatar" className="select" value={d.avatarKey} onChange={(e) => set('avatarKey', e.target.value as CaseEditorData['avatarKey'])}>
              {avatarsFor(d.activity).map((k) => (
                <option key={k} value={k}>
                  {CLIENTS[k] ?? AVATAR_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field id="c-summary" label="Mô tả ngắn" hint="Hiện trên thẻ ca trong thư viện.">
          <input id="c-summary" className="input" maxLength={500} value={d.summary} onChange={(e) => set('summary', e.target.value)} />
        </Field>
        <div className="field">
          <span className="lbl">Kỹ năng trọng tâm</span>
          <div className="chips" role="group" aria-label="Kỹ năng trọng tâm">
            {skillsFor(d.activity).map((s) => (
              <button key={s} type="button" className="chip" aria-pressed={d.skills.includes(s)} onClick={() => toggleSkill(s)}>
                {SKILL_LABELS[s]}
              </button>
            ))}
          </div>
        </div>
        <div className="grid-2-eq">
          <Field
            id="c-opening"
            label={ped ? 'Lời mở đầu của nhân vật' : 'Câu mở đầu của thân chủ'}
            hint={`${ped ? 'Nhân vật' : 'Thân chủ'} nói câu này khi sinh viên vào phòng.`}
          >
            <input id="c-opening" className="input" maxLength={500} value={d.openingText} onChange={(e) => set('openingText', e.target.value)} />
          </Field>
          <Field id="c-opening-emotion" label="Cảm xúc khi mở đầu">
            <select
              id="c-opening-emotion"
              className="select"
              value={d.openingEmotion}
              onChange={(e) => set('openingEmotion', e.target.value as CaseEditorData['openingEmotion'])}
            >
              {EMOTIONS.map((e) => (
                <option key={e} value={e}>
                  {EMOTION_LABELS[e]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {ped && (
          <div className="stack">
            <h2>Tình huống sư phạm</h2>
            <Field id="c-situation" label="Sự việc quan sát được" hint="Điều giáo viên thấy hoặc nghe, viết khách quan, không kết luận nguyên nhân.">
              <textarea id="c-situation" className="textarea" rows={4} value={d.situation} onChange={(e) => set('situation', e.target.value)} />
            </Field>
            <div className="grid-2-eq">
              <Field id="c-location" label="Bối cảnh" hint="Ví dụ: lớp 7A, giờ Toán, tiết 3.">
                <input id="c-location" className="input" maxLength={200} value={d.location} onChange={(e) => set('location', e.target.value)} />
              </Field>
              <Field id="c-learner-role" label="Vai của người học" hint="Ví dụ: giáo viên bộ môn, giáo viên chủ nhiệm.">
                <input id="c-learner-role" className="input" maxLength={200} value={d.learnerRole} onChange={(e) => set('learnerRole', e.target.value)} />
              </Field>
            </div>
            <Field id="c-task" label="Nhiệm vụ của giáo viên">
              <textarea id="c-task" className="textarea" rows={3} value={d.task} onChange={(e) => set('task', e.target.value)} />
            </Field>
            {d.counterpartRole === 'STUDENT' && (
              <>
                <label className="check">
                  <input type="checkbox" checked={d.canTalkPrivately} onChange={(e) => set('canTalkPrivately', e.target.checked)} />
                  <span>Cho phép mời học sinh trao đổi riêng</span>
                </label>
                {d.canTalkPrivately && (
                  <Field id="c-private" label="Phản ứng khi được mời trao đổi riêng" hint="Ví dụ: Dạ... vâng ạ.">
                    <input
                      id="c-private"
                      className="input"
                      maxLength={500}
                      value={d.privateTalkResponse}
                      onChange={(e) => set('privateTalkResponse', e.target.value)}
                    />
                  </Field>
                )}
              </>
            )}
            <div className="field">
              <span className="lbl">Phản ứng theo cách ứng xử của giáo viên</span>
              <p className="small muted">Mỗi dòng gồm cách ứng xử của giáo viên, phản ứng của nhân vật và điều nhân vật vẫn giữ lại.</p>
            </div>
            {d.reactions.map((x, i) => (
              <div key={i} className="grid-2-eq" style={{ alignItems: 'end' }}>
                <Field id={`c-move-${i}`} label={`Giáo viên ${i + 1}`}>
                  <input id={`c-move-${i}`} className="input" value={x.teacherMove} onChange={(e) => setReaction(i, { teacherMove: e.target.value })} />
                </Field>
                <Field id={`c-resp-${i}`} label="Nhân vật phản ứng">
                  <input id={`c-resp-${i}`} className="input" value={x.response} onChange={(e) => setReaction(i, { response: e.target.value })} />
                </Field>
                <Field id={`c-keep-${i}`} label="Vẫn giữ lại">
                  <input id={`c-keep-${i}`} className="input" value={x.keep} onChange={(e) => setReaction(i, { keep: e.target.value })} />
                </Field>
                <div>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Xóa phản ứng ${i + 1}`}
                    onClick={() => set('reactions', d.reactions.filter((_, k) => k !== i))}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
            <div>
              <button
                type="button"
                className="btn secondary sm"
                onClick={() => set('reactions', [...d.reactions, { teacherMove: '', response: '', keep: '' }])}
              >
                <Plus size={15} aria-hidden />
                Thêm phản ứng
              </button>
            </div>
          </div>
        )}
        <label className="check">
          <input type="checkbox" checked={d.contentReviewed} onChange={(e) => set('contentReviewed', e.target.checked)} />
          <span>Nội dung ca đã được đối chiếu với giáo trình</span>
        </label>
      </section>

      <div className="editor">
        <nav className="panel steps" aria-label="Thành phần của ca" style={{ padding: 8 }}>
          {CASE_COMPONENTS.map((c, i) => (
            <button key={c.key} type="button" aria-current={i === step} onClick={() => setStep(i)}>
              {c.label}
              {filled(c.key) && <Check size={15} aria-label="Đã điền" color="var(--ok)" />}
            </button>
          ))}
        </nav>
        <div className="stack lg">
          <section className="panel stack">
            <h2>{cur.label}</h2>
            {body[cur.key]}
            <div className="row between">
              <button type="button" className="btn secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>
                Trước
              </button>
              <span className="small muted num">
                {step + 1}/{CASE_COMPONENTS.length}
              </span>
              <button type="button" className="btn secondary" disabled={step === CASE_COMPONENTS.length - 1} onClick={() => setStep(step + 1)}>
                Tiếp theo
              </button>
            </div>
          </section>
          {missing.length > 0 && (
            <Notice tone="warn" icon={Info}>
              Để xuất bản, còn thiếu: {missing.join(', ')}.
            </Notice>
          )}
          <section className="panel stack">
            <h2>Xem trước thẻ ca</h2>
            <article className="case-card" style={{ maxWidth: 360 }}>
              <div className="pic" role="img" aria-label={`${ped ? 'Nhân vật' : 'Thân chủ'} ${d.clientName}`} style={{ backgroundImage: `url("${roomImage(d.avatarKey, 'NEUTRAL', null, d.clientName)}")` }} />
              <div className="body">
                <h2>{d.title || 'Ca mới'}</h2>
                <p className="small muted">{d.summary || 'Chưa có mô tả.'}</p>
                <div className="chips">
                  {ped && <span className="tag">{ACTIVITY_LABELS.PEDAGOGY}</span>}
                  {d.skills.map((s) => (
                    <span key={s} className="tag">
                      {SKILL_LABELS[s]}
                    </span>
                  ))}
                </div>
                <span className="small muted">
                  {DIFFICULTY_LABELS[d.difficulty]}, {d.maxDurationMin} phút
                </span>
              </div>
            </article>
          </section>
        </div>
      </div>
    </div>
  );
};
