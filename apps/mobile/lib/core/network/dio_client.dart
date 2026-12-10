import 'dart:async';
import 'package:dio/dio.dart';
import '../config/app_config.dart';
import '../storage/secure_token_storage.dart';

/// HTTP client configured for BusTicket Ethiopia REST API with single-flight JWT refresh.
class DioClient {
  DioClient({
    required SecureTokenStorage tokenStorage,
    String? baseUrl,
    void Function()? onUnauthorizedSession,
  })  : _tokenStorage = tokenStorage,
        _onUnauthorizedSession = onUnauthorizedSession,
        dio = Dio(
          BaseOptions(
            baseUrl: baseUrl ?? AppConfig.apiBaseUrl,
            connectTimeout: const Duration(seconds: 15),
            receiveTimeout: const Duration(seconds: 15),
            headers: const {
              'Content-Type': 'application/json',
              'Accept': 'application/json',
            },
          ),
        ) {
    _refreshDio = Dio(
      BaseOptions(
        baseUrl: baseUrl ?? AppConfig.apiBaseUrl,
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 15),
      ),
    );
    _setupInterceptors();
  }

  final Dio dio;
  late final Dio _refreshDio;
  final SecureTokenStorage _tokenStorage;
  final void Function()? _onUnauthorizedSession;

  Completer<bool>? _refreshCompleter;

  void _setupInterceptors() {
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final skipAuth = options.extra['skipAuth'] == true;
          if (!skipAuth) {
            final token = await _tokenStorage.getAccessToken();
            if (token != null && token.isNotEmpty) {
              options.headers['Authorization'] = 'Bearer $token';
            }
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          final status = error.response?.statusCode;
          final requestOptions = error.requestOptions;
          final alreadyRetried = requestOptions.extra['retried'] == true;
          final skipAuth = requestOptions.extra['skipAuth'] == true;

          if (status == 401 && !alreadyRetried && !skipAuth) {
            final refreshed = await _trySingleFlightRefresh();
            if (refreshed) {
              final nextToken = await _tokenStorage.getAccessToken();
              requestOptions.headers['Authorization'] = 'Bearer $nextToken';
              requestOptions.extra['retried'] = true;
              try {
                final retryResponse = await dio.fetch<dynamic>(requestOptions);
                handler.resolve(retryResponse);
                return;
              } on DioException catch (retryErr) {
                handler.next(retryErr);
                return;
              }
            }
          }
          handler.next(error);
        },
      ),
    );
  }

  Future<bool> _trySingleFlightRefresh() async {
    if (_refreshCompleter != null) {
      return _refreshCompleter!.future;
    }

    final completer = Completer<bool>();
    _refreshCompleter = completer;

    try {
      final refreshToken = await _tokenStorage.getRefreshToken();
      if (refreshToken == null || refreshToken.isEmpty) {
        completer.complete(false);
        return false;
      }

      final response = await _refreshDio.post<Map<String, dynamic>>(
        '/auth/refresh',
        data: {'refreshToken': refreshToken},
      );
      final data = response.data;
      if (data == null ||
          data['accessToken'] is! String ||
          data['refreshToken'] is! String) {
        completer.complete(false);
        return false;
      }

      final user = data['user'] as Map<String, dynamic>?;
      await _tokenStorage.saveSession(
        accessToken: data['accessToken'] as String,
        refreshToken: data['refreshToken'] as String,
        userId: (user?['id'] as String?) ??
            (await _tokenStorage.getUserId()) ??
            '',
        fullName: (user?['fullName'] as String?) ??
            (await _tokenStorage.getUserName()) ??
            '',
      );
      completer.complete(true);
      return true;
    } on DioException catch (err) {
      final code = err.response?.statusCode;
      if (code == 401 || code == 403) {
        await _tokenStorage.clearAll();
        _onUnauthorizedSession?.call();
      }
      completer.complete(false);
      return false;
    } catch (_) {
      completer.complete(false);
      return false;
    } finally {
      _refreshCompleter = null;
    }
  }
}
