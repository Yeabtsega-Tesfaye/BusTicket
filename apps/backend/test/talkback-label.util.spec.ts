import { buildSeatTalkBackLabels } from '../src/modules/trips/utils/talkback-label.util';

describe('buildSeatTalkBackLabels (FR-103)', () => {
  it('generates localized EN and AM TalkBack descriptions for bookable SEAT cells', () => {
    const availableWindow = buildSeatTalkBackLabels({
      rowNumber: 2,
      columnNumber: 1,
      cellType: 'SEAT',
      seatLabel: '1A',
      positionType: 'WINDOW',
      state: 'AVAILABLE',
    });

    expect(availableWindow.accessibilityLabelEn).toBe(
      'Row 2, Seat 1A, Window, Available',
    );
    expect(availableWindow.accessibilityLabelAm).toBe(
      'ረድፍ 2፣ መቀመጫ 1A፣ መስኮት፣ ክፍት',
    );

    const heldMiddle = buildSeatTalkBackLabels({
      rowNumber: 3,
      columnNumber: 2,
      cellType: 'SEAT',
      seatLabel: '2B',
      positionType: 'MIDDLE',
      state: 'HELD',
    });
    expect(heldMiddle.accessibilityLabelEn).toBe(
      'Row 3, Seat 2B, Middle, Held',
    );
    expect(heldMiddle.accessibilityLabelAm).toContain('በጊዜያዊነት የተያዘ');

    const bookedAisle = buildSeatTalkBackLabels({
      rowNumber: 4,
      columnNumber: 4,
      cellType: 'SEAT',
      seatLabel: '3C',
      positionType: 'AISLE',
      state: 'BOOKED',
    });
    expect(bookedAisle.accessibilityLabelEn).toBe(
      'Row 4, Seat 3C, Aisle, Booked',
    );
    expect(bookedAisle.accessibilityLabelAm).toContain('ተይዟል');
  });

  it('generates localized EN and AM descriptions for non-seat layout cells', () => {
    const aisle = buildSeatTalkBackLabels({
      rowNumber: 2,
      columnNumber: 3,
      cellType: 'AISLE',
      seatLabel: null,
      positionType: null,
      state: null,
    });
    expect(aisle.accessibilityLabelEn).toBe('Row 2, Column 3, Aisle');
    expect(aisle.accessibilityLabelAm).toBe('ረድፍ 2፣ አምድ 3፣ መተላለፊያ');

    expect(
      buildSeatTalkBackLabels({
        rowNumber: 1,
        columnNumber: 1,
        cellType: 'DRIVER',
        seatLabel: null,
        positionType: null,
        state: null,
      }).accessibilityLabelEn,
    ).toContain('Driver cabin');

    expect(
      buildSeatTalkBackLabels({
        rowNumber: 1,
        columnNumber: 4,
        cellType: 'DOOR',
        seatLabel: null,
        positionType: null,
        state: null,
      }).accessibilityLabelAm,
    ).toContain('የአውቶቡስ በር');

    expect(
      buildSeatTalkBackLabels({
        rowNumber: 1,
        columnNumber: 2,
        cellType: 'EMPTY',
        seatLabel: null,
        positionType: null,
        state: null,
      }).accessibilityLabelEn,
    ).toContain('Empty space');
  });
});
