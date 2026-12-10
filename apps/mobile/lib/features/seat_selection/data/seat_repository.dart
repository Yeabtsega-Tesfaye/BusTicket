import 'package:dio/dio.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/network/dio_client.dart';
import '../domain/seat_models.dart';

class SeatRepository {
  SeatRepository({required DioClient dioClient}) : _dio = dioClient.dio;

  final Dio _dio;

  Future<SeatMapResponseModel> getTripSeats(String tripId) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/trips/$tripId/seats',
        options: Options(extra: {'skipAuth': true}),
      );
      return SeatMapResponseModel.fromJson(res.data!);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<SeatHoldModel> holdSeats({
    required String tripId,
    required List<String> seatLabels,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/trips/$tripId/holds',
        data: {'seatLabels': seatLabels},
      );
      return SeatHoldModel.fromJson(res.data!);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<SeatHoldModel> getHold(String holdId) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/holds/$holdId');
      return SeatHoldModel.fromJson(res.data!);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> releaseHold(String holdId) async {
    try {
      await _dio.delete<void>('/holds/$holdId');
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
