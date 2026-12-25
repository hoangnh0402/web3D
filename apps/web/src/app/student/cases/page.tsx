'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ACTIVITY_LABELS,
  COUNTERPART_LABELS,
  SCHOOL_LEVEL_LABELS,
  SCHOOL_LEVELS,
  skillsFor,
  SKILL_LABELS,
  type Activity,
  type CaseSummary,
  type PracticeStatus,
  type SchoolLevel,
  type SkillCode,
} from '@lab-fourt/shared';
import { Swap, swap } from '@/components/swap';
import { PageHead } from '@/components/ui';
import { ACTIVITY_PARAM, DIFFICULTY_LABELS, useCases } from '@/lib/sessions';
import { roomThumb } from '@/features/room/RoomView';

const STATUS: Record<PracticeStatus, { label: string; tone: string }> = {
  NOT_STARTED: { label: 'Chưa thực hành', tone: '' },
  IN_PROGRESS: { label: 'Đang thực hành', tone: 'brand' },
  PRACTICED: { label: 'Đã thực hành', tone: 'ok' },
};

type Filter<T> = T | 'ALL';
interface Filters {
  difficulty: Filter<number>;
  skill: Filter<SkillCode>;
  status: Filter<PracticeStatus>;
  level: Filter<SchoolLevel>;
  topic: Filter<string>;
}
const EMPTY: Filters = { difficulty: 'ALL', skill: 'ALL', status: 'ALL', level: 'ALL', topic: 'ALL' };

const FILTER_KEY = 'lf.library.filters';

/** Bộ lọc được giữ trong phiên trình duyệt để "Chọn bài khác" quay về đúng chỗ (mục 4.3) */
const loadFilters = (activity: Activity): Filters => {
  try {
    const all = JSON.parse(sessionStorage.getItem(FILTER_KEY) ?? '{}') as Partial<Record<Activity, Filters>>;
    return { ...EMPTY, ...all[activity] };
  } catch {
    return EMPTY;
  }
};
const saveFilters = (activity: Activity, f: Filters) => {
  try {
    const all = JSON.parse(sessionStorage.getItem(FILTER_KEY) ?? '{}') as Partial<Record<Activity, Filters>>;
    sessionStorage.setItem(FILTER_KEY, JSON.stringify({ ...all, [activity]: f }));
  } catch {
    // Không lưu được thì lần sau bắt đầu với bộ lọc trống
  }
};

