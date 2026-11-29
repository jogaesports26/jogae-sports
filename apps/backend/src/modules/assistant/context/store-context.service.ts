import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service';
import { openingHoursLines, priceTierLines } from './store-format';

/** O bloco de dados públicos do estabelecimento que acompanha as instruções do assistente. */
@Injectable()
export class StoreContextService {
  private readonly logger = new Logger(StoreContextService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Dados públicos do estabelecimento (da página em que o jogador está) para o assistente não inventar. */
  async describe(slug?: string): Promise<string> {
    if (!slug) return '';
    try {
      const store = await this.prisma.establishment.findUnique({
        where: { slug },
        select: {
          name: true,
          phone: true,
          address: true,
          aboutDescription: true,
          amenities: true,
          instructors: { where: { active: true }, select: { name: true } },
          organization: {
            select: {
              coupons: {
                where: { active: true },
                select: { id: true },
                take: 1,
              },
            },
          },
          equipment: {
            where: { active: true },
            select: { name: true, pricePerUnit: true },
          },
          courts: {
            where: { active: true },
            select: {
              name: true,
              sport: true,
              surfaceType: true,
              hasLighting: true,
              priceRules: {
                select: {
                  dayOfWeek: true,
                  startMinute: true,
                  endMinute: true,
                  pricePerHour: true,
                },
              },
            },
          },
        },
      });
      if (!store) return '';
      const courts = store.courts.map((c) => {
        const prices = c.priceRules.map((r) => Number(r.pricePerHour));
        const price = prices.length
          ? ` | R$ ${Math.min(...prices).toFixed(2)}${
              Math.max(...prices) > Math.min(...prices)
                ? ` a R$ ${Math.max(...prices).toFixed(2)}`
                : ''
            } por hora`
          : '';
        const tiers = priceTierLines(c.priceRules);
        return `- ${c.name} | ${c.sport} | piso ${c.surfaceType}${c.hasLighting ? ' | com iluminação' : ''}${price}${
          tiers.length ? ` (faixas: ${tiers.join('; ')})` : ''
        }`;
      });
      const hours = openingHoursLines(
        store.courts.flatMap((c) => c.priceRules),
      );
      const instructors = (store.instructors ?? []).map((i) => i.name);
      const equipment = (store.equipment ?? []).map(
        (e) => `${e.name} (R$ ${Number(e.pricePerUnit).toFixed(2)})`,
      );
      return [
        '',
        'DADOS DO ESTABELECIMENTO (única fonte para quadras, preços e contato):',
        `Nome: ${store.name ?? 'não informado'}`,
        `Endereço: ${store.address ?? 'não informado'}`,
        `Telefone: ${store.phone ?? 'não informado'}`,
        store.aboutDescription ? `Sobre: ${store.aboutDescription}` : '',
        store.amenities.length
          ? `Comodidades: ${store.amenities.join(', ')}`
          : '',
        hours.length
          ? `Horário de funcionamento (quadras):\n${hours.join('\n')}`
          : '',
        (store.organization?.coupons ?? []).length
          ? 'Cupons de desconto: há cupons ativos; os códigos são divulgados pelo estabelecimento (nunca cite um código).'
          : '',
        instructors.length
          ? `Instrutores disponíveis para aula: ${instructors.join(', ')}`
          : '',
        equipment.length
          ? `Equipamentos para alugar: ${equipment.join(', ')}`
          : 'Equipamentos para alugar: nenhum cadastrado na página (confirmar com o estabelecimento).',
        courts.length
          ? `Quadras:\n${courts.join('\n')}`
          : 'Quadras: nenhuma ativa.',
      ]
        .filter(Boolean)
        .join('\n');
    } catch (error) {
      this.logger.warn(
        'Não foi possível carregar o contexto do chat',
        error as Error,
      );
      return '';
    }
  }
}
