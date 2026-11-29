import { BadRequestException } from '@nestjs/common';
import {
  TENANT,
  createScenario,
  nextSaturdayAt,
  SATURDAY_RULES,
  couponRedemptions,
} from '../testing/booking-fixture';

describe('Reservas: cupom e equipamento', () => {
  let prisma: ReturnType<typeof createScenario>['prisma'];
  let service: ReturnType<typeof createScenario>['service'];

  beforeEach(() => {
    ({ prisma, service } = createScenario());
  });

  describe('cupom de desconto', () => {
    let couponsService: {
      validateForOrganization: jest.Mock;
      validateForCourt: jest.Mock;
      computeDiscount: jest.Mock;
    };

    beforeEach(() => {
      couponsService = service.couponsService;
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.reservation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'res-1', ...data }),
      );
    });

    it('aplica um cupom válido e registra o desconto na reserva', async () => {
      const coupon = {
        id: 'coupon-1',
        discountType: 'FIXED',
        discountValue: 20,
      };
      couponsService.validateForOrganization.mockResolvedValue(coupon);
      couponsService.computeDiscount.mockReturnValue(20);

      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(16).toISOString(),
        couponCode: 'PROMO20',
      });

      expect(couponsService.validateForOrganization).toHaveBeenCalledWith(
        'org-1',
        'PROMO20',
      );
      expect(couponsService.computeDiscount).toHaveBeenCalledWith(coupon, 180);
      expect(result.priceSnapshot).toBe(160);
      expect(result.couponId).toBe('coupon-1');
      expect(result.discountAmount).toBe(20);
      expect(couponRedemptions(prisma)).toEqual(['coupon-1']);
    });

    it('cria a reserva sem cupom quando nenhum código é informado', async () => {
      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(16).toISOString(),
      });

      expect(couponsService.validateForOrganization).not.toHaveBeenCalled();
      expect(couponRedemptions(prisma)).toEqual([]);
      expect(result.priceSnapshot).toBe(180);
      expect(result.couponId).toBeUndefined();
    });

    it('rejeita quando o cupom informado é inválido/expirado/esgotado', async () => {
      couponsService.validateForOrganization.mockRejectedValue(
        new BadRequestException('Esse cupom expirou'),
      );

      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          startsAt: nextSaturdayAt(14).toISOString(),
          endsAt: nextSaturdayAt(16).toISOString(),
          couponCode: 'VENCIDO',
        } as any),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.reservation.create).not.toHaveBeenCalled();
      expect(couponRedemptions(prisma)).toEqual([]);
    });

    it('aplica um cupom válido em createForPlayer e incrementa o uso', async () => {
      prisma.court.findFirst.mockResolvedValue({
        id: 'court-1',
        name: 'Quadra 1',
        sport: 'FUTSAL',
        surfaceType: 'QUADRA_POLIESPORTIVA',
        hasLighting: true,
        photoUrls: [],
        owner: {},
      });
      prisma.player.findUnique.mockResolvedValue({
        id: 'player-1',
        phone: '85999990000',
      });
      const coupon = {
        id: 'coupon-2',
        discountType: 'PERCENT',
        discountValue: 10,
      };
      couponsService.validateForCourt.mockResolvedValue(coupon);
      couponsService.computeDiscount.mockReturnValue(18);

      const result = await service.createForPlayer(
        'court-1',
        'player-1',
        nextSaturdayAt(14).toISOString(),
        nextSaturdayAt(16).toISOString(),
        'PROMO10',
      );

      expect(couponsService.validateForCourt).toHaveBeenCalledWith(
        'court-1',
        'PROMO10',
      );
      expect(result.priceSnapshot).toBe(162);
      expect(result.couponId).toBe('coupon-2');
      expect(couponRedemptions(prisma)).toEqual(['coupon-2']);
    });
  });

  describe('aluguel de equipamento', () => {
    let equipmentService: {
      resolveForEstablishment: jest.Mock;
      resolveForCourt: jest.Mock;
    };

    beforeEach(() => {
      equipmentService = service.equipmentService;
      prisma.priceRule.findMany.mockResolvedValue(SATURDAY_RULES);
      prisma.reservation.findFirst.mockResolvedValue(null);
      prisma.maintenanceBlock.findFirst.mockResolvedValue(null);
      prisma.reservation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'res-1', ...data }),
      );
    });

    it('soma o valor dos itens de equipamento ao preço da reserva', async () => {
      const records = [
        { equipmentId: 'eq-1', name: 'Colete', unitPrice: 10, quantity: 2 },
      ];
      equipmentService.resolveForEstablishment.mockResolvedValue({
        total: 20,
        records,
      });

      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(16).toISOString(),
        equipmentItems: [{ equipmentId: 'eq-1', quantity: 2 }],
      });

      expect(equipmentService.resolveForEstablishment).toHaveBeenCalledWith(
        'est-1',
        [{ equipmentId: 'eq-1', quantity: 2 }],
        'court-1',
      );
      expect(result.priceSnapshot).toBe(200);
      expect(result.equipmentItems).toEqual({ create: records });
    });

    it('cria a reserva sem itens quando nenhum equipamento é informado', async () => {
      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(16).toISOString(),
      });

      expect(equipmentService.resolveForEstablishment).toHaveBeenCalledWith(
        'est-1',
        undefined,
        'court-1',
      );
      expect(result.priceSnapshot).toBe(180);
      expect(result.equipmentItems).toEqual({ create: [] });
    });

    it('aplica cupom e equipamento juntos — desconto só no preço da quadra', async () => {
      const couponsService = service.couponsService as {
        validateForOrganization: jest.Mock;
        computeDiscount: jest.Mock;
      };
      const coupon = {
        id: 'coupon-1',
        discountType: 'FIXED',
        discountValue: 20,
      };
      couponsService.validateForOrganization.mockResolvedValue(coupon);
      couponsService.computeDiscount.mockReturnValue(20);
      equipmentService.resolveForEstablishment.mockResolvedValue({
        total: 15,
        records: [
          { equipmentId: 'eq-1', name: 'Bola', unitPrice: 15, quantity: 1 },
        ],
      });

      const result = await service.create('court-1', TENANT, {
        guestName: 'Cliente Teste',
        guestPhone: '85999998888',
        startsAt: nextSaturdayAt(14).toISOString(),
        endsAt: nextSaturdayAt(16).toISOString(),
        couponCode: 'PROMO20',
        equipmentItems: [{ equipmentId: 'eq-1', quantity: 1 }],
      });

      // 180 (quadra) - 20 (desconto) + 15 (equipamento, sem desconto) = 175
      expect(result.priceSnapshot).toBe(175);
    });

    it('rejeita quando o item de equipamento é inválido ou indisponível', async () => {
      equipmentService.resolveForEstablishment.mockRejectedValue(
        new BadRequestException('Equipamento não encontrado ou indisponível'),
      );

      await expect(
        service.create('court-1', TENANT, {
          guestName: 'Cliente Teste',
          guestPhone: '85999998888',
          startsAt: nextSaturdayAt(14).toISOString(),
          endsAt: nextSaturdayAt(16).toISOString(),
          equipmentItems: [{ equipmentId: 'eq-inexistente', quantity: 1 }],
        } as any),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.reservation.create).not.toHaveBeenCalled();
    });

    it('aplica equipamento em createForPlayer', async () => {
      prisma.court.findFirst.mockResolvedValue({
        id: 'court-1',
        name: 'Quadra 1',
        sport: 'FUTSAL',
        surfaceType: 'QUADRA_POLIESPORTIVA',
        hasLighting: true,
        photoUrls: [],
        owner: {},
      });
      prisma.player.findUnique.mockResolvedValue({
        id: 'player-1',
        phone: '85999990000',
      });
      equipmentService.resolveForCourt.mockResolvedValue({
        total: 10,
        records: [
          { equipmentId: 'eq-1', name: 'Colete', unitPrice: 10, quantity: 1 },
        ],
      });

      const result = await service.createForPlayer(
        'court-1',
        'player-1',
        nextSaturdayAt(14).toISOString(),
        nextSaturdayAt(16).toISOString(),
        undefined,
        [{ equipmentId: 'eq-1', quantity: 1 }],
      );

      expect(equipmentService.resolveForCourt).toHaveBeenCalledWith('court-1', [
        { equipmentId: 'eq-1', quantity: 1 },
      ]);
      expect(result.priceSnapshot).toBe(190);
    });
  });
});
