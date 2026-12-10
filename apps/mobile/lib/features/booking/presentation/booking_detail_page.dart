import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../core/di/service_locator.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_cubit.dart';
import '../data/booking_repository.dart';
import '../domain/booking_models.dart';

class BookingDetailPage extends StatefulWidget {
  const BookingDetailPage({super.key, required this.bookingId});

  final String bookingId;

  @override
  State<BookingDetailPage> createState() => _BookingDetailPageState();
}

class _BookingDetailPageState extends State<BookingDetailPage> {
  BookingDetailModel? _booking;
  List<RefundRecordModel> _refunds = const [];
  bool _loading = true;
  String? _error;
  String? _notice;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = sl<BookingRepository>();
      final booking = await repo.getBookingDetail(widget.bookingId);
      List<RefundRecordModel> refunds = const [];
      if (booking.bookingStatus == 'CANCELLED' ||
          booking.latestPaymentStatus == 'RECONCILIATION_REQUIRED' ||
          booking.latestPaymentStatus == 'PARTIALLY_REFUNDED' ||
          booking.latestPaymentStatus == 'REFUNDED') {
        try {
          refunds = await repo.getBookingRefunds(widget.bookingId);
        } catch (_) {}
      }
      setState(() {
        _booking = booking;
        _refunds = refunds;
        _loading = false;
      });
    } catch (e) {
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _cancelBooking(AppLocalizations l10n) async {
    final reasonCtrl = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.cancelBooking),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(l10n.cancellationPolicyNote),
            const SizedBox(height: 12),
            TextField(
              controller: reasonCtrl,
              decoration: const InputDecoration(
                labelText: 'Cancellation Reason (Optional)',
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Back'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFB91C1C),
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(l10n.cancelBooking),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    setState(() {
      _error = null;
      _notice = null;
    });
    try {
      final refund = await sl<BookingRepository>().cancelBooking(
        bookingId: widget.bookingId,
        reason: reasonCtrl.text,
      );
      setState(() {
        _notice = refund != null
            ? 'Cancelled cleanly. ${refund.refundPercentage}% refund (${l10n.formatEtb(refund.refundAmountEtb)}) is ${refund.status}.'
            : 'Booking cancelled cleanly.';
      });
      await _load();
    } catch (e) {
      setState(() => _error = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<LocaleCubit>().state;
    final l10n = AppLocalizations(lang);

    return Scaffold(
      appBar: AppBar(title: Text(_booking?.bookingReference ?? l10n.navBookings)),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (_notice != null)
                  Semantics(
                    liveRegion: true,
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      margin: const EdgeInsets.only(bottom: 12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFDCFCE7),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(_notice!),
                    ),
                  ),
                if (_error != null)
                  Semantics(
                    liveRegion: true,
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      margin: const EdgeInsets.only(bottom: 12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEE2E2),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(_error!),
                    ),
                  ),
                if (_booking != null) ...[
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${_booking!.trip.origin.displayName(lang)} -> ${_booking!.trip.destination.displayName(lang)}',
                            style: Theme.of(context).textTheme.titleLarge,
                          ),
                          const SizedBox(height: 8),
                          Text('Booking Status: ${_booking!.bookingStatus}'),
                          Text(
                            'Payment Status: ${_booking!.latestPaymentStatus ?? "NONE"}',
                          ),
                          Text('EAT: ${_booking!.trip.departureTimeEat}'),
                          Text('Total: ${l10n.formatEtb(_booking!.totalAmountEtb)}'),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  ..._booking!.travelers.map(
                    (t) => Card(
                      child: ListTile(
                        title: Text('${t.fullName} (Seat ${t.seatLabel})'),
                        subtitle: Text('${t.phone} | Ticket: ${t.ticketStatus ?? "-"}'),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (_booking!.bookingStatus == 'PENDING_PAYMENT')
                    ElevatedButton(
                      onPressed: () => context.push(
                        '/payments/checkout',
                        extra: _booking,
                      ),
                      child: Text(l10n.payWithChapa),
                    ),
                  if (_booking!.bookingStatus == 'CONFIRMED' ||
                      _booking!.bookingStatus == 'COMPLETED') ...[
                    ElevatedButton.icon(
                      icon: const Icon(Icons.qr_code),
                      onPressed: () =>
                          context.push('/bookings/${_booking!.id}/tickets'),
                      label: Text(l10n.myTickets),
                    ),
                    const SizedBox(height: 10),
                  ],
                  if (_booking!.bookingStatus == 'CONFIRMED')
                    OutlinedButton(
                      onPressed: () => _cancelBooking(l10n),
                      child: Text(l10n.cancelBooking),
                    ),
                  if (_refunds.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    Text(
                      l10n.viewRefunds,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    ..._refunds.map(
                      (r) => Card(
                        child: ListTile(
                          title: Text(
                            '${l10n.formatEtb(r.refundAmountEtb)} (${r.refundPercentage}%)',
                          ),
                          subtitle: Text('${r.status} | ${r.reason}'),
                        ),
                      ),
                    ),
                  ],
                ],
              ],
            ),
    );
  }
}
