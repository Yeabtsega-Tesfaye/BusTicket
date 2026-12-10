import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/di/service_locator.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_cubit.dart';
import '../../booking/domain/booking_models.dart';
import '../../tickets_offline/data/tickets_repository.dart';
import '../data/payment_repository.dart';
import '../domain/payment_models.dart';

class ChapaCheckoutPage extends StatefulWidget {
  const ChapaCheckoutPage({super.key, required this.booking});

  final BookingDetailModel booking;

  @override
  State<ChapaCheckoutPage> createState() => _ChapaCheckoutPageState();
}

class _ChapaCheckoutPageState extends State<ChapaCheckoutPage> {
  PaymentInitiationModel? _init;
  PaymentStatusModel? _status;
  bool _loading = true;
  String? _error;
  Timer? _pollTimer;

  @override
  void initState() {
    super.initState();
    _initiatePayment();
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  Future<void> _initiatePayment() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await sl<PaymentRepository>().initiatePayment(
        bookingId: widget.booking.id,
      );
      setState(() {
        _init = res;
        _loading = false;
      });
      _startPolling(res.txRef);
    } catch (e) {
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  void _startPolling(String txRef) {
    _pollTimer?.cancel();
    _pollTimer = Timer.periodic(
      const Duration(seconds: 3),
      (_) => _checkStatus(txRef),
    );
  }

  Future<void> _checkStatus(String txRef) async {
    try {
      final status = await sl<PaymentRepository>().getPaymentStatus(txRef);
      if (!mounted) return;
      setState(() => _status = status);

      if (status.paymentStatus == 'SUCCESSFUL' &&
          status.bookingStatus == 'CONFIRMED') {
        _pollTimer?.cancel();
        // Pre-cache QR tickets immediately into SQLite (`FR-065`)
        try {
          await sl<TicketsRepository>().getBookingTickets(widget.booking.id);
        } catch (_) {}
        if (mounted) {
          context.go('/bookings/${widget.booking.id}/tickets');
        }
      } else if (status.paymentStatus == 'RECONCILIATION_REQUIRED' ||
          status.paymentStatus == 'FAILED') {
        _pollTimer?.cancel();
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _openChapaBrowser() async {
    final url = _init?.checkoutUrl;
    if (url == null || url.isEmpty) return;
    final uri = Uri.parse(url);
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<LocaleCubit>().state;
    final l10n = AppLocalizations(lang);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.payWithChapa)),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                children: [
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Booking Ref: ${widget.booking.bookingReference}',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'Amount: ${l10n.formatEtb(widget.booking.totalAmountEtb)}',
                          ),
                          if (_init != null) Text('TxRef: ${_init!.txRef}'),
                          if (_status != null)
                            Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: Text(
                                'Payment: ${_status!.paymentStatus} | Booking: ${_status!.bookingStatus}',
                                style: const TextStyle(fontWeight: FontWeight.bold),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (_error != null)
                    Text(_error!, style: const TextStyle(color: Colors.red)),
                  if (_status?.paymentStatus == 'RECONCILIATION_REQUIRED')
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEF3C7),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(l10n.paymentReconciliation),
                    )
                  else ...[
                    ElevatedButton.icon(
                      icon: const Icon(Icons.open_in_browser),
                      onPressed: _init == null ? null : _openChapaBrowser,
                      label: Text(l10n.payWithChapa),
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      icon: const Icon(Icons.refresh),
                      onPressed: _init == null
                          ? null
                          : () => _checkStatus(_init!.txRef),
                      label: Text(l10n.checkPaymentStatus),
                    ),
                  ],
                ],
              ),
      ),
    );
  }
}
