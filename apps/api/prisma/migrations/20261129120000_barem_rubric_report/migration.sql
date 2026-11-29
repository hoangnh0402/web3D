-- Thêm cột lưu kết quả đánh giá theo Barem 18 tiêu chí (bản AI độc lập và bản giảng viên điều chỉnh)
ALTER TABLE "assessments"
  ADD COLUMN "rubric_report" JSONB,
  ADD COLUMN "lecturer_rubric_review" JSONB;
