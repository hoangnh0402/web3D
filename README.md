# web3D

SEELAB: website luyện kỹ năng giao tiếp nghề nghiệp với nhân vật AI trong phòng 3D trên trình duyệt. Có hai loại hoạt động:

- **Tham vấn**: sinh viên là người tham vấn, AI đóng thân chủ. Báo cáo chấm theo Barem 18 tiêu chí.
- **Tình huống sư phạm**: sinh viên là giáo viên, AI đóng học sinh, phụ huynh hoặc đồng nghiệp. Báo cáo nhận xét 5 tiêu chí sư phạm. Xem mục [Tình huống sư phạm](#tình-huống-sư-phạm).

Sinh viên nói hoặc gõ, nhân vật AI chỉ trả lời bằng chữ trên màn hình.

- Yêu cầu: [docs/srs/](docs/srs/)
- Công nghệ và phiên bản: [COPYRIGHT.md](COPYRIGHT.md)
- Prototype giao diện đã duyệt: [docs/design/UI/](docs/design/UI/)

## Cấu trúc

```text
apps/web          Next.js: giao diện và phòng 3D
apps/api          NestJS: API (src/main.ts) và worker (src/main.worker.ts)
packages/shared   Lược đồ Zod và kiểu dữ liệu dùng chung
deploy/           Docker Compose, Caddyfile, Dockerfile, sao lưu
```

## Phát triển

Cần Node.js 24 (máy chủ dùng 24.22.2, xem `.nvmrc`), pnpm 12.18.0 và Docker.

pnpm của máy có thể khác 12.18.0. Dùng đúng phiên bản bằng `npx pnpm@12.18.0 <lệnh>` hoặc `corepack enable` để Node tự chọn theo `packageManager`.

```bash
# 1. Cài thư viện
pnpm install

# 2. Chạy PostgreSQL cho môi trường dev (cổng 127.0.0.1:55432)
docker compose -f deploy/compose.dev.yaml up -d

# 3. Cấu hình
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env

# 4. Tạo bảng và dữ liệu ban đầu
pnpm --filter @lab-fourt/shared build
pnpm db:migrate
pnpm db:seed

# 5. Chạy API (cổng 4000), worker tạo báo cáo và web (cổng 3000)
pnpm dev
```

Mở http://localhost:3000. Next chuyển `/api` sang NestJS. Tài liệu API (Swagger) ở http://localhost:4000/api/docs.

### Tài khoản ở môi trường dev

| Tên đăng nhập | Vai trò | Mật khẩu ban đầu |
|---|---|---|
| `admin` | Quản trị viên | Giá trị `SEED_ADMIN_PASSWORD` trong `apps/api/.env` |
| `giangvien` | Giảng viên | `LabFourT2026` |
| `sinhvien1`, `sinhvien2` | Sinh viên | `LabFourT2026` |

Mọi tài khoản phải đổi mật khẩu ở lần đăng nhập đầu. Tài khoản thử chỉ được tạo khi `NODE_ENV` khác `production`. Cách cấp tài khoản cho người dùng thật xem mục [Người dùng có tài khoản bằng cách nào](#người-dùng-có-tài-khoản-bằng-cách-nào).

### Kiểm tra

```bash
pnpm lint
pnpm typecheck
pnpm test        # gồm kiểm thử tích hợp với CSDL labfourt_test (TEST_DATABASE_URL), bị tạo lại mỗi lần chạy
pnpm build
```

Kiểm thử đầu cuối bằng Playwright cần PostgreSQL dev đang chạy và đã `pnpm build`:

```bash
PLAYWRIGHT_CHANNEL=msedge pnpm e2e   # dùng Edge có sẵn; bỏ biến này thì cần `npx playwright install chromium`
```

### Các phòng tham vấn

Có năm phòng: cổ điển (từ prototype), nhìn ra vườn, góc thư viện, tham vấn học đường và buổi tối. Mỗi thân chủ luôn ở cùng một phòng, chọn theo tên trong [counsel-rooms.ts](apps/web/src/features/room/counsel-rooms.ts), nên thẻ ca, trang chuẩn bị và mọi lần luyện lại đều khớp nhau. Phụ huynh gặp ở phòng tham vấn học đường, đồng nghiệp ở góc thư viện. Xem thử từng phòng ở `/student/room-preview`.

Dựng lại hoặc thêm phòng (cần Blender 5.2.6, chỉ trên máy dựng), chạy từ `apps/web`:

```bash
python tools/blender/fetch-counsel-assets.py <thư_mục_raw>          # nội thất, vật liệu CC0 từ Poly Haven, để ngoài repo
blender -b --factory-startup --python tools/blender/bake-counsel.py -- <thư_mục_raw> public/3d [preview] [tên phòng]
node tools/render-posters.mjs                                         # chụp lại ảnh thẻ ca, cần `pnpm dev` đang chạy
```

### Tình huống sư phạm

Yêu cầu gốc: `knowledge_base/qna2012/SEELAB mở rộng tình huống sư phạm (2).docx`.

- **Thư viện ca** (`/student/cases?hoat-dong=su-pham`) tách tab Tham vấn và Tình huống sư phạm. Lọc theo độ khó, cấp học, nhóm chủ đề, tiêu chí và trạng thái. Bộ lọc được nhớ riêng cho từng tab.
- **Phòng thực hành**: lớp học, góc lớp hoặc phòng làm việc tùy vai, với 10 nhân vật (học sinh tiểu học, THCS, THPT nam và nữ, phụ huynh, đồng nghiệp). Nhân vật và phòng dựng bằng hình khối Three.js trong [apps/web/src/features/room/ClassroomScene.tsx](apps/web/src/features/room/ClassroomScene.tsx). Ảnh 2D dự phòng sinh bằng SVG trong [classroom-art.ts](apps/web/src/features/room/classroom-art.ts). Không cần tệp mô hình nào. Xem thử ở `/student/room-preview`.
- **Trước lớp và Trao đổi riêng**: với học sinh, phiên bắt đầu trước lớp. Nút **Mời trao đổi riêng** gửi lời mời. Backend quyết học sinh đồng ý hay còn do dự theo `privateTalkHesitations` của ca, nên nhãn bối cảnh luôn đúng dù dịch vụ AI nào trả lời. Mỗi lượt lưu bối cảnh của nó (`messages.setting`).
- **Báo cáo**: 5 tiêu chí (Tìm hiểu sự việc, Giao tiếp sư phạm, Duy trì lớp học, Giải quyết tình huống, An toàn và phối hợp), thang 1–4 hoặc "Chưa đủ dữ liệu". Có **Luyện lại** (dùng đúng phiên bản ca cũ), **Chọn bài khác** và **Tạo lại báo cáo** khi báo cáo lỗi.
- **Soạn ca**: trình soạn ca có chọn loại hoạt động, vai AI đóng, lớp, sự việc, nhiệm vụ, cho phép trao đổi riêng và bảng phản ứng theo cách ứng xử của giáo viên.
- **Dữ liệu**: loại hoạt động lưu trong hồ sơ ca (`profile.activity`). Ca cũ không có trường này được coi là Tham vấn, nên không cần chuyển đổi dữ liệu.
- **Ca mẫu** trong [apps/api/prisma/cases/](apps/api/prisma/cases/): 16 ca sư phạm (SP01–SP03 và 13 chủ đề giao tiếp) và 16 ca tham vấn bổ sung. Ca có nội dung tự hại (`holdUntilSafetyProtocol`) không xuất bản cho tới khi chốt quy trình an toàn (OI-03).
- Adapter AI `mock` và `simple` có bản luật riêng cho phòng sư phạm trong [pedagogy-guidance.ts](apps/api/src/ai-gateway/pedagogy-guidance.ts). Adapter `openai` dùng prompt nhập vai và prompt chấm 5 tiêu chí trong cùng tệp. Adapter `http` gửi thêm `scene` và `caseProfile.activity` cho dịch vụ AI.
- Chưa làm: giọng nói của AI (TTS). Đang chờ chốt vì khác quyết định D-05.

### Gọi API

Mọi yêu cầu thay đổi dữ liệu (POST, PUT, PATCH, DELETE) phải có header `X-Requested-With: lab-fourt` để chống CSRF. Thiếu header thì API trả 403.

## Bản demo một lần bấm (bàn giao cho người không chuyên IT)

Người nhận chỉ cần cài Docker Desktop, giải nén gói và bấm đúp `CHAY-DEMO.bat` (macOS: `bash chay-demo.command`). Script tự kiểm tra Docker và cổng 80, build, nạp dữ liệu mẫu (tài khoản giảng viên, sinh viên, lớp, ca đã xuất bản) rồi mở `http://localhost`. `DUNG-DEMO.bat` tắt, `XOA-DU-LIEU-DEMO.bat` xóa sạch dữ liệu demo.

- Chạy dự án Docker riêng `lab-fourt-demo` với cấu hình `deploy/demo/.env` (tạo từ `deploy/demo/demo.env.template`), không đụng tới bản triển khai ở `deploy/.env`.
- Thân chủ AI mặc định `AI_PROVIDER=simple`, không cần Internet hay khóa dịch vụ.
- Tài liệu hướng dẫn và kịch bản quay video: nguồn `docs/ban-giao/huong-dan.html`, in PDF bằng `python deploy/demo/in-tai-lieu.py`.
- Đóng gói: `python deploy/demo/dong-goi.py` tạo `ban-giao/SEELAB-demo.zip` (bỏ `docs/`, `knowledge_base/`, kèm PDF).

## Triển khai bằng Docker Compose

```bash
cp deploy/.env.example deploy/.env      # đổi toàn bộ mật khẩu, đặt SITE_ADDRESS
docker compose -f deploy/compose.yaml --env-file deploy/.env up -d --build
docker compose -f deploy/compose.yaml --env-file deploy/.env run --rm api npx prisma db seed   # chỉ lần đầu
```

- Mở `https://<SITE_ADDRESS>`. Với `localhost`, Caddy tự cấp chứng chỉ nội bộ nên trình duyệt sẽ cảnh báo lần đầu.
- API tự chạy migration khi khởi động. PostgreSQL không mở cổng ra ngoài.
- Uptime Kuma chỉ mở ở `http://127.0.0.1:3001` trên máy chủ.
- Sao lưu hằng ngày: xem hướng dẫn trong [deploy/backup/backup.sh](deploy/backup/backup.sh).
- Micro chỉ hoạt động qua HTTPS. Cách cấp chứng chỉ trên mạng nội bộ xem [docs/srs/06](docs/srs/06-technology-proposal.md) mục 7.1.

### Cập nhật bản đã triển khai

Sau khi lấy mã nguồn mới về máy chủ, chạy từ gốc monorepo:

```bash
sh deploy/cap-nhat.sh
```

Script làm lần lượt và dừng ngay ở bước lỗi:

1. Sao lưu CSDL bằng [deploy/backup/backup.sh](deploy/backup/backup.sh), cần `BACKUP_DIR` trong `deploy/.env`.
2. Build image mới. Hệ thống cũ vẫn phục vụ trong lúc build.
3. Khởi động lại. API tự chạy `prisma migrate deploy` trước khi nhận yêu cầu. Script chờ mọi dịch vụ báo sẵn sàng (tối đa 5 phút).
4. Kiểm tra không còn migration nào chưa áp dụng.
5. Chạy seed để thêm ca mẫu mới. Seed so khớp theo tên ca nên ca đã có, kể cả ca giảng viên đã sửa, giữ nguyên. Ở production, ca mới ở trạng thái **Nháp**: giảng viên đọc, đối chiếu giáo trình rồi xuất bản ở trang **Ca mô phỏng**. Ca có nội dung tự hại không xuất bản cho tới khi chốt quy trình an toàn (OI-03).
6. In trạng thái các dịch vụ.

Biến tùy chọn: `SKIP_BACKUP=1` (vừa sao lưu thủ công), `SKIP_SEED=1` (không thêm ca mẫu), `ENV_FILE=...` (tệp cấu hình khác).

Bản cập nhật tháng 12/2026 (tình huống sư phạm) có migration `20261220090000_pedagogy_room`. Migration này chỉ thêm giá trị enum và một cột cho phép rỗng, nên dữ liệu cũ giữ nguyên và không cần dừng hệ thống lâu. Không cần thêm biến môi trường mới.

**Khi cập nhật lỗi**, xem nhật ký bằng `docker compose -f deploy/compose.yaml --env-file deploy/.env logs --tail 100 api`. Nếu cần quay lại bản cũ:

```bash
git checkout <bản cũ>
docker compose -f deploy/compose.yaml --env-file deploy/.env up -d --build
# Chỉ khi migration đã chạy: khôi phục CSDL từ bản sao lưu vừa tạo ở bước 1
docker compose -f deploy/compose.yaml --env-file deploy/.env exec -T postgres sh -c 'dropdb -U $POSTGRES_USER --force $POSTGRES_DB && createdb -U $POSTGRES_USER $POSTGRES_DB'
gunzip -c <tệp sao lưu>.sql.gz | docker compose -f deploy/compose.yaml --env-file deploy/.env exec -T postgres sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB'
docker compose -f deploy/compose.yaml --env-file deploy/.env restart api worker
```

Bản demo một lần bấm chỉ cần chạy lại `CHAY-DEMO.bat` (hoặc `chay-demo.command`): script tự build lại, chạy migration và nạp thêm ca mẫu, dữ liệu cũ được giữ.

Môi trường dev: `pnpm db:migrate` rồi `pnpm db:seed`. Nếu `migrate dev` báo lệch và đòi xóa CSDL, dùng `pnpm -C apps/api db:deploy` để áp dụng migration mà không xóa dữ liệu.

### Tài khoản quản trị đầu tiên

Bản cài mới chưa có tài khoản nào. Mỗi máy cài có CSDL riêng, nên tài khoản ở máy này không dùng được ở máy khác.

1. Trước khi chạy seed, đặt trong `deploy/.env`:
   - `SEED_ADMIN_USERNAME`: tên đăng nhập quản trị viên, ví dụ `admin`.
   - `SEED_ADMIN_PASSWORD`: mật khẩu ban đầu, ít nhất 12 ký tự.
2. Chạy lệnh seed ở trên (chỉ lần đầu). Lệnh này tạo tài khoản quản trị viên. Bản production không tạo tài khoản thử và để các ca mẫu ở trạng thái Nháp.
3. Mở `https://<SITE_ADDRESS>/login/quan-tri`, đăng nhập bằng tài khoản vừa tạo. Hệ thống bắt đặt mật khẩu mới ở lần đầu.

Seed chỉ tạo tài khoản khi chưa có, nên sửa `SEED_ADMIN_PASSWORD` sau khi đã seed không đổi được mật khẩu. Quên mật khẩu quản trị viên thì nhờ một quản trị viên khác đặt lại ở trang Tài khoản. Vì vậy nên tạo ít nhất hai tài khoản quản trị viên.

### Trang chủ công khai

Mở địa chỉ gốc `/` khi chưa đăng nhập sẽ thấy trang tin tức với các bài viết giới thiệu và kỹ năng tham vấn (`/tin-tuc/<bài>`). Nút **Đăng nhập** ở góc trên bên phải mở ba lựa chọn: Sinh viên, Giảng viên, Quản trị viên. Người đã đăng nhập thấy nút **Vào trang của tôi**.

Bài viết là nội dung tĩnh trong [apps/web/src/features/blog/posts.ts](apps/web/src/features/blog/posts.ts): thêm hoặc sửa bài ở đó rồi build lại. Ảnh dùng các ảnh phòng tham vấn có sẵn trong `apps/web/public`; muốn dùng ảnh khác thì đặt vào `apps/web/public/rooms` hoặc `apps/web/public/3d`, không dẫn ảnh từ trang ngoài.

### Trang đăng nhập theo vai trò

| Vai trò | Trang đăng nhập | Trang làm việc |
|---|---|---|
| Sinh viên | `/login` (có Đăng ký, Quên mật khẩu) | `/student` |
| Giảng viên | `/login/giang-vien` | `/lecturer` |
| Quản trị viên | `/login/quan-tri` | `/admin` |

- Gõ `/admin` hoặc `/lecturer` khi chưa đăng nhập sẽ tự chuyển tới trang đăng nhập của vai trò đó. Đăng xuất cũng quay về đúng trang.
- Mỗi trang chỉ nhận tài khoản đúng vai trò. Đăng nhập nhầm trang thì hệ thống báo và chỉ đường sang trang đúng, không tạo phiên đăng nhập.
- Cuối mỗi trang đăng nhập có thẻ chuyển sang trang của vai trò khác.

### Đăng nhập trải nghiệm

Nút **Đăng nhập trải nghiệm** vào thẳng tài khoản mẫu `sinhvien1`, `giangvien` hoặc `admin` mà không cần mật khẩu. Ở trang chủ, nút mở ba lựa chọn vai trò; ở trang đăng nhập của một vai trò, bấm là vào luôn vai trò đó. Nút chỉ hiện khi API có `DEMO_LOGIN_ENABLED=true`. Bản demo bật sẵn, `deploy/compose.yaml` mặc định tắt.

Không bật ở hệ thống có dữ liệu thật: bất kỳ ai mở được trang đều vào được quyền quản trị.

### Người dùng có tài khoản bằng cách nào

| Vai trò | Cách có tài khoản |
|---|---|
| Quản trị viên | Tài khoản đầu tiên tạo bằng seed. Các tài khoản sau do quản trị viên tạo ở trang **Tài khoản**. |
| Giảng viên | Quản trị viên tạo ở trang **Tài khoản** (bấm **Tạo tài khoản** hoặc **Nhập CSV**), rồi gửi mật khẩu tạm cho giảng viên. |
| Sinh viên | Cách 1: tự đăng ký ở trang đăng nhập, ghi lớp hoặc mã sinh viên, rồi chờ quản trị viên bấm **Duyệt** trong khối **Chờ xử lý** ở trang **Tài khoản**. Cách 2: quản trị viên tạo hoặc nhập CSV như giảng viên. |

- Mật khẩu tạm chỉ hiện một lần. Người dùng phải đổi mật khẩu ở lần đăng nhập đầu.
- Quản trị viên tắt tự đăng ký ở trang **Cấu hình** nếu chỉ muốn cấp tài khoản thủ công.
- Quên mật khẩu: người dùng bấm **Quên mật khẩu?** ở trang đăng nhập để gửi yêu cầu. Hệ thống không gửi email. Quản trị viên xác minh đúng người, bấm **Cấp mật khẩu tạm** trong khối **Chờ xử lý**, rồi trao mật khẩu tạm trực tiếp.
- Sau khi tạo tài khoản sinh viên và giảng viên, quản trị viên xếp họ vào lớp ở trang **Lớp** để giảng viên giao bài được.

### Truy cập từ máy khác trong mạng nội bộ

1. Đặt `SITE_ADDRESS` trong `deploy/.env` là IP hoặc tên miền nội bộ của máy chủ, ví dụ `SITE_ADDRESS=192.168.1.50`, rồi tạo lại Caddy:
   ```bash
   docker compose -f deploy/compose.yaml --env-file deploy/.env up -d --force-recreate caddy
   ```
2. Mở cổng 80 và 443 trên tường lửa của máy chủ.
3. Cài chứng chỉ gốc của Caddy lên từng máy và điện thoại truy cập. Nếu không, trình duyệt sẽ báo "kết nối không riêng tư" và micro không dùng được. Lấy chứng chỉ trên máy chủ:
   ```bash
   docker compose -f deploy/compose.yaml --env-file deploy/.env cp caddy:/data/caddy/pki/authorities/local/root.crt ./caddy-root.crt
   ```
   - Windows: `certutil -user -addstore Root caddy-root.crt`, rồi mở lại trình duyệt.
   - iPhone, iPad: gửi tệp sang máy, cài hồ sơ, rồi bật tin cậy ở Cài đặt > Cài đặt chung > Giới thiệu > Cài đặt tin cậy chứng nhận.
   - Android: Cài đặt > Bảo mật > Mã hóa và thông tin xác thực > Cài đặt chứng chỉ > Chứng chỉ CA.
4. Người dùng mở `https://<SITE_ADDRESS>`.

Chỉ thử trên chính máy chủ thì có thể đặt `SITE_ADDRESS=http://localhost` để bỏ HTTPS và không phải cài chứng chỉ. Cách này không dùng được từ máy khác.
