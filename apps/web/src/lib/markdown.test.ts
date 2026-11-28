import { parseInline, parseMarkdown, plainText, splitRow } from './markdown';

describe('parseMarkdown', () => {
  it('đọc tiêu đề, bảng có căn lề, danh sách và trích dẫn', () => {
    const md = [
      '# Kết quả chấm theo barem',
      '',
      '## Tổng quan',
      '| Chỉ số | Giá trị |',
      '|---|---:|',
      '| Điểm thô | 58,33 / 100 |',
      '',
      '### Điểm mạnh',
      '- Mở đầu thân thiện',
      '  tạo cảm giác an toàn',
      '- Tôn trọng nhịp độ',
      '',
      '2. Ưu tiên hai',
      '3. Ưu tiên ba',
      '',
      '> Điểm AI chỉ là tham khảo.',
    ].join('\n');
    expect(parseMarkdown(md)).toEqual([
      { type: 'heading', level: 1, text: 'Kết quả chấm theo barem' },
      { type: 'heading', level: 2, text: 'Tổng quan' },
      { type: 'table', header: ['Chỉ số', 'Giá trị'], align: [null, 'right'], rows: [['Điểm thô', '58,33 / 100']] },
      { type: 'heading', level: 3, text: 'Điểm mạnh' },
      { type: 'list', ordered: false, start: 1, items: ['Mở đầu thân thiện tạo cảm giác an toàn', 'Tôn trọng nhịp độ'] },
      { type: 'list', ordered: true, start: 2, items: ['Ưu tiên hai', 'Ưu tiên ba'] },
      { type: 'quote', text: 'Điểm AI chỉ là tham khảo.' },
    ]);
  });

  it('bảng thiếu hoặc thừa ô vẫn thẳng cột, giữ dấu | đã thoát', () => {
    const [t] = parseMarkdown('| A | B | C |\n|:-:|---|---|\n| 1 | x \\| y |\n| 1 | 2 | 3 | 4 |');
    expect(t).toEqual({
      type: 'table',
      header: ['A', 'B', 'C'],
      align: ['center', null, null],
      rows: [
        ['1', 'x | y', ''],
        ['1', '2', '3'],
      ],
    });
  });

  it('đoạn văn nhiều dòng gộp lại, dừng ở khối kế tiếp', () => {
    expect(parseMarkdown('Dòng một\ndòng hai\n## Mục')).toEqual([
      { type: 'paragraph', text: 'Dòng một dòng hai' },
      { type: 'heading', level: 2, text: 'Mục' },
    ]);
  });

  it('dòng có | nhưng không có dòng phân cách thì không phải bảng', () => {
    expect(parseMarkdown('a | b')).toEqual([{ type: 'paragraph', text: 'a | b' }]);
  });
});

describe('parseInline', () => {
  it('đậm, nghiêng, mã và xuống dòng', () => {
    expect(parseInline('Có **đậm** và *nghiêng*<br>`mã`')).toEqual([
      { type: 'text', value: 'Có ' },
      { type: 'strong', children: [{ type: 'text', value: 'đậm' }] },
      { type: 'text', value: ' và ' },
      { type: 'em', children: [{ type: 'text', value: 'nghiêng' }] },
      { type: 'br' },
      { type: 'code', value: 'mã' },
    ]);
  });

  it('thẻ HTML khác giữ nguyên là chữ, dấu _ giữa chữ không thành nghiêng', () => {
    expect(parseInline('<script>x</script> ten_bien_a')).toEqual([{ type: 'text', value: '<script>x</script> ten_bien_a' }]);
  });

  it('chữ thuần bỏ định dạng', () => {
    expect(plainText('**Cần giảng viên xem xét**')).toBe('Cần giảng viên xem xét');
    expect(splitRow('| a | b |')).toEqual(['a', 'b']);
  });
});
