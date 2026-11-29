import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { StorefrontService } from './storefront.service';
import { parseThemeOverrides } from './theme/theme.util';
import { CrossTenant } from '../../shared/database/cross-tenant.decorator';

@CrossTenant()
@Controller('public/stats')
export class PublicStatsController {
  constructor(private readonly storefront: StorefrontService) {}

  @Get()
  getStats() {
    return this.storefront.getPublicStats();
  }
}

@CrossTenant()
@Controller('public/estabelecimentos')
export class PublicEstablishmentController {
  constructor(private readonly storefront: StorefrontService) {}

  @Get(':slug')
  getBySlug(@Param('slug') slug: string) {
    return this.storefront.getEstablishmentBySlug(slug);
  }

  @Get(':slug/theme')
  async getTheme(
    @Param('slug') slug: string,
    @Query() query: Record<string, unknown>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const overrides = parseThemeOverrides(query);
    const theme = await this.storefront.getThemeBySlug(slug, overrides);
    const variant = new URLSearchParams(
      Object.entries(overrides) as [string, string][],
    ).toString();
    const etag = `W/"theme-${slug}-${theme.rev}-${variant}"`;
    res.setHeader('ETag', etag);
    // Sempre revalida (ETag, resposta 304 barata): quando o dono muda a aparência, a lojinha
    // mostra a mudança no próximo carregamento, sem ficar minutos com a cor antiga em cache.
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    if (req.headers['if-none-match'] === etag) {
      res.status(304);
      return;
    }
    return theme;
  }
}
