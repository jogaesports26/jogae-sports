import { Controller, Get, Param, Query } from '@nestjs/common';
import { PublicCourtService } from '../../courts/public-court.service';
import { AgendaService } from '../usecases/agenda.service';
import { AgendaQueryDto } from './dto/agenda-query.dto';
import { CrossTenant } from '../../../shared/database/cross-tenant.decorator';

@CrossTenant()
@Controller('public/courts')
export class PublicCourtsController {
  constructor(
    private readonly courts: PublicCourtService,
    private readonly agenda: AgendaService,
  ) {}

  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.courts.getPublicCourt(id);
  }

  @Get(':id/agenda')
  getAgenda(@Param('id') id: string, @Query() query: AgendaQueryDto) {
    return this.agenda.getPublicAgenda(id, query.weekStart);
  }
}
