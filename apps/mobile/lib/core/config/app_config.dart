import 'package:flutter/foundation.dart';

/// Compile-time and runtime configuration constants for BusTicket Ethiopia mobile app.
class AppConfig {
  AppConfig._();

  static const String _envApiBaseUrl = String.fromEnvironment('API_BASE_URL');

  /// Base REST API URL. Uses localhost on desktop/web previews and `10.0.2.2` on Android emulators.
  static String get apiBaseUrl {
    if (_envApiBaseUrl.isNotEmpty) {
      return _envApiBaseUrl;
    }
    if (kIsWeb || defaultTargetPlatform == TargetPlatform.linux) {
      return 'http://localhost:3000/api/v1';
    }
    return 'http://10.0.2.2:3000/api/v1';
  }
}
