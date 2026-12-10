import 'package:dio/dio.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/storage/local_database.dart';
import '../domain/ticket_models.dart';

class BookingTicketsResult {
  const BookingTicketsResult({
    required this.tickets,
    required this.isOfflineCache,
  });

  final List<ElectronicTicketModel> tickets;
  final bool isOfflineCache;
}

/// Fetches booking e-tickets and persists them to SQLite (`FR-065`) so airplane-mode display always works.
class TicketsRepository {
  TicketsRepository({
    required DioClient dioClient,
    required LocalDatabase localDatabase,
  })  : _dio = dioClient.dio,
        _localDatabase = localDatabase;

  final Dio _dio;
  final LocalDatabase _localDatabase;

  Future<BookingTicketsResult> getBookingTickets(String bookingId) async {
    try {
      final res =
          await _dio.get<Map<String, dynamic>>('/bookings/$bookingId/tickets');
      final raw = (res.data?['tickets'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      await _localDatabase.saveTicketsForBooking(bookingId, raw);
      return BookingTicketsResult(
        tickets: raw.map(ElectronicTicketModel.fromJson).toList(),
        isOfflineCache: false,
      );
    } on DioException catch (e) {
      final cached = await _localDatabase.getCachedTicketsForBooking(bookingId);
      if (cached.isNotEmpty) {
        return BookingTicketsResult(
          tickets: cached.map(ElectronicTicketModel.fromJson).toList(),
          isOfflineCache: true,
        );
      }
      throw ApiException.fromDioError(e);
    }
  }

  Future<List<ElectronicTicketModel>> getAllCachedTickets() async {
    final rows = await _localDatabase.getAllCachedTickets();
    return rows.map(ElectronicTicketModel.fromJson).toList();
  }
}
