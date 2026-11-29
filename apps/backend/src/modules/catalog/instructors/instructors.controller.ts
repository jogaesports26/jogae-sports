import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../identity/auth/guards/jwt-auth.guard';
import { InstructorsService } from './instructors.service';
import { CreateInstructorDto } from './dto/create-instructor.dto';
import { UpdateInstructorDto } from './dto/update-instructor.dto';
import { CurrentTenant } from '../../tenancy/current-tenant.decorator';
import type { Tenant } from '../../tenancy/tenant';
import { Can } from '../../tenancy/can.decorator';
import { PermissionsGuard } from '../../tenancy/permissions.guard';

@Controller('instructors')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Can('establishment:manage')
export class InstructorsController {
  constructor(private readonly instructorsService: InstructorsService) {}

  @Get()
  findAll(@CurrentTenant() tenant: Tenant) {
    return this.instructorsService.findAllByOwner(tenant);
  }

  @Post()
  create(@CurrentTenant() tenant: Tenant, @Body() dto: CreateInstructorDto) {
    return this.instructorsService.create(tenant, dto);
  }

  @Patch(':id')
  update(
    @CurrentTenant() tenant: Tenant,
    @Param('id') id: string,
    @Body() dto: UpdateInstructorDto,
  ) {
    return this.instructorsService.update(tenant, id, dto);
  }

  @Delete(':id')
  remove(@CurrentTenant() tenant: Tenant, @Param('id') id: string) {
    return this.instructorsService.remove(tenant, id);
  }
}
