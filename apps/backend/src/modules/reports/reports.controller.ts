import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { toCsv } from '../../shared/http/csv.util';
import { JwtAuthGuard } from '../identity/auth/guards/jwt-auth.guard';
import { ReportsQueryDto } from './dto/reports-query.dto';
import { ReportsService } from './reports.service';
import { CurrentTenant } from '../tenancy/current-tenant.decorator';
import type { Tenant } from '../tenancy/tenant';
import { Can } from '../tenancy/can.decorator';
import { PermissionsGuard } from '../tenancy/permissions.guard';

const STATUS_LABELS: Record<string, string> = {
  CONFIRMED: 'Confirmada',
  CANCELLED: 'Cancelada',
  COMPLETED: 'Concluída',
  NO_SHOW: 'Não compareceu',
};

@Controller('reservations')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Can('reports:read')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('reports')
  getReports(@CurrentTenant() tenant: Tenant, @Query() query: ReportsQueryDto) {
    return this.reports.getReports(tenant, query.from, query.to, query.courtId);
  }

  @Get('reports/commercial')
  getCommercialReport(
    @CurrentTenant() tenant: Tenant,
    @Query() query: ReportsQueryDto,
  ) {
    return this.reports.getCommercialReport(
      tenant,
      query.from,
      query.to,
      query.courtId,
    );
  }

  @Get('reports/export')
  async exportReports(
    @CurrentTenant() tenant: Tenant,
    @Query() query: ReportsQueryDto,
    @Res() res: Response,
  ) {
    const rows = await this.reports.getReportRows(
      tenant,
      query.from,
      query.to,
      query.courtId,
    );

    const header = [
      'Data',
      'Início',
      'Fim',
      'Quadra',
      'Cliente',
      'Telefone',
      'Status',
      'Valor (R$)',
    ];

    const rowsData = rows.map((row) => [
      row.startsAt.toLocaleDateString('pt-BR'),
      row.startsAt.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      row.endsAt.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      row.courtName,
      row.guestName ?? '',
      row.guestPhone ?? '',
      STATUS_LABELS[row.status] ?? row.status,
      Number(row.priceSnapshot).toFixed(2).replace('.', ','),
    ]);

    const csv = toCsv(header, rowsData);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="relatorio-${query.from}-a-${query.to}.csv"`,
    );
    res.send('﻿' + csv);
  }
}
