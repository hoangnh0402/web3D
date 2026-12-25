import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { reflectionSchema, type ReflectionInput } from '@lab-fourt/shared';
import { CurrentUser, Roles } from '../common/decorators';
import type { SessionUser } from '../common/request';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ReportService } from './report.service';

const uuid = new ParseUUIDPipe();

@ApiTags('reports')
@Controller()
export class ReportController {
  constructor(private readonly reports: ReportService) {}

  /** Báo cáo của phiên mình (SCR-07). Giảng viên xem bài nộp ở nhiệm vụ giảng viên. */
  @Roles('STUDENT', 'LECTURER')
  @Get('sessions/:id/report')
  report(@Param('id', uuid) id: string, @CurrentUser() user: SessionUser) {
    return this.reports.report(id, user);
  }

  /** Tiến bộ theo kỹ năng qua các phiên của mình */
  @Roles('STUDENT', 'LECTURER')
  @Get('progress')
  progress(@CurrentUser() user: SessionUser) {
    return this.reports.progress(user);
  }

  @Roles('STUDENT', 'LECTURER')
  @Get('sessions/:id/reflection')
  reflection(@Param('id', uuid) id: string, @CurrentUser() user: SessionUser) {
    return this.reports.getReflection(id, user);
  }

  @Roles('STUDENT', 'LECTURER')
  @Put('sessions/:id/reflection')
  saveReflection(
    @Param('id', uuid) id: string,
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(reflectionSchema)) body: ReflectionInput & { submit: boolean; nextGoal: string },
  ) {
    return this.reports.saveReflection(id, user, body);
  }

  /** Người học tạo lại báo cáo lỗi của phiên mình (tài liệu mở rộng sư phạm mục 8.2) */
  @Roles('STUDENT', 'LECTURER')
  @Post('sessions/:id/report/regenerate')
  @HttpCode(202)
  regenerate(@Param('id', uuid) id: string, @CurrentUser() user: SessionUser) {
    return this.reports.regenerate(id, user);
  }

  /** FR-RPT-02: quản trị viên chạy lại báo cáo lỗi của mọi phiên */
  @Roles('ADMIN')
  @Post('assessments/:sessionId/rerun')
  @HttpCode(202)
  rerun(@Param('sessionId', uuid) sessionId: string, @CurrentUser() user: SessionUser) {
    return this.reports.rerun(sessionId, user.id);
  }
}
