import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:qr_flutter/qr_flutter.dart';
import '../../../core/di/service_locator.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_cubit.dart';
import '../data/tickets_repository.dart';
import '../domain/ticket_models.dart';

class BookingTicketsPage extends StatefulWidget {
  const BookingTicketsPage({
    super.key,
    this.bookingId,
    this.ticketsRepositoryOverride,
  });

  final String? bookingId;
  final TicketsRepository? ticketsRepositoryOverride;

  @override
  State<BookingTicketsPage> createState() => _BookingTicketsPageState();
}

class _BookingTicketsPageState extends State<BookingTicketsPage> {
  List<ElectronicTicketModel> _tickets = const [];
  bool _isOfflineCache = false;
  bool _loading = true;
  String? _error;
  int _selectedIdx = 0;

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

    final repo = widget.ticketsRepositoryOverride ?? sl<TicketsRepository>();
    try {
      if (widget.bookingId == null) {
        final cached = await repo.getAllCachedTickets();
        setState(() {
          _tickets = cached;
          _isOfflineCache = true;
          _loading = false;
        });
      } else {
        final res = await repo.getBookingTickets(widget.bookingId!);
        setState(() {
          _tickets = res.tickets;
          _isOfflineCache = res.isOfflineCache;
          _loading = false;
        });
      }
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
      appBar: AppBar(title: Text(l10n.myTickets)),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!))
              : _tickets.isEmpty
                  ? const Center(
                      child: Padding(
                        padding: EdgeInsets.all(24),
                        child: Text(
                          'No cached or confirmed e-tickets available yet.',
                        ),
                      ),
                    )
                  : ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        if (_isOfflineCache)
                          Semantics(
                            liveRegion: true,
                            child: Container(
                              padding: const EdgeInsets.all(10),
                              margin: const EdgeInsets.only(bottom: 12),
                              decoration: BoxDecoration(
                                color: const Color(0xFFFEF3C7),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(l10n.offlineBanner),
                            ),
                          ),
                        if (_tickets.length > 1) ...[
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: List.generate(_tickets.length, (i) {
                              final t = _tickets[i];
                              return ChoiceChip(
                                label: Text('Seat ${t.seatLabel}: ${t.travelerName}'),
                                selected: _selectedIdx == i,
                                onSelected: (_) =>
                                    setState(() => _selectedIdx = i),
                              );
                            }),
                          ),
                          const SizedBox(height: 12),
                        ],
                        _TicketDetailCard(
                          ticket: _tickets[_selectedIdx],
                          lang: lang,
                          l10n: l10n,
                          onOpenFullScreen: () => context.push(
                            '/tickets/fullscreen',
                            extra: _tickets[_selectedIdx],
                          ),
                        ),
                      ],
                    ),
    );
  }
}

class _TicketDetailCard extends StatelessWidget {
  const _TicketDetailCard({
    required this.ticket,
    required this.lang,
    required this.l10n,
    required this.onOpenFullScreen,
  });

  final ElectronicTicketModel ticket;
  final String lang;
  final AppLocalizations l10n;
  final VoidCallback onOpenFullScreen;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              ticket.operatorName,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 6),
            Text(
              ticket.routeDisplay(lang),
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 8),
            Text('${l10n.fullName}: ${ticket.travelerName}'),
            Text('Seat: ${ticket.seatLabel} | Status: ${ticket.status}'),
            Text('EAT: ${ticket.departureTimeEat}'),
            Text('Booking Ref: ${ticket.bookingReference}'),
            const SizedBox(height: 16),
            Center(
              child: Container(
                color: Colors.white,
                padding: const EdgeInsets.all(12),
                child: Semantics(
                  label:
                      'QR code for ticket ${l10n.ticketCodeTalkBack(ticket.ticketId)}',
                  child: QrImageView(
                    data: ticket.signedQrPayload,
                    version: QrVersions.auto,
                    size: 210,
                    backgroundColor: Colors.white,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 12),
            Semantics(
              label:
                  'Ticket ID: ${l10n.ticketCodeTalkBack(ticket.ticketId)}',
              child: SelectableText(
                ticket.ticketId,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 18,
                  letterSpacing: 1.4,
                ),
              ),
            ),
            const SizedBox(height: 16),
            ElevatedButton.icon(
              icon: const Icon(Icons.brightness_high),
              onPressed: onOpenFullScreen,
              label: Text(l10n.fullScreenQr),
            ),
          ],
        ),
      ),
    );
  }
}