/** SCR-04 Thư viện ca, M01 Danh sách tình huống sư phạm (FR-CASE-01, FR-CASE-02) */
export default function LibraryPage() {
  const router = useRouter();
  const params = useSearchParams();
  const activity: Activity = params.get('hoat-dong') === ACTIVITY_PARAM.PEDAGOGY ? 'PEDAGOGY' : 'COUNSELING';
  const wanted = params.get('ky-nang');
  const cases = useCases();
  const [filters, setFilters] = useState<Filters>(EMPTY);
  useEffect(() => {
    // Tới từ gợi ý luyện tập thì mở sẵn đúng kỹ năng, bỏ các bộ lọc cũ
    const skill = skillsFor(activity).find((s) => s === wanted);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc bộ lọc đã lưu sau khi mount và khi đổi hoạt động
    setFilters(skill ? { ...EMPTY, skill } : loadFilters(activity));
  }, [activity, wanted]);
  const update = (patch: Partial<Filters>) =>
    swap(() =>
      setFilters((f) => {
        const next = { ...f, ...patch };
        saveFilters(activity, next);
        return next;
      }),
    );

  const ofActivity = useMemo(() => (cases.data ?? []).filter((c) => c.activity === activity), [cases.data, activity]);
  const topics = useMemo(() => [...new Set(ofActivity.map((c) => c.topicGroup).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi')), [ofActivity]);
  const pedagogy = activity === 'PEDAGOGY';
  const shown = ofActivity.filter(
    (c: CaseSummary) =>
      (filters.difficulty === 'ALL' || c.difficulty === filters.difficulty) &&
      (filters.skill === 'ALL' || c.skills.includes(filters.skill)) &&
      (filters.status === 'ALL' || c.practiceStatus === filters.status) &&
      (filters.level === 'ALL' || c.schoolLevel === filters.level) &&
      (filters.topic === 'ALL' || c.topicGroup === filters.topic),
  );
  const filtered = Object.values(filters).some((v) => v !== 'ALL');
  const counts = useMemo(
    () => ({
      COUNSELING: (cases.data ?? []).filter((c) => c.activity === 'COUNSELING').length,
      PEDAGOGY: (cases.data ?? []).filter((c) => c.activity === 'PEDAGOGY').length,
    }),
    [cases.data],
  );

  return (
    <>
      <PageHead
        title="Thư viện ca"
        sub={
          pedagogy
            ? 'Bạn là giáo viên. Chọn một tình huống, trò chuyện với nhân vật AI và tìm cách giải quyết sự việc.'
            : 'Chọn một ca để luyện tập tham vấn. Bạn có thể thực hành bất cứ lúc nào.'
        }
      />
      <div className="activity-tabs" role="tablist" aria-label="Loại hoạt động">
        {(['COUNSELING', 'PEDAGOGY'] as const).map((a) => (
          <button
            key={a}
            type="button"
            role="tab"
            aria-selected={activity === a}
            onClick={() => router.replace(`/student/cases?hoat-dong=${ACTIVITY_PARAM[a]}`, { scroll: false })}
          >
            {ACTIVITY_LABELS[a]}
            {cases.data && <span className="muted"> ({counts[a]})</span>}
          </button>
        ))}
      </div>
      <div className="stack" style={{ gap: 10 }}>
        <div className="chips" role="group" aria-label="Lọc theo độ khó">
          <button type="button" className="chip" aria-pressed={filters.difficulty === 'ALL'} onClick={() => update({ difficulty: 'ALL' })}>
            Mọi độ khó
          </button>
          {[1, 2, 3].map((d) => (
            <button key={d} type="button" className="chip" aria-pressed={filters.difficulty === d} onClick={() => update({ difficulty: d })}>
              {DIFFICULTY_LABELS[d]}
            </button>
          ))}
        </div>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          {pedagogy && (
            <>
              <label className="sr-only" htmlFor="filter-level">
                Cấp học
              </label>
              <select
                id="filter-level"
                className="select"
                style={{ width: 'auto' }}
                value={filters.level}
                onChange={(e) => update({ level: e.target.value as Filter<SchoolLevel> })}
              >
                <option value="ALL">Mọi cấp học</option>
                {SCHOOL_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {SCHOOL_LEVEL_LABELS[l]}
                  </option>
                ))}
              </select>
            </>
          )}
          {!!topics.length && (
            <>
              <label className="sr-only" htmlFor="filter-topic">
                Nhóm vấn đề
              </label>
              <select
                id="filter-topic"
                className="select"
                style={{ width: 'auto' }}
                value={filters.topic}
                onChange={(e) => update({ topic: e.target.value })}
              >
                <option value="ALL">Mọi nhóm vấn đề</option>
                {topics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </>
          )}
          <label className="sr-only" htmlFor="filter-skill">
            {pedagogy ? 'Tiêu chí' : 'Kỹ năng'}
          </label>
          <select
            id="filter-skill"
            className="select"
            style={{ width: 'auto' }}
            value={filters.skill}
            onChange={(e) => update({ skill: e.target.value as Filter<SkillCode> })}
          >
            <option value="ALL">{pedagogy ? 'Mọi tiêu chí' : 'Mọi kỹ năng'}</option>
            {skillsFor(activity).map((s) => (
              <option key={s} value={s}>
                {SKILL_LABELS[s]}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="filter-status">
            Trạng thái
          </label>
          <select
            id="filter-status"
            className="select"
            style={{ width: 'auto' }}
            value={filters.status}
            onChange={(e) => update({ status: e.target.value as Filter<PracticeStatus> })}
          >
            <option value="ALL">Mọi trạng thái</option>
            {(Object.keys(STATUS) as PracticeStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS[s].label}
              </option>
            ))}
          </select>
          {filtered && (
            <button type="button" className="btn ghost sm" onClick={() => update(EMPTY)}>
              Xóa bộ lọc
            </button>
          )}
        </div>
      </div>

      {cases.isPending && <p className="muted">Đang tải danh sách ca...</p>}
      {cases.isError && <p role="alert">Không tải được thư viện ca. Hãy tải lại trang.</p>}
      {/* Đổi bộ lọc thì danh sách cũ mờ đi, danh sách mới trượt vào */}
      <Swap id={`${activity}-${JSON.stringify(filters)}`}>
        {cases.data && !shown.length && (
          <section className="panel stack">
            <p className="muted">
              {ofActivity.length ? 'Không có ca nào khớp bộ lọc. Hãy chọn điều kiện khác.' : 'Chưa có ca nào được xuất bản.'}
            </p>
            {filtered && (
              <div>
                <button type="button" className="btn secondary sm" onClick={() => update(EMPTY)}>
                  Xóa bộ lọc
                </button>
              </div>
            )}
          </section>
        )}
        {!!shown.length && (
          <div className="grid-3">
            {shown.map((c) => (
              <article className="case-card" key={c.id}>
                <div
                  className="pic"
                  role="img"
                  aria-label={`${COUNTERPART_LABELS[c.counterpartRole]} ${c.clientName}`}
                  style={{ backgroundImage: `url("${roomThumb(c.avatarKey, null, c.clientName)}")` }}
                />
                <div className="body">
                  <h2>{c.title}</h2>
                  <p className="small muted">{c.summary}</p>
                  <div className="chips">
                    {c.grade && <span className="tag">Lớp {c.grade}</span>}
                    {pedagogy && <span className="tag">{COUNTERPART_LABELS[c.counterpartRole]}</span>}
                    {c.topicGroup && <span className="tag">{c.topicGroup}</span>}
                    {!pedagogy &&
                      c.skills.map((s) => (
                        <span key={s} className="tag">
                          {SKILL_LABELS[s]}
                        </span>
                      ))}
                  </div>
                  <div className="foot">
                    <span className="small muted">
                      {DIFFICULTY_LABELS[c.difficulty] ?? `Mức ${c.difficulty}`}, {c.maxDurationMin} phút
                    </span>
                    <span className={`badge ${STATUS[c.practiceStatus].tone}`}>{STATUS[c.practiceStatus].label}</span>
                  </div>
                  {!c.contentReviewed && <p className="small muted">Nội dung đang chờ giảng viên duyệt.</p>}
                  <Link className="btn secondary" href={`/student/cases/${c.id}`}>
                    {pedagogy ? 'Xem tình huống' : 'Xem ca'}
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </Swap>
    </>
  );
}
