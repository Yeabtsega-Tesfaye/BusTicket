import 'dart:math';
import 'package:dio/dio.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/network/dio_client.dart';
import '../domain/payment_models.dart';

String _uuid() {
  final rng = Random.secure();
  final bytes = List<int>.generate(16, (_) => rng.nextInt(256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
}

class PaymentRepository {
  PaymentRepository({required DioClient dioClient}) : _dio = dioClient.dio;

  final Dio _dio;

  Future<PaymentInitiationModel> initiatePayment({
    required String bookingId,
    String? returnUrl,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/payments/initiate',
        options: Options(headers: {'Idempotency-Key': _uuid()}),
        data: {
          'bookingId': bookingId,
          'returnUrl': ?returnUrl,
        },
      );
      return PaymentInitiationModel.fromJson(res.data!);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<PaymentStatusModel> getPaymentStatus(String txRef) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/payments/$txRef/status');
      return PaymentStatusModel.fromJson(res.data!);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
