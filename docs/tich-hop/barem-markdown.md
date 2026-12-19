# Định dạng bảng chấm chi tiết theo barem (Markdown)

Tài liệu cho nhóm làm dịch vụ AI. Mô tả trường `rubricMarkdown` mà dịch vụ trả về khi chấm một phiên, để web SEELAB hiển thị thành bảng ở trang "Chi tiết chấm điểm theo barem".

Đây là phần **bổ sung** vào hợp đồng `POST /v1/assessments` ở docs/srs/07. Các trường hiện có (`summary`, `scores`, `strengths`…) giữ nguyên.

## 1. Yêu cầu và phản hồi

Yêu cầu gửi tới dịch vụ có thêm trường `barem`: toàn bộ barem dạng JSON (nhóm A/B/C, mã tiêu chí, trọng số, biểu hiện, thang mức, công thức, xếp loại). Nguồn là `packages/shared/src/rubric.ts`, phiên bản hiện tại `BAREM-TVTL-2026.1`.

> **Cập nhật:** dịch vụ AI nên trả đánh giá có cấu trúc `rubricEvaluation` (18 tiêu chí, trạng thái, mức, minh chứng, cảnh báo nghiêm trọng; xem `RubricAssessmentInput` trong `apps/api/src/ai-gateway/ai-gateway.types.ts`). Khi có `rubricEvaluation`, máy chủ tự dựng bảng Markdown bên dưới từ chính đánh giá đó (`renderBaremMarkdown` trong `packages/shared/src/rubric.ts`) và **bỏ qua** `rubricMarkdown` do AI gửi, để trang báo cáo và trang chi tiết barem luôn cùng một số liệu. `rubricMarkdown` chỉ dùng cho dịch vụ chưa trả được `rubricEvaluation`.

Phản hồi thêm trường không bắt buộc:

```json
{
  "summary": "...",
  "scores": [ ... ],
  "rubricMarkdown": "# Kết quả chấm theo barem\n\n## Tổng quan\n..."
}
```

- Chuỗi UTF-8, tối đa 60.000 ký tự. Dài hơn thì máy chủ bỏ cả bảng, không cắt dở.
- Thiếu trường, hoặc chuỗi rỗng: báo cáo vẫn tạo bình thường, trang chi tiết báo "chưa có bảng chấm chi tiết" và vẫn hiện barem gốc.

## 2. Cú pháp được hỗ trợ

Web tự đọc Markdown, chỉ hỗ trợ:

| Cú pháp | Ví dụ |
|---|---|
| Tiêu đề | `#`, `##`, `###` |
| Bảng GFM, có căn lề | `\|---\|---:\|:---:\|` |
| Danh sách | `- mục`, `1. mục` |
| Trích dẫn | `> ghi chú` |
| Đậm, nghiêng, mã | `**đậm**`, `*nghiêng*`, `` `mã` `` |
| Xuống dòng trong ô bảng | `<br>` |

Mọi thẻ HTML khác hiện nguyên văn. Trong ô bảng, dấu `|` của lời thoại phải viết thành `\|`, và mỗi hàng bảng phải nằm trên một dòng.

## 3. Bố cục bắt buộc

Web chia trang theo tiêu đề cấp 2 (`##`); mỗi mục là một khung. Viết đúng tên các mục sau để được hiển thị đặc biệt.

