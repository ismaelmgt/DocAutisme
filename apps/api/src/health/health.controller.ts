import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/current-user';
import { PrismaService } from '../common/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async check(): Promise<{ status: string; database: string; postgis: string | null }> {
    let database = 'down';
    let postgis: string | null = null;

    try {
      const rows =
        await this.prisma.$queryRaw<{ postgis_version: string }[]>`SELECT postgis_version()`;
      database = 'up';
      postgis = rows[0]?.postgis_version ?? null;
    } catch {
      database = 'down';
    }

    return { status: database === 'up' ? 'ok' : 'degraded', database, postgis };
  }
}
