import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../core/di/service_locator.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_cubit.dart';
import '../data/booking_repository.dart';
import '../domain/booking_models.dart';

class MyBookingsPage extends StatefulWidget {
  const MyBookingsPage({super.key});

  @override
  State<MyBookingsPage> createState() => _MyBookingsPageState();
}

class _MyBookingsPageState extends State<MyBookingsPage> {
  List<BookingDetailModel> _bookings = const [];
  bool _isOfflineCache = false;
  bool _loading = true;
  String? _error;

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
      final res = await sl<BookingRepository>().listMyBookings();
      setState(() {
        _bookings = res.bookings;
        _isOfflineCache = res.isOfflineCache;
        _loading = false;
      });
    } catch (e) {
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<LocaleCubit>().state;
    final l10n = AppLocalizations(lang);

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.navBookings),
        actions: [
          IconButton(
            tooltip: l10n.myTickets,
            icon: const Icon(Icons.qr_code_2),
            onPressed: () => context.push('/offline-tickets'),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_isOfflineCache)
              Semantics(
                liveRegion: true,
                child: Container(
                  padding: const EdgeInsets.all(12),
                  margin: const EdgeInsets.only(bottom: 12),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFEF3C7),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(l10n.offlineBanner),
                ),
              ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Text(_error!, style: const TextStyle(color: Colors.red)),
              ),
            if (_loading)
              const Center(child: CircularProgressIndicator())
            else if (_bookings.isEmpty)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    children: [
                      const Text('No bookings found yet.'),
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        icon: const Icon(Icons.qr_code_2),
                        label: Text(l10n.myTickets),
                        onPressed: () => context.push('/offline-tickets'),
                      ),
                    ],
                  ),
                ),
              )
            else
              ..._bookings.map(
                (b) => Card(
                  margin: const EdgeInsets.only(bottom: 12),
                  child: ListTile(
                    minTileHeight: 72,
                    title: Text(
                      '${b.bookingReference} — ${b.trip.origin.displayName(lang)} -> ${b.trip.destination.displayName(lang)}',
                    ),
                    subtitle: Text(
                      '${b.bookingStatus} | ${l10n.formatEtb(b.totalAmountEtb)} | ${b.trip.departureTimeEat}',
                    ),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => context.push('/bookings/${b.id}'),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
