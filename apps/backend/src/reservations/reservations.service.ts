import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Coupon, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CourtsService } from '../courts/courts.service';
import { ReviewsService } from '../reviews/reviews.service';
import { NotificationsService } from '../notifications/notifications.service';
import { WaitlistService } from '../waitlist/waitlist.service';
import { InstructorsService } from '../instructors/instructors.service';
import { CouponsService } from '../coupons/coupons.service';
import { EquipmentService } from '../equipment/equipment.service';
import { ReservationEquipmentItemDto } from '../equipment/dto/reservation-equipment-item.dto';
import {
  defaultTheme,
  resolveTheme,
  type StoredTheme,
  type ThemeInput,
} from '../theme/theme.util';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { RescheduleReservationDto } from './dto/reschedule-reservation.dto';
import { CreateMaintenanceBlockDto } from './dto/create-maintenance-block.dto';
import { UpdateMaintenanceBlockDto } from './dto/update-maintenance-block.dto';

export interface PublicStats {
  establishments: number;
  courts: number;
  reservations: number;
}

const CANCELLATION_MIN_NOTICE_MS = 2 * 60 * 60 * 1000;

@Injectable()
export class ReservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courtsService: CourtsService,
    private readonly reviewsService: ReviewsService,
    private readonly notificationsService: NotificationsService,
    private readonly waitlistService: WaitlistService,
    private readonly instructorsService: InstructorsService,
    private readonly couponsService: CouponsService,
    private readonly equipmentService: EquipmentService,
  ) {}

  private applyDiscount(coupon: Coupon, basePrice: number) {
    const discountAmount = this.couponsService.computeDiscount(
      coupon,
      basePrice,
    );

    return {
      couponId: coupon.id,
      discountAmount,
      finalPrice: Math.round((basePrice - discountAmount) * 100) / 100,
    };
  }

  /** Números reais da plataforma pra landing (só contagens, nada identificável). Cache curto em memória. */
  private statsCache: { at: number; value: PublicStats } | null = null;

  async getPublicStats(): Promise<PublicStats> {
    const now = Date.now();
    if (this.statsCache && now - this.statsCache.at < 5 * 60 * 1000) {
      return this.statsCache.value;
    }
    const [establishments, courts, reservations] = await Promise.all([
      this.prisma.user.count({
        where: { role: 'COURT_OWNER', establishmentSlug: { not: null } },
      }),
      this.prisma.court.count({ where: { active: true } }),
      this.prisma.reservation.count({
        where: { status: { in: ['CONFIRMED', 'COMPLETED'] } },
      }),
    ]);
    const value = { establishments, courts, reservations };
    this.statsCache = { at: now, value };
    return value;
  }

  /** Tema + dados mínimos de meta/OG da lojinha. Leve e cacheável (ETag pelo `rev` do tema). */
  async getThemeBySlug(slug: string, overrides: ThemeInput = {}) {
    const owner = await this.prisma.user.findUnique({
      where: { establishmentSlug: slug },
      select: {
        establishmentName: true,
        aboutDescription: true,
        coverPhotoUrl: true,
        theme: true,
      },
    });
    if (!owner) {
      throw new NotFoundException('Estabelecimento não encontrado');
    }
    const stored = (owner.theme as StoredTheme | null) ?? defaultTheme();
    const hasOverrides = Object.keys(overrides).length > 0;
    // Embed com parâmetros: recalcula em cima do tema do dono (cores novas descartam as do preset).
    const theme = hasOverrides
      ? {
          ...stored,
          resolved: resolveTheme({
            ...stored,
            ...(overrides.primary && !overrides.action
              ? { action: undefined }
              : {}),
            ...overrides,
          }),
        }
      : stored;
    return {
      rev: theme.rev,
      name: owner.establishmentName,
      description: owner.aboutDescription,
      coverUrl: theme.coverUrl ?? owner.coverPhotoUrl,
      logoUrl: theme.logoUrl ?? null,
      themeColor: theme.resolved.themeColor,
      cssVars: theme.resolved.cssVars,
      cssVarsDark:
        theme.resolved.cssVarsDark ?? resolveTheme(theme).cssVarsDark,
    };
  }

  async getEstablishmentBySlug(slug: string) {
    const owner = await this.prisma.user.findUnique({
      where: { establishmentSlug: slug },
      select: {
        establishmentName: true,
        establishmentAddress: true,
        establishmentPhone: true,
        aboutDescription: true,
        coverPhotoUrl: true,
        amenities: true,
        theme: true,
        courts: {
          where: { active: true },
          select: {
            id: true,
            name: true,
            sport: true,
            surfaceType: true,
            hasLighting: true,
            photoUrls: true,
            priceRules: { select: { pricePerHour: true } },
          },
        },
      },
    });

    if (!owner) {
      throw new NotFoundException('Estabelecimento não encontrado');
    }

    const ratingByCourtId = await this.reviewsService.getSummaryForCourts(
      owner.courts.map((c) => c.id),
    );

    return {
      establishmentName: owner.establishmentName,
      establishmentAddress: owner.establishmentAddress,
      establishmentPhone: owner.establishmentPhone,
      aboutDescription: owner.aboutDescription,
      coverPhotoUrl: owner.coverPhotoUrl,
      amenities: owner.amenities,
      theme: (owner.theme as StoredTheme | null) ?? defaultTheme(),
      courts: owner.courts.map((court) => {
        const prices = court.priceRules.map((rule) =>
          Number(rule.pricePerHour),
        );
        const lowest = prices.length > 0 ? Math.min(...prices) : null;
        return {
          ...court,
          // O menor preço entre os horários; `priceVaries` diz se existe algum mais caro (aí o card mostra "a partir de").
          fromPricePerHour: lowest !== null ? lowest.toFixed(2) : null,
          priceVaries: lowest !== null && Math.max(...prices) > lowest,
          priceRules: undefined,
          averageRating: ratingByCourtId.get(court.id)?.averageRating ?? null,
          reviewCount: ratingByCourtId.get(court.id)?.reviewCount ?? 0,
        };
      }),
    };
  }

  async getPublicCourt(courtId: string) {
    const court = await this.prisma.court.findFirst({
      where: { id: courtId, active: true },
      select: {
        id: true,
        name: true,
        sport: true,
        surfaceType: true,
        hasLighting: true,
        photoUrls: true,
        minBookingMinutes: true,
        maxBookingMinutes: true,
        bookingStepMinutes: true,
        owner: {
          select: {
            establishmentName: true,
            establishmentAddress: true,
            establishmentPhone: true,
          },
        },
      },
    });

    if (!court) {
      throw new NotFoundException('Quadra não encontrada');
    }

    const { averageRating, reviewCount } =
      await this.reviewsService.getSummary(courtId);

    return { ...court, averageRating, reviewCount };
  }

  async getPublicAgenda(courtId: string, weekStart: string) {
    await this.getPublicCourt(courtId);

    const start = new Date(`${weekStart}T00:00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);

    const [
      reservations,
      maintenanceBlocks,
      priceRules,
      recurringMaintenanceBlocks,
    ] = await Promise.all([
      this.prisma.reservation.findMany({
        where: {
          courtId,
          startsAt: { gte: start, lt: end },
          status: { not: 'CANCELLED' },
        },
        select: { id: true, startsAt: true, endsAt: true, status: true },
      }),
      this.prisma.maintenanceBlock.findMany({
        where: {
          courtId,
          startsAt: { gte: start, lt: end },
          completedAt: null,
        },
        // Resposta pública: custo e motivo da manutenção são do estabelecimento.
        select: { id: true, courtId: true, startsAt: true, endsAt: true },
      }),
      this.prisma.priceRule.findMany({
        where: { courtId },
        orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
      }),
      this.prisma.recurringMaintenanceBlock.findMany({
        where: { courtId },
        select: {
          id: true,
          courtId: true,
          dayOfWeek: true,
          startMinute: true,
          endMinute: true,
        },
        orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
      }),
    ]);

    return {
      reservations,
      maintenanceBlocks,
      priceRules,
      recurringMaintenanceBlocks,
    };
  }

  async createForPlayer(
    courtId: string,
    playerId: string,
    startsAtIso: string,
    endsAtIso: string,
    couponCode?: string,
    equipmentItems?: ReservationEquipmentItemDto[],
  ) {
    const court = await this.getPublicCourt(courtId);

    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
    });
    if (!player) {
      throw new UnauthorizedException('Sessão do jogador expirada');
    }

    const startsAt = new Date(startsAtIso);
    const endsAt = new Date(endsAtIso);

    if (endsAt <= startsAt) {
      throw new BadRequestException(
        'O horário final deve ser depois do horário inicial',
      );
    }

    if (startsAt.getTime() < Date.now()) {
      throw new BadRequestException(
        'Não é possível reservar um horário no passado',
      );
    }

    this.assertMinDuration(court.minBookingMinutes, startsAt, endsAt);
    this.assertMaxDuration(court.maxBookingMinutes, startsAt, endsAt);

    const basePrice = await this.calculatePrice(courtId, startsAt, endsAt);

    let couponId: string | undefined;
    let discountAmount: number | undefined;
    let priceSnapshot = basePrice;

    if (couponCode) {
      const coupon = await this.couponsService.validateForCourt(
        courtId,
        couponCode,
      );
      ({
        couponId,
        discountAmount,
        finalPrice: priceSnapshot,
      } = this.applyDiscount(coupon, basePrice));
    }

    const { total: equipmentTotal, records: equipmentRecords } =
      await this.equipmentService.resolveForCourt(courtId, equipmentItems);
    priceSnapshot = Math.round((priceSnapshot + equipmentTotal) * 100) / 100;

    const reservation = await this.prisma.$transaction(async (tx) => {
      // Trava a quadra: a conferência de conflito e a gravação acontecem sem concorrência.
      await this.lockCourt(tx, courtId);
      await this.assertNoConflict(tx, courtId, startsAt, endsAt);
      if (couponId) {
        await this.redeemCoupon(tx, couponId);
      }

      return tx.reservation.create({
        data: {
          courtId,
          playerId,
          startsAt,
          endsAt,
          priceSnapshot,
          couponId,
          discountAmount,
          equipmentItems: {
            create: equipmentRecords,
          },
        },
        include: { equipmentItems: true },
      });
    });

    await this.notificationsService.notifyReservationConfirmed(
      player.phone,
      court.name,
      startsAt,
      endsAt,
    );

    return reservation;
  }

  async cancelForPlayer(playerId: string, reservationId: string) {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, playerId },
      include: {
        court: { select: { name: true } },
        player: { select: { phone: true } },
      },
    });

    if (!reservation) {
      throw new NotFoundException('Reserva não encontrada');
    }

    if (reservation.status !== 'CONFIRMED') {
      throw new BadRequestException(
        'Só é possível cancelar reservas confirmadas',
      );
    }

    if (
      reservation.startsAt.getTime() - Date.now() <
      CANCELLATION_MIN_NOTICE_MS
    ) {
      throw new BadRequestException(
        'Só é possível cancelar até 2 horas antes do horário reservado',
      );
    }

    const updated = await this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });

    if (reservation.player) {
      await this.notificationsService.notifyReservationCancelled(
        reservation.player.phone,
        reservation.court.name,
        reservation.startsAt,
        reservation.endsAt,
      );
    }
    await this.waitlistService.notifyForFreedSlot(
      reservation.courtId,
      reservation.startsAt,
      reservation.endsAt,
    );

    return updated;
  }

  async rescheduleForPlayer(
    playerId: string,
    reservationId: string,
    dto: RescheduleReservationDto,
  ) {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, playerId },
      include: {
        court: { select: { name: true } },
        player: { select: { phone: true } },
      },
    });

    if (!reservation) {
      throw new NotFoundException('Reserva não encontrada');
    }

    if (reservation.status !== 'CONFIRMED') {
      throw new BadRequestException(
        'Só é possível reagendar reservas confirmadas',
      );
    }

    if (
      reservation.startsAt.getTime() - Date.now() <
      CANCELLATION_MIN_NOTICE_MS
    ) {
      throw new BadRequestException(
        'Só é possível reagendar até 2 horas antes do horário reservado',
      );
    }

    const court = await this.getPublicCourt(reservation.courtId);

    // Quem remarca é o jogador: o valor acompanha o novo horário.
    const { startsAt, endsAt, oldStartsAt, oldEndsAt } =
      await this.validateAndApplyReschedule(reservation, court, dto, true);

    if (reservation.player) {
      await this.notificationsService.notifyReservationRescheduled(
        reservation.player.phone,
        reservation.court.name,
        startsAt,
        endsAt,
      );
    }
    await this.waitlistService.notifyForFreedSlot(
      reservation.courtId,
      oldStartsAt,
      oldEndsAt,
    );

    return this.prisma.reservation.findUnique({ where: { id: reservationId } });
  }

  async getPlayerReservations(playerId: string) {
    return this.prisma.reservation.findMany({
      where: { playerId },
      include: {
        court: {
          select: {
            id: true,
            name: true,
            owner: {
              select: { establishmentName: true, establishmentSlug: true },
            },
          },
        },
        review: { select: { id: true, rating: true, comment: true } },
        equipmentItems: true,
      },
      orderBy: { startsAt: 'desc' },
    });
  }

  async getTodayReservations(ownerId: string) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    return this.prisma.reservation.findMany({
      where: {
        court: { ownerId },
        startsAt: { gte: start, lt: end },
        status: { not: 'CANCELLED' },
      },
      include: {
        court: { select: { id: true, name: true } },
        instructor: { select: { id: true, name: true } },
      },
      orderBy: { startsAt: 'asc' },
    });
  }

  /** Localiza a reserva pelo código curto do comprovante (8 primeiros caracteres do id), só entre as quadras do dono. */
  async findByCode(ownerId: string, code: string) {
    if (!/^[0-9a-f]{8}$/i.test(code)) {
      throw new BadRequestException(
        'Código inválido: use os 8 caracteres do comprovante',
      );
    }
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: { startsWith: code.toLowerCase() }, court: { ownerId } },
      select: {
        id: true,
        courtId: true,
        startsAt: true,
        endsAt: true,
        status: true,
        guestName: true,
        player: { select: { name: true } },
        court: { select: { name: true } },
      },
    });
    if (!reservation) throw new NotFoundException('Reserva não encontrada');
    return {
      id: reservation.id,
      courtId: reservation.courtId,
      courtName: reservation.court.name,
      startsAt: reservation.startsAt,
      endsAt: reservation.endsAt,
      status: reservation.status,
      customerName: reservation.player?.name ?? reservation.guestName ?? null,
    };
  }

  async getReports(
    ownerId: string,
    from: string,
    to: string,
    courtId?: string,
  ) {
    const courts = await this.getOwnerCourtsForReport(ownerId, courtId);
    const courtIds = courts.map((c) => c.id);
    const { start, end } = this.parseReportRange(from, to);

    const reservations = await this.prisma.reservation.findMany({
      where: {
        courtId: { in: courtIds },
        startsAt: { gte: start, lt: end },
        status: { not: 'CANCELLED' },
      },
      select: {
        courtId: true,
        startsAt: true,
        endsAt: true,
        priceSnapshot: true,
      },
    });

    const revenueByCourt = new Map<
      string,
      { name: string; revenue: number; reservationsCount: number }
    >();
    for (const court of courts) {
      revenueByCourt.set(court.id, {
        name: court.name,
        revenue: 0,
        reservationsCount: 0,
      });
    }

    let totalRevenue = 0;
    let reservedMinutes = 0;
    const revenueByDay = new Map<string, number>();

    for (const reservation of reservations) {
      const amount = Number(reservation.priceSnapshot);
      totalRevenue += amount;
      reservedMinutes +=
        (reservation.endsAt.getTime() - reservation.startsAt.getTime()) / 60000;

      const courtEntry = revenueByCourt.get(reservation.courtId);
      if (courtEntry) {
        courtEntry.revenue += amount;
        courtEntry.reservationsCount += 1;
      }

      const dayKey = reservation.startsAt.toISOString().slice(0, 10);
      revenueByDay.set(dayKey, (revenueByDay.get(dayKey) ?? 0) + amount);
    }

    const availableMinutes = this.calculateAvailableMinutes(courts, start, end);
    const occupancyRate =
      availableMinutes > 0
        ? Math.min(reservedMinutes / availableMinutes, 1)
        : 0;

    const courtsReport = [...revenueByCourt.entries()]
      .map(([id, value]) => ({
        courtId: id,
        courtName: value.name,
        revenue: this.round2(value.revenue),
        reservationsCount: value.reservationsCount,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const dailyRevenue = [...revenueByDay.entries()]
      .map(([date, revenue]) => ({ date, revenue: this.round2(revenue) }))
      .sort((a, b) => a.date.localeCompare(b.date));

    return {
      from,
      to,
      totalRevenue: this.round2(totalRevenue),
      reservationsCount: reservations.length,
      occupancyRate: Math.round(occupancyRate * 1000) / 1000,
      courts: courtsReport,
      dailyRevenue,
    };
  }

  async getReportRows(
    ownerId: string,
    from: string,
    to: string,
    courtId?: string,
  ) {
    const courts = await this.getOwnerCourtsForReport(ownerId, courtId);
    const courtIds = courts.map((c) => c.id);
    const courtNameById = new Map(courts.map((c) => [c.id, c.name]));
    const { start, end } = this.parseReportRange(from, to);

    const reservations = await this.prisma.reservation.findMany({
      where: { courtId: { in: courtIds }, startsAt: { gte: start, lt: end } },
      orderBy: { startsAt: 'asc' },
    });

    return reservations.map((reservation) => ({
      ...reservation,
      courtName: courtNameById.get(reservation.courtId) ?? '',
    }));
  }

  async getCommercialReport(
    ownerId: string,
    from: string,
    to: string,
    courtId?: string,
  ) {
    const courts = await this.getOwnerCourtsForReport(ownerId, courtId);
    const courtIds = courts.map((c) => c.id);
    const { start, end } = this.parseReportRange(from, to);

    const [couponReservations, equipmentItems] = await Promise.all([
      this.prisma.reservation.findMany({
        where: {
          courtId: { in: courtIds },
          startsAt: { gte: start, lt: end },
          status: { not: 'CANCELLED' },
          couponId: { not: null },
        },
        select: {
          couponId: true,
          discountAmount: true,
          coupon: { select: { code: true } },
        },
      }),
      this.prisma.reservationEquipment.findMany({
        where: {
          reservation: {
            courtId: { in: courtIds },
            startsAt: { gte: start, lt: end },
            status: { not: 'CANCELLED' },
          },
        },
        select: {
          equipmentId: true,
          name: true,
          unitPrice: true,
          quantity: true,
        },
      }),
    ]);

    const couponStats = new Map<
      string,
      { code: string; usageCount: number; totalDiscount: number }
    >();
    for (const reservation of couponReservations) {
      if (!reservation.couponId || !reservation.coupon) continue;
      const entry = couponStats.get(reservation.couponId) ?? {
        code: reservation.coupon.code,
        usageCount: 0,
        totalDiscount: 0,
      };
      entry.usageCount += 1;
      entry.totalDiscount += Number(reservation.discountAmount ?? 0);
      couponStats.set(reservation.couponId, entry);
    }

    const equipmentStats = new Map<
      string,
      { name: string; quantityRented: number; revenue: number }
    >();
    for (const item of equipmentItems) {
      const entry = equipmentStats.get(item.equipmentId) ?? {
        name: item.name,
        quantityRented: 0,
        revenue: 0,
      };
      entry.quantityRented += item.quantity;
      entry.revenue += Number(item.unitPrice) * item.quantity;
      equipmentStats.set(item.equipmentId, entry);
    }

    const topCoupons = [...couponStats.entries()]
      .map(([couponId, value]) => ({
        couponId,
        code: value.code,
        usageCount: value.usageCount,
        totalDiscount: this.round2(value.totalDiscount),
      }))
      .sort((a, b) => b.usageCount - a.usageCount)
      .slice(0, 5);

    const topEquipment = [...equipmentStats.entries()]
      .map(([equipmentId, value]) => ({
        equipmentId,
        name: value.name,
        quantityRented: value.quantityRented,
        revenue: this.round2(value.revenue),
      }))
      .sort((a, b) => b.quantityRented - a.quantityRented)
      .slice(0, 5);

    return { from, to, topCoupons, topEquipment };
  }

  async getAgenda(courtId: string, ownerId: string, weekStart: string) {
    await this.courtsService.findOneOrThrow(courtId, ownerId);

    const start = new Date(`${weekStart}T00:00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);

    const [
      reservations,
      maintenanceBlocks,
      priceRules,
      recurringMaintenanceBlocks,
    ] = await Promise.all([
      this.prisma.reservation.findMany({
        where: { courtId, startsAt: { gte: start, lt: end } },
        include: {
          instructor: { select: { id: true, name: true } },
          equipmentItems: true,
        },
        orderBy: { startsAt: 'asc' },
      }),
      this.prisma.maintenanceBlock.findMany({
        where: {
          courtId,
          startsAt: { gte: start, lt: end },
          completedAt: null,
        },
        orderBy: { startsAt: 'asc' },
      }),
      this.prisma.priceRule.findMany({
        where: { courtId },
        orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
      }),
      this.prisma.recurringMaintenanceBlock.findMany({
        where: { courtId },
        orderBy: [{ dayOfWeek: 'asc' }, { startMinute: 'asc' }],
      }),
    ]);

    return {
      reservations,
      maintenanceBlocks,
      priceRules,
      recurringMaintenanceBlocks,
    };
  }

  async create(courtId: string, ownerId: string, dto: CreateReservationDto) {
    const court = await this.courtsService.findOneOrThrow(courtId, ownerId);

    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

    if (endsAt <= startsAt) {
      throw new BadRequestException(
        'O horário final deve ser depois do horário inicial',
      );
    }

    if (startsAt.getTime() < Date.now()) {
      throw new BadRequestException(
        'Não é possível reservar um horário no passado',
      );
    }

    this.assertMinDuration(court.minBookingMinutes, startsAt, endsAt);
    this.assertMaxDuration(court.maxBookingMinutes, startsAt, endsAt);

    const basePrice = await this.calculatePrice(courtId, startsAt, endsAt);

    if (dto.instructorId) {
      await this.instructorsService.findOneOrThrow(dto.instructorId, ownerId);
    }

    let couponId: string | undefined;
    let discountAmount: number | undefined;
    let priceSnapshot = basePrice;

    if (dto.couponCode) {
      const coupon = await this.couponsService.validateForOwner(
        ownerId,
        dto.couponCode,
      );
      ({
        couponId,
        discountAmount,
        finalPrice: priceSnapshot,
      } = this.applyDiscount(coupon, basePrice));
    }

    const { total: equipmentTotal, records: equipmentRecords } =
      await this.equipmentService.resolveForOwner(
        ownerId,
        dto.equipmentItems,
        courtId,
      );
    priceSnapshot = Math.round((priceSnapshot + equipmentTotal) * 100) / 100;

    const reservation = await this.prisma.$transaction(async (tx) => {
      // Trava a quadra: a conferência de conflito e a gravação acontecem sem concorrência.
      await this.lockCourt(tx, courtId);
      await this.assertNoConflict(tx, courtId, startsAt, endsAt);
      if (couponId) {
        await this.redeemCoupon(tx, couponId);
      }

      return tx.reservation.create({
        data: {
          courtId,
          guestName: dto.guestName,
          guestPhone: dto.guestPhone,
          startsAt,
          endsAt,
          priceSnapshot,
          instructorId: dto.instructorId,
          couponId,
          discountAmount,
          equipmentItems: {
            create: equipmentRecords,
          },
        },
        include: { equipmentItems: true },
      });
    });

    await this.notificationsService.notifyReservationConfirmed(
      dto.guestPhone,
      court.name,
      startsAt,
      endsAt,
    );

    return reservation;
  }

  async cancel(courtId: string, ownerId: string, reservationId: string) {
    const court = await this.courtsService.findOneOrThrow(courtId, ownerId);
    const reservation = await this.findReservationOrThrow(
      courtId,
      reservationId,
    );

    if (reservation.status !== 'CONFIRMED') {
      throw new BadRequestException(
        'Só é possível cancelar reservas confirmadas',
      );
    }

    if (
      reservation.startsAt.getTime() - Date.now() <
      CANCELLATION_MIN_NOTICE_MS
    ) {
      throw new BadRequestException(
        'Só é possível cancelar até 2 horas antes do horário reservado',
      );
    }

    const updated = await this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });

    const phone = reservation.player?.phone ?? reservation.guestPhone;
    if (phone) {
      await this.notificationsService.notifyReservationCancelled(
        phone,
        court.name,
        reservation.startsAt,
        reservation.endsAt,
      );
    }
    await this.waitlistService.notifyForFreedSlot(
      courtId,
      reservation.startsAt,
      reservation.endsAt,
    );

    return updated;
  }

  async reschedule(
    courtId: string,
    ownerId: string,
    reservationId: string,
    dto: RescheduleReservationDto,
  ) {
    const court = await this.courtsService.findOneOrThrow(courtId, ownerId);
    const reservation = await this.findReservationOrThrow(
      courtId,
      reservationId,
    );

    if (reservation.status !== 'CONFIRMED') {
      throw new BadRequestException(
        'Só é possível reagendar reservas confirmadas',
      );
    }

    // O estabelecimento remarca mantendo o valor combinado.
    const { startsAt, endsAt, oldStartsAt, oldEndsAt } =
      await this.validateAndApplyReschedule(reservation, court, dto, false);

    const phone = reservation.player?.phone ?? reservation.guestPhone;
    if (phone) {
      await this.notificationsService.notifyReservationRescheduled(
        phone,
        court.name,
        startsAt,
        endsAt,
      );
    }
    await this.waitlistService.notifyForFreedSlot(
      courtId,
      oldStartsAt,
      oldEndsAt,
    );

    return this.prisma.reservation.findUnique({ where: { id: reservationId } });
  }

  async updateStatus(
    courtId: string,
    ownerId: string,
    reservationId: string,
    status: 'COMPLETED' | 'NO_SHOW',
  ) {
    await this.courtsService.findOneOrThrow(courtId, ownerId);
    const reservation = await this.findReservationOrThrow(
      courtId,
      reservationId,
    );

    if (reservation.status !== 'CONFIRMED') {
      throw new BadRequestException(
        'Só reservas confirmadas podem ter o status atualizado',
      );
    }

    // "Concluída" e "falta" só fazem sentido depois que o horário começou.
    if (reservation.startsAt.getTime() > Date.now()) {
      throw new BadRequestException(
        'Só é possível marcar como concluída ou falta uma reserva que já começou',
      );
    }

    return this.prisma.reservation.update({
      where: { id: reservationId },
      data: { status },
    });
  }

  async createMaintenanceBlock(
    courtId: string,
    ownerId: string,
    dto: CreateMaintenanceBlockDto,
  ) {
    await this.courtsService.findOneOrThrow(courtId, ownerId);

    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

    if (endsAt <= startsAt) {
      throw new BadRequestException(
        'O horário final deve ser depois do horário inicial',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await this.lockCourt(tx, courtId);

      const overlapping = await tx.reservation.findFirst({
        where: {
          courtId,
          status: { not: 'CANCELLED' },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
      });

      if (overlapping) {
        throw new ConflictException(
          'Existe uma reserva confirmada nesse período — cancele-a antes de bloquear o horário',
        );
      }

      return tx.maintenanceBlock.create({
        data: { courtId, startsAt, endsAt, reason: dto.reason },
      });
    });
  }

  async removeMaintenanceBlock(
    courtId: string,
    ownerId: string,
    blockId: string,
  ) {
    await this.courtsService.findOneOrThrow(courtId, ownerId);

    const block = await this.prisma.maintenanceBlock.findFirst({
      where: { id: blockId, courtId },
    });
    if (!block) {
      throw new NotFoundException('Bloqueio não encontrado');
    }

    return this.prisma.maintenanceBlock.delete({ where: { id: blockId } });
  }

  async listMaintenanceHistory(courtId: string, ownerId: string) {
    await this.courtsService.findOneOrThrow(courtId, ownerId);

    return this.prisma.maintenanceBlock.findMany({
      where: { courtId },
      orderBy: { startsAt: 'desc' },
    });
  }

  async updateMaintenanceBlock(
    courtId: string,
    ownerId: string,
    blockId: string,
    dto: UpdateMaintenanceBlockDto,
  ) {
    await this.courtsService.findOneOrThrow(courtId, ownerId);

    const block = await this.prisma.maintenanceBlock.findFirst({
      where: { id: blockId, courtId },
    });
    if (!block) {
      throw new NotFoundException('Bloqueio não encontrado');
    }

    return this.prisma.maintenanceBlock.update({
      where: { id: blockId },
      data: {
        cost: dto.cost,
        completedAt: dto.completedAt ? new Date(dto.completedAt) : undefined,
      },
    });
  }

  private async findReservationOrThrow(courtId: string, reservationId: string) {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id: reservationId, courtId },
      include: { player: { select: { phone: true } } },
    });

    if (!reservation) {
      throw new NotFoundException('Reserva não encontrada');
    }

    return reservation;
  }

  private async validateAndApplyReschedule(
    reservation: { id: string; courtId: string; startsAt: Date; endsAt: Date },
    court: { minBookingMinutes: number; maxBookingMinutes?: number | null },
    dto: RescheduleReservationDto,
    reprice: boolean,
  ) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

    if (endsAt <= startsAt) {
      throw new BadRequestException(
        'O horário final deve ser depois do horário inicial',
      );
    }

    if (startsAt.getTime() < Date.now()) {
      throw new BadRequestException(
        'Não é possível reagendar para um horário no passado',
      );
    }

    // Os limites valem quando a duração muda: reserva antiga continua remarcável do mesmo tamanho.
    const sameDuration =
      endsAt.getTime() - startsAt.getTime() ===
      reservation.endsAt.getTime() - reservation.startsAt.getTime();
    if (!sameDuration) {
      this.assertMinDuration(court.minBookingMinutes, startsAt, endsAt);
      this.assertMaxDuration(court.maxBookingMinutes, startsAt, endsAt);
    }

    // Também recusa horário fora do funcionamento (sem faixa de preço).
    const basePrice = await this.calculatePrice(
      reservation.courtId,
      startsAt,
      endsAt,
    );

    await this.prisma.$transaction(async (tx) => {
      await this.lockCourt(tx, reservation.courtId);
      await this.assertNoConflict(
        tx,
        reservation.courtId,
        startsAt,
        endsAt,
        reservation.id,
      );
      await tx.reservation.update({
        where: { id: reservation.id },
        data: {
          startsAt,
          endsAt,
          // O lembrete precisa ser enviado de novo para o novo horário.
          reminderSentAt: null,
          ...(reprice
            ? await this.repriceReservation(tx, reservation.id, basePrice)
            : {}),
        },
      });
    });

    return {
      startsAt,
      endsAt,
      oldStartsAt: reservation.startsAt,
      oldEndsAt: reservation.endsAt,
    };
  }

  /** Novo valor: preço do horário, menos o cupom já usado na reserva, mais os equipamentos. */
  private async repriceReservation(
    tx: Prisma.TransactionClient,
    reservationId: string,
    basePrice: number,
  ) {
    const current = await tx.reservation.findUniqueOrThrow({
      where: { id: reservationId },
      select: {
        coupon: true,
        equipmentItems: { select: { unitPrice: true, quantity: true } },
      },
    });
    const discounted = current.coupon
      ? this.applyDiscount(current.coupon, basePrice)
      : null;
    const equipment = current.equipmentItems.reduce(
      (sum, item) => sum + Number(item.unitPrice) * item.quantity,
      0,
    );
    return {
      priceSnapshot: this.round2(
        (discounted?.finalPrice ?? basePrice) + equipment,
      ),
      discountAmount: discounted?.discountAmount ?? null,
    };
  }

  /** Serializa as gravações de uma quadra até o fim da transação. */
  private async lockCourt(tx: Prisma.TransactionClient, courtId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${courtId}))`;
  }

  /** Conta o uso do cupom só se ainda houver saldo (atômico, mesmo entre quadras diferentes). */
  private async redeemCoupon(tx: Prisma.TransactionClient, couponId: string) {
    const updated = await tx.$executeRaw`
      UPDATE "Coupon" SET "usageCount" = "usageCount" + 1
      WHERE "id" = ${couponId}
        AND ("usageLimit" IS NULL OR "usageCount" < "usageLimit")`;
    if (updated !== 1) {
      throw new BadRequestException('Esse cupom já atingiu o limite de uso');
    }
  }

  private assertMinDuration(
    minBookingMinutes: number,
    startsAt: Date,
    endsAt: Date,
  ) {
    const durationMinutes = (endsAt.getTime() - startsAt.getTime()) / 60000;
    if (durationMinutes < minBookingMinutes) {
      throw new BadRequestException(
        `Essa quadra exige uma reserva de pelo menos ${minBookingMinutes} minutos`,
      );
    }
  }

  private assertMaxDuration(
    maxBookingMinutes: number | null | undefined,
    startsAt: Date,
    endsAt: Date,
  ) {
    if (maxBookingMinutes == null) return;
    const durationMinutes = (endsAt.getTime() - startsAt.getTime()) / 60000;
    if (durationMinutes > maxBookingMinutes) {
      throw new BadRequestException(
        `Essa quadra aceita reservas de no máximo ${maxBookingMinutes} minutos`,
      );
    }
  }

  private async assertNoConflict(
    db: Prisma.TransactionClient,
    courtId: string,
    startsAt: Date,
    endsAt: Date,
    excludeReservationId?: string,
  ) {
    const overlappingReservation = await db.reservation.findFirst({
      where: {
        courtId,
        status: { not: 'CANCELLED' },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        ...(excludeReservationId ? { id: { not: excludeReservationId } } : {}),
      },
    });

    if (overlappingReservation) {
      throw new ConflictException('Já existe uma reserva nesse horário');
    }

    const overlappingBlock = await db.maintenanceBlock.findFirst({
      where: {
        courtId,
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        completedAt: null,
      },
    });

    if (overlappingBlock) {
      throw new ConflictException(
        'Esse horário está bloqueado para manutenção',
      );
    }

    const dayOfWeek = startsAt.getDay();
    const startMinute = this.toMinutesSinceMidnight(startsAt);
    const endMinute = this.toMinutesSinceMidnight(endsAt);

    const overlappingRecurringBlock =
      await db.recurringMaintenanceBlock.findFirst({
        where: {
          courtId,
          dayOfWeek,
          startMinute: { lt: endMinute },
          endMinute: { gt: startMinute },
        },
      });

    if (overlappingRecurringBlock) {
      throw new ConflictException(
        'Esse horário está bloqueado para manutenção',
      );
    }
  }

  private async getOwnerCourtsForReport(ownerId: string, courtId?: string) {
    const courts = await this.prisma.court.findMany({
      where: { ownerId, ...(courtId ? { id: courtId } : {}) },
      select: {
        id: true,
        name: true,
        priceRules: {
          select: { dayOfWeek: true, startMinute: true, endMinute: true },
        },
      },
    });

    if (courtId && courts.length === 0) {
      throw new NotFoundException('Quadra não encontrada');
    }

    return courts;
  }

  private parseReportRange(from: string, to: string) {
    const start = new Date(`${from}T00:00:00`);
    const end = new Date(`${to}T00:00:00`);
    end.setDate(end.getDate() + 1);

    if (end <= start) {
      throw new BadRequestException(
        'O período final deve ser depois do inicial',
      );
    }

    return { start, end };
  }

  /**
   * Para os cards de Quadras: reservas e ocupação dos próximos 7 dias de cada quadra do dono.
   * Uma consulta de quadras e uma de reservas para todas, em vez de uma por quadra.
   */
  async getCourtsWeekSummary(ownerId: string) {
    const courts = await this.prisma.court.findMany({
      where: { ownerId },
      select: {
        id: true,
        priceRules: {
          select: { dayOfWeek: true, startMinute: true, endMinute: true },
        },
      },
    });
    if (courts.length === 0) return [];

    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);

    const reservations = await this.prisma.reservation.findMany({
      where: {
        courtId: { in: courts.map((court) => court.id) },
        startsAt: { gte: start, lt: end },
        status: { not: 'CANCELLED' },
      },
      select: { courtId: true, startsAt: true, endsAt: true },
    });

    return courts.map((court) => {
      const own = reservations.filter((r) => r.courtId === court.id);
      const reservedMinutes = own.reduce(
        (sum, r) => sum + (r.endsAt.getTime() - r.startsAt.getTime()) / 60000,
        0,
      );
      const availableMinutes = this.calculateAvailableMinutes(
        [court],
        start,
        end,
      );
      const occupancyRate =
        availableMinutes > 0
          ? Math.min(reservedMinutes / availableMinutes, 1)
          : 0;
      return {
        courtId: court.id,
        reservationsCount: own.length,
        occupancyRate: Math.round(occupancyRate * 1000) / 1000,
      };
    });
  }

  private calculateAvailableMinutes(
    courts: {
      priceRules: {
        dayOfWeek: number;
        startMinute: number;
        endMinute: number;
      }[];
    }[],
    start: Date,
    end: Date,
  ) {
    const minutesByDayOfWeek = new Map<number, number>();
    for (const court of courts) {
      for (const rule of court.priceRules) {
        const duration = rule.endMinute - rule.startMinute;
        minutesByDayOfWeek.set(
          rule.dayOfWeek,
          (minutesByDayOfWeek.get(rule.dayOfWeek) ?? 0) + duration,
        );
      }
    }

    let totalMinutes = 0;
    for (
      const cursor = new Date(start);
      cursor < end;
      cursor.setDate(cursor.getDate() + 1)
    ) {
      totalMinutes += minutesByDayOfWeek.get(cursor.getDay()) ?? 0;
    }

    return totalMinutes;
  }

  private round2(value: number) {
    return Math.round(value * 100) / 100;
  }

  private toMinutesSinceMidnight(date: Date) {
    return date.getHours() * 60 + date.getMinutes();
  }

  private async calculatePrice(
    courtId: string,
    startsAt: Date,
    endsAt: Date,
  ): Promise<number> {
    if (startsAt.toDateString() !== endsAt.toDateString()) {
      throw new BadRequestException(
        'A reserva não pode ultrapassar a meia-noite',
      );
    }

    const dayOfWeek = startsAt.getDay();
    const startMinute = this.toMinutesSinceMidnight(startsAt);
    const endMinute = this.toMinutesSinceMidnight(endsAt);

    const rules = await this.prisma.priceRule.findMany({
      where: { courtId, dayOfWeek },
      orderBy: { startMinute: 'asc' },
    });

    let cursor = startMinute;
    let total = 0;

    while (cursor < endMinute) {
      const rule = rules.find(
        (r) => r.startMinute <= cursor && r.endMinute > cursor,
      );
      if (!rule) {
        throw new BadRequestException(
          'Esse horário não está disponível para reserva nessa quadra',
        );
      }

      const segmentEnd = Math.min(rule.endMinute, endMinute);
      const hours = (segmentEnd - cursor) / 60;
      total += Number(rule.pricePerHour) * hours;
      cursor = segmentEnd;
    }

    return Math.round(total * 100) / 100;
  }
}
