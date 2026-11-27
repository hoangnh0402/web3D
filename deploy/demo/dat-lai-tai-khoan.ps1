# Đặt lại 4 tài khoản demo SEELAB về đúng mật khẩu trong tài liệu (DAT-LAI-TAI-KHOAN-DEMO.bat gọi tệp này).
# Dùng khi lỡ đổi mật khẩu, quên mật khẩu hoặc tài khoản bị khóa. Các dữ liệu khác (phiên, bài giao, báo cáo) giữ nguyên.
# Tài khoản demo nào bị thiếu sẽ được tạo lại.

$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
# UTF-8 không BOM, để psql không báo lỗi cú pháp
$OutputEncoding = New-Object System.Text.UTF8Encoding $false

$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Compose = Join-Path $Root 'deploy\compose.yaml'
$EnvFile = Join-Path $PSScriptRoot '.env'
$Project = 'lab-fourt-demo'
$HashScript = Join-Path $PSScriptRoot 'dat-lai-tai-khoan.js'

function Fail([string]$text, [string]$hint = '') {
  Write-Host ''
  Write-Host "  CHƯA ĐẶT LẠI ĐƯỢC: $text" -ForegroundColor Red
  if ($hint) { Write-Host "  Cách xử lý: $hint" -ForegroundColor Yellow }
  exit 1
}
function Dc { & docker compose -p $Project -f $Compose --env-file $EnvFile @args }

Write-Host '==============================================' -ForegroundColor Cyan
Write-Host '   SEELAB - ĐẶT LẠI TÀI KHOẢN DEMO' -ForegroundColor Cyan
Write-Host '==============================================' -ForegroundColor Cyan

if (-not (Test-Path $EnvFile)) { Fail 'Bản demo chưa từng chạy trên máy này.' 'Chạy CHAY-DEMO trước.' }
& docker info *> $null
if ($LASTEXITCODE -ne 0) { Fail 'Docker Desktop đang tắt.' 'Mở Docker Desktop hoặc chạy CHAY-DEMO trước.' }
$api = (Dc ps -q --status running api 2>$null)
if (-not $api) { Fail 'Bản demo đang tắt.' 'Chạy CHAY-DEMO trước, rồi chạy lại tệp này.' }

Write-Host ''
Write-Host '[1/2] Tạo lại tài khoản demo còn thiếu (nếu có)' -ForegroundColor Cyan
Dc exec -T -e NODE_ENV=development api npx prisma db seed *> $null
if ($LASTEXITCODE -ne 0) { Fail 'Không nạp được dữ liệu demo.' 'Chạy lại CHAY-DEMO rồi thử lại.' }

Write-Host '[2/2] Đặt lại mật khẩu, mở khóa và đăng xuất các phiên cũ' -ForegroundColor Cyan
# Gửi mã JS và SQL qua stdin: PowerShell 5.1 làm hỏng dấu ngoặc kép lồng nhau khi gọi chương trình ngoài
$sql = (Get-Content $HashScript -Raw -Encoding UTF8) | & docker compose -p $Project -f $Compose --env-file $EnvFile exec -T api node -
if ($LASTEXITCODE -ne 0 -or -not $sql) { Fail 'Không tạo được mật khẩu mới.' 'Chạy lại CHAY-DEMO rồi thử lại.' }
($sql -join "`n") | & docker compose -p $Project -f $Compose --env-file $EnvFile exec -T postgres sh -c 'psql -q -v ON_ERROR_STOP=1 -U $POSTGRES_USER -d $POSTGRES_DB' *> $null
if ($LASTEXITCODE -ne 0) { Fail 'Không cập nhật được cơ sở dữ liệu.' 'Chạy lại CHAY-DEMO rồi thử lại.' }

$admin = ((Get-Content $EnvFile -Encoding UTF8) | Where-Object { $_ -match '^SEED_ADMIN_(USERNAME|PASSWORD)=' })
$adminUser = (($admin | Where-Object { $_ -match '^SEED_ADMIN_USERNAME=' }) -replace '^[^=]+=', '')
$adminPass = (($admin | Where-Object { $_ -match '^SEED_ADMIN_PASSWORD=' }) -replace '^[^=]+=', '')

Write-Host ''
Write-Host '==============================================' -ForegroundColor Green
Write-Host '   XONG! Đăng nhập lại bằng các tài khoản sau' -ForegroundColor Green
Write-Host '==============================================' -ForegroundColor Green
Write-Host '    Sinh viên      sinhvien1   /  LabFourT2026'
Write-Host '    Sinh viên      sinhvien2   /  LabFourT2026'
Write-Host '    Giảng viên     giangvien   /  LabFourT2026'
Write-Host "    Quản trị viên  $($adminUser.PadRight(10))  /  $adminPass"
Write-Host ''
Write-Host '  Lưu ý: tắt bộ gõ tiếng Việt (Unikey, EVKey) khi gõ mật khẩu.'
