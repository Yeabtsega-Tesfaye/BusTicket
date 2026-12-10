import 'package:flutter/services.dart';

/// Sets Android window screen brightness to max for full-screen QR scanning (`FR-104`) and restores default on exit.
class ScreenBrightnessService {
  static const MethodChannel _channel =
      MethodChannel('com.busticket.ethiopia/brightness');

  Future<void> enableFullBrightness() async {
    try {
      await _channel.invokeMethod<bool>('setMaxBrightness');
    } on MissingPluginException {
      // Safe no-op in widget tests or non-Android runtimes
    } on PlatformException {
      // Ignore brightness permission/platform issues gracefully
    }
  }

  Future<void> restoreDefaultBrightness() async {
    try {
      await _channel.invokeMethod<bool>('resetBrightness');
    } on MissingPluginException {
      // Safe no-op in widget tests or non-Android runtimes
    } on PlatformException {
      // Ignore brightness permission/platform issues gracefully
    }
  }
}
