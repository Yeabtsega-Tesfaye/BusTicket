import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Android Keystore-backed encrypted credential store for JWT tokens (`ADR-03`).
class SecureTokenStorage {
  SecureTokenStorage({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
            );

  static const _keyAccess = 'bte_access_token';
  static const _keyRefresh = 'bte_refresh_token';
  static const _keyUserId = 'bte_user_id';
  static const _keyUserName = 'bte_user_name';

  final FlutterSecureStorage _storage;
  final Map<String, String> _previewMemory = {};

  bool get _allowPreviewMemoryFallback =>
      kIsWeb || defaultTargetPlatform != TargetPlatform.android;

  Future<void> _writeKey(String key, String value) async {
    if (!_allowPreviewMemoryFallback) {
      await _storage.write(key: key, value: value);
      return;
    }
    try {
      await _storage.write(key: key, value: value);
    } catch (_) {
      _previewMemory[key] = value;
    }
  }

  Future<String?> _readKey(String key) async {
    if (!_allowPreviewMemoryFallback) {
      return _storage.read(key: key);
    }
    try {
      return await _storage.read(key: key) ?? _previewMemory[key];
    } catch (_) {
      return _previewMemory[key];
    }
  }

  Future<void> _deleteKey(String key) async {
    if (!_allowPreviewMemoryFallback) {
      await _storage.delete(key: key);
      return;
    }
    _previewMemory.remove(key);
    try {
      await _storage.delete(key: key);
    } catch (_) {
      // Ignore keyring unavailability on Linux desktop previews
    }
  }

  Future<void> saveSession({
    required String accessToken,
    required String refreshToken,
    required String userId,
    required String fullName,
  }) async {
    await _writeKey(_keyAccess, accessToken);
    await _writeKey(_keyRefresh, refreshToken);
    await _writeKey(_keyUserId, userId);
    await _writeKey(_keyUserName, fullName);
  }

  Future<String?> getAccessToken() => _readKey(_keyAccess);
  Future<String?> getRefreshToken() => _readKey(_keyRefresh);
  Future<String?> getUserId() => _readKey(_keyUserId);
  Future<String?> getUserName() => _readKey(_keyUserName);

  Future<void> clearAll() async {
    await _deleteKey(_keyAccess);
    await _deleteKey(_keyRefresh);
    await _deleteKey(_keyUserId);
    await _deleteKey(_keyUserName);
  }
}
