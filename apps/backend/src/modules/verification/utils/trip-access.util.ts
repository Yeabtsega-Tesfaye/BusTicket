import { HttpStatus } from '@nestjs/common';
import type { Kysely, Selectable, Transaction } from 'kysely';
import type { AuthenticatedUser } from '../../../common/decorators/auth.decorators';
import { DomainException } from '../../../common/exceptions/domain.exception';
import type { Database, TripsTable } from '../../../database/database.types';

/**
 * Ensures the caller (`OPERATOR_MANAGER` or assigned `OPERATOR_STAFF`) belongs to the trip's owning operator
 * and has active boarding assignment privileges (`BR-005`, `BR-056`, `FR-017`).
 */
export async function assertVerifierCanAccessTrip(
  executor: Kysely<Database> | Transaction<Database>,
  user: AuthenticatedUser,
  tripId: string,
  options: { crossTenantStatus?: HttpStatus } = {},
): Promise<Selectable<TripsTable>> {
  const operatorId = user.operatorId;
  if (!operatorId) {
    throw new DomainException(
      HttpStatus.FORBIDDEN,
      'CROSS_TENANT_ACCESS',
      'Verifier must belong to an operator organization.',
    );
  }

  const trip = await executor
    .selectFrom('trips')
    .selectAll()
    .where('id', '=', tripId)
    .executeTakeFirst();

  if (!trip || trip.operator_id !== operatorId) {
    const status = options.crossTenantStatus ?? HttpStatus.NOT_FOUND;
    const code =
      status === HttpStatus.FORBIDDEN ? 'FORBIDDEN' : 'TRIP_NOT_FOUND';
    throw new DomainException(
      status,
      code,
      status === HttpStatus.FORBIDDEN
        ? 'Trip does not belong to your operator organization.'
        : 'Trip not found.',
    );
  }

  if (user.role === 'OPERATOR_STAFF') {
    const assignment = await executor
      .selectFrom('staff_trip_assignments')
      .select('id')
      .where('trip_id', '=', trip.id)
      .where('staff_user_id', '=', user.sub)
      .where('operator_id', '=', operatorId)
      .where('is_active', '=', true)
      .executeTakeFirst();

    if (!assignment) {
      throw new DomainException(
        HttpStatus.FORBIDDEN,
        'STAFF_NOT_ASSIGNED_TO_TRIP',
        'You are not actively assigned to verify tickets for this trip.',
      );
    }
  }

  return trip;
}
