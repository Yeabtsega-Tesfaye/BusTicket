import { HttpStatus, Injectable } from '@nestjs/common';
import { DomainException } from '../../common/exceptions/domain.exception';
import {
  DEFAULT_PLATFORM_POLICY,
  PlatformPolicyService,
  type PlatformPolicyValues,
} from '../../common/services/platform-policy.service';
import { DatabaseService } from '../../database/database.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  toPlatformPoliciesDto,
  type PlatformPoliciesDto,
  type UpdatePlatformPoliciesDto,
} from './dto/admin-policies.dto';

/**
 * Manages global `platform_policy_configs` reads and transactional updates (`FR-097`, `FR-099`).
 */
@Injectable()
export class AdminPoliciesService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly platformPolicyService: PlatformPolicyService,
    private readonly auditLogService: AuditLogService,
  ) {}

  /**
   * Returns active platform policy thresholds (falling back cleanly to locked v1.0 defaults if unseeded).
   */
  async getPolicies(): Promise<PlatformPoliciesDto> {
    const policy = await this.platformPolicyService.getPolicy();
    return toPlatformPoliciesDto(policy);
  }

  /**
   * Updates one or more platform policy fields atomically while preserving `chk_policy_bounds` and recording an audit trail.
   */
  async updatePolicies(
    adminId: string,
    dto: UpdatePlatformPoliciesDto,
    ipAddress?: string | null,
  ): Promise<PlatformPoliciesDto> {
    const hasAnyField =
      dto.seatHoldDurationMinutes !== undefined ||
      dto.maxPassengersPerBooking !== undefined ||
      dto.bookingCutoffMinutes !== undefined ||
      dto.cancellationDeadlineHours !== undefined ||
      dto.fullRefundHours !== undefined ||
      dto.partialRefundPercent !== undefined;

    if (!hasAnyField) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'At least one policy field must be provided.',
      );
    }

    return this.databaseService.withTransaction(async (trx) => {
      const existingRow = await trx
        .selectFrom('platform_policy_configs')
        .selectAll()
        .where('is_active', '=', true)
        .forUpdate()
        .executeTakeFirst();

      const currentPolicy: PlatformPolicyValues = existingRow
        ? {
            seatHoldMinutes: existingRow.seat_hold_minutes,
            maxPassengersPerBooking: existingRow.max_passengers_per_booking,
            bookingCutoffMinutes: existingRow.booking_cutoff_minutes,
            cancellationDeadlineHours: existingRow.cancellation_deadline_hours,
            fullRefundHours: existingRow.full_refund_hours,
            partialRefundPercent: existingRow.partial_refund_percent,
          }
        : { ...DEFAULT_PLATFORM_POLICY };

      const nextPolicy: PlatformPolicyValues = {
        seatHoldMinutes:
          dto.seatHoldDurationMinutes ?? currentPolicy.seatHoldMinutes,
        maxPassengersPerBooking:
          dto.maxPassengersPerBooking ?? currentPolicy.maxPassengersPerBooking,
        bookingCutoffMinutes:
          dto.bookingCutoffMinutes ?? currentPolicy.bookingCutoffMinutes,
        cancellationDeadlineHours:
          dto.cancellationDeadlineHours ??
          currentPolicy.cancellationDeadlineHours,
        fullRefundHours: dto.fullRefundHours ?? currentPolicy.fullRefundHours,
        partialRefundPercent:
          dto.partialRefundPercent ?? currentPolicy.partialRefundPercent,
      };

      if (nextPolicy.fullRefundHours < nextPolicy.cancellationDeadlineHours) {
        throw new DomainException(
          HttpStatus.BAD_REQUEST,
          'INVALID_POLICY_CONFIGURATION',
          'fullRefundHours must be greater than or equal to cancellationDeadlineHours.',
        );
      }

      const now = new Date();
      if (existingRow) {
        await trx
          .updateTable('platform_policy_configs')
          .set({
            seat_hold_minutes: nextPolicy.seatHoldMinutes,
            max_passengers_per_booking: nextPolicy.maxPassengersPerBooking,
            booking_cutoff_minutes: nextPolicy.bookingCutoffMinutes,
            cancellation_deadline_hours: nextPolicy.cancellationDeadlineHours,
            full_refund_hours: nextPolicy.fullRefundHours,
            partial_refund_percent: nextPolicy.partialRefundPercent,
            updated_by_admin_id: adminId,
            updated_at_utc: now,
          })
          .where('id', '=', existingRow.id)
          .execute();
      } else {
        await trx
          .insertInto('platform_policy_configs')
          .values({
            seat_hold_minutes: nextPolicy.seatHoldMinutes,
            max_passengers_per_booking: nextPolicy.maxPassengersPerBooking,
            booking_cutoff_minutes: nextPolicy.bookingCutoffMinutes,
            cancellation_deadline_hours: nextPolicy.cancellationDeadlineHours,
            full_refund_hours: nextPolicy.fullRefundHours,
            partial_refund_percent: nextPolicy.partialRefundPercent,
            is_active: true,
            updated_by_admin_id: adminId,
            updated_at_utc: now,
          })
          .execute();
      }

      await this.auditLogService.record(
        {
          actorId: adminId,
          actorRole: 'SYSTEM_ADMIN',
          actionType: 'PLATFORM_POLICY_UPDATED',
          targetEntityType: 'PlatformPolicyConfig',
          targetEntityId: existingRow?.id ?? null,
          ipAddress,
          metadata: {
            previousPolicy: toPlatformPoliciesDto(currentPolicy),
            updatedPolicy: toPlatformPoliciesDto(nextPolicy),
          },
        },
        trx,
      );

      return toPlatformPoliciesDto(nextPolicy);
    });
  }
}
