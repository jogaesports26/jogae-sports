import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../shared/database/prisma.service';
import { ReviewsService } from '../engagement/reviews/reviews.service';

/** O que qualquer visitante pode ver de uma quadra ativa. */
@Injectable()
export class PublicCourtService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reviewsService: ReviewsService,
  ) {}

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
        establishment: {
          select: { name: true, address: true, phone: true },
        },
      },
    });

    if (!court) {
      throw new NotFoundException('Quadra não encontrada');
    }

    const { averageRating, reviewCount } =
      await this.reviewsService.getSummary(courtId);

    const { establishment, ...rest } = court;
    return {
      ...rest,
      // O nome `owner` é o que o front espera.
      owner: {
        establishmentName: establishment?.name ?? null,
        establishmentAddress: establishment?.address ?? null,
        establishmentPhone: establishment?.phone ?? null,
      },
      averageRating,
      reviewCount,
    };
  }
}
