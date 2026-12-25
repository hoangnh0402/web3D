import { Injectable } from '@nestjs/common';
import type { ClientMetric, MetricKind, MetricSummary } from '@lab-fourt/shared';
import { PrismaService } from '../prisma/prisma.service';

const round = (n: number | null) => (n === null ? null : Math.round(n));

@Injectable()
export class MetricsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Chỉ lưu đúng các con số đã kiểm tra, không kèm người gửi */
  async record(metric: ClientMetric) {
    await this.prisma.clientMetric.create({ data: metric, select: { id: true } });
  }

  async summary(since: Date): Promise<MetricSummary[]> {
    const rows = await this.prisma.$queryRaw<
      { kind: MetricKind; page: string; samples: bigint; p50: number; p90: number; freeze: number | null; fps: number | null; reduced: number | null }[]
    >`
      SELECT kind::text AS kind, page, count(*) AS samples,
             percentile_cont(0.5) WITHIN GROUP (ORDER BY ready_ms) AS p50,
             percentile_cont(0.9) WITHIN GROUP (ORDER BY ready_ms) AS p90,
             percentile_cont(0.9) WITHIN GROUP (ORDER BY freeze_ms) AS freeze,
             percentile_cont(0.5) WITHIN GROUP (ORDER BY fps) AS fps,
             avg((quality > 0)::int)::float AS reduced
      FROM client_metrics WHERE created_at >= ${since}
      GROUP BY 1, 2 ORDER BY 1, 3 DESC LIMIT 40`;
    return rows.map((r) => ({
      kind: r.kind,
      page: r.page,
      samples: Number(r.samples),
      readyP50: Math.round(r.p50),
      readyP90: Math.round(r.p90),
      freezeP90: round(r.freeze),
      fpsP50: round(r.fps),
      reducedShare: r.reduced,
    }));
  }
}
