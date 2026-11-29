import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../identity/auth/guards/jwt-auth.guard';
import { CustomersService } from './customers.service';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { ListCustomersQueryDto } from './dto/list-customers-query.dto';
import { toCsv } from '../../shared/http/csv.util';
import { CurrentTenant } from '../tenancy/current-tenant.decorator';
import type { Tenant } from '../tenancy/tenant';
import { Can } from '../tenancy/can.decorator';
import { PermissionsGuard } from '../tenancy/permissions.guard';
import { Audit } from '../audit/audit.decorator';

@Controller('customers')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Can('customers:manage')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  list(@CurrentTenant() tenant: Tenant, @Query() query: ListCustomersQueryDto) {
    return this.customersService.listCustomersPage(tenant, query);
  }

  @Get('summary')
  summary(@CurrentTenant() tenant: Tenant) {
    return this.customersService.getSummary(tenant);
  }

  @Audit('customers.export')
  @Get('export')
  async export(@CurrentTenant() tenant: Tenant, @Res() res: Response) {
    const customers = await this.customersService.listCustomers(tenant);

    const header = [
      'Nome',
      'Telefone',
      'Nascimento',
      'Reservas',
      'Total gasto (R$)',
      'Faltas',
      'Última reserva',
      'Dias desde a última reserva',
      'Anotações',
    ];

    const rows = customers.map((customer) => [
      customer.name,
      customer.phone,
      customer.birthDate ? customer.birthDate.toLocaleDateString('pt-BR') : '',
      String(customer.totalReservations),
      customer.totalSpent.toFixed(2).replace('.', ','),
      String(customer.noShowCount),
      customer.lastReservationAt
        ? customer.lastReservationAt.toLocaleDateString('pt-BR')
        : '',
      customer.daysSinceLastReservation === null
        ? ''
        : String(customer.daysSinceLastReservation),
      customer.notes ?? '',
    ]);

    const csv = toCsv(header, rows);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="clientes.csv"');
    res.send('﻿' + csv);
  }

  @Get(':phone')
  getHistory(@CurrentTenant() tenant: Tenant, @Param('phone') phone: string) {
    return this.customersService.getCustomerHistory(tenant, phone);
  }

  @Audit('customer.update', { fieldNames: true })
  @Patch(':id')
  update(
    @CurrentTenant() tenant: Tenant,
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customersService.updateCustomer(tenant, id, dto);
  }
}
