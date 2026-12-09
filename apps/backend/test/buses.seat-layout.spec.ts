import { DomainException } from '../src/common/exceptions/domain.exception';
import { validateSeatLayoutOrThrow } from '../src/modules/buses/seat-layout.validator';

describe('validateSeatLayoutOrThrow', () => {
  it('validates and normalizes a complete bus grid matching seatCapacity', () => {
    const cells = validateSeatLayoutOrThrow(2, {
      rows: 1,
      columns: 3,
      cells: [
        {
          rowNumber: 1,
          columnNumber: 1,
          cellType: 'SEAT',
          seatLabel: ' 1a ',
          positionType: 'WINDOW',
        },
        { rowNumber: 1, columnNumber: 2, cellType: 'AISLE' },
        {
          rowNumber: 1,
          columnNumber: 3,
          cellType: 'SEAT',
          seatLabel: '1b',
          positionType: 'AISLE',
        },
      ],
    });

    expect(cells).toHaveLength(3);
    expect(cells[0]?.seatLabel).toBe('1A');
    expect(cells[1]?.seatLabel).toBeNull();
  });

  it('rejects cells outside declared grid dimensions', () => {
    expect(() =>
      validateSeatLayoutOrThrow(1, {
        rows: 1,
        columns: 3,
        cells: [
          {
            rowNumber: 2,
            columnNumber: 1,
            cellType: 'SEAT',
            seatLabel: '1A',
            positionType: 'WINDOW',
          },
        ],
      }),
    ).toThrow(DomainException);
  });

  it('rejects duplicate coordinates and duplicate seat labels', () => {
    expect(() =>
      validateSeatLayoutOrThrow(2, {
        rows: 2,
        columns: 3,
        cells: [
          {
            rowNumber: 1,
            columnNumber: 1,
            cellType: 'SEAT',
            seatLabel: '1A',
            positionType: 'WINDOW',
          },
          {
            rowNumber: 1,
            columnNumber: 2,
            cellType: 'SEAT',
            seatLabel: '1a',
            positionType: 'AISLE',
          },
        ],
      }),
    ).toThrow(DomainException);
  });

  it('rejects seatCapacity mismatch (BR-011) and non-SEAT cells carrying seatLabel', () => {
    expect(() =>
      validateSeatLayoutOrThrow(10, {
        rows: 1,
        columns: 3,
        cells: [
          {
            rowNumber: 1,
            columnNumber: 1,
            cellType: 'SEAT',
            seatLabel: '1A',
            positionType: 'WINDOW',
          },
        ],
      }),
    ).toThrow(DomainException);

    expect(() =>
      validateSeatLayoutOrThrow(0, {
        rows: 1,
        columns: 3,
        cells: [
          {
            rowNumber: 1,
            columnNumber: 1,
            cellType: 'DRIVER',
            seatLabel: 'D1',
          },
        ],
      }),
    ).toThrow(DomainException);
  });
});
