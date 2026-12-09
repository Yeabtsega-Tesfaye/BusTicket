import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentUser,
  Roles,
  TenantScoped,
  type AuthenticatedUser,
} from '../../common/decorators/auth.decorators';
import type { TripSummaryDto } from '../trips/dto/trips.dto';
import {
  VerifyTicketDto,
  type VerifyTicketResponseDto,
} from './dto/verification.dto';
import { VerificationService } from './verification.service';

@ApiTags('16. QR Verification')
@ApiBearerAuth('BearerAuth')
@Roles('OPERATOR_STAFF', 'OPERATOR_MANAGER')
@TenantScoped()
@Controller('verification')
export class VerificationController {
  constructor(private readonly verificationService: VerificationService) {}

  /**
   * Lists trips assigned actively to Operator Staff (or published/departed own trips for Manager) (`FR-017`, `FR-070`).
   */
  @Get('assigned-trips')
  @ApiOperation({
    summary:
      'List active trips assigned to authenticated staff or own operator trips for manager',
  })
  @ApiOkResponse({ description: 'Assigned trips eligible for verification.' })
  async listAssignedTrips(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ data: TripSummaryDto[] }> {
    return this.verificationService.listAssignedTrips(user);
  }

  /**
   * Verifies a passenger Ed25519 QR payload or manual ticketId online (`FR-068`..`FR-073`, `SD-12`).
   */
  @Post('trips/:tripId/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Verify passenger QR code or manual Ticket ID online and mark ACTIVE ticket USED',
  })
  @ApiOkResponse({ description: 'Verification outcome recorded.' })
  async verifyTicketOnline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tripId', new ParseUUIDPipe()) tripId: string,
    @Body() dto: VerifyTicketDto,
  ): Promise<VerifyTicketResponseDto> {
    return this.verificationService.verifyTicketOnline(user, tripId, dto);
  }
}
