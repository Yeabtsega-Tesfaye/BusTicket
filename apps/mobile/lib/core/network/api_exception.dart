import 'package:dio/dio.dart';

/// User-safe domain/API error mapped cleanly from NestJS `ErrorResponseBody` (`NFR-017`).
class ApiException implements Exception {
  const ApiException({
    required this.statusCode,
    required this.code,
    required this.message,
  });

  final int statusCode;
  final String code;
  final String message;

  static ApiException fromDioError(
    DioException error, {
    String networkFallback =
        'Unable to reach BusTicket Ethiopia server. Check your connection.',
  }) {
    final response = error.response;
    if (response == null) {
      return ApiException(
        statusCode: 0,
        code: 'NETWORK_ERROR',
        message: networkFallback,
      );
    }

    final data = response.data;
    if (data is Map<String, dynamic> && data['error'] is Map<String, dynamic>) {
      final errObj = data['error'] as Map<String, dynamic>;
      return ApiException(
        statusCode: (errObj['statusCode'] as num?)?.toInt() ??
            response.statusCode ??
            500,
        code: (errObj['code'] as String?) ?? 'API_ERROR',
        message: (errObj['message'] as String?) ?? 'Request failed.',
      );
    }

    return ApiException(
      statusCode: response.statusCode ?? 500,
      code: 'HTTP_ERROR',
      message: response.statusMessage ?? 'Request failed.',
    );
  }

  @override
  String toString() => message;
}
