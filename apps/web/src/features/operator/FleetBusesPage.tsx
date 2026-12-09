import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api/client';
import type {
  BusClass,
  BusItem,
  BusStatus,
  PaginationMeta,
  SeatCellType,
  SeatLayoutCell,
  SeatLayoutData,
  SeatPositionType,
} from '../../api/types';
import { useAuth } from '../../auth/authContextStore';

function createDefaultGrid(seatCapacity: number): SeatLayoutData {
  const seatRowsNeeded = Math.ceil(seatCapacity / 4);
  const rows = Math.max(3, seatRowsNeeded + 1);
  const columns = 5;
  const cells: SeatLayoutCell[] = [];
  let remainingSeats = seatCapacity;

  for (let r = 1; r <= rows; r += 1) {
    if (r === 1) {
      cells.push({
        rowNumber: 1,
        columnNumber: 1,
        cellType: 'DRIVER',
        seatLabel: null,
        positionType: null,
      });
      for (let c = 2; c <= columns - 1; c += 1) {
        cells.push({
          rowNumber: 1,
          columnNumber: c,
          cellType: 'AISLE',
          seatLabel: null,
          positionType: null,
        });
      }
      cells.push({
        rowNumber: 1,
        columnNumber: columns,
        cellType: 'DOOR',
        seatLabel: null,
        positionType: null,
      });
      continue;
    }

    const rowIdx = r - 1;
    const seatColumns: Array<{ col: number; suffix: string; pos: SeatPositionType }> = [
      { col: 1, suffix: 'A', pos: 'WINDOW' },
      { col: 2, suffix: 'B', pos: 'AISLE' },
      { col: 4, suffix: 'C', pos: 'AISLE' },
      { col: 5, suffix: 'D', pos: 'WINDOW' },
    ];

    for (let c = 1; c <= columns; c += 1) {
      if (c === 3) {
        cells.push({
          rowNumber: r,
          columnNumber: c,
          cellType: 'AISLE',
          seatLabel: null,
          positionType: null,
        });
        continue;
      }
      const cfg = seatColumns.find((s) => s.col === c);
      if (cfg && remainingSeats > 0) {
        remainingSeats -= 1;
        cells.push({
          rowNumber: r,
          columnNumber: c,
          cellType: 'SEAT',
          seatLabel: `${rowIdx}${cfg.suffix}`,
          positionType: cfg.pos,
        });
      } else {
        cells.push({
          rowNumber: r,
          columnNumber: c,
          cellType: 'EMPTY',
          seatLabel: null,
          positionType: null,
        });
      }
    }
  }

  return { rows, columns, cells };
}

