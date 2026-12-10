import 'dart:math';
import 'package:dio/dio.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/storage/local_database.dart';
import '../domain/booking_models.dart';

String _generateUuidV4() {
  final rng = Random.secure();
  final bytes = List<int>.generate(16, (_) => rng.nextInt(256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
}

class BookingListResult {
  const BookingListResult({
    required this.bookings,
    required this.isOfflineCache,
  });

  final List<BookingDetailModel> bookings;
  final bool isOfflineCache;
}

class BookingRepository {
  BookingRepository({
    required DioClient dioClient,
    required LocalDatabase localDatabase,
  })  : _dio = dioClient.dio,
        _localDatabase = localDatabase;

  final Dio _dio;
  final LocalDatabase _localDatabase;

  Future<BookingDetailModel> createBooking({
    required String holdId,
    required List<TravelerInput> travelers,
    String? idempotencyKey,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/bookings',
        options: Options(
          headers: {'Idempotency-Key': idempotencyKey ?? _generateUuidV4()},
        ),
        data: {
          'holdId': holdId,
          'travelers': travelers.map((t) => t.toJson()).toList(),
        },
      );
      await _localDatabase.saveBookings([res.data!]);
      return BookingDetailModel.fromJson(res.data!);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<BookingListResult> listMyBookings({String? status}) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/passengers/me/bookings',
        queryParameters: {
          'limit': 50,
          if (status != null && status.isNotEmpty) 'status': status,
        },
      );
      final raw = (res.data?['data'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>();
      await _localDatabase.saveBookings(raw);
      return BookingListResult(
        bookings: raw.map(BookingDetailModel.fromJson).toList(),
        isOfflineCache: false,
      );
    } on DioException catch (e) {
      final cached = await _localDatabase.getCachedBookings();
      if (cached.isNotEmpty) {
        final models = cached.map(BookingDetailModel.fromJson).toList();
        return BookingListResult(
          bookings: status != null && status.isNotEmpty
              ? models.where((b) => b.bookingStatus == status).toList()
              : models,
          isOfflineCache: true,
        );
      }
      throw ApiException.fromDioError(e);
    }
  }

  Future<BookingDetailModel> getBookingDetail(String bookingId) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/bookings/$bookingId');
      await _localDatabase.saveBookings([res.data!]);
      return BookingDetailModel.fromJson(res.data!);
    } on DioException catch (e) {
      final cached = await _localDatabase.getCachedBookings();
      final match = cached.cast<Map<String, dynamic>?>().firstWhere(
            (b) => b?['id'] == bookingId,
            orElse: () => null,
          );
      if (match != null) {
        return BookingDetailModel.fromJson(match);
      }
      throw ApiException.fromDioError(e);
    }
  }

  Future<RefundRecordModel?> cancelBooking({
    required String bookingId,
    String? reason,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/bookings/$bookingId/cancel',
        options: Options(headers: {'Idempotency-Key': _generateUuidV4()}),
        data: {
          if (reason != null && reason.trim().isNotEmpty)
            'reason': reason.trim(),
        },
      );
      final refundJson = res.data?['refund'] as Map<String, dynamic>?;
      return refundJson != null ? RefundRecordModel.fromJson(refundJson) : null;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<List<RefundRecordModel>> getBookingRefunds(String bookingId) async {
    try {
      final res =
          await _dio.get<Map<String, dynamic>>('/bookings/$bookingId/refunds');
      final raw = res.data?['data'] as List<dynamic>? ?? const [];
      return raw
          .map((e) => RefundRecordModel.fromJson(e as Map<String, dynamic>))
          .toList();
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
