'use client';

import { useState } from 'react';
import { AlertTriangle, Download, Info, KeyRound, Table2, UserMinus, UsersRound } from 'lucide-react';
import { SKILL_LABELS, type BulkAddRow, type BulkAddStatus, type ClassSkillStats } from '@lab-fourt/shared';
import { Modal } from '@/components/modal';
import { Swap, swap } from '@/components/swap';
import { Field, Notice, PageHead } from '@/components/ui';
import { ApiRequestError } from '@/lib/api';
import { useClassMemberActions, useClassMembers, useClassStats, useLecturerClasses } from '@/lib/assignments';

/** Thứ tự hiển thị: mức 1 đến 4 rồi đến chưa đủ dữ liệu, cùng màu với prototype */
const ORDER = [1, 2, 3, 4, 0] as const;
const LEGEND: Record<number, string> = {
  1: '1. Chưa thể hiện',
  2: '2. Đang hình thành',
  3: '3. Đạt yêu cầu',
  4: '4. Thể hiện linh hoạt',
  0: 'Chưa đủ dữ liệu',
};
const FILL: Record<number, string> = { 1: 'var(--l1)', 2: 'var(--l2)', 3: 'var(--l3)', 4: 'var(--l4)', 0: 'var(--l0)' };

/** Chỉ gợi ý kỹ năng có từ 3 phiên được đánh giá, để không kết luận từ vài phiên lẻ */
const weakest = (stats: ClassSkillStats) => {
  const rated = stats.skills
    .map((s) => ({ ...s, rated: s.counts[1] + s.counts[2] + s.counts[3] + s.counts[4] }))
    .filter((s) => s.rated >= 3);
  return rated.sort((a, b) => (b.counts[1] + b.counts[2]) / b.rated - (a.counts[1] + a.counts[2]) / a.rated)[0];
};