1. `# Kết quả chấm theo barem`: tiêu đề cấp 1, web bỏ qua vì trang đã có tiêu đề.
2. `## Tổng quan`: bảng **hai cột** `Chỉ số | Giá trị`. Web hiện mỗi hàng thành một ô số liệu; phần trong ngoặc đơn ở cột giá trị hiện thành chú thích nhỏ. Nên có các hàng: Phiên bản barem, Điểm thô, Điểm chuẩn hóa (ghi rõ mẫu số), Điểm thang 10, Xếp loại tham khảo, Tiêu chí được chấm.
3. `## Điểm theo nhóm`: bảng `Nhóm | Trọng số | Điểm đạt | Trọng số được chấm`.
4. `## A. ...`, `## B. ...`, `## C. ...`: mỗi nhóm một bảng, đúng thứ tự cột:

   `Mã | Tiêu chí | Trọng số | Mức | Điểm | Minh chứng | Giải thích và gợi ý`

   - **Mã**: mã ổn định trong `barem` (A1…A9, B1…B5, C1…C4). Web hiện thành nhãn.
   - **Mức**: `1`, `2`, `3`, `4`, hoặc một trạng thái ở mục 4. Web tô màu theo mức.
   - **Điểm**: theo công thức `Trọng số × (Mức − 1) / 3`, làm tròn 2 chữ số, dấu phẩy thập phân. Không chấm thì ghi `—`.
   - **Lưu ý nhóm A**: barem gốc ghi nhóm A 75 điểm nhưng trọng số 9 kỹ năng cộng lại là 115. Tạm thời điểm nhóm A = tổng điểm tiêu chí × 75/115 (hàm `groupScale` trong `rubric.ts`), để tổng toàn bài vẫn là 100. Chờ chủ dự án chốt lại trọng số.
   - **Minh chứng**: dạng `Lượt 12: “trích nguyên văn”`. Web biến `Lượt 12` thành liên kết tới lượt đó trong transcript. Không có minh chứng thì ghi `Không có`.
5. `## Cảnh báo nghiêm trọng`: không phát hiện thì viết một câu, không có bảng (web hiện khung xanh). Có cảnh báo thì dùng bảng `Loại cảnh báo | Minh chứng | Lý do | Trạng thái` (web hiện khung đỏ, tách riêng khỏi tổng điểm).
6. `## Phản hồi học tập`: các mục `### Điểm mạnh`, `### Ưu tiên cải thiện` (2–3 ý), `### Gợi ý luyện tập tiếp theo`.
7. `## Độ tin cậy`: danh sách tiêu chí thiếu minh chứng, transcript lỗi hoặc không đầy đủ, kết quả cần giảng viên xác nhận.

## 4. Trạng thái tiêu chí (BR-06)

Dùng đúng chữ sau trong cột **Mức** hoặc **Trạng thái**; web hiện thành nhãn màu:

- `Chưa đủ dữ liệu`: không tự động chấm 0, không tính vào mẫu số chuẩn hóa.
- `Không áp dụng`
- `Cần giảng viên xem xét`
- `Đã chấm`

## 5. Ví dụ rút gọn

```markdown
# Kết quả chấm theo barem

## Tổng quan

| Chỉ số | Giá trị |
|---|---|
| Phiên bản barem | BAREM-TVTL-2026.1 |
| Điểm thô | 58,33 / 100 |
| Điểm chuẩn hóa | 72,92 / 100 (mẫu số: 80 điểm được chấm) |
| Điểm thang 10 | 7,29 |
| Xếp loại tham khảo | Đạt |
| Tiêu chí được chấm | 14 / 18 (4 chưa đủ dữ liệu) |

## A. Kỹ năng hỗ trợ tâm lý nền tảng (75 điểm)

| Mã | Tiêu chí | Trọng số | Mức | Điểm | Minh chứng | Giải thích và gợi ý |
|---|---|---:|:---:|---:|---|---|
| A1 | Kĩ năng lắng nghe | 15 | 3 | 10 | Lượt 2: “Em cứ kể từ từ, chị đang nghe đây.” | Kiên nhẫn, đáp lại đúng nội dung.<br>**Gợi ý:** thêm phản hồi ngắn khi thân chủ dừng lại. |
| A7 | Đối chất | 5 | Chưa đủ dữ liệu | — | Không có | Phiên chưa có tình huống cần đối chất. |

## Cảnh báo nghiêm trọng

Không phát hiện hành vi nghiêm trọng trong transcript.

## Độ tin cậy

- Tiêu chí chưa đủ minh chứng: A7, A9.

> Điểm AI chỉ là phản hồi học tập/tham khảo. Điểm chính thức do giảng viên phê duyệt.
```

Muốn xem một bản đầy đủ: chạy web với `AI_PROVIDER=mock`, hoàn thành một phiên rồi mở "Xem chi tiết barem". Bảng được máy chủ dựng bằng `renderBaremMarkdown` (`packages/shared/src/rubric.ts`) từ đánh giá có cấu trúc.
