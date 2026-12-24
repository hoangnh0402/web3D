'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, MapPin, PlayCircle, UserRound } from 'lucide-react';
import { COUNTERPART_LABELS, LEARNER_ROLE_LABELS, PEDAGOGY_SKILL_HINTS, SKILL_LABELS, type PedagogySkillCode } from '@lab-fourt/shared';
import { Notice, PageHead } from '@/components/ui';
import { ApiRequestError } from '@/lib/api';
import { DIFFICULTY_LABELS, libraryHref, useCase, useStartSession } from '@/lib/sessions';
import { fmtDue, useMyAssignments } from '@/lib/assignments';
import { useMe } from '@/lib/auth';
import { hasWebGL2, preloadRoom, roomImage } from '@/features/room/RoomView';

/** SCR-05 Trang chuẩn bị (FR-CASE-03, FR-SES-01, FR-SAFE-03) */
export default function PreparePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const c = useCase(id);
  const start = useStartSession();
  const [agreed, setAgreed] = useState(false);
  const me = useMe();
  const search = useSearchParams();
  const wanted = search.get('bai');
  // Luyện lại từ báo cáo: phiên mới, cùng phiên bản ca của lần trước
  const retryOf = search.get('luyen-lai') ?? undefined;
  const mine = useMyAssignments();
  // Bài được giao còn mở của ca này: lấy theo đường dẫn, nếu không có thì lấy bài chưa nộp đầu tiên
  const assignment =
    me.data?.role === 'STUDENT'
      ? (mine.data ?? []).find((a) => a.caseId === id && a.status === 'OPEN' && (wanted ? a.id === wanted : !a.submission))
      : undefined;

  // Phiên có thể trao đổi riêng luôn mở đầu ở trước lớp, giống ảnh minh họa bên dưới
  const avatar = c.data?.avatarKey, client = c.data?.clientName, inClass = !!c.data?.pedagogy?.canTalkPrivately;
  useEffect(() => (avatar && client ? preloadRoom(avatar, inClass ? 'CLASS' : null, client) : undefined), [avatar, client, inClass]);

  const running = start.error instanceof ApiRequestError && start.error.status === 409 ? (start.error.data?.sessionId as string | undefined) : undefined;

  const begin = () =>
    start.mutate(
      { caseId: id, acceptedRules: true, renderMode: hasWebGL2() ? 'THREE_D' : 'LITE_2D', assignmentId: assignment?.id, retryOf },
      { onSuccess: ({ id: sessionId }) => router.push(`/session/${sessionId}`) },
    );

  if (c.isError) {
    return (
      <Notice tone="danger" icon={AlertTriangle}>
        Không tìm thấy ca này hoặc ca chưa được xuất bản. <Link href="/student/cases">Về thư viện ca</Link>
      </Notice>
    );
  }
  if (!c.data) return <p className="muted">Đang tải...</p>;
  const d = c.data;
  const ped = d.pedagogy;
  const who = `${COUNTERPART_LABELS[d.counterpartRole]} ${d.clientName}`;

  return (
    <>
      <Link className="crumb" href={libraryHref(d.activity)}>
        ‹ Thư viện ca
      </Link>
      <PageHead title={d.title} sub={d.summary} />
      <div
        className="prep-hero"
        role="img"
        aria-label={ped ? `${who}, ảnh minh họa bối cảnh` : `Thân chủ ${d.clientName} trong phòng tham vấn`}
        style={{ backgroundImage: `url("${roomImage(d.avatarKey, 'NEUTRAL', ped?.canTalkPrivately ? 'CLASS' : null, d.clientName)}")` }}
      />
      {retryOf && (
        <Notice icon={PlayCircle}>Bạn đang luyện lại tình huống này. Phiên mới bắt đầu từ đầu, không mang theo hội thoại hay cảm xúc của lần trước.</Notice>
      )}
      <div className="grid-2">
        <div className="stack lg">
          {ped ? (
            <section className="panel stack">
              <h2>Sự việc vừa xảy ra</h2>
              <p className="situation">{ped.situation}</p>
              <div className="row">
                {ped.location && (
                  <span className="badge">
                    <MapPin size={13} aria-hidden />
                    {ped.location}
                  </span>
                )}
                <span className="badge brand">
                  <UserRound size={13} aria-hidden />
                  {`${who}${d.grade ? `, lớp ${d.grade}` : ''}`}
                </span>
                <span className="badge">{DIFFICULTY_LABELS[d.difficulty] ?? `Mức ${d.difficulty}`}</span>
                <span className="badge">Tối đa {d.maxDurationMin} phút</span>
              </div>
            </section>
          ) : (
            <section className="panel stack">
              <h2>Bối cảnh</h2>
              <p>{d.background}</p>
              {d.mainIssue && <p>{d.mainIssue}</p>}
              <div className="row">
                <span className="badge brand">
                  Thân chủ {d.clientName}
                  {d.clientAge ? `, ${d.clientAge} tuổi` : ''}
                </span>
                <span className="badge">{DIFFICULTY_LABELS[d.difficulty] ?? `Mức ${d.difficulty}`}</span>
                <span className="badge">Tối đa {d.maxDurationMin} phút</span>
              </div>
            </section>
          )}
          <section className="panel stack">
            <h2>Vai trò và nhiệm vụ của bạn</h2>
            {ped ? (
              <>
                <p>
                  <b style={{ fontWeight: 600 }}>{ped.learnerRole}.</b> {ped.task}
                </p>
                <p className="small muted">
                  {COUNTERPART_LABELS[d.counterpartRole]} do AI đóng vai và phản ứng theo cách bạn trao đổi. Nhân vật có thể chưa đồng ý ngay dù
                  bạn ứng xử phù hợp; im lặng hay vâng lời chưa chắc là sự việc đã được giải quyết.
                  {ped.canTalkPrivately && ' Khi phù hợp, bạn có thể mời học sinh ra trao đổi riêng.'}
                </p>
              </>
            ) : (
              <p>
                Bạn là người tham vấn trong buổi gặp đầu tiên. Hãy lắng nghe, đặt câu hỏi và giúp thân chủ tự làm rõ điều họ đang gặp
                phải. Thân chủ có thể do dự hoặc chưa sẵn sàng chia sẻ ngay.
              </p>
            )}
          </section>
          <section className="panel stack">
            <h2>{ped ? 'Mục tiêu xử lý' : 'Mục tiêu học tập'}</h2>
            <ul className="clean">
              {d.learningObjectives.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
            {ped ? (
              <ul className="clean small">
                {d.skills.map((s) => (
                  <li key={s}>
                    <b style={{ fontWeight: 600 }}>{SKILL_LABELS[s]}:</b> {PEDAGOGY_SKILL_HINTS[s as PedagogySkillCode] ?? ''}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="chips">
                {d.skills.map((s) => (
                  <span key={s} className="tag">
                    {SKILL_LABELS[s]}
                  </span>
                ))}
              </div>
            )}
          </section>
        </div>
        <aside className="stack">
          <section className="panel stack">
            <h2>Trước khi bắt đầu</h2>
            <Notice tone="warn" icon={AlertTriangle}>
              {ped
                ? `Đây là môi trường mô phỏng phục vụ học tập. ${COUNTERPART_LABELS[d.counterpartRole]} là nhân vật giả định do AI đóng vai, không phải người thật.`
                : 'Đây là môi trường mô phỏng phục vụ học tập. Thân chủ do AI đóng vai, không phải người thật và không phải buổi tham vấn thật.'}
            </Notice>
            <ul className="clean small">
              <li>Bạn đóng vai {LEARNER_ROLE_LABELS[d.activity].toLowerCase()}. Bạn có thể nói qua micro hoặc nhập văn bản.</li>
              <li>{ped ? COUNTERPART_LABELS[d.counterpartRole] : 'Thân chủ'} trả lời bằng chữ trên màn hình.</li>
              {ped && <li>Nhận xét chỉ hiện sau khi kết thúc phiên, dùng để luyện tập, không dùng để xếp loại.</li>}
              <li>Hệ thống lưu lời nói của bạn dưới dạng văn bản, không lưu âm thanh.</li>
              <li>Phiên tự kết thúc và lưu lại khi hết {d.maxDurationMin} phút.</li>
              <li>Bạn xem và xóa được phiên của mình trong 14 ngày.</li>
              {assignment && (
                <li>
                  Ca này thuộc bài <b style={{ fontWeight: 600 }}>{assignment.title}</b>, hạn {fmtDue(assignment.dueAt)}. Sau phiên, hãy viết
                  phản tư rồi nộp cho giảng viên.
                </li>
              )}
            </ul>
            {!d.contentReviewed && <p className="small muted">Nội dung ca đang chờ giảng viên đối chiếu giáo trình.</p>}
            <label className="check">
              <input id="agree" type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>Tôi đã đọc và hiểu quy tắc mô phỏng.</span>
            </label>
            <button type="button" className="btn primary lg" disabled={!agreed || start.isPending} onClick={begin}>
              <PlayCircle size={17} aria-hidden />
              {start.isPending ? 'Đang mở phòng...' : 'Bắt đầu phiên'}
            </button>
            {!agreed && <p className="small muted">Đánh dấu ô xác nhận để bắt đầu.</p>}
            {running && (
              <Notice tone="warn" icon={AlertTriangle}>
                <span>Bạn đang có một phiên chưa kết thúc. </span>
                <Link href={`/session/${running}`}>Quay lại phiên đó</Link>
              </Notice>
            )}
            {start.error && !running && (
              <Notice tone="danger" icon={AlertTriangle}>
                {start.error instanceof ApiRequestError ? start.error.message : 'Không bắt đầu được phiên, hãy thử lại.'}
              </Notice>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
