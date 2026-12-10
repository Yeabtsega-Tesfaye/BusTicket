import 'package:get_it/get_it.dart';
import '../../features/auth/data/auth_repository.dart';
import '../../features/booking/data/booking_repository.dart';
import '../../features/notifications/data/notifications_repository.dart';
import '../../features/payment/data/payment_repository.dart';
import '../../features/search/data/search_repository.dart';
import '../../features/seat_selection/data/seat_repository.dart';
import '../../features/tickets_offline/data/tickets_repository.dart';
import '../l10n/locale_cubit.dart';
import '../network/dio_client.dart';
import '../platform/screen_brightness_service.dart';
import '../storage/local_database.dart';
import '../storage/secure_token_storage.dart';

final sl = GetIt.instance;

Future<void> configureDependencies() async {
  if (sl.isRegistered<LocalDatabase>()) {
    return;
  }

  final tokenStorage = SecureTokenStorage();
  final localDb = LocalDatabase();
  final dioClient = DioClient(tokenStorage: tokenStorage);

  sl
    ..registerSingleton<SecureTokenStorage>(tokenStorage)
    ..registerSingleton<LocalDatabase>(localDb)
    ..registerSingleton<DioClient>(dioClient)
    ..registerSingleton<ScreenBrightnessService>(ScreenBrightnessService());

  final authRepo = AuthRepository(
    dioClient: dioClient,
    tokenStorage: tokenStorage,
    localDatabase: localDb,
  );
  final localeCubit = LocaleCubit(
    localDatabase: localDb,
    onSyncLanguage: authRepo.tryUpdatePreferredLanguage,
  );

  sl
    ..registerSingleton<AuthRepository>(authRepo)
    ..registerSingleton<LocaleCubit>(localeCubit)
    ..registerSingleton<SearchRepository>(
      SearchRepository(dioClient: dioClient, localDatabase: localDb),
    )
    ..registerSingleton<SeatRepository>(SeatRepository(dioClient: dioClient))
    ..registerSingleton<BookingRepository>(
      BookingRepository(dioClient: dioClient, localDatabase: localDb),
    )
    ..registerSingleton<PaymentRepository>(
      PaymentRepository(dioClient: dioClient),
    )
    ..registerSingleton<TicketsRepository>(
      TicketsRepository(dioClient: dioClient, localDatabase: localDb),
    )
    ..registerSingleton<NotificationsRepository>(
      NotificationsRepository(dioClient: dioClient),
    );

  await localeCubit.loadSavedLocale();
}
