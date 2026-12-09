import { createPrivateKey, sign } from 'node:crypto';
import * as argon2 from 'argon2';
import 'dotenv/config';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import type { Database } from './database.types';

function signDevTicketQr(
  privatePemRaw: string,
  claims: {
    v: 1;
    tid: string;
    bid: string;
    trp: string;
    oid: string;
    st: string;
    dt: string;
    iss: string;
  },
): { qrPayload: string; qrSignature: string; signedQrPayload: string } {
  const privatePem = privatePemRaw.replace(/\\n/g, '\n').trim();
  const privateKey = createPrivateKey({ key: privatePem, format: 'pem' });
  const qrPayload = Buffer.from(JSON.stringify(claims), 'utf8').toString(
    'base64url',
  );
  const qrSignature = sign(null, Buffer.from(qrPayload, 'utf8'), privateKey).toString(
    'base64url',
  );
  return {
    qrPayload,
    qrSignature,
    signedQrPayload: `${qrPayload}.${qrSignature}`,
  };
}

async function ensureUser(
  db: Kysely<Database>,
  params: {
    email: string;
    phone: string;
    fullName: string;
    role: 'SYSTEM_ADMIN' | 'OPERATOR_MANAGER' | 'OPERATOR_STAFF' | 'PASSENGER';
    operatorId: string | null;
    passwordHash: string;
  },
): Promise<string> {
  const existing = await db
    .selectFrom('users')
    .select('id')
    .where('email', '=', params.email)
    .executeTakeFirst();

  if (existing) {
    await db
      .updateTable('users')
      .set({
        password_hash: params.passwordHash,
        status: 'ACTIVE',
        operator_id: params.operatorId,
        full_name: params.fullName,
        updated_at_utc: new Date(),
      })
      .where('id', '=', existing.id)
      .execute();
    return existing.id;
  }

  const inserted = await db
    .insertInto('users')
    .values({
      operator_id: params.operatorId,
      full_name: params.fullName,
      email: params.email,
      phone_number: params.phone,
      password_hash: params.passwordHash,
      role: params.role,
      status: 'ACTIVE',
      preferred_language: 'en',
    })
    .returning('id')
    .executeTakeFirstOrThrow();

  if (params.role === 'PASSENGER') {
    await db
      .insertInto('passenger_profiles')
      .values({ user_id: inserted.id })
      .onConflict((oc) => oc.column('user_id').doNothing())
      .execute();
  }

  return inserted.id;
}