export function FleetBusesPage() {
  const { operatorProfile } = useAuth();
  const isSuspended = operatorProfile?.status === 'SUSPENDED';

  const [buses, setBuses] = useState<BusItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [plateNumber, setPlateNumber] = useState('');
  const [model, setModel] = useState('');
  const [busClass, setBusClass] = useState<BusClass>('STANDARD');
  const [seatCapacity, setSeatCapacity] = useState(40);

  const [editingBus, setEditingBus] = useState<BusItem | null>(null);
  const [layout, setLayout] = useState<SeatLayoutData | null>(null);

  const loadBuses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ data: BusItem[]; pagination: PaginationMeta }>(
        '/operator/buses',
        { query: { limit: 100 } },
      );
      setBuses(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load fleet.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBuses();
  }, [loadBuses]);

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiRequest<BusItem>('/operator/buses', {
        method: 'POST',
        body: {
          plateNumber: plateNumber.trim(),
          model: model.trim(),
          busClass,
          seatCapacity: Number(seatCapacity),
        },
      });
      setPlateNumber('');
      setModel('');
      setNotice('Bus registered. Configure its 2D seat layout before scheduling trips.');
      await loadBuses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    }
  };

  const handleStatusChange = async (bus: BusItem, nextStatus: BusStatus) => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/operator/buses/${bus.id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setNotice(`Bus ${bus.plateNumber} updated to ${nextStatus}.`);
      await loadBuses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const openLayoutEditor = async (bus: BusItem) => {
    setError(null);
    setNotice(null);
    setEditingBus(bus);
    try {
      const existing = await apiRequest<SeatLayoutData>(
        `/operator/buses/${bus.id}/seat-layout`,
      );
      setLayout(existing);
    } catch {
      setLayout(createDefaultGrid(bus.seatCapacity));
    }
  };

  const cycleCellType = (rowNumber: number, columnNumber: number) => {
    if (!layout) {
      return;
    }
    const order: SeatCellType[] = ['SEAT', 'AISLE', 'EMPTY', 'DOOR', 'DRIVER'];
    const seatCount = layout.cells.filter((c) => c.cellType === 'SEAT').length;
    setLayout({
      ...layout,
      cells: layout.cells.map((cell) => {
        if (
          cell.rowNumber !== rowNumber ||
          cell.columnNumber !== columnNumber
        ) {
          return cell;
        }
        const nextType = order[(order.indexOf(cell.cellType) + 1) % order.length]!;
        if (nextType === 'SEAT') {
          const nextNum = seatCount + 1;
          const pos: SeatPositionType =
            columnNumber === 1 || columnNumber === layout.columns
              ? 'WINDOW'
              : 'AISLE';
          return {
            ...cell,
            cellType: 'SEAT',
            seatLabel: cell.seatLabel ?? `S${nextNum}`,
            positionType: pos,
          };
        }
        return {
          ...cell,
          cellType: nextType,
          seatLabel: null,
          positionType: null,
        };
      }),
    });
  };

  const saveLayout = async () => {
    if (!editingBus || !layout) {
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/operator/buses/${editingBus.id}/seat-layout`, {
        method: 'PUT',
        body: {
          rows: layout.rows,
          columns: layout.columns,
          cells: layout.cells.map((cell) => ({
            rowNumber: cell.rowNumber,
            columnNumber: cell.columnNumber,
            cellType: cell.cellType,
            ...(cell.cellType === 'SEAT'
              ? {
                  seatLabel: cell.seatLabel,
                  positionType: cell.positionType ?? 'WINDOW',
                }
              : {}),
          })),
        },
      });
      setNotice(`Seat layout saved for ${editingBus.plateNumber}.`);
      setEditingBus(null);
      setLayout(null);
      await loadBuses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save seat layout.');
    }
  };

  const activeSeatCount =
    layout?.cells.filter((c) => c.cellType === 'SEAT').length ?? 0;

  return (
    <>
      <section className="portal-card" aria-labelledby="fleet-heading">
        <h1 id="fleet-heading">Fleet &amp; 2D Seat Layout Builder</h1>
        {notice && (
          <div role="status" className="alert-banner alert-success">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" className="alert-banner alert-danger">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleRegister(e)} className="grid-form">
          <div className="form-field">
            <label htmlFor="bus-plate">Plate Number</label>
            <input
              id="bus-plate"
              required
              value={plateNumber}
              onChange={(e) => setPlateNumber(e.target.value)}
              placeholder="ET-3-A48291"
            />
          </div>
          <div className="form-field">
            <label htmlFor="bus-model">Bus Model</label>
            <input
              id="bus-model"
              required
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Yutong ZK6122H9"
            />
          </div>
          <div className="form-field">
            <label htmlFor="bus-class">Class</label>
            <select
              id="bus-class"
              value={busClass}
              onChange={(e) => setBusClass(e.target.value as BusClass)}
            >
              <option value="STANDARD">STANDARD</option>
              <option value="VIP">VIP</option>
              <option value="EXECUTIVE">EXECUTIVE</option>
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="bus-cap">Seat Capacity (10–80)</label>
            <input
              id="bus-cap"
              type="number"
              min={10}
              max={80}
              required
              value={seatCapacity}
              onChange={(e) => setSeatCapacity(Number(e.target.value))}
            />
          </div>
          <div>
            <button type="submit" className="btn-primary" disabled={isSuspended}>
              Register Bus
            </button>
          </div>
        </form>
      </section>

      <section className="portal-card" aria-labelledby="bus-list-heading">
        <h2 id="bus-list-heading">Registered Buses ({buses.length})</h2>
        {loading ? (
          <p className="muted-text">Loading fleet...</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Plate</th>
                  <th>Model</th>
                  <th>Class</th>
                  <th>Capacity</th>
                  <th>Seat Layout</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {buses.map((bus) => (
                  <tr key={bus.id}>
                    <td>{bus.plateNumber}</td>
                    <td>{bus.model}</td>
                    <td>{bus.busClass}</td>
                    <td>{bus.seatCapacity}</td>
                    <td>
                      <span
                        className={
                          bus.seatLayoutConfigured ? 'badge badge-green' : 'badge badge-amber'
                        }
                      >
                        {bus.seatLayoutConfigured ? 'Configured' : 'Pending'}
                      </span>
                    </td>
                    <td>{bus.status}</td>
                    <td className="row-actions">
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        disabled={isSuspended}
                        onClick={() => void openLayoutEditor(bus)}
                      >
                        Seat Grid
                      </button>
                      {bus.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          disabled={isSuspended}
                          onClick={() => void handleStatusChange(bus, 'MAINTENANCE')}
                        >
                          Maintenance
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          disabled={isSuspended}
                          onClick={() => void handleStatusChange(bus, 'ACTIVE')}
                        >
                          Activate
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editingBus && layout && (
        <section className="portal-card" aria-labelledby="seat-builder-heading">
          <div className="section-header">
            <h2 id="seat-builder-heading">
              Seat Layout Editor: {editingBus.plateNumber}
            </h2>
            <span className="badge">
              Seats Placed: {activeSeatCount} / Required: {editingBus.seatCapacity}
            </span>
          </div>
          <p className="muted-text">
            Click any cell below to cycle type (SEAT, AISLE, EMPTY, DOOR, DRIVER).
          </p>

          <div
            className="seat-grid-builder"
            style={{
              gridTemplateColumns: `repeat(${layout.columns}, minmax(4.2rem, 1fr))`,
            }}
          >
            {layout.cells.map((cell) => {
              const cls =
                cell.cellType === 'SEAT'
                  ? 'seat-cell seat-cell-seat'
                  : cell.cellType === 'DRIVER'
                    ? 'seat-cell seat-cell-driver'
                    : 'seat-cell';
              return (
                <button
                  key={`${cell.rowNumber}-${cell.columnNumber}`}
                  type="button"
                  className={cls}
                  aria-label={`Row ${cell.rowNumber} Col ${cell.columnNumber}: ${cell.cellType} ${cell.seatLabel ?? ''}`}
                  onClick={() => cycleCellType(cell.rowNumber, cell.columnNumber)}
                >
                  {cell.cellType === 'SEAT' ? cell.seatLabel : cell.cellType}
                </button>
              );
            })}
          </div>

          <div className="row-actions">
            <button
              type="button"
              className="btn-primary"
              disabled={isSuspended || activeSeatCount !== editingBus.seatCapacity}
              onClick={() => void saveLayout()}
            >
              Save Seat Layout
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setEditingBus(null);
                setLayout(null);
              }}
            >
              Cancel
            </button>
          </div>
        </section>
      )}
    </>
  );
}