const Stats = ({ classId }: { classId: string }) => {
  const stats = useClassStats(classId);
  const [table, setTable] = useState(false);
  if (!stats.data) return <p className="muted">{stats.isError ? 'Không tải được thống kê.' : 'Đang tải...'}</p>;
  const s = stats.data;
  const weak = weakest(s);
  return (
    <section className="panel stack lg">
      <div className="panel-head">
        <div className="stack" style={{ gap: 4 }}>
          <h2>Phân bố mức theo kỹ năng</h2>
          <p className="small muted">
            {s.sessionCount} phiên có báo cáo, tính cả phiên luyện tự do và phiên đã lưu trữ ở dạng tổng hợp. Số liệu theo đề xuất của AI,
            dùng để điều chỉnh định hướng giảng dạy, không phải điểm học phần.
          </p>
        </div>
        <div className="row">
          <button type="button" className="btn secondary sm" onClick={() => setTable((t) => !t)}>
            <Table2 size={15} aria-hidden />
            {table ? 'Xem biểu đồ' : 'Xem bảng số liệu'}
          </button>
          <a className="btn secondary sm" href={`/api/lecturer/classes/${classId}/export`} download>
            <Download size={15} aria-hidden />
            Xuất CSV
          </a>
        </div>
      </div>
      {weak && (
        <Notice icon={Info}>
          <b style={{ fontWeight: 500 }}>Nên chú ý: {SKILL_LABELS[weak.skill]}.</b> Trong các kỹ năng có từ 3 phiên được đánh giá trở lên, đây
          là kỹ năng có tỷ lệ phiên ở mức 1 và 2 cao nhất.
        </Notice>
      )}
      {!s.sessionCount ? (
        <p className="muted">Lớp chưa có phiên nào có báo cáo.</p>
      ) : table ? (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th scope="col">Kỹ năng</th>
                {ORDER.map((l) => (
                  <th scope="col" key={l}>
                    {LEGEND[l]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.skills.map((sk) => (
                <tr key={sk.skill}>
                  <td>{SKILL_LABELS[sk.skill]}</td>
                  {ORDER.map((l) => (
                    <td className="num" key={l}>
                      {sk.counts[l]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="legend">
            {ORDER.map((l) => (
              <span key={l}>
                <i style={{ background: FILL[l] }} aria-hidden />
                {LEGEND[l]}
              </span>
            ))}
          </div>
          <div className="dist">
            {s.skills.flatMap((sk) => [
              <span key={sk.skill} className="small">
                {SKILL_LABELS[sk.skill]}
              </span>,
              <div
                key={`${sk.skill}-bar`}
                className="bar"
                role="img"
                aria-label={`${SKILL_LABELS[sk.skill]}: ${ORDER.map((l) => `${LEGEND[l]} ${sk.counts[l]}`).join(', ')}`}
              >
                {ORDER.map((l) =>
                  sk.counts[l] > 0 ? (
                    <i key={l} title={`${LEGEND[l]}: ${sk.counts[l]} phiên`} style={{ flexGrow: sk.counts[l], flexBasis: 0, background: FILL[l] }} />
                  ) : null,
                )}
              </div>,
            ])}
          </div>
        </>
      )}
    </section>
  );
};

const BULK_LABEL: Record<BulkAddStatus, string> = {
  CREATED: 'Đã cấp tài khoản mới',
  ADDED: 'Đã thêm vào lớp',
  ALREADY_IN_CLASS: 'Đã có trong lớp',
  ERROR: 'Không thêm được',
};

/** Ô CSV: bọc ngoặc kép để họ tên có dấu phẩy không bị tách cột */
const csvCell = (v: string) => `"${v.replace(/"/g, '""')}"`;

/** Tải danh sách tài khoản vừa cấp để gửi cho sinh viên. Tạo tệp ngay trên trình duyệt, không gửi đi đâu. */
const downloadIssued = (rows: BulkAddRow[], className: string) => {
  const lines = [
    ['Họ tên', 'Tên đăng nhập', 'Mật khẩu tạm'].map(csvCell).join(','),
    ...rows
      .filter((r) => r.temporaryPassword)
      .map((r) => [r.fullName ?? '', r.username ?? '', r.temporaryPassword ?? ''].map(csvCell).join(',')),
  ];
  // BOM để Excel đọc đúng tiếng Việt
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tai-khoan-${className.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
};

const BulkAdd = ({ classId, className, onClose }: { classId: string; className: string; onClose: () => void }) => {
  const { bulk } = useClassMemberActions(classId);
  const [text, setText] = useState('');
  const result = bulk.data;
  const created = result?.rows.filter((r) => r.status === 'CREATED') ?? [];
  const count = (s: BulkAddStatus) => result?.rows.filter((r) => r.status === s).length ?? 0;
  return (
    <Modal
      title="Thêm nhiều sinh viên"
      onClose={onClose}
      footer={
        result ? (
          <>
            {!!created.length && (
              <button type="button" className="btn secondary" onClick={() => downloadIssued(result.rows, className)}>
                <Download size={15} aria-hidden />
                Tải danh sách tài khoản
              </button>
            )}
            <button type="button" className="btn primary" onClick={onClose}>
              Xong
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn secondary" onClick={onClose}>
              Hủy
            </button>
            <button type="button" className="btn primary" disabled={!text.trim() || bulk.isPending} onClick={() => bulk.mutate(text)}>
              {bulk.isPending ? 'Đang thêm...' : 'Thêm vào lớp'}
            </button>
          </>
        )
      }
    >
      {!result ? (
        <div className="stack">
          <p className="small">
            Mỗi dòng một sinh viên: <code>email, họ tên</code>. Có thể dán thẳng hai cột từ Excel. Email chưa có tài khoản sẽ được cấp tài khoản
            sinh viên mới, tên đăng nhập là chính email đó. Sinh viên đã có tài khoản thì ghi email hoặc tên đăng nhập.
          </p>
          <Field id="bulk-students" label="Danh sách sinh viên">
            <textarea
              id="bulk-students"
              className="textarea"
              rows={8}
              placeholder={'an.nguyen@sv.edu.vn, Nguyễn Văn An\nbinh.tran@sv.edu.vn, Trần Thị Bình'}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          {bulk.error && (
            <Notice tone="danger" icon={AlertTriangle}>
              {bulk.error instanceof ApiRequestError ? bulk.error.message : 'Thao tác chưa thành công, hãy thử lại.'}
            </Notice>
          )}
        </div>
      ) : (
        <div className="stack">
          <p className="small">
            Cấp mới {count('CREATED')}, thêm vào lớp {count('ADDED')}, đã có sẵn {count('ALREADY_IN_CLASS')}, lỗi {count('ERROR')}.
          </p>
          {!!created.length && (
            <Notice tone="warn" icon={KeyRound}>
              Mật khẩu tạm chỉ hiện một lần. Hãy bấm <b style={{ fontWeight: 500 }}>Tải danh sách tài khoản</b> rồi gửi cho sinh viên. Sinh viên
              phải đổi mật khẩu ở lần đăng nhập đầu.
            </Notice>
          )}
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th scope="col">Dòng</th>
                  <th scope="col">Sinh viên</th>
                  <th scope="col">Kết quả</th>
                  <th scope="col">Mật khẩu tạm</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r) => (
                  <tr key={r.line}>
                    <td className="num">{r.line}</td>
                    <td>
                      {r.fullName && <div>{r.fullName}</div>}
                      <div className="small muted">{r.username ?? r.input}</div>
                    </td>
                    <td>
                      <div style={r.status === 'ERROR' ? { color: 'var(--danger)' } : undefined}>{BULK_LABEL[r.status]}</div>
                      {r.message && <div className="small muted">{r.message}</div>}
                    </td>
                    <td>{r.temporaryPassword ? <code>{r.temporaryPassword}</code> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
};

const Members = ({ classId, className }: { classId: string; className: string }) => {
  const members = useClassMembers(classId);
  const { add, remove } = useClassMemberActions(classId);
  const [username, setUsername] = useState('');
  const [confirm, setConfirm] = useState<{ userId: string; fullName: string } | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const error = add.error ?? remove.error;
  return (
    <section className="panel stack">
      <div className="panel-head">
        <h2>Sinh viên trong lớp</h2>
        <button type="button" className="btn secondary sm" onClick={() => setBulkOpen(true)}>
          <UsersRound size={15} aria-hidden />
          Thêm nhiều sinh viên
        </button>
      </div>
      {bulkOpen && (
        <BulkAdd
          classId={classId}
          className={className}
          onClose={() => {
            setBulkOpen(false);
            void members.refetch();
          }}
        />
      )}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (username.trim()) add.mutate(username.trim(), { onSuccess: () => { setUsername(''); void members.refetch(); } });
        }}
      >
        <div className="grow">
          <Field id="add-student" label="Thêm một sinh viên theo tên đăng nhập">
            <input id="add-student" className="input" value={username} onChange={(e) => setUsername(e.target.value)} />
          </Field>
        </div>
        <button type="submit" className="btn secondary" disabled={!username.trim() || add.isPending} style={{ alignSelf: 'flex-end' }}>
          Thêm
        </button>
      </form>
      {error && (
        <Notice tone="danger" icon={AlertTriangle}>
          {error instanceof ApiRequestError ? error.message : 'Thao tác chưa thành công, hãy thử lại.'}
        </Notice>
      )}
      <div>
        {members.data?.map((m) => (
          <div className="list-row" key={m.userId}>
            <div className="grow">
              <b>{m.fullName}</b>
              <div className="small muted">{m.username}</div>
            </div>
            <button type="button" className="btn ghost sm" onClick={() => setConfirm(m)}>
              <UserMinus size={15} aria-hidden />
              Bớt khỏi lớp
            </button>
          </div>
        ))}
        {members.data && !members.data.length && <p className="small muted">Lớp chưa có sinh viên.</p>}
      </div>
      {confirm && (
        <Modal
          title="Bớt sinh viên khỏi lớp?"
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button type="button" className="btn secondary" onClick={() => setConfirm(null)}>
                Giữ lại
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() =>
                  remove.mutate(confirm.userId, {
                    onSettled: () => {
                      setConfirm(null);
                      void members.refetch();
                    },
                  })
                }
              >
                Bớt khỏi lớp
              </button>
            </>
          }
        >
          <p>
            {confirm.fullName} sẽ không còn thấy các bài giao cho lớp này. Phiên và bài đã nộp của sinh viên vẫn được giữ nguyên.
          </p>
        </Modal>
      )}
    </section>
  );
};

/** SCR-16 Thống kê kỹ năng và quản lý sinh viên trong lớp phụ trách (FR-LEC-05, FR-USR-04) */
export default function ClassesPage() {
  const classes = useLecturerClasses();
  const [picked, setPicked] = useState<string | null>(null);
  const classId = picked ?? classes.data?.[0]?.id ?? null;

  return (
    <>
      <PageHead title="Lớp và thống kê" sub="Sinh viên và phân bố kỹ năng của các lớp bạn phụ trách." />
      {classes.data && !classes.data.length && <p className="muted">Bạn chưa phụ trách lớp nào. Liên hệ quản trị viên để được gán lớp.</p>}
      {!!classes.data?.length && (
        <div className="chips" role="group" aria-label="Chọn lớp">
          {classes.data.map((c) => (
            <button key={c.id} type="button" className="chip" aria-pressed={classId === c.id} onClick={() => swap(() => setPicked(c.id))}>
              {c.name} ({c.studentCount})
            </button>
          ))}
        </div>
      )}
      {classId && (
        <Swap id={classId}>
          <Stats key={`s-${classId}`} classId={classId} />
          <Members key={`m-${classId}`} classId={classId} className={classes.data?.find((c) => c.id === classId)?.name ?? 'lop'} />
        </Swap>
      )}
    </>
  );
}
