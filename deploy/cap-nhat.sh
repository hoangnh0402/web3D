#!/bin/sh
# Cập nhật bản đã triển khai lên mã nguồn mới. Chạy trên máy chủ, từ gốc monorepo, sau khi đã lấy mã mới:
#   sh deploy/cap-nhat.sh
#
# Các bước: sao lưu CSDL -> build image mới -> khởi động lại (API tự chạy migration) -> chờ API sẵn sàng
# -> kiểm tra migration -> seed để thêm ca mẫu mới (ca đã có giữ nguyên) -> báo trạng thái.
# Lỗi ở bước nào thì dừng ở bước đó. Hệ thống cũ vẫn chạy cho tới bước khởi động lại.
#
# Biến tùy chọn:
#   ENV_FILE=deploy/.env   tệp cấu hình (đường dẫn tương đối từ gốc monorepo)
#   SKIP_BACKUP=1          bỏ qua sao lưu (chỉ dùng khi vừa sao lưu thủ công)
#   SKIP_SEED=1            không thêm ca mẫu mới
set -eu

ENV_FILE="${ENV_FILE:-deploy/.env}"
[ -f "./$ENV_FILE" ] || { echo "Không thấy $ENV_FILE. Chạy lệnh này từ gốc monorepo." >&2; exit 1; }
dc() { docker compose -f deploy/compose.yaml --env-file "$ENV_FILE" "$@"; }
step() { printf '\n[%s] %s\n' "$(date +%H:%M:%S)" "$1"; }

step '1/6 Sao lưu CSDL trước khi cập nhật'
if [ "${SKIP_BACKUP:-0}" = 1 ]; then
  echo 'Bỏ qua theo SKIP_BACKUP=1'
elif [ -n "$(dc ps -q postgres 2>/dev/null)" ]; then
  ENV_FILE="$ENV_FILE" sh deploy/backup/backup.sh
else
  # CSDL đang tắt: bật riêng PostgreSQL để sao lưu, chưa động tới API
  dc up -d --wait postgres
  ENV_FILE="$ENV_FILE" sh deploy/backup/backup.sh
fi

step '2/6 Build image mới (hệ thống cũ vẫn chạy trong lúc build)'
dc build api web

step '3/6 Khởi động lại với image mới. API chạy prisma migrate deploy khi khởi động.'
if ! dc up -d --wait --wait-timeout 300; then
  echo 'Hệ thống chưa sẵn sàng. Nhật ký API gần nhất:' >&2
  dc logs --tail 60 api >&2
  echo 'Khôi phục: xem mục "Cập nhật bản đã triển khai" trong README.' >&2
  exit 1
fi

step '4/6 Kiểm tra migration'
dc exec -T api npx prisma migrate status

step '5/6 Thêm ca mẫu mới'
if [ "${SKIP_SEED:-0}" = 1 ]; then
  echo 'Bỏ qua theo SKIP_SEED=1'
else
  # Seed so khớp theo tên ca: ca đã có (kể cả ca giảng viên đã sửa) giữ nguyên.
  # Ở production, ca mới ở trạng thái Nháp cho tới khi giảng viên duyệt nội dung và xuất bản.
  dc exec -T api npx prisma db seed
fi

step '6/6 Trạng thái'
dc ps
echo
echo 'Cập nhật xong. Mở trang Quản trị > Trạng thái hệ thống để kiểm tra, và Giảng viên > Ca mô phỏng để duyệt ca mới.'
