import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/database/prisma.service';
import { round2 } from '../../shared/money';
import { calculateAvailableMinutes } from '../courts/domain/available-minutes';
import type { Tenant } from '../tenancy/tenant';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getReports(tenant: Tenant, from: string, to: string, courtId?: string) {
    const courts = await this.getCourtsForReport(tenant, courtId);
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

    const availableMinutes = calculateAvailableMinutes(courts, start, end);
    const occupancyRate =
      availableMinutes > 0
        ? Math.min(reservedMinutes / availableMinutes, 1)
        : 0;

    const courtsReport = [...revenueByCourt.entries()]
      .map(([id, value]) => ({
        courtId: id,
        courtName: value.name,
        revenue: round2(value.revenue),
        reservationsCount: value.reservationsCount,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const dailyRevenue = [...revenueByDay.entries()]
      .map(([date, revenue]) => ({ date, revenue: round2(revenue) }))
      .sort((a, b) => a.date.localeCompare(b.date));

    return {
      from,
      to,
      totalRevenue: round2(totalRevenue),
      reservationsCount: reservations.length,
      occupancyRate: Math.round(occupancyRate * 1000) / 1000,
      courts: courtsReport,
      dailyRevenue,
    };
  }

  async getReportRows(
    tenant: Tenant,
    from: string,
    to: string,
    courtId?: string,
  ) {
    const courts = await this.getCourtsForReport(tenant, courtId);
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
    tenant: Tenant,
    from: string,
    to: string,
    courtId?: string,
  ) {
    const courts = await this.getCourtsForReport(tenant, courtId);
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
        totalDiscount: round2(value.totalDiscount),
      }))
      .sort((a, b) => b.usageCount - a.usageCount)
      .slice(0, 5);

    const topEquipment = [...equipmentStats.entries()]
      .map(([equipmentId, value]) => ({
        equipmentId,
        name: value.name,
        quantityRented: value.quantityRented,
        revenue: round2(value.revenue),
      }))
      .sort((a, b) => b.quantityRented - a.quantityRented)
      .slice(0, 5);

    return { from, to, topCoupons, topEquipment };
  }

  private async getCourtsForReport(tenant: Tenant, courtId?: string) {
    const courts = await this.prisma.court.findMany({
      where: {
        establishmentId: tenant.establishmentId,
        ...(courtId ? { id: courtId } : {}),
      },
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
}
