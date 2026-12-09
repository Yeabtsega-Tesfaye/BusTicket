import jsQR from 'jsqr';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { apiRequest } from '../../api/client';
import type {
  OfflineTripPackage,
  TripSummary,
  VerifyTicketResponse,
} from '../../api/types';
import { useAuth } from '../../auth/authContextStore';
import {
  detectPrivateBrowsingMode,
  offlineDb,
  type StoredOfflinePackage,
  type StoredOfflineScanLog,
} from '../../offline/offlineDb';
import {
  saveOfflineTripPackage,
  subscribeOfflineChanges,
  syncPendingOfflineLogs,
  verifyAndLogOfflineScan,
} from '../../offline/offlineScannerEngine';
import { playScanAudioCue } from '../../offline/soundCue';

interface SelectableTripOption {
  id: string;
  label: string;
  departureTimeUtc: string;
}

interface UnifiedScanResult {
  mode: 'ONLINE' | 'OFFLINE';
  valid: boolean;
  code: string;
  ticketId: string | null;
  travelerName: string | null;
  seatLabel: string | null;
  originalUsedAtUtc: string | null;
}

export function ScannerPage() {
  const { session, isOnline, operatorProfile } = useAuth();
  const [trips, setTrips] = useState<SelectableTripOption[]>([]);
  const [selectedTripId, setSelectedTripId] = useState('');
  const [cachedPackage, setCachedPackage] =
    useState<StoredOfflinePackage | null>(null);
  const [cachedLogs, setCachedLogs] = useState<StoredOfflineScanLog[]>([]);
  const [useOfflineMode, setUseOfflineMode] = useState<boolean>(() => !isOnline);
  const [muted, setMuted] = useState(false);

  const [manualInput, setManualInput] = useState('');
  const [scanResult, setScanResult] = useState<UnifiedScanResult | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastDecodedRef = useRef<{ text: string; ts: number }>({
    text: '',
    ts: 0,
  });

  useEffect(() => {
    if (!isOnline) {
      setUseOfflineMode(true);
    }
  }, [isOnline]);

  const loadTripsAndCache = useCallback(async () => {
    const offlinePackages = await offlineDb.offlinePackages.toArray();
    const map = new Map<string, SelectableTripOption>();

    for (const pkg of offlinePackages) {
      map.set(pkg.tripId, {
        id: pkg.tripId,
        label: `${pkg.originEn} -> ${pkg.destinationEn} (Offline Ready)`,
        departureTimeUtc: pkg.departureTimeUtc,
      });
    }

    if (isOnline) {
      try {
        const res = await apiRequest<{ data: TripSummary[] }>(
          '/verification/assigned-trips',
        );
        for (const trip of res.data) {
          map.set(trip.id, {
            id: trip.id,
            label: `${trip.origin.nameEn} -> ${trip.destination.nameEn} | ${trip.bus.plateNumber} | ${trip.departureTimeEat}`,
            departureTimeUtc: trip.departureTimeUtc,
          });
        }
      } catch {
        // Keep IndexedDB trips when server unavailable
      }
    }

    const list = Array.from(map.values());
    setTrips(list);
    setSelectedTripId((prev) => (prev && map.has(prev) ? prev : list[0]?.id ?? ''));
  }, [isOnline]);

  const loadSelectedCacheState = useCallback(async () => {
    if (!selectedTripId) {
      setCachedPackage(null);
      setCachedLogs([]);
      return;
    }
    const [pkg, logs] = await Promise.all([
      offlineDb.offlinePackages.get(selectedTripId),
      offlineDb.offlineLogs
        .where('tripId')
        .equals(selectedTripId)
        .reverse()
        .sortBy('scannedAtUtc'),
    ]);
    setCachedPackage(pkg ?? null);
    setCachedLogs(logs);
  }, [selectedTripId]);

  useEffect(() => {
    void loadTripsAndCache();
  }, [loadTripsAndCache]);

  useEffect(() => {
    void loadSelectedCacheState();
    return subscribeOfflineChanges(() => {
      void loadSelectedCacheState();
    });
  }, [loadSelectedCacheState]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const evaluateTicketInput = useCallback(
    async (rawInput: string) => {
      if (!selectedTripId || !session?.user) {
        setError('Select an assigned trip first.');
        return;
      }
      const trimmed = rawInput.trim();
      if (!trimmed) {
        return;
      }
      setError(null);

      const isSignedQr = trimmed.includes('.');
      if (useOfflineMode || !isOnline) {
        try {
          const res = await verifyAndLogOfflineScan({
            tripId: selectedTripId,
            staffUserId: session.user.id,
            ...(isSignedQr ? { qrPayload: trimmed } : { ticketIdInput: trimmed }),
          });
          playScanAudioCue(res.valid, muted);
          setScanResult({
            mode: 'OFFLINE',
            valid: res.valid,
            code: res.outcome,
            ticketId: res.ticketId,
            travelerName: res.travelerName,
            seatLabel: res.seatLabel,
            originalUsedAtUtc: null,
          });
          await loadSelectedCacheState();
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Download this trip offline package while online first.',
          );
        }
        return;
      }

      try {
        const res = await apiRequest<VerifyTicketResponse>(
          `/verification/trips/${selectedTripId}/verify`,
          {
            method: 'POST',
            body: isSignedQr ? { qrPayload: trimmed } : { ticketId: trimmed },
          },
        );
        playScanAudioCue(res.valid, muted);
        setScanResult({
          mode: 'ONLINE',
          valid: res.valid,
          code: res.code,
          ticketId: res.ticketId,
          travelerName: res.travelerName,
          seatLabel: res.seatLabel,
          originalUsedAtUtc: res.originalUsedAtUtc,
        });
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Online verification failed.',
        );
      }
    },
    [isOnline, loadSelectedCacheState, muted, selectedTripId, session?.user, useOfflineMode],
  );

  useEffect(() => {
    if (!cameraActive) {
      return;
    }
    let animId = 0;

    const tick = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2) {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx && video.videoWidth > 0 && video.videoHeight > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code?.data) {
            const nowMs = Date.now();
            if (
              code.data !== lastDecodedRef.current.text ||
              nowMs - lastDecodedRef.current.ts > 2000
            ) {
              lastDecodedRef.current = { text: code.data, ts: nowMs };
              void evaluateTicketInput(code.data);
            }
          }
        }
      }
      animId = window.requestAnimationFrame(tick);
    };

    animId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(animId);
  }, [cameraActive, evaluateTicketInput]);

  const startCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        'Camera capture is unavailable in this browser context. Use the manual Ticket ID / QR input below.',
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
    } catch {
      setError(
        'Camera permission denied or no camera device detected. Manual fallback remains ready below.',
      );
    }
  };

  const handleDownloadOfflinePackage = async () => {
    if (!selectedTripId) return;
    setError(null);
    setStatusMessage(null);

    const isPrivate = await detectPrivateBrowsingMode();
    if (isPrivate) {
      setError(
        'Private/Incognito browsing is blocked from downloading offline manifests (NFR-033). Use a standard persistent browser window.',
      );
      return;
    }

    try {
      const pkg = await apiRequest<OfflineTripPackage>(
        `/offline/trips/${selectedTripId}/package`,
      );
      await saveOfflineTripPackage(pkg);
      await loadSelectedCacheState();
      setStatusMessage(
        `Offline manifest synced (${pkg.tickets.length} tickets, Ed25519 public key cached until ${pkg.purgeAfterUtc}).`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to download offline package.',
      );
    }
  };

  const handleSyncNow = async () => {
    setError(null);
    setStatusMessage(null);
    try {
      const res = await syncPendingOfflineLogs();
      await loadSelectedCacheState();
      setStatusMessage(
        `Synced ${res.syncedCount} offline scan(s). Conflicts flagged: ${res.conflictCount}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Synchronization failed.');
    }
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const val = manualInput.trim();
    if (!val) return;
    await evaluateTicketInput(val);
    setManualInput('');
  };

  const pendingForTrip = cachedLogs.filter(
    (log) => log.syncStatus === 'PENDING_SYNC',
  ).length;

  return (
    <>
      <section className="portal-card" aria-labelledby="scanner-heading">
        <div className="section-header">
          <div>
            <p className="portal-badge">
              BOARDING VERIFICATION (
              {operatorProfile?.status === 'SUSPENDED'
                ? 'PRE-CONFIRMED FULFILLMENT'
                : 'ONLINE + OFFLINE PWA'}
              )
            </p>
            <h1 id="scanner-heading">QR Ticket Scanner &amp; Offline Sync</h1>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={muted}
              onChange={(e) => setMuted(e.target.checked)}
            />
            <span>Mute audio cues (FR-105)</span>
          </label>
        </div>

        <div className="grid-form" style={{ marginBottom: '1rem' }}>
          <div className="form-field full-span">
            <label htmlFor="scanner-trip-select">Assigned Trip</label>
            <select
              id="scanner-trip-select"
              value={selectedTripId}
              onChange={(e) => setSelectedTripId(e.target.value)}
            >
              {trips.length === 0 && (
                <option value="">No assigned or cached trips available</option>
              )}
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="row-actions" style={{ marginBottom: '1rem' }}>
          <label className="checkbox-row" style={{ margin: 0 }}>
            <input
              type="checkbox"
              checked={useOfflineMode}
              disabled={!isOnline}
              onChange={(e) => setUseOfflineMode(e.target.checked)}
            />
            <span>
              Verify Against Offline IndexedDB Cache (
              {cachedPackage ? 'Package Cached' : 'Not Downloaded'})
            </span>
          </label>

          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={!isOnline || !selectedTripId}
            onClick={() => void handleDownloadOfflinePackage()}
          >
            Download Offline Package
          </button>

          <button
            type="button"
            className="btn-primary btn-sm"
            disabled={!isOnline || pendingForTrip === 0}
            onClick={() => void handleSyncNow()}
          >
            Sync Now ({pendingForTrip} Pending)
          </button>
        </div>

        {statusMessage && (
          <div role="status" className="alert-banner alert-info">
            {statusMessage}
          </div>
        )}
        {error && (
          <div role="alert" className="alert-banner alert-danger">
            {error}
          </div>
        )}
      </section>

      <div className="scanner-layout">
        <section className="portal-card" aria-labelledby="camera-heading">
          <h2 id="camera-heading">Camera QR Reader (WebRTC)</h2>
          <video
            ref={videoRef}
            className="camera-video"
            muted
            playsInline
            aria-label="Live QR camera feed"
          />
          <canvas ref={canvasRef} className="hidden-canvas" />
          <div className="row-actions" style={{ marginTop: '0.75rem' }}>
            {!cameraActive ? (
              <button
                type="button"
                className="btn-primary"
                onClick={() => void startCamera()}
              >
                Start Camera Scanner
              </button>
            ) : (
              <button
                type="button"
                className="btn-secondary"
                onClick={stopCamera}
              >
                Stop Camera
              </button>
            )}
          </div>
        </section>

        <section className="portal-card" aria-labelledby="manual-verify-heading">
          <h2 id="manual-verify-heading">
            Manual Ticket ID / QR Payload Verification
          </h2>
          <form
            onSubmit={(e) => void handleManualSubmit(e)}
            className="stack-form"
          >
            <div className="form-field">
              <label htmlFor="manual-ticket-input">
                Enter Ticket ID (e.g. TKT-...) or Paste Signed QR Payload
              </label>
              <input
                id="manual-ticket-input"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="TKT-261209-8A4C91 or <b64url>.<b64url>"
              />
            </div>
            <button
              type="submit"
              className="btn-primary"
              disabled={!selectedTripId}
            >
              Verify Ticket
            </button>
          </form>

          <div aria-live="assertive" style={{ marginTop: '1rem' }}>
            {scanResult && (
              <div
                className={
                  scanResult.valid
                    ? 'alert-banner alert-success'
                    : 'alert-banner alert-danger'
                }
              >
                <div>
                  <strong>
                    [{scanResult.mode}] {scanResult.code}
                  </strong>
                  {scanResult.travelerName && (
                    <div>
                      Passenger: <strong>{scanResult.travelerName}</strong> | Seat:{' '}
                      <strong>{scanResult.seatLabel ?? '—'}</strong>
                    </div>
                  )}
                  {scanResult.ticketId && (
                    <div>Ticket ID: {scanResult.ticketId}</div>
                  )}
                  {scanResult.originalUsedAtUtc && (
                    <div>Originally Scanned At: {scanResult.originalUsedAtUtc}</div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="portal-card" aria-labelledby="offline-log-heading">
        <h2 id="offline-log-heading">
          Device Offline Scan Log ({cachedLogs.length})
        </h2>
        <p className="muted-text">
          Offline scanning prevents same-device duplicates immediately (`BR-063`);
          cross-device collisions are flagged safely during sync reconciliation
          without silent overwrites (`NFR-031`).
        </p>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Ticket ID</th>
                <th>Local Outcome</th>
                <th>Scanned At (UTC)</th>
                <th>Sync Status</th>
              </tr>
            </thead>
            <tbody>
              {cachedLogs.map((log) => (
                <tr key={log.clientLogUuid}>
                  <td>{log.ticketId}</td>
                  <td>{log.outcome}</td>
                  <td>{log.scannedAtUtc}</td>
                  <td>
                    <span
                      className={
                        log.syncStatus === 'PENDING_SYNC'
                          ? 'badge badge-amber'
                          : log.syncStatus === 'SYNCED' ||
                              log.syncStatus === 'RESOLVED'
                            ? 'badge badge-green'
                            : 'badge badge-red'
                      }
                    >
                      {log.syncStatus}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
