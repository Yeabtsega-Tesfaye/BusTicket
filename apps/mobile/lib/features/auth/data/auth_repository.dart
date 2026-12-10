import 'package:dio/dio.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/storage/local_database.dart';
import '../../../core/storage/secure_token_storage.dart';
import '../domain/auth_models.dart';

class AuthRepository {
  AuthRepository({
    required DioClient dioClient,
    required SecureTokenStorage tokenStorage,
    required LocalDatabase localDatabase,
  })  : _dio = dioClient.dio,
        _tokenStorage = tokenStorage,
        _localDatabase = localDatabase;

  final Dio _dio;
  final SecureTokenStorage _tokenStorage;
  final LocalDatabase _localDatabase;

  Future<bool> hasStoredSession() async {
    final access = await _tokenStorage.getAccessToken();
    final refresh = await _tokenStorage.getRefreshToken();
    return (access != null && access.isNotEmpty) ||
        (refresh != null && refresh.isNotEmpty);
  }

  Future<void> registerPassenger({
    required String fullName,
    required String email,
    required String phone,
    required String password,
    required String preferredLanguage,
  }) async {
    try {
      await _dio.post<void>(
        '/auth/register',
        options: Options(extra: {'skipAuth': true}),
        data: {
          'fullName': fullName.trim(),
          'email': email.trim(),
          'phone': phone.trim(),
          'password': password,
          'preferredLanguage': preferredLanguage,
        },
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<PassengerUser> verifyAccount({
    required String identifier,
    required String code,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/auth/verify',
        options: Options(extra: {'skipAuth': true}),
        data: {'identifier': identifier.trim(), 'code': code.trim()},
      );
      return await _persistAuthTokens(res.data!);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<PassengerUser> login({
    required String identifier,
    required String password,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/auth/login',
        options: Options(extra: {'skipAuth': true}),
        data: {'identifier': identifier.trim(), 'password': password},
      );
      return await _persistAuthTokens(res.data!);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> forgotPassword(String identifier) async {
    try {
      await _dio.post<void>(
        '/auth/password/forgot',
        options: Options(extra: {'skipAuth': true}),
        data: {'identifier': identifier.trim()},
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> resetPassword({
    required String identifier,
    required String token,
    required String newPassword,
  }) async {
    try {
      await _dio.post<void>(
        '/auth/password/reset',
        options: Options(extra: {'skipAuth': true}),
        data: {
          'identifier': identifier.trim(),
          'token': token.trim(),
          'newPassword': newPassword,
        },
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    try {
      await _dio.post<void>(
        '/auth/password/change',
        data: {'currentPassword': currentPassword, 'newPassword': newPassword},
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<PassengerProfile> getMyProfile() async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/passengers/me');
      return PassengerProfile.fromJson(res.data!);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<PassengerProfile> updateMyProfile({
    String? fullName,
    String? phone,
    String? preferredLanguage,
    bool? pushEnabled,
    bool? emailNotificationsEnabled,
  }) async {
    try {
      final res = await _dio.patch<Map<String, dynamic>>(
        '/passengers/me',
        data: {
          if (fullName != null) 'fullName': fullName.trim(),
          if (phone != null) 'phone': phone.trim(),
          'preferredLanguage': ?preferredLanguage,
          'pushEnabled': ?pushEnabled,
          'emailNotificationsEnabled': ?emailNotificationsEnabled,
        },
      );
      return PassengerProfile.fromJson(res.data!);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> tryUpdatePreferredLanguage(String languageCode) async {
    if (!await hasStoredSession()) {
      return;
    }
    try {
      await updateMyProfile(preferredLanguage: languageCode);
    } catch (_) {
      // Offline or expired session still keeps local SQLite preference (`FR-106`)
    }
  }

  Future<void> logout() async {
    final refreshToken = await _tokenStorage.getRefreshToken();
    if (refreshToken != null && refreshToken.isNotEmpty) {
      try {
        await _dio.post<void>(
          '/auth/logout',
          data: {'refreshToken': refreshToken},
        );
      } catch (_) {
        // Best effort revocation when offline
      }
    }
    await _tokenStorage.clearAll();
    await _localDatabase.clearCachedTravelData();
  }

  Future<PassengerUser> _persistAuthTokens(Map<String, dynamic> payload) async {
    final userMap = payload['user'] as Map<String, dynamic>? ?? const {};
    final user = PassengerUser.fromJson(userMap);
    if (user.role != 'PASSENGER') {
      throw const ApiException(
        statusCode: 403,
        code: 'ROLE_NOT_SUPPORTED_ON_MOBILE',
        message: 'Only Passenger accounts can sign in to the mobile app.',
      );
    }
    await _tokenStorage.saveSession(
      accessToken: payload['accessToken'] as String,
      refreshToken: payload['refreshToken'] as String,
      userId: user.id,
      fullName: user.fullName,
    );
    return user;
  }
}
