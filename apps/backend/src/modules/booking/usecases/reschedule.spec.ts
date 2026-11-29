import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  TENANT,
  createScenario,
  nextSaturdayAt,
  SATURDAY_RULES,
} from '../testing/booking-fixture';

describe('Reservas: remarcação', () => {
  let prisma: ReturnType<typeof createScenario>['prisma'];
  let service: ReturnType<typeof createScenario>['service'];

  beforeEach(() => {
    ({ prisma, service } = createScenario());
  });

  describe('reagendamento', () => {
    // Sábado aberto das 14h às 23h a R$ 100/h.
    const OPEN_RULES = [
      { startMinute: 840, endMinute: 1380, pricePerHour: 100 },
    ];
    const playerReservation = () => ({
      id: 'res-1',
      courtId: 'court-1',
      status: 'CONFIRMED',
      startsAt: nextSaturdayAt(14),
      endsAt: nextSaturdayAt(15),
      court: { name: 'Quadra 1' },
      player: { phone: '85999998888' },
    });
    const move = (from: number, to: number) => ({
      startsAt: nextSaturdayAt(from).toISOString(),
      endsAt: nextSaturdayAt(to).toISOString(),
    });

    beforeEach(() => {
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.priceRule.findMany.mockResolvedValue(OPEN_RULES);
      prisma.court.findFirst.mockResolvedValue({
        id: 'court-1',
        name: 'Quadra 1',
        minBookingMinutes: 60,
        maxBookingMinutes: 120,
      });
    });

    it('recalcula o preço quando o jogador remarca, mantendo cupom e equipamentos', async () => {
      prisma.reservation.findFirst
        .mockResolvedValueOnce(playerReservation())
        .mockResolvedValueOnce(null);
      prisma.reservation.findUniqueOrThrow.mockResolvedValue({
        coupon: { id: 'coupon-1' },
        equipmentItems: [{ unitPrice: 15, quantity: 2 }],
      });
      service.couponsService.computeDiscount.mockReturnValue(20);

      await service.rescheduleForPlayer('player-1', 'res-1', move(18, 20));

      expect(prisma.reservation.update.mock.calls[0][0].data).toMatchObject({
        priceSnapshot: 210,
        discountAmount: 20,
        reminderSentAt: null,
      });
    });

    it('recusa o jogador remarcar acima da duração máxima', async () => {
      prisma.reservation.findFirst.mockResolvedValueOnce(playerReservation());

      await expect(
        service.rescheduleForPlayer('player-1', 'res-1', move(16, 21)),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.reservation.update).not.toHaveBeenCalled();
    });

    it('recusa remarcar para fora do horário de funcionamento', async () => {
      prisma.reservation.findFirst.mockResolvedValueOnce(playerReservation());

      await expect(
        service.rescheduleForPlayer('player-1', 'res-1', move(8, 9)),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.reservation.update).not.toHaveBeenCalled();
    });

    it('recusa a reserva quando o cupom esgota entre a validação e a gravação', async () => {
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.$executeRaw
        .mockResolvedValueOnce(0) // trava
        .mockResolvedValueOnce(0); // cupom sem saldo
      const coupons = service.couponsService;
      coupons.validateForOrganization.mockResolvedValue({ id: 'coupon-1' });
      coupons.computeDiscount.mockReturnValue(10);

      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          ...move(14, 15),
          couponCode: 'ULTIMO',
        }),
      ).rejects.toThrow('limite de uso');

      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });

    it('reagenda uma reserva do dono quando o novo horário está livre', async () => {
      const reservation = {
        id: 'res-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        startsAt: nextSaturdayAt(14),
        endsAt: nextSaturdayAt(15),
        guestPhone: '85999998888',
        player: null,
      };
      prisma.reservation.findFirst
        .mockResolvedValueOnce(reservation)
        .mockResolvedValueOnce(null);
      prisma.reservation.findUnique.mockResolvedValue({
        id: 'res-1',
        status: 'CONFIRMED',
      });

      const newStartsAt = nextSaturdayAt(16);
      const newEndsAt = nextSaturdayAt(17);

      const result = await service.reschedule('court-1', TENANT, 'res-1', {
        startsAt: newStartsAt.toISOString(),
        endsAt: newEndsAt.toISOString(),
      });

      expect(prisma.reservation.update).toHaveBeenCalledWith({
        where: { id: 'res-1' },
        // O dono remarca sem mudar o valor; o lembrete volta a valer.
        data: {
          startsAt: newStartsAt,
          endsAt: newEndsAt,
          reminderSentAt: null,
        },
      });
      expect(result).toEqual({ id: 'res-1', status: 'CONFIRMED' });
    });

    it('rejeita reagendar pra um horário que conflita com outra reserva', async () => {
      const reservation = {
        id: 'res-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        startsAt: nextSaturdayAt(14),
        endsAt: nextSaturdayAt(15),
        guestPhone: '85999998888',
        player: null,
      };
      prisma.reservation.findFirst
        .mockResolvedValueOnce(reservation)
        .mockResolvedValueOnce({ id: 'outra-reserva' });

      await expect(
        service.reschedule('court-1', TENANT, 'res-1', {
          startsAt: nextSaturdayAt(16).toISOString(),
          endsAt: nextSaturdayAt(17).toISOString(),
        }),
      ).rejects.toThrow(ConflictException);

      expect(prisma.reservation.update).not.toHaveBeenCalled();
    });

    it('rejeita reagendar uma reserva que não está confirmada', async () => {
      prisma.reservation.findFirst.mockResolvedValueOnce({
        id: 'res-1',
        courtId: 'court-1',
        status: 'CANCELLED',
        startsAt: nextSaturdayAt(14),
        endsAt: nextSaturdayAt(15),
      });

      await expect(
        service.reschedule('court-1', TENANT, 'res-1', {
          startsAt: nextSaturdayAt(16).toISOString(),
          endsAt: nextSaturdayAt(17).toISOString(),
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejeita reagendamento do jogador a menos de 2 horas do horário atual', async () => {
      prisma.reservation.findFirst.mockResolvedValueOnce({
        id: 'res-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        startsAt: new Date(Date.now() + 30 * 60 * 1000),
        endsAt: new Date(Date.now() + 90 * 60 * 1000),
        court: { name: 'Quadra 1' },
        player: { phone: '85999998888' },
      });

      await expect(
        service.rescheduleForPlayer('player-1', 'res-1', {
          startsAt: nextSaturdayAt(16).toISOString(),
          endsAt: nextSaturdayAt(17).toISOString(),
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('permite o jogador reagendar com mais de 2 horas de antecedência e sem conflito', async () => {
      const reservation = {
        id: 'res-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        startsAt: nextSaturdayAt(14),
        endsAt: nextSaturdayAt(15),
        court: { name: 'Quadra 1' },
        player: { phone: '85999998888' },
      };
      prisma.reservation.findFirst
        .mockResolvedValueOnce(reservation)
        .mockResolvedValueOnce(null);
      prisma.reservation.findUnique.mockResolvedValue({ id: 'res-1' });

      const result = await service.rescheduleForPlayer('player-1', 'res-1', {
        startsAt: nextSaturdayAt(18).toISOString(),
        endsAt: nextSaturdayAt(19).toISOString(),
      });

      expect(result).toEqual({ id: 'res-1' });
    });
  });
});
