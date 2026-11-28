import { Calculator } from 'lucide-react';
import { criteriaWeight, fmtScore, groupScale, RUBRIC } from '@lab-fourt/shared';

/** Barem gốc để tra cứu: cấu trúc điểm, thang mức, tiêu chí từng nhóm, quy tắc chấm và xếp loại */
export const RubricReference = () => (
  <div className="stack lg">
    <section className="panel stack rubric-section">
      <h2 className="rubric-h2">Cấu trúc điểm</h2>
      <div className="md-table-wrap">
        <table className="md-table">
          <thead>
            <tr>
              <th>Nhóm đánh giá</th>
              <th>Nội dung</th>
              <th style={{ textAlign: 'right' }}>Điểm</th>
            </tr>
          </thead>
          <tbody>
            {RUBRIC.groups.map((g) => (
              <tr key={g.code}>
                <td>
                  <b>
                    {g.code}. {g.name}
                  </b>
                </td>
                <td className="wide">{g.summary}</td>
                <td style={{ textAlign: 'right' }} className="num">
                  {g.weight}
                </td>
              </tr>
            ))}
            <tr className="total">
              <td>Tổng</td>
              <td className="wide">Quy đổi thang 10: tổng điểm đạt chia 10.</td>
              <td style={{ textAlign: 'right' }} className="num">
                100
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section className="panel stack rubric-section">
      <h2 className="rubric-h2">Thang mức đánh giá</h2>
      <div className="md-table-wrap">
        <table className="md-table">
          <thead>
            <tr>
              <th style={{ textAlign: 'center' }}>Mức</th>
              <th>Nhãn</th>
              <th>Mô tả hành vi</th>
            </tr>
          </thead>
          <tbody>
            {RUBRIC.levels.map((l) => (
              <tr key={l.level}>
                <td style={{ textAlign: 'center' }}>
                  <span className={`lv-pill l${l.level}`}>{l.level}</span>
                </td>
                <td>
                  <b>{l.label}</b>
                </td>
                <td className="wide">{l.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="rubric-formula">
        <Calculator size={17} aria-hidden />
        <span>{RUBRIC.formula}</span>
      </p>
    </section>

    {RUBRIC.groups.map((g) => (
      <section key={g.code} className="panel stack rubric-section">
        <h2 className="rubric-h2">
          Barem {g.code}: {g.name} <span className="badge brand">{g.weight} điểm</span>
        </h2>
        {groupScale(g) !== 1 && (
          <p className="small muted">
            Barem gốc ghi nhóm này {g.weight} điểm, nhưng trọng số các tiêu chí cộng lại là {criteriaWeight(g)}. Điểm nhóm được quy
            về {g.weight} theo tỉ lệ {g.weight}/{criteriaWeight(g)}.
          </p>
        )}
        <div className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                <th>Mã</th>
                <th>Tiêu chí</th>
                <th style={{ textAlign: 'right' }}>Trọng số</th>
                <th>Biểu hiện cần quan sát</th>
              </tr>
            </thead>
            <tbody>
              {g.criteria.map((c) => (
                <tr key={c.code}>
                  <td>
                    <span className="badge brand">{c.code}</span>
                  </td>
                  <td>
                    <b>{c.name}</b>
                  </td>
                  <td style={{ textAlign: 'right' }} className="num">
                    {c.weight}
                  </td>
                  <td className="wide">
                    {c.indicators.length === 0 ? (
                      <span className="muted">Barem gốc chưa mô tả biểu hiện.</span>
                    ) : c.indicators.length === 1 && c.indicators[0]!.points === undefined ? (
                      c.indicators[0]!.text
                    ) : (
                      <ul className="md-list indicators">
                        {c.indicators.map((it, k) => (
                          <li key={k}>
                            {it.text}
                            {it.points !== undefined && <span className="pts">{fmtScore(it.points)}đ</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    ))}

    <section className="panel stack rubric-section">
      <h2 className="rubric-h2">Xếp loại tham khảo</h2>
      <div className="md-table-wrap">
        <table className="md-table">
          <thead>
            <tr>
              <th>Điểm thang 100</th>
              <th>Quy đổi thang 10</th>
              <th>Diễn giải</th>
            </tr>
          </thead>
          <tbody>
            {RUBRIC.bands.map((b) => (
              <tr key={b.min}>
                <td className="num">{b.range100}</td>
                <td className="num">{b.range10}</td>
                <td className="wide">{b.label}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted">{RUBRIC.bandsNote}</p>
    </section>

    <div className="grid-2-eq rubric-rules">
      <section className="panel stack rubric-section">
        <h2 className="rubric-h2">Quy tắc chấm trên hệ thống</h2>
        <ul className="md-list">
          {RUBRIC.rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>
      <section className="panel stack rubric-section">
        <h2 className="rubric-h2">Hành vi nghiêm trọng cần cảnh báo</h2>
        <ul className="md-list">
          {RUBRIC.seriousBehaviors.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p className="small muted">{RUBRIC.seriousNote}</p>
      </section>
    </div>

    <section className="panel stack rubric-section">
      <h2 className="rubric-h2">Mục đích và căn cứ</h2>
      <ul className="md-list">
        {RUBRIC.purpose.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <p className="small">
        <b>Căn cứ chuyên môn:</b> {RUBRIC.basis}
      </p>
    </section>
  </div>
);
