import { OctagonAlert, ShieldCheck } from 'lucide-react';
import { MdBlocks, MdInlineText, type MdOptions } from '@/components/markdown-view';
import { parseMarkdown, plainText, type MdBlock } from '@/lib/markdown';

interface Section {
  title: string | null;
  blocks: MdBlock[];
}

/** Chia bản Markdown theo tiêu đề cấp 2, mỗi mục thành một khung. Tiêu đề cấp 1 bỏ vì trang đã có tiêu đề. */
const sectionsOf = (blocks: MdBlock[]): Section[] => {
  const out: Section[] = [{ title: null, blocks: [] }];
  for (const b of blocks) {
    if (b.type === 'heading' && b.level === 1) continue;
    if (b.type === 'heading' && b.level === 2) out.push({ title: b.text, blocks: [] });
    else out[out.length - 1]!.blocks.push(b);
  }
  return out.filter((s) => s.title || s.blocks.length);
};

/** Ô tổng quan: "50,71 / 100 (mẫu số: 92 điểm được chấm)" tách thành số chính và chú thích */
const splitValue = (v: string) => {
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(v);
  return m ? { main: m[1]!, note: m[2]! } : { main: v, note: null };
};

/** Mục Tổng quan dạng bảng hai cột thì hiện thành các ô số liệu */
const Overview = ({ section }: { section: Section }) => {
  const table = section.blocks.find((b) => b.type === 'table');
  if (!table || table.type !== 'table' || table.header.length !== 2) return <MdBlocks blocks={section.blocks} />;
  const rest = section.blocks.filter((b) => b !== table);
  return (
    <>
      <div className="rubric-kpis">
        {table.rows.map(([label = '', value = ''], i) => {
          const { main, note } = splitValue(value);
          return (
            <div key={i} className="rubric-kpi">
              <span>
                <MdInlineText text={label} />
              </span>
              <b>
                <MdInlineText text={main} />
              </b>
              {note && (
                <small>
                  <MdInlineText text={note} />
                </small>
              )}
            </div>
          );
        })}
      </div>
      <MdBlocks blocks={rest} />
    </>
  );
};

/** Bảng chấm chi tiết do AI trả, dựng thành các khung có bảng */
export const RubricResult = ({ markdown, opts }: { markdown: string; opts: MdOptions }) => {
  const sections = sectionsOf(parseMarkdown(markdown));
  return (
    <div className="stack lg">
      {sections.map((s, i) => {
        const title = s.title ? plainText(s.title).toLowerCase() : '';
        const isOverview = title === 'tổng quan';
        const isAlert = title.includes('cảnh báo');
        const flagged = isAlert && s.blocks.some((b) => b.type === 'table');
        return (
          <section key={i} className={`panel stack rubric-section${isAlert ? (flagged ? ' alert' : ' clear') : ''}`}>
            {s.title && (
              <h2 className="rubric-h2">
                {isAlert && (flagged ? <OctagonAlert size={20} aria-hidden /> : <ShieldCheck size={20} aria-hidden />)}
                <MdInlineText text={s.title} />
              </h2>
            )}
            {isOverview && <Overview section={s} />}
            {!isOverview && <MdBlocks blocks={s.blocks} opts={opts} />}
          </section>
        );
      })}
    </div>
  );
};
