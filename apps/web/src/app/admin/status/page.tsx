'use client';

import { CheckCircle2, XCircle } from 'lucide-react';
import type { MetricKind } from '@lab-fourt/shared';
import { PageHead } from '@/components/ui';
import { useSystemStatus } from '@/lib/admin';
import { fmtDateTime } from '@/lib/sessions';

const KIND: Record<string, string> = {
  CONVERSATION: 'Hội thoại',
  ASSESSMENT: 'Báo cáo',
  STT: 'Nhận dạng giọng nói (STT)',
  TTS: 'Đọc giọng nói (TTS)',
};

const SPEED_KIND: Record<MetricKind, string> = { PAGE: 'Mở trang', ROOM: 'Vào phòng 3D', ROOM_LOST: 'Phòng 3D gặp lỗi' };
const seconds = (ms: number) => `${(ms / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} giây`;

const Health = ({ label, ok, detail }: { label: string; ok: boolean; detail?: string }) => (
  <div className="stat">
    <span className="row" style={{ gap: 8 }}>
      {ok ? <CheckCircle2 size={22} color="var(--ok)" aria-hidden /> : <XCircle size={22} color="var(--danger)" aria-hidden />}
      <b style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{label}</b>
    </span>
    <span>{ok ? 'Hoạt động bình thường' : 'Đang gặp sự cố'}</span>
    {detail && <span className="small muted">{detail}</span>}
  </div>
);

