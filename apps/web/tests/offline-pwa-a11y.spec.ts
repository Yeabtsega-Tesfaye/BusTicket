import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { generateKeyPairSync, sign } from 'node:crypto';

function createSignedTicketFixture() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey
    .export({ type: 'spki', format: 'pem' })
    .toString();

  const tripId = '11111111-1111-4111-8111-111111111111';
  const operatorId = '22222222-2222-4222-8222-222222222222';
  const claims = {
    v: 1,
    tid: 'TKT-261209-PWA001',
    bid: '33333333-3333-4333-8333-333333333333',
    trp: tripId,
    oid: operatorId,
    st: '1A',
    dt: '2026-12-12T06:00:00.000Z',
    iss: '2026-12-09T10:00:00.000Z',
  };

  const qrPayload = Buffer.from(JSON.stringify(claims), 'utf8').toString(
    'base64url',
  );
  const sig = sign(null, Buffer.from(qrPayload, 'utf8'), privateKey).toString(
    'base64url',
  );

  return {
    tripId,
    operatorId,
    publicKeyPem,
    signedQr: `${qrPayload}.${sig}`,
  };
}

test.describe('Slice 8 PWA Offline Reload, Scan, Reconnect Sync & WCAG 2.1 AA Accessibility', () => {
  test('supports offline SW reload, local Ed25519 QR verification, FR-077 logout guard, reconnect sync & passes axe-core WCAG AA', async ({
    page,
    context,
  }) => {
    const fixture = createSignedTicketFixture();
    const uploadedBatches: Array<Array<Record<string, unknown>>> = [];
    let currentRole: 'OPERATOR_STAFF' | 'OPERATOR_MANAGER' | 'SYSTEM_ADMIN' =
      'OPERATOR_STAFF';

    await context.route('**/api/v1/**', async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      const method = route.request().method();

      if (path === '/api/v1/auth/login' && method === 'POST') {
        const body = JSON.parse(route.request().postData() ?? '{}') as {
          identifier?: string;
        };
        if (body.identifier?.includes('admin')) currentRole = 'SYSTEM_ADMIN';
        else if (body.identifier?.includes('mgr')) currentRole = 'OPERATOR_MANAGER';
        else currentRole = 'OPERATOR_STAFF';

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            accessToken: 'jwt-access-test',
            refreshToken: 'jwt-refresh-test',
            expiresInSeconds: 900,
            user: {
              id: '44444444-4444-4444-8444-444444444444',
              fullName: 'PWA Test User',
              role: currentRole,
              operatorId:
                currentRole === 'SYSTEM_ADMIN' ? null : fixture.operatorId,
              preferredLanguage: 'en',
            },
          }),
        });
        return;
      }

      if (path === '/api/v1/operator/profile') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: fixture.operatorId,
            legalName: 'Selam Bus Line',
            licenseNumber: 'LIC-PWA-01',
            contactEmail: 'ops@selam.et',
            contactPhone: '+251911223344',
            headquartersAddress: 'Addis Ababa',
            status: 'APPROVED',
            rejectionReason: null,
            createdAtUtc: '2026-12-01T00:00:00.000Z',
          }),
        });
        return;
      }

      if (path === '/api/v1/verification/assigned-trips') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: [
              {
                id: fixture.tripId,
                operator: { id: fixture.operatorId, legalName: 'Selam Bus Line' },
                origin: {
                  id: 'orig-1',
                  nameEn: 'Addis Ababa',
                  nameAm: 'አዲስ አበባ',
                  region: 'AA',
                  terminalNameEn: 'Lamberet',
                  terminalNameAm: 'ላምበረት',
                  status: 'ACTIVE',
                },
                destination: {
                  id: 'dest-1',
                  nameEn: 'Hawassa',
                  nameAm: 'ሀዋሳ',
                  region: 'Sidama',
                  terminalNameEn: 'Main',
                  terminalNameAm: 'ዋና',
                  status: 'ACTIVE',
                },
                bus: {
                  id: 'bus-1',
                  plateNumber: 'ET-PWA-101',
                  model: 'Yutong',
                  busClass: 'VIP',
                  totalCapacity: 40,
                },
                departureTimeUtc: '2026-12-12T06:00:00.000Z',
                departureTimeEat: '2026-12-12T09:00:00+03:00',
                estimatedArrivalTimeUtc: '2026-12-12T10:00:00.000Z',
                baseFareEtb: 500,
                status: 'PUBLISHED',
                totalSeats: 40,
                availableSeats: 38,
              },
            ],
          }),
        });
        return;
      }

      if (path === `/api/v1/offline/trips/${fixture.tripId}/package`) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            tripId: fixture.tripId,
            operatorId: fixture.operatorId,
            originEn: 'Addis Ababa',
            destinationEn: 'Hawassa',
            departureTimeUtc: '2026-12-12T06:00:00.000Z',
            syncedAtUtc: new Date().toISOString(),
            purgeAfterUtc: '2026-12-13T06:00:00.000Z',
            publicKeyEd25519: fixture.publicKeyPem,
            tickets: [
              {
                ticketId: 'TKT-261209-PWA001',
                travelerName: 'Abebe Kebede',
                seatLabel: '1A',
                status: 'ACTIVE',
              },
              {
                ticketId: 'TKT-261209-CANC01',
                travelerName: 'Cancelled Pax',
                seatLabel: '2A',
                status: 'CANCELLED',
              },
            ],
          }),
        });
        return;
      }

      if (path === '/api/v1/offline/sync-logs' && method === 'POST') {
        const body = JSON.parse(route.request().postData() ?? '{}') as {
          logs: Array<Record<string, unknown>>;
        };
        uploadedBatches.push(body.logs);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            processedCount: body.logs.length,
            conflictCount: 0,
            results: body.logs.map((item) => ({
              clientLogUuid: item.clientLogUuid,
              syncStatus: 'SYNCED',
              conflictId: null,
            })),
          }),
        });
        return;
      }

      if (path === '/api/v1/admin/dashboard/overview') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            pendingOperatorApprovals: 1,
            activeOperators: 3,
            todayPublishedTrips: 5,
            reconciliationRequiredCount: 0,
            openSyncConflictsCount: 0,
          }),
        });
        return;
      }

      if (path === '/api/v1/admin/operators') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: [],
            pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 1 },
          }),
        });
        return;
      }

      if (path === '/api/v1/admin/reports/platform') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            fromDate: '2026-12-09',
            toDate: '2026-12-09',
            totalBookings: 2,
            confirmedBookings: 2,
            cancelledBookings: 0,
            averageOccupancyPercent: 50,
            grossRevenueEtb: 1000,
            completedRefundsEtb: 0,
            netRevenueEtb: 1000,
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [],
          pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 1 },
        }),
      });
    });

    // 1. Check /login accessibility first
    await page.goto('/login');
    await expect(
      page.getByRole('heading', { name: /Sign in to BusTicket Ethiopia/i }),
    ).toBeVisible();
    const loginAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(loginAxe.violations).toEqual([]);

    // 2. Sign in as Operator Staff and download offline manifest
    await page.getByLabel(/Email or Phone Number/i).fill('staff@selam.et');
    await page.getByLabel(/Password/i).fill('StaffPass#1');
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(
      page.getByRole('heading', { name: /QR Ticket Scanner/i }),
    ).toBeVisible();

    await page
      .getByRole('button', { name: /Download Offline Package/i })
      .click();
    await expect(page.getByText(/Offline manifest synced/i)).toBeVisible();

    // Ensure Service Worker is active & controlling before going offline
    await page.evaluate(async () => {
      await navigator.serviceWorker?.ready;
    });
    await page.reload();
    await expect(
      page.getByRole('heading', { name: /QR Ticket Scanner/i }),
    ).toBeVisible();

    // 3. True Offline Reload via Workbox Service Worker
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(
      page.getByRole('heading', { name: /QR Ticket Scanner/i }),
    ).toBeVisible();
    await expect(page.getByText('Offline Mode')).toBeVisible();

    // 4. Offline Ed25519 QR verification + same-device duplicate block + cancelled ticket + FR-077 Logout Guard
    const input = page.getByLabel(/Enter Ticket ID/i);
    await input.fill(fixture.signedQr);
    await page.getByRole('button', { name: 'Verify Ticket' }).click();
    await expect(page.getByText('[OFFLINE] VALID_OFFLINE')).toBeVisible();
    await expect(page.getByText('Abebe Kebede')).toBeVisible();
    await expect(page.getByText('Pending Sync: 1')).toBeVisible();

    await input.fill(fixture.signedQr);
    await page.getByRole('button', { name: 'Verify Ticket' }).click();
    await expect(
      page.getByText('[OFFLINE] ALREADY_SCANNED_LOCALLY'),
    ).toBeVisible();
    await expect(page.getByText('Pending Sync: 2')).toBeVisible();

    await input.fill('TKT-261209-CANC01');
    await page.getByRole('button', { name: 'Verify Ticket' }).click();
    await expect(page.getByText('[OFFLINE] CANCELLED_AT_SYNC')).toBeVisible();
    await expect(page.getByText('Pending Sync: 3')).toBeVisible();

    // Accessibility check of active Operator Scanner with live log rows
    const scannerAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(scannerAxe.violations).toEqual([]);

    // FR-077: Clicking Logout while PENDING_SYNC > 0 must block silent logout with dialog
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(
      page.getByRole('dialog', {
        name: /Unsynchronized Offline Scans Detected/i,
      }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Stay Signed In' }).click();

    // 5. Connectivity restoration automatically triggers single-flight sync and clears PENDING_SYNC badge
    await context.setOffline(false);
    await expect(page.getByText(/Pending Sync:/i)).toBeHidden({
      timeout: 10_000,
    });
    const totalUploaded = uploadedBatches.reduce(
      (sum, batch) => sum + batch.length,
      0,
    );
    expect(totalUploaded).toBe(3);

    // 6. Verify System Admin Dashboard WCAG 2.1 AA compliance
    await page.getByRole('button', { name: 'Logout' }).click();
    await page.getByLabel(/Email or Phone Number/i).fill('admin@bte.et');
    await page.getByLabel(/Password/i).fill('AdminPass#1');
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(
      page.getByRole('heading', { name: /System Administrator Dashboard/i }),
    ).toBeVisible();
    const adminAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(adminAxe.violations).toEqual([]);
  });
});
