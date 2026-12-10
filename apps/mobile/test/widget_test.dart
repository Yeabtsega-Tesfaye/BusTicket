import 'package:bloc_test/bloc_test.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app/features/seat_selection/bloc/seat_hold_bloc.dart';
import 'package:mobile_app/features/seat_selection/data/seat_repository.dart';
import 'package:mobile_app/features/seat_selection/domain/seat_models.dart';
import 'package:mocktail/mocktail.dart';

class _MockSeatRepository extends Mock implements SeatRepository {}

void main() {
  late _MockSeatRepository repo;
  late DateTime fakeNow;

  const sampleMap = SeatMapResponseModel(
    tripId: 'trip-1',
    busClass: 'VIP',
    layoutRows: 3,
    layoutColumns: 3,
    seats: [
      SeatCellModel(
        seatLabel: '1A',
        rowNumber: 2,
        columnNumber: 1,
        cellType: 'SEAT',
        positionType: 'WINDOW',
        state: 'AVAILABLE',
        accessibilityLabelEn: 'Row 2, Seat 1A, Window, Available',
        accessibilityLabelAm: 'ረድፍ 2፣ መቀመጫ 1A፣ መስኮት፣ ነፃ',
      ),
      SeatCellModel(
        seatLabel: '1B',
        rowNumber: 2,
        columnNumber: 3,
        cellType: 'SEAT',
        positionType: 'WINDOW',
        state: 'AVAILABLE',
        accessibilityLabelEn: 'Row 2, Seat 1B, Window, Available',
        accessibilityLabelAm: 'ረድፍ 2፣ መቀመጫ 1B፣ መስኮት፣ ነፃ',
      ),
      SeatCellModel(
        seatLabel: '2A',
        rowNumber: 3,
        columnNumber: 1,
        cellType: 'SEAT',
        positionType: 'WINDOW',
        state: 'AVAILABLE',
        accessibilityLabelEn: 'Row 3, Seat 2A, Window, Available',
        accessibilityLabelAm: 'ረድፍ 3፣ መቀመጫ 2A፣ መስኮት፣ ነፃ',
      ),
      SeatCellModel(
        seatLabel: '2B',
        rowNumber: 3,
        columnNumber: 3,
        cellType: 'SEAT',
        positionType: 'WINDOW',
        state: 'AVAILABLE',
        accessibilityLabelEn: 'Row 3, Seat 2B, Window, Available',
        accessibilityLabelAm: 'ረድፍ 3፣ መቀመጫ 2B፣ መስኮት፣ ነፃ',
      ),
      SeatCellModel(
        seatLabel: '3A',
        rowNumber: 4,
        columnNumber: 1,
        cellType: 'SEAT',
        positionType: 'WINDOW',
        state: 'AVAILABLE',
        accessibilityLabelEn: 'Row 4, Seat 3A, Window, Available',
        accessibilityLabelAm: 'ረድፍ 4፣ መቀመጫ 3A፣ መስኮት፣ ነፃ',
      ),
      SeatCellModel(
        seatLabel: '3B',
        rowNumber: 4,
        columnNumber: 3,
        cellType: 'SEAT',
        positionType: 'WINDOW',
        state: 'AVAILABLE',
        accessibilityLabelEn: 'Row 4, Seat 3B, Window, Available',
        accessibilityLabelAm: 'ረድፍ 4፣ መቀመጫ 3B፣ መስኮት፣ ነፃ',
      ),
    ],
  );

  setUp(() {
    repo = _MockSeatRepository();
    fakeNow = DateTime.utc(2026, 12, 10, 10, 0, 0);
    when(() => repo.getTripSeats('trip-1')).thenAnswer((_) async => sampleMap);
    when(() => repo.releaseHold(any())).thenAnswer((_) async {});
  });

  blocTest<SeatHoldBloc, SeatHoldState>(
    'enforces 5-seat max (OD-002), triggers 2m & 30s milestones (FR-105), and expires at 0',
    build: () {
      when(
        () => repo.holdSeats(tripId: 'trip-1', seatLabels: ['1A']),
      ).thenAnswer(
        (_) async => SeatHoldModel(
          holdId: 'hold-1',
          tripId: 'trip-1',
          seatLabels: const ['1A'],
          status: 'ACTIVE',
          expiresAtUtc:
              fakeNow.add(const Duration(seconds: 150)).toIso8601String(),
          remainingSeconds: 150,
        ),
      );
      return SeatHoldBloc(seatRepository: repo, clock: () => fakeNow);
    },
    act: (bloc) async {
      bloc.add(const SeatMapLoadRequested('trip-1'));
      await Future<void>.delayed(Duration.zero);

      for (final s in ['1A', '1B', '2A', '2B', '3A', '3B']) {
        bloc.add(SeatToggled(s));
      }
      // Deselect down to 1 seat and create hold
      for (final s in ['1B', '2A', '2B', '3A']) {
        bloc.add(SeatToggled(s));
      }
      bloc.add(const SeatHoldRequested('trip-1'));
      await Future<void>.delayed(const Duration(milliseconds: 20));

      fakeNow = fakeNow.add(const Duration(seconds: 31)); // 119s left (<= 2m)
      bloc.add(const HoldCountdownTicked());
      await Future<void>.delayed(const Duration(milliseconds: 10));
      expect(
        bloc.state.pendingAnnouncement,
        HoldAnnouncementMilestone.twoMinutes,
      );

      fakeNow = fakeNow.add(const Duration(seconds: 90)); // 29s left (<= 30s)
      bloc.add(const HoldCountdownTicked());
      await Future<void>.delayed(const Duration(milliseconds: 10));
      expect(
        bloc.state.pendingAnnouncement,
        HoldAnnouncementMilestone.thirtySeconds,
      );

      fakeNow = fakeNow.add(const Duration(seconds: 30)); // 0s left -> expired
      bloc.add(const HoldCountdownTicked());
      await Future<void>.delayed(const Duration(milliseconds: 10));
    },
    verify: (bloc) {
      expect(bloc.state.holdExpired, isTrue);
      expect(bloc.state.announcedTwoMinutes, isTrue);
      expect(bloc.state.announcedThirtySeconds, isTrue);
    },
  );
}
