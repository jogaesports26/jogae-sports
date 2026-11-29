import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../shared/database/prisma.service';
import { ReviewsService } from '../engagement/reviews/reviews.service';
import {
  defaultTheme,
  resolveTheme,
  type StoredTheme,
  type ThemeInput,
} from './theme/theme.util';

export interface PublicStats {
  establishments: number;
  courts: number;
  reservations: number;
}

@Injectable()
export class StorefrontService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reviewsService: ReviewsService,
  ) {}

  /** Números reais da plataforma pra landing (só contagens, nada identificável). Cache curto em memória. */
  private statsCache: { at: number; value: PublicStats } | null = null;

  async getPublicStats(): Promise<PublicStats> {
    const now = Date.now();
    if (this.statsCache && now - this.statsCache.at < 5 * 60 * 1000) {
      return this.statsCache.value;
    }
    const [establishments, courts, reservations] = await Promise.all([
      this.prisma.establishment.count({ where: { slug: { not: null } } }),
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
    const unit = await this.prisma.establishment.findUnique({
      where: { slug },
      select: {
        name: true,
        aboutDescription: true,
        coverPhotoUrl: true,
        theme: true,
      },
    });
    if (!unit) {
      throw new NotFoundException('Estabelecimento não encontrado');
    }
    const stored = (unit.theme as StoredTheme | null) ?? defaultTheme();
    const hasOverrides = Object.keys(overrides).length > 0;
    // Embed com parâmetros: recalcula em cima do tema da unidade (cores novas descartam as do preset).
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
      name: unit.name,
      description: unit.aboutDescription,
      coverUrl: theme.coverUrl ?? unit.coverPhotoUrl,
      logoUrl: theme.logoUrl ?? null,
      themeColor: theme.resolved.themeColor,
      cssVars: theme.resolved.cssVars,
      cssVarsDark:
        theme.resolved.cssVarsDark ?? resolveTheme(theme).cssVarsDark,
    };
  }

  async getEstablishmentBySlug(slug: string) {
    const unit = await this.prisma.establishment.findUnique({
      where: { slug },
      select: {
        name: true,
        address: true,
        phone: true,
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

    if (!unit) {
      throw new NotFoundException('Estabelecimento não encontrado');
    }

    const ratingByCourtId = await this.reviewsService.getSummaryForCourts(
      unit.courts.map((c) => c.id),
    );

    return {
      establishmentName: unit.name,
      establishmentAddress: unit.address,
      establishmentPhone: unit.phone,
      aboutDescription: unit.aboutDescription,
      coverPhotoUrl: unit.coverPhotoUrl,
      amenities: unit.amenities,
      theme: (unit.theme as StoredTheme | null) ?? defaultTheme(),
      courts: unit.courts.map((court) => {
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
}
