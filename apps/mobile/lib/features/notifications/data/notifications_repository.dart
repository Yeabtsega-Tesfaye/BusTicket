import 'package:dio/dio.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/network/dio_client.dart';
import '../domain/notification_models.dart';

class NotificationsRepository {
  NotificationsRepository({required DioClient dioClient}) : _dio = dioClient.dio;

  final Dio _dio;

  Future<List<NotificationModel>> listNotifications() async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/notifications',
        queryParameters: {'limit': 50},
      );
      final raw = res.data?['data'] as List<dynamic>? ?? const [];
      return raw
          .map((e) => NotificationModel.fromJson(e as Map<String, dynamic>))
          .toList();
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<NotificationModel> markRead(String notificationId) async {
    try {
      final res = await _dio.patch<Map<String, dynamic>>(
        '/notifications/$notificationId/read',
      );
      return NotificationModel.fromJson(res.data!);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