/** SCR-21 Trạng thái hệ thống và mức dùng AI 7 ngày (FR-ADM-03, FR-ADM-04). Tự cập nhật mỗi 30 giây. */
export default function AdminStatusPage() {
  const status = useSystemStatus();
  const s = status.data;
  // Tính tuổi bản sao lưu theo thời điểm tải trạng thái, không gọi giờ hiện tại trong lúc render
  const backupAge = s?.lastBackupAt ? (status.dataUpdatedAt - new Date(s.lastBackupAt).getTime()) / 3_600_000 : null;
  return (
    <>
      <PageHead title="Trạng thái hệ thống" sub="Tình trạng các dịch vụ, hàng đợi báo cáo, sao lưu và mức dùng AI." />
      {status.isError && <p role="alert">Không tải được trạng thái. API có thể đang gặp sự cố.</p>}
      {s && (
        <>
          <div className="grid-4">
            <Health label="API" ok />
            <Health label="Cơ sở dữ liệu" ok={s.database === 'ok'} />
            <Health
              label="Dịch vụ AI, STT và TTS"
              ok={s.ai === 'ok' && s.stt === 'ok' && s.tts !== 'error'}
              detail={
                s.aiProvider === 'mock'
                  ? 'AI đang dùng dịch vụ giả lập'
                  : s.aiProvider === 'simple'
                    ? 'AI đang dùng bản local'
                    : s.ai !== 'ok' && s.stt !== 'ok'
                      ? 'Cả dịch vụ AI và STT đều không phản hồi'
                      : s.ai !== 'ok'
                        ? 'Dịch vụ AI không phản hồi'
                        : s.stt !== 'ok'
                          ? 'Dịch vụ STT không phản hồi'
                          : s.tts === 'error'
                            ? 'Dịch vụ đọc giọng nói (TTS) không phản hồi'
                            : s.tts === 'ok'
                              ? `Giọng nói đầu ra: ${
                                  s.ttsProvider === 'soniox'
                                    ? 'Soniox TTS'
                                    : s.ttsProvider === 'google'
                                      ? 'Google Chirp 3 HD'
                                      : s.ttsProvider === 'gemini'
                                        ? 'Google Gemini TTS'
                                        : 'giả lập'
                                }`
                              : 'Giọng nói đầu ra (TTS): đang tắt'
              }
            />
            <Health
              label="Sao lưu"
              ok={backupAge !== null && backupAge < 26}
              detail={s.lastBackupAt ? `Gần nhất ${fmtDateTime(s.lastBackupAt)}` : 'Chưa có bản sao lưu nào được ghi nhận'}
            />
          </div>
          <div className="grid-4">
            <div className="stat">
              <span className="big">{s.assessments.pending}</span>
              <span>Báo cáo đang chờ tạo</span>
            </div>
            <div className="stat">
              <span className="big">{s.assessments.failed}</span>
              <span>Báo cáo lỗi, chạy lại ở trang Dữ liệu phiên</span>
            </div>
            <div className="stat">
              <span className="big">{s.openSafetyEvents}</span>
              <span>Tín hiệu an toàn chưa xử lý</span>
            </div>
          </div>
          <section className="panel flush">
            <div className="panel-head">
              <h2>Mức dùng AI 7 ngày gần nhất</h2>
            </div>
            <div className="table-wrap">
              <table className="t">
                <thead>
                  <tr>
                    <th scope="col">Ngày</th>
                    <th scope="col">Loại</th>
                    <th scope="col">Số lần gọi</th>
                    <th scope="col">Lỗi</th>
                    <th scope="col">Thời gian trung bình</th>
                    <th scope="col">Token / Thời lượng / Ký tự</th>
                  </tr>
                </thead>
                <tbody>
                  {s.usage.map((u) => (
                    <tr key={`${u.day}-${u.kind}`}>
                      <td className="num">{u.day.split('-').reverse().join('/')}</td>
                      <td>{KIND[u.kind] ?? u.kind}</td>
                      <td className="num">{u.calls}</td>
                      <td className="num">{u.errors}</td>
                      <td className="num">{(u.avgLatencyMs / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} giây</td>
                      <td className="num">
                        {u.kind === 'STT'
                          ? `${(u.audioSeconds ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} giây âm thanh`
                          : u.kind === 'TTS'
                            ? `${(u.characters ?? 0).toLocaleString('vi-VN')} ký tự`
                            : `${u.tokens.toLocaleString('vi-VN')} token`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!s.usage.length && (
              <p className="muted" style={{ padding: 22 }}>
                Chưa có lượt gọi dịch vụ AI nào trong 7 ngày qua.
              </p>
            )}
          </section>
          <section className="panel flush">
            <div className="panel-head">
              <div>
                <h2>Tốc độ trên máy người dùng, 7 ngày gần nhất</h2>
                <p className="small muted">Số đo ẩn danh gửi từ trình duyệt, không kèm tài khoản hay nội dung. Phòng 3D chạy tối đa 30 khung hình mỗi giây.</p>
              </div>
            </div>
            <div className="table-wrap">
              <table className="t">
                <thead>
                  <tr>
                    <th scope="col">Loại</th>
                    <th scope="col">Trang</th>
                    <th scope="col">Số lần đo</th>
                    <th scope="col">Hiện sau (thường gặp)</th>
                    <th scope="col">Hiện sau (10% chậm nhất)</th>
                    <th scope="col">Đứng hình (10% chậm nhất)</th>
                    <th scope="col">Khung hình/giây</th>
                    <th scope="col">Phải hạ đồ họa</th>
                  </tr>
                </thead>
                <tbody>
                  {s.speed.map((m) => (
                    <tr key={`${m.kind}-${m.page}`}>
                      <td>{SPEED_KIND[m.kind]}</td>
                      <td>{m.page}</td>
                      <td className="num">{m.samples.toLocaleString('vi-VN')}</td>
                      <td className="num">{seconds(m.readyP50)}</td>
                      <td className="num">{seconds(m.readyP90)}</td>
                      <td className="num">{m.freezeP90 === null ? 'Không đo được' : seconds(m.freezeP90)}</td>
                      <td className="num">{m.fpsP50 ?? '–'}</td>
                      <td className="num">{m.reducedShare === null ? '–' : `${Math.round(m.reducedShare * 100)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!s.speed.length && (
              <p className="muted" style={{ padding: 22 }}>
                Chưa có số đo nào trong 7 ngày qua.
              </p>
            )}
          </section>
        </>
      )}
    </>
  );
}
