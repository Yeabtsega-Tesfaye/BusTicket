import { Controller, Get, HttpStatus } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/auth.decorators';
import { DomainException } from '../common/exceptions/domain.exception';
import { DatabaseService } from '../database/database.service';

export interface HealthCheckResponse {
  status: 'ok';
  service: string;
  database: {
    status: 'up';
    latencyMs: number;
  };
  timestampUtc: string;
}

@ApiTags('0. System Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Verifies API process liveness and PostgreSQL connectivity.
   */
  @Get()
  @ApiOperation({
    summary: 'Verify API and PostgreSQL readiness',
  })
  @ApiOkResponse({
    description: 'API and database are reachable.',
  })
  async checkHealth(): Promise<HealthCheckResponse> {
    try {
      const dbStatus = await this.databaseService.ping();
      return {
        status: 'ok',
        service: 'busticket-ethiopia-backend',
        database: {
          status: 'up',
          latencyMs: dbStatus.latencyMs,
        },
        timestampUtc: new Date().toISOString(),
      };
    } catch {
      throw new DomainException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'DATABASE_UNAVAILABLE',
        'PostgreSQL database connectivity check failed.',
      );
    }
  }
}
