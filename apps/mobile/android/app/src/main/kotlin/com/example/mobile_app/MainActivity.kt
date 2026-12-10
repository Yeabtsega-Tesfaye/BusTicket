package com.example.mobile_app

import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    companion object {
        private const val BRIGHTNESS_CHANNEL = "com.busticket.ethiopia/brightness"
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            BRIGHTNESS_CHANNEL,
        ).setMethodCallHandler { call, result ->
            when (call.method) {
                "setMaxBrightness" -> {
                    val params = window.attributes
                    params.screenBrightness = 1.0f
                    window.attributes = params
                    result.success(true)
                }
                "resetBrightness" -> {
                    val params = window.attributes
                    params.screenBrightness =
                        WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
                    window.attributes = params
                    result.success(true)
                }
                else -> result.notImplemented()
            }
        }
    }
}
