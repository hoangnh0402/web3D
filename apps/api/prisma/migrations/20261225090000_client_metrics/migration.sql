-- Số đo tốc độ ẩn danh từ trình duyệt người dùng, chỉ thêm bảng mới, không đổi dữ liệu đang có
CREATE TYPE "ClientMetricKind" AS ENUM ('PAGE', 'ROOM', 'ROOM_LOST');

CREATE TABLE "client_metrics" (
    "id" UUID NOT NULL,
    "kind" "ClientMetricKind" NOT NULL,
    "page" TEXT NOT NULL,
    "ready_ms" INTEGER NOT NULL,
    "freeze_ms" INTEGER,
    "fps" DOUBLE PRECISION,
    "quality" INTEGER,
    "cores" INTEGER,
    "mobile" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_metrics_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "client_metrics_created_at_idx" ON "client_metrics"("created_at");
