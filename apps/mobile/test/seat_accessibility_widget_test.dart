import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app/core/l10n/locale_cubit.dart';
import 'package:mobile_app/core/storage/local_database.dart';
import 'package:mobile_app/core/theme/app_theme.dart';
import 'package:mobile_app/features/booking/presentation/travelers_form_page.dart';
import 'package:mobile_app/features/seat_selection/bloc/seat_hold_bloc.dart';
import 'package:mobile_app/features/seat_selection/data/seat_repository.dart';
import 'package:mobile_app/features/seat_selection/domain/seat_models.dart';
import 'package:mobile_app/features/seat_selection/presentation/seat_selection_page.dart';
import 'package:mocktail/mocktail.dart';

class _MockSeatRepository extends Mock implements SeatRepository {}

class _FakeLocalDatabase extends LocalDatabase {
  String? _lang;
  @override
  Future<String?> getPreferredLanguage() async => _lang;
  @override
  Future<void> setPreferredLanguage(String langCode) async {
    _lang = langCode;
  }
  @override
  Future<void> close() async {}
}

void main() {

  testWidgets(
    'supports 2D <-> TalkBack linear seat mode (FR-103), >= 48dp hit targets, and 200% font scaling (NFR-037)',
    (tester) async {
      final repo = _MockSeatRepository();
      const seatMap = SeatMapResponseModel(
        tripId: 'trip-a11y',
        busClass: 'VIP',
        layoutRows: 2,
        layoutColumns: 3,
        seats: [
          SeatCellModel(
            seatLabel: null,
            rowNumber: 1,
            columnNumber: 1,
            cellType: 'DRIVER',
            positionType: null,
            state: null,
            accessibilityLabelEn: 'Row 1, Driver area',
            accessibilityLabelAm: 'ረድፍ 1፣ የሹፌር ክፍል',
          ),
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
            state: 'BOOKED',
            accessibilityLabelEn: 'Row 2, Seat 1B, Window, Booked',
            accessibilityLabelAm: 'ረድፍ 2፣ መቀመጫ 1B፣ መስኮት፣ ተሸጧል',
          ),
        ],
      );

      when(() => repo.getTripSeats('trip-a11y')).thenAnswer((_) async => seatMap);
      final seatBloc = SeatHoldBloc(seatRepository: repo)
        ..add(const SeatMapLoadRequested('trip-a11y'));

      final localDb = _FakeLocalDatabase();
      final localeCubit = LocaleCubit(localDatabase: localDb);

      addTearDown(seatBloc.close);

      await tester.pumpWidget(
        BlocProvider<LocaleCubit>.value(
          value: localeCubit,
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context).copyWith(
                textScaler: const TextScaler.linear(2.0),
              ),
              child: child!,
            ),
            home: SeatSelectionPage(
              tripId: 'trip-a11y',
              blocOverride: seatBloc,
            ),
          ),
        ),
      );

      await tester.pumpAndSettle();

      // Verify 2D seat Semantics & >= 48dp minimum touch target
      final seat1AFinder = find.bySemanticsLabel(
        'Row 2, Seat 1A, Window, Available',
      );
      expect(seat1AFinder, findsOneWidget);
      final seatSize = tester.getSize(seat1AFinder);
      expect(seatSize.width, greaterThanOrEqualTo(48));
      expect(seatSize.height, greaterThanOrEqualTo(48));

      // Toggle into TalkBack Screen Reader Linear List mode (`FR-103`)
      await tester.tap(find.text('Screen Reader List'));
      await tester.pumpAndSettle();
      expect(find.text('Row 2, Seat 1A, Window, Available'), findsOneWidget);

      // Select Seat 1A & switch language to Amharic (`FR-106`, `NFR-018`)
      await tester.tap(find.text('Row 2, Seat 1A, Window, Available'));
      await tester.pump();
      expect(seatBloc.state.selectedLabels, ['1A']);

      await localeCubit.setLanguage('am', syncBackend: false);
      await tester.pumpAndSettle();
      expect(find.text('ረድፍ 2፣ መቀመጫ 1A፣ መስኮት፣ ነፃ'), findsOneWidget);

      await tester.pumpWidget(const SizedBox.shrink());
      await localDb.close();
      await localeCubit.close();
    },
  );

  testWidgets('TravelersFormPage renders without overflow at 200% font scale', (
    tester,
  ) async {
    final localDb = _FakeLocalDatabase();
    final localeCubit = LocaleCubit(localDatabase: localDb);

    await tester.pumpWidget(
      BlocProvider<LocaleCubit>.value(
        value: localeCubit,
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: const TextScaler.linear(2.0),
            ),
            child: child!,
          ),
          home: const TravelersFormPage(
            hold: SeatHoldModel(
              holdId: 'hold-200',
              tripId: 'trip-1',
              seatLabels: ['1A', '1B'],
              status: 'ACTIVE',
              expiresAtUtc: '2026-12-10T10:10:00Z',
              remainingSeconds: 600,
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.textContaining('Seat 1A'), findsOneWidget);
    expect(find.textContaining('Seat 1B'), findsOneWidget);

    await localDb.close();
    await localeCubit.close();
  });
}
