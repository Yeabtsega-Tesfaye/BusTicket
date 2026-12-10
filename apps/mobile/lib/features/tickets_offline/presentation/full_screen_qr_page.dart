import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:qr_flutter/qr_flutter.dart';
import '../../../core/di/service_locator.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_cubit.dart';
import '../../../core/platform/screen_brightness_service.dart';
import '../domain/ticket_models.dart';

/// High-brightness full-screen QR view for blind/low-vision TalkBack passengers (`FR-104`).
class FullScreenQrPage extends StatefulWidget {
  const FullScreenQrPage({
    super.key,
    required this.ticket,
    this.brightnessServiceOverride,
  });

  final ElectronicTicketModel ticket;
  final ScreenBrightnessService? brightnessServiceOverride;

  @override
  State<FullScreenQrPage> createState() => _FullScreenQrPageState();
}

class _FullScreenQrPageState extends State<FullScreenQrPage> {
  late final ScreenBrightnessService _brightness;

  @override
  void initState() {
    super.initState();
    _brightness = widget.brightnessServiceOverride ?? sl<ScreenBrightnessService>();
    _brightness.enableFullBrightness();
  }

  @override
  void dispose() {
    _brightness.restoreDefaultBrightness();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<LocaleCubit>().state;
    final l10n = AppLocalizations(lang);

    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: Text(l10n.fullScreenQr),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  widget.ticket.routeDisplay(lang),
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                    color: Colors.black,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  '${widget.ticket.travelerName} — Seat ${widget.ticket.seatLabel}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 16, color: Colors.black87),
                ),
                const SizedBox(height: 24),
                Semantics(
                  label:
                      'High brightness QR code for ${widget.ticket.travelerName}, seat ${widget.ticket.seatLabel}',
                  child: QrImageView(
                    data: widget.ticket.signedQrPayload,
                    version: QrVersions.auto,
                    size: 270,
                    backgroundColor: Colors.white,
                  ),
                ),
                const SizedBox(height: 20),
                Semantics(
                  label:
                      'Ticket ID: ${l10n.ticketCodeTalkBack(widget.ticket.ticketId)}',
                  child: SelectableText(
                    widget.ticket.ticketId,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.bold,
                      letterSpacing: 1.5,
                      color: Colors.black,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
