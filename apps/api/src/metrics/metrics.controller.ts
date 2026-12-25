import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { clientMetricSchema, type ClientMetric } from '@lab-fourt/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { MetricsService } from './metrics.service';

/** Mọi vai trò đã đăng nhập đều gửi được. Đăng nhập chỉ để chặn người ngoài ghi rác, không lưu ai đã gửi. */
@ApiTags('metrics')
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Throttle({ default: { ttl: 60_000, limit: 120 } })
  @Post()
  @HttpCode(204)
  async record(@Body(new ZodValidationPipe(clientMetricSchema)) body: ClientMetric) {
    await this.metrics.record(body);
  }
}
