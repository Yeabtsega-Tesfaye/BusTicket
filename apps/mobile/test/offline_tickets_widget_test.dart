import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app/core/l10n/locale_cubit.dart';
import 'package:mobile_app/core/platform/screen_brightness_service.dart';
import 'package:mobile_app/core/storage/local_database.dart';
import 'package:mobile_app/core/theme/app_theme.dart';
import 'package:mobile_app/features/tickets_offline/data/tickets_repository.dart';
import 'package:mobile_app/features/tickets_offline/domain/ticket_models.dart';
import 'package:mobile_app/features/tickets_offline/presentation/booking_tickets_page.dart';
import 'package:mobile_app/features/tickets_offline/presentation/full_screen_qr_page.dart';
import 'package:mocktail/mocktail.dart';
import 'package:qr_flutter/qr_flutter.dart';

class _MockTicketsRepository extends Mock implements TicketsRepository {}

class _FakeLocalDatabase extends LocalDatabase {
  String? _lang;
  final Map<String, List<Map<String, dynamic>>> _ticketsByBooking = {};

  @override
  Future<String?> getPreferredLanguage() async => _lang;

  @override
  Future<void> setPreferredLanguage(String langCode) async {
    _lang = langCode;
  }

  @override
  Future<void> saveTicketsForBooking(
    String bookingId,
    List<Map<String, dynamic>> tickets,
  ) async {
    _ticketsByBooking[bookingId] = tickets;
  }

  @override
  Future<List<Map<String, dynamic>>> getCachedTicketsForBooking(
    String bookingId,
  ) async {
    return _ticketsByBooking[bookingId] ?? const [];
  }

  @override
  Future<void> close() async {}
}

class _FakeBrightnessService extends ScreenBrightnessService {
  bool fullEnabled = false;
  bool restored = false;

  @override
  Future<void> enableFullBrightness() async {
    fullEnabled = true;
  }

  @override
  Future<void> restoreDefaultBrightness() async {
    restored = true;
  }
}

void main() {
  const sampleTicket = ElectronicTicketModel(
    id: 'ticket-uuid-1',
    ticketId: 'TKT-261209-OFF01',
    bookingReference: 'BTE-OFF-001',
    tripId: 'trip-1',
    operatorName: 'Selam Bus Line',
    originEn: 'Addis Ababa',
    originAm: 'አዲስ አበባ',
    destinationEn: 'Hawassa',
    destinationAm: 'ሀዋሳ',
    departureTimeUtc: '2026-12-12T06:00:00Z',
    departureTimeEat: '2026-12-12T09:00:00+03:00',
    travelerName: 'Mekdes Kebede',
    seatLabel: '1A',
    status: 'ACTIVE',
    signedQrPayload: 'eyJ2IjoxfQ.signature-test',
    issuedAtUtc: '2026-12-09T10:00:00Z',
    usedAtUtc: null,
  );

  test(
    'LocaleCubit persists language switch locally (`FR-106`)',
    () async {
      final db = _FakeLocalDatabase();
      final localeCubit = LocaleCubit(localDatabase: db);

      await localeCubit.setLanguage('am', syncBackend: false);
      expect(localeCubit.state, 'am');
      expect(await db.getPreferredLanguage(), 'am');

      await localeCubit.close();
      await db.close();
    },
  );

  testWidgets(
    'BookingTicketsPage renders offline tickets + bilingual EN/AM & FullScreenQrPage toggles max brightness (FR-104)',
    (tester) async {
      final repo = _MockTicketsRepository();
      when(() => repo.getAllCachedTickets())
          .thenAnswer((_) async => [sampleTicket]);

      final db = _FakeLocalDatabase();
      final localeCubit = LocaleCubit(localDatabase: db);

      await tester.pumpWidget(
        BlocProvider<LocaleCubit>.value(
          value: localeCubit,
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            home: BookingTicketsPage(ticketsRepositoryOverride: repo),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(QrImageView), findsOneWidget);
      expect(find.text('Addis Ababa -> Hawassa'), findsOneWidget);
      expect(find.text('TKT-261209-OFF01'), findsOneWidget);

      await localeCubit.setLanguage('am', syncBackend: false);
      await tester.pumpAndSettle();
      expect(find.text('አዲስ አበባ -> ሀዋሳ'), findsOneWidget);

      // Test FullScreenQrPage brightness + character-by-character TalkBack Ticket ID (`FR-104`) at 200% font scale
      final brightness = _FakeBrightnessService();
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
            home: FullScreenQrPage(
              ticket: sampleTicket,
              brightnessServiceOverride: brightness,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(brightness.fullEnabled, isTrue);
      expect(
        find.bySemanticsLabel(
          'Ticket ID: T K T - 2 6 1 2 0 9 - O F F 0 1',
        ),
        findsOneWidget,
      );

      // Disposing restores default brightness
      await tester.pumpWidget(const SizedBox.shrink());
      expect(brightness.restored, isTrue);

      await db.close();
      await localeCubit.close();
    },
  );
}
