import type {
  SeatCellType,
  SeatPositionType,
  SeatStatus,
} from '../../../database/database.types';

export interface TalkBackLabelInput {
  rowNumber: number;
  columnNumber: number;
  cellType: SeatCellType;
  seatLabel: string | null;
  positionType: SeatPositionType | null;
  state: SeatStatus | null;
}

export interface TalkBackLabels {
  accessibilityLabelEn: string;
  accessibilityLabelAm: string;
}

const POSITION_EN: Record<SeatPositionType, string> = {
  WINDOW: 'Window',
  AISLE: 'Aisle',
  MIDDLE: 'Middle',
};

const POSITION_AM: Record<SeatPositionType, string> = {
  WINDOW: 'መስኮት',
  AISLE: 'መተላለፊያ',
  MIDDLE: 'መካከል',
};

const STATE_EN: Record<SeatStatus, string> = {
  AVAILABLE: 'Available',
  HELD: 'Held',
  BOOKED: 'Booked',
};

const STATE_AM: Record<SeatStatus, string> = {
  AVAILABLE: 'ክፍት',
  HELD: 'በጊዜያዊነት የተያዘ',
  BOOKED: 'ተይዟል',
};

/**
 * Generates localized English and Amharic TalkBack accessibility descriptions for every cell
 * in a bus seating layout (`FR-103`).
 */
export function buildSeatTalkBackLabels(
  input: TalkBackLabelInput,
): TalkBackLabels {
  if (input.cellType === 'SEAT') {
    const label = input.seatLabel ?? `${input.rowNumber}-${input.columnNumber}`;
    const posEn = input.positionType ? POSITION_EN[input.positionType] : 'Seat';
    const posAm = input.positionType ? POSITION_AM[input.positionType] : 'መቀመጫ';
    const state = input.state ?? 'AVAILABLE';

    return {
      accessibilityLabelEn: `Row ${input.rowNumber}, Seat ${label}, ${posEn}, ${STATE_EN[state]}`,
      accessibilityLabelAm: `ረድፍ ${input.rowNumber}፣ መቀመጫ ${label}፣ ${posAm}፣ ${STATE_AM[state]}`,
    };
  }

  switch (input.cellType) {
    case 'AISLE':
      return {
        accessibilityLabelEn: `Row ${input.rowNumber}, Column ${input.columnNumber}, Aisle`,
        accessibilityLabelAm: `ረድፍ ${input.rowNumber}፣ አምድ ${input.columnNumber}፣ መተላለፊያ`,
      };
    case 'DRIVER':
      return {
        accessibilityLabelEn: `Row ${input.rowNumber}, Column ${input.columnNumber}, Driver cabin`,
        accessibilityLabelAm: `ረድፍ ${input.rowNumber}፣ አምድ ${input.columnNumber}፣ የአሽከርካሪ ክፍል`,
      };
    case 'DOOR':
      return {
        accessibilityLabelEn: `Row ${input.rowNumber}, Column ${input.columnNumber}, Bus door`,
        accessibilityLabelAm: `ረድፍ ${input.rowNumber}፣ አምድ ${input.columnNumber}፣ የአውቶቡስ በር`,
      };
    case 'EMPTY':
      return {
        accessibilityLabelEn: `Row ${input.rowNumber}, Column ${input.columnNumber}, Empty space`,
        accessibilityLabelAm: `ረድፍ ${input.rowNumber}፣ አምድ ${input.columnNumber}፣ ባዶ ቦታ`,
      };
  }
}
