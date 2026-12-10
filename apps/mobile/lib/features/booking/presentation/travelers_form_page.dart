import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../core/di/service_locator.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_cubit.dart';
import '../../seat_selection/domain/seat_models.dart';
import '../data/booking_repository.dart';
import '../domain/booking_models.dart';

class TravelersFormPage extends StatefulWidget {
  const TravelersFormPage({
    super.key,
    required this.hold,
  });

  final SeatHoldModel hold;

  @override
  State<TravelersFormPage> createState() => _TravelersFormPageState();
}

class _TravelersFormPageState extends State<TravelersFormPage> {
  final _formKey = GlobalKey<FormState>();
  late final List<TextEditingController> _nameControllers;
  late final List<TextEditingController> _phoneControllers;
  late final List<TextEditingController> _idRefControllers;
  bool _submitting = false;
  String? _error;

  static final RegExp _ethPhoneRegex = RegExp(r'^(\+251|0)[79][0-9]{8}$');

  @override
  void initState() {
    super.initState();
    _nameControllers = List.generate(
      widget.hold.seatLabels.length,
      (_) => TextEditingController(),
    );
    _phoneControllers = List.generate(
      widget.hold.seatLabels.length,
      (_) => TextEditingController(),
    );
    _idRefControllers = List.generate(
      widget.hold.seatLabels.length,
      (_) => TextEditingController(),
    );
  }

  @override
  void dispose() {
    for (final c in _nameControllers) {
      c.dispose();
    }
    for (final c in _phoneControllers) {
      c.dispose();
    }
    for (final c in _idRefControllers) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) {
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final travelers = List.generate(widget.hold.seatLabels.length, (i) {
        return TravelerInput(
          seatLabel: widget.hold.seatLabels[i],
          fullName: _nameControllers[i].text,
          phone: _phoneControllers[i].text,
          idReference: _idRefControllers[i].text,
        );
      });

      final booking = await sl<BookingRepository>().createBooking(
        holdId: widget.hold.holdId,
        travelers: travelers,
      );

      if (mounted) {
        context.pushReplacement('/payments/checkout', extra: booking);
      }
    } catch (e) {
      setState(() {
        _error = e.toString();
        _submitting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<LocaleCubit>().state;
    final l10n = AppLocalizations(lang);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.travelerDetailsTitle)),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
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
            ...List.generate(widget.hold.seatLabels.length, (index) {
              final seatLabel = widget.hold.seatLabels[index];
              return Card(
                margin: const EdgeInsets.only(bottom: 14),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        '${l10n.travelerDetailsTitle} — Seat $seatLabel',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: _nameControllers[index],
                        decoration: InputDecoration(labelText: l10n.fullName),
                        validator: (v) =>
                            (v == null || v.trim().length < 2)
                                ? 'Minimum 2 characters required.'
                                : null,
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: _phoneControllers[index],
                        keyboardType: TextInputType.phone,
                        decoration: InputDecoration(labelText: l10n.phone),
                        validator: (v) => (v == null ||
                                !_ethPhoneRegex.hasMatch(v.trim()))
                            ? 'Enter valid +251 or 0 Ethiopian number.'
                            : null,
                      ),
                      const SizedBox(height: 10),
                      TextFormField(
                        controller: _idRefControllers[index],
                        decoration:
                            InputDecoration(labelText: l10n.optionalIdRef),
                      ),
                    ],
                  ),
                ),
              );
            }),
            ElevatedButton(
              onPressed: _submitting ? null : _submit,
              child: _submitting
                  ? const CircularProgressIndicator(color: Colors.white)
                  : Text(l10n.proceedToCheckout),
            ),
          ],
        ),
      ),
    );
  }
}