async function ensureLocation(
  db: Kysely<Database>,
  loc: {
    nameEn: string;
    nameAm: string;
    region: string;
    terminalNameEn: string;
    terminalNameAm: string;
  },
): Promise<string> {
  const existing = await db
    .selectFrom('locations')
    .select('id')
    .where('name_en', '=', loc.nameEn)
    .where('terminal_name_en', '=', loc.terminalNameEn)
    .executeTakeFirst();

  if (existing) {
    return existing.id;
  }

  const inserted = await db
    .insertInto('locations')
    .values({
      name_en: loc.nameEn,
      name_am: loc.nameAm,
      region: loc.region,
      terminal_name_en: loc.terminalNameEn,
      terminal_name_am: loc.terminalNameAm,
      is_active: true,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return inserted.id;
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  const privatePem = process.env.ED25519_PRIVATE_KEY_PEM ?? '';
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required in environment.');
  }
  if (!privatePem) {
    throw new Error(
      'ED25519_PRIVATE_KEY_PEM must be set in .env to sign demo QR tickets consistently.',
    );
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const db = new Kysely<Database>({
    dialect: new PostgresDialect({ pool }),
  });

  try {
    const [adminHash, managerHash, staffHash, paxHash] = await Promise.all([
      argon2.hash('AdminPass#2026', { type: argon2.argon2id }),
      argon2.hash('ManagerPass#2026', { type: argon2.argon2id }),
      argon2.hash('StaffPass#2026', { type: argon2.argon2id }),
      argon2.hash('PassPass#2026', { type: argon2.argon2id }),
    ]);

    const adminId = await ensureUser(db, {
      email: 'admin@busticket.et',
      phone: '+251911000001',
      fullName: 'Abebe Demo Admin',
      role: 'SYSTEM_ADMIN',
      operatorId: null,
      passwordHash: adminHash,
    });

    const addisId = await ensureLocation(db, {
      nameEn: 'Addis Ababa',
      nameAm: 'አዲስ አበባ',
      region: 'Addis Ababa',
      terminalNameEn: 'Lamberet Demo Terminal',
      terminalNameAm: 'ላምበረት ሙከራ መናኸሪያ',
    });
    const hawassaId = await ensureLocation(db, {
      nameEn: 'Hawassa',
      nameAm: 'ሀዋሳ',
      region: 'Sidama',
      terminalNameEn: 'Hawassa Main Demo Terminal',
      terminalNameAm: 'ሀዋሳ ዋና ሙከራ መናኸሪያ',
    });
    await ensureLocation(db, {
      nameEn: 'Bahir Dar',
      nameAm: 'ባህር ዳር',
      region: 'Amhara',
      terminalNameEn: 'Bahir Dar Demo Station',
      terminalNameAm: 'ባህር ዳር ሙከራ መናኸሪያ',
    });

    let operator = await db
      .selectFrom('operators')
      .selectAll()
      .where('license_number', '=', 'LIC-DEMO-001')
      .executeTakeFirst();

    if (!operator) {
      operator = await db
        .insertInto('operators')
        .values({
          legal_name: 'Selam Demo Bus Line',
          license_number: 'LIC-DEMO-001',
          contact_email: 'contact@selam.et',
          contact_phone: '+251911000010',
          headquarters_address: 'Bole Sub-City, Addis Ababa',
          status: 'APPROVED',
          approved_by_admin_id: adminId,
          approved_at_utc: new Date(),
        })
        .returningAll()
        .executeTakeFirstOrThrow();
    }

    const pendingOp = await db
      .selectFrom('operators')
      .select('id')
      .where('license_number', '=', 'LIC-DEMO-PEND-002')
      .executeTakeFirst();

    if (!pendingOp) {
      await db
        .insertInto('operators')
        .values({
          legal_name: 'Abyssinia Express Demo',
          license_number: 'LIC-DEMO-PEND-002',
          contact_email: 'apply@abyssinia.et',
          contact_phone: '+251911000020',
          headquarters_address: 'Mexico Square, Addis Ababa',
          status: 'PENDING_APPROVAL',
        })
        .execute();
    }

    const managerId = await ensureUser(db, {
      email: 'manager@selam.et',
      phone: '+251911000002',
      fullName: 'Selam Demo Manager',
      role: 'OPERATOR_MANAGER',
      operatorId: operator.id,
      passwordHash: managerHash,
    });

    const staffId = await ensureUser(db, {
      email: 'staff@selam.et',
      phone: '+251911000003',
      fullName: 'Kebede Boarding Verifier',
      role: 'OPERATOR_STAFF',
      operatorId: operator.id,
      passwordHash: staffHash,
    });

    const passengerId = await ensureUser(db, {
      email: 'passenger@busticket.et',
      phone: '+251911000004',
      fullName: 'Mekdes Demo Traveler',
      role: 'PASSENGER',
      operatorId: null,
      passwordHash: paxHash,
    });

    let bus = await db
      .selectFrom('buses')
      .selectAll()
      .where('operator_id', '=', operator.id)
      .where('plate_number', '=', 'ET-DEMO-101')
      .executeTakeFirst();

    if (!bus) {
      bus = await db
        .insertInto('buses')
        .values({
          operator_id: operator.id,
          plate_number: 'ET-DEMO-101',
          model: 'Yutong ZK6122H9 VIP',
          bus_class: 'VIP',
          total_capacity: 12,
          grid_rows: 7,
          grid_columns: 3,
          status: 'ACTIVE',
        })
        .returningAll()
        .executeTakeFirstOrThrow();

      const cells: Array<{
        bus_id: string;
        row_number: number;
        col_number: number;
        cell_type: 'SEAT' | 'AISLE' | 'DRIVER';
        seat_label: string | null;
        position_type: 'WINDOW' | null;
      }> = [
        {
          bus_id: bus.id,
          row_number: 1,
          col_number: 1,
          cell_type: 'DRIVER',
          seat_label: null,
          position_type: null,
        },
        {
          bus_id: bus.id,
          row_number: 1,
          col_number: 2,
          cell_type: 'AISLE',
          seat_label: null,
          position_type: null,
        },
        {
          bus_id: bus.id,
          row_number: 1,
          col_number: 3,
          cell_type: 'AISLE',
          seat_label: null,
          position_type: null,
        },
      ];

      for (let i = 1; i <= 6; i += 1) {
        const row = i + 1;
        cells.push(
          {
            bus_id: bus.id,
            row_number: row,
            col_number: 1,
            cell_type: 'SEAT',
            seat_label: `${i}A`,
            position_type: 'WINDOW',
          },
          {
            bus_id: bus.id,
            row_number: row,
            col_number: 2,
            cell_type: 'AISLE',
            seat_label: null,
            position_type: null,
          },
          {
            bus_id: bus.id,
            row_number: row,
            col_number: 3,
            cell_type: 'SEAT',
            seat_label: `${i}B`,
            position_type: 'WINDOW',
          },
        );
      }

      await db.insertInto('bus_seat_templates').values(cells).execute();
    }

    let route = await db
      .selectFrom('direct_routes')
      .selectAll()
      .where('operator_id', '=', operator.id)
      .where('origin_location_id', '=', addisId)
      .where('destination_location_id', '=', hawassaId)
      .executeTakeFirst();

    if (!route) {
      route = await db
        .insertInto('direct_routes')
        .values({
          operator_id: operator.id,
          origin_location_id: addisId,
          destination_location_id: hawassaId,
          estimated_duration_min: 240,
          distance_km: '275.00',
          is_active: true,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
    }

    let trip = await db
      .selectFrom('trips')
      .selectAll()
      .where('operator_id', '=', operator.id)
      .where('route_id', '=', route.id)
      .where('bus_id', '=', bus.id)
      .where('status', '=', 'PUBLISHED')
      .orderBy('created_at_utc', 'desc')
      .executeTakeFirst();

    const seatTemplates = await db
      .selectFrom('bus_seat_templates')
      .select(['id', 'seat_label'])
      .where('bus_id', '=', bus.id)
      .where('cell_type', '=', 'SEAT')
      .orderBy('seat_label', 'asc')
      .execute();

    if (!trip) {
      const depUtc = new Date(Date.now() + 72 * 60 * 60 * 1000);
      const arrUtc = new Date(depUtc.getTime() + 4 * 60 * 60 * 1000);
      trip = await db
        .insertInto('trips')
        .values({
          operator_id: operator.id,
          route_id: route.id,
          bus_id: bus.id,
          departure_time_utc: depUtc,
          estimated_arrival_time_utc: arrUtc,
          base_fare_etb: '650.00',
          status: 'PUBLISHED',
        })
        .returningAll()
        .executeTakeFirstOrThrow();
    }

    const existingInvCount = await db
      .selectFrom('trip_seat_inventory')
      .select((eb) => eb.fn.count<string>('id').as('total'))
      .where('trip_id', '=', trip.id)
      .executeTakeFirstOrThrow();

    if (Number(existingInvCount.total) === 0) {
      await db
        .insertInto('trip_seat_inventory')
        .values(
          seatTemplates.map((tmpl) => ({
            trip_id: trip.id,
            seat_template_id: tmpl.id,
            seat_label: tmpl.seat_label!,
            status: 'AVAILABLE' as const,
          })),
        )
        .execute();
    }

    const activeAssign = await db
      .selectFrom('staff_trip_assignments')
      .select('id')
      .where('trip_id', '=', trip.id)
      .where('staff_user_id', '=', staffId)
      .where('is_active', '=', true)
      .executeTakeFirst();

    if (!activeAssign) {
      await db
        .insertInto('staff_trip_assignments')
        .values({
          trip_id: trip.id,
          staff_user_id: staffId,
          operator_id: operator.id,
          assigned_by_manager_id: managerId,
          is_active: true,
        })
        .execute();
    }

    const demoBooking = await db
      .selectFrom('bookings')
      .select('id')
      .where('booking_reference', '=', 'BTE-DEMO-001')
      .executeTakeFirst();

    let ticketCode = 'TKT-DEMO-0001';
    let signedQrToken = '';

    if (!demoBooking) {
      const seat1A = await db
        .selectFrom('trip_seat_inventory')
        .selectAll()
        .where('trip_id', '=', trip.id)
        .where('seat_label', '=', '1A')
        .executeTakeFirstOrThrow();

      await db
        .updateTable('trip_seat_inventory')
        .set({ status: 'BOOKED' })
        .where('id', '=', seat1A.id)
        .execute();

      const now = new Date();
      const insertedBooking = await db
        .insertInto('bookings')
        .values({
          booking_reference: 'BTE-DEMO-001',
          passenger_id: passengerId,
          trip_id: trip.id,
          operator_id: operator.id,
          seat_hold_id: null,
          seat_count: 1,
          unit_fare_etb: '650.00',
          total_amount_etb: '650.00',
          status: 'CONFIRMED',
          confirmed_at_utc: now,
        })
        .returning('id')
        .executeTakeFirstOrThrow();

      const insertedPax = await db
        .insertInto('booking_passengers')
        .values({
          booking_id: insertedBooking.id,
          trip_id: trip.id,
          operator_id: operator.id,
          trip_seat_id: seat1A.id,
          seat_label: '1A',
          traveler_full_name: 'Mekdes Demo Traveler',
          traveler_phone: '+251911000004',
          is_active_allocation: true,
        })
        .returning('id')
        .executeTakeFirstOrThrow();

      await db
        .insertInto('payment_transactions')
        .values({
          booking_id: insertedBooking.id,
          trip_id: trip.id,
          operator_id: operator.id,
          merchant_tx_ref: 'CHAPA-DEMO-001',
          gateway_tx_id: 'GW-DEMO-001',
          provider: 'CHAPA_SANDBOX',
          amount_etb: '650.00',
          currency: 'ETB',
          status: 'SUCCESSFUL',
          verified_at_utc: now,
        })
        .execute();

      const signed = signDevTicketQr(privatePem, {
        v: 1,
        tid: ticketCode,
        bid: insertedBooking.id,
        trp: trip.id,
        oid: operator.id,
        st: '1A',
        dt: new Date(trip.departure_time_utc).toISOString(),
        iss: now.toISOString(),
      });
      signedQrToken = signed.signedQrPayload;

      await db
        .insertInto('electronic_tickets')
        .values({
          ticket_code: ticketCode,
          booking_id: insertedBooking.id,
          booking_passenger_id: insertedPax.id,
          trip_id: trip.id,
          operator_id: operator.id,
          seat_label: '1A',
          traveler_name: 'Mekdes Demo Traveler',
          qr_payload: signed.qrPayload,
          qr_signature: signed.qrSignature,
          status: 'ACTIVE',
          issued_at_utc: now,
          updated_at_utc: now,
        })
        .execute();
    } else {
      const existingTicket = await db
        .selectFrom('electronic_tickets')
        .select(['ticket_code', 'qr_payload', 'qr_signature', 'status'])
        .where('booking_id', '=', demoBooking.id)
        .executeTakeFirst();
      if (existingTicket) {
        ticketCode = existingTicket.ticket_code;
        signedQrToken = `${existingTicket.qr_payload}.${existingTicket.qr_signature}`;
        if (existingTicket.status !== 'ACTIVE') {
          await db
            .updateTable('electronic_tickets')
            .set({ status: 'ACTIVE', used_at_utc: null })
            .where('ticket_code', '=', ticketCode)
            .execute();
        }
      }
    }

    console.log('\n=== BusTicket Ethiopia Demo Seed Ready ===');
    console.log('System Admin:     admin@busticket.et / AdminPass#2026');
    console.log('Operator Manager: manager@selam.et / ManagerPass#2026');
    console.log('Operator Staff:   staff@selam.et / StaffPass#2026');
    console.log('Passenger App:    passenger@busticket.et / PassPass#2026');
    console.log(`Sample Active Ticket ID: ${ticketCode}`);
    console.log(`Sample Signed QR Payload: ${signedQrToken}`);
  } finally {
    await db.destroy();
  }
}

void main();
