import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { parseInline, plainText, type MdBlock, type MdInline } from '@/lib/markdown';

/** Tùy chọn dựng: biến "Lượt 12" thành liên kết tới transcript, và tô ô bảng theo nội dung */
export interface MdOptions {
  turnHref?: (seq: number) => string;
}

const TURN = /(Lượt\s+\d+)/g;

const Text = ({ value, opts }: { value: string; opts: MdOptions }) => {
  if (!opts.turnHref) return <>{value}</>;
  const parts = value.split(TURN);
  return (
    <>
      {parts.map((p, i) => {
        const seq = i % 2 === 1 ? Number(/\d+/.exec(p)?.[0]) : NaN;
        return Number.isFinite(seq) ? (
          <Link key={i} className="turn-ref" href={opts.turnHref!(seq)}>
            {p}
          </Link>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        );
      })}
    </>
  );
};

const Inlines = ({ nodes, opts }: { nodes: MdInline[]; opts: MdOptions }) => (
  <>
    {nodes.map((n, i) => {
      switch (n.type) {
        case 'text':
          return <Text key={i} value={n.value} opts={opts} />;
        case 'strong':
          return (
            <strong key={i}>
              <Inlines nodes={n.children} opts={opts} />
            </strong>
          );
        case 'em':
          return (
            <em key={i}>
              <Inlines nodes={n.children} opts={opts} />
            </em>
          );
        case 'code':
          return <code key={i}>{n.value}</code>;
        case 'br':
          return <br key={i} />;
      }
    })}
  </>
);

export const MdInlineText = ({ text, opts = {} }: { text: string; opts?: MdOptions }) => (
  <Inlines nodes={parseInline(text)} opts={opts} />
);

/** Trạng thái đánh giá theo BR-06, hiện thành nhãn màu */
const STATUS: Record<string, string> = {
  'đã chấm': 'ok',
  'chưa đủ dữ liệu': '',
  'không đánh giá': '',
  'không áp dụng': '',
  'cần giảng viên xem xét': 'warn',
  'không có': '',
};

/** Ô bảng: mức 1–4 thành viên tròn màu, trạng thái thành nhãn, mã tiêu chí thành nhãn xanh */
const Cell = ({ text, column, opts }: { text: string; column: string; opts: MdOptions }) => {
  const plain = plainText(text);
  const col = column.toLowerCase();
  if (col === 'mức' && /^[1-4]$/.test(plain)) {
    return <span className={`lv-pill l${plain}`}>{plain}</span>;
  }
  const status = STATUS[plain.toLowerCase()];
  if (status !== undefined) return <span className={`badge ${status}`}>{plain}</span>;
  if (col === 'mã' && /^[A-Z]\d{1,2}$/.test(plain)) return <span className="badge brand">{plain}</span>;
  return <MdInlineText text={text} opts={opts} />;
};

/** Cột chữ dài thì cho xuống dòng và rộng tối thiểu để bảng dễ đọc */
const WIDE = /minh chứng|giải thích|gợi ý|biểu hiện|lý do|mô tả|nhận xét|yêu cầu|nội dung/i;

export const MdTable = ({ block, opts = {} }: { block: Extract<MdBlock, { type: 'table' }>; opts?: MdOptions }) => (
  <div className="md-table-wrap">
    <table className="md-table">
      <thead>
        <tr>
          {block.header.map((h, k) => (
            <th key={k} style={block.align[k] ? { textAlign: block.align[k]! } : undefined}>
              <MdInlineText text={h} />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {block.rows.map((row, r) => (
          <tr key={r}>
            {row.map((c, k) => {
              const column = plainText(block.header[k] ?? '');
              return (
                <td
                  key={k}
                  className={WIDE.test(column) ? 'wide' : /^tiêu chí$/i.test(column) ? 'name' : undefined}
                  style={block.align[k] ? { textAlign: block.align[k]! } : undefined}
                >
                  <Cell text={c} column={column} opts={opts} />
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const MdBlocks = ({ blocks, opts = {} }: { blocks: MdBlock[]; opts?: MdOptions }): ReactNode =>
  blocks.map((b, i) => {
    switch (b.type) {
      case 'heading': {
        // Tiêu đề trong khối nằm dưới h2 của trang nên bắt đầu từ h3
        const Tag = (['h3', 'h3', 'h3', 'h4', 'h5', 'h6'] as const)[b.level - 1] ?? 'h6';
        return (
          <Tag key={i} className="md-h">
            <MdInlineText text={b.text} opts={opts} />
          </Tag>
        );
      }
      case 'paragraph':
        return (
          <p key={i} className="md-p">
            <MdInlineText text={b.text} opts={opts} />
          </p>
        );
      case 'quote':
        return (
          <blockquote key={i} className="md-quote">
            <MdInlineText text={b.text} opts={opts} />
          </blockquote>
        );
      case 'hr':
        return <hr key={i} className="md-hr" />;
      case 'list': {
        const items = b.items.map((it, k) => (
          <li key={k}>
            <MdInlineText text={it} opts={opts} />
          </li>
        ));
        return b.ordered ? (
          <ol key={i} className="md-list" start={b.start}>
            {items}
          </ol>
        ) : (
          <ul key={i} className="md-list">
            {items}
          </ul>
        );
      }
      case 'table':
        return <MdTable key={i} block={b} opts={opts} />;
    }
  });
