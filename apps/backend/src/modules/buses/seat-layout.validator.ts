import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../common/exceptions/domain.exception';
import type {
  SeatCellType,
  SeatPositionType,
} from '../../database/database.types';
import type { SeatLayoutDto } from './dto/buses.dto';

export interface ValidatedSeatCell {
  rowNumber: number;
  columnNumber: number;
  cellType: SeatCellType;
  seatLabel: string | null;
  positionType: SeatPositionType | null;
}

/**
 * Validates grid coordinates, label uniqueness, positionType rules, and total capacity (BR-011).
 */
export function validateSeatLayoutOrThrow(
  expectedCapacity: number,
  layout: SeatLayoutDto,
): ValidatedSeatCell[] {
  const seenCoords = new Set<string>();
  const seenLabels = new Set<string>();
  const normalizedCells: ValidatedSeatCell[] = [];
  let seatCount = 0;

  for (const cell of layout.cells) {
    if (cell.rowNumber > layout.rows || cell.columnNumber > layout.columns) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        `Cell (${cell.rowNumber}, ${cell.columnNumber}) exceeds grid bounds ${layout.rows}x${layout.columns}.`,
      );
    }

    const coordKey = `${cell.rowNumber}:${cell.columnNumber}`;
    if (seenCoords.has(coordKey)) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        `Duplicate grid coordinate (${cell.rowNumber}, ${cell.columnNumber}).`,
      );
    }
    seenCoords.add(coordKey);

    if (cell.cellType === 'SEAT') {
      const normalizedLabel = cell.seatLabel?.trim().toUpperCase() ?? '';
      if (normalizedLabel.length === 0) {
        throw new DomainException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          `SEAT cell at (${cell.rowNumber}, ${cell.columnNumber}) requires a non-empty seatLabel.`,
        );
      }
      if (!cell.positionType) {
        throw new DomainException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          `SEAT cell ${normalizedLabel} requires positionType (WINDOW, AISLE, or MIDDLE).`,
        );
      }
      if (seenLabels.has(normalizedLabel)) {
        throw new DomainException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          `Duplicate bookable seatLabel '${normalizedLabel}'.`,
        );
      }
      seenLabels.add(normalizedLabel);
      seatCount += 1;

      normalizedCells.push({
        rowNumber: cell.rowNumber,
        columnNumber: cell.columnNumber,
        cellType: 'SEAT',
        seatLabel: normalizedLabel,
        positionType: cell.positionType,
      });
    } else {
      if (
        (cell.seatLabel !== undefined &&
          cell.seatLabel !== null &&
          cell.seatLabel.trim().length > 0) ||
        (cell.positionType !== undefined && cell.positionType !== null)
      ) {
        throw new DomainException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          `Non-SEAT cell (${cell.cellType}) must not specify seatLabel or positionType.`,
        );
      }
      normalizedCells.push({
        rowNumber: cell.rowNumber,
        columnNumber: cell.columnNumber,
        cellType: cell.cellType,
        seatLabel: null,
        positionType: null,
      });
    }
  }

  if (seatCount !== expectedCapacity) {
    throw new DomainException(
      HttpStatus.BAD_REQUEST,
      'SEAT_CAPACITY_MISMATCH',
      `Layout defines ${seatCount} bookable seats, which does not match bus seatCapacity (${expectedCapacity}).`,
    );
  }

  return normalizedCells;
}
