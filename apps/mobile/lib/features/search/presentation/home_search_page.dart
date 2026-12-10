import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/di/service_locator.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_cubit.dart';
import '../bloc/search_bloc.dart';
import '../data/search_repository.dart';

class HomeSearchPage extends StatefulWidget {
  const HomeSearchPage({super.key});

  @override
  State<HomeSearchPage> createState() => _HomeSearchPageState();
}

class _HomeSearchPageState extends State<HomeSearchPage> {
  late final SearchBloc _bloc;
  String? _originId;
  String? _destId;
  DateTime _travelDate = DateTime.now().add(const Duration(days: 3));
  int _passengers = 1;
  String _sortBy = 'departure_time_asc';
  String? _validationError;

  @override
  void initState() {
    super.initState();
    _bloc = SearchBloc(searchRepository: sl<SearchRepository>())
      ..add(const SearchLocationsRequested());
  }

  @override
  void dispose() {
    _bloc.close();
    super.dispose();
  }

  String _formatDateOnly(DateTime dt) => DateFormat('yyyy-MM-dd').format(dt);

  void _runSearch() {
    setState(() => _validationError = null);
    if (_originId == null || _destId == null) {
      return;
    }
    if (_originId == _destId) {
      setState(() => _validationError = 'Origin and destination must differ.');
      return;
    }
    _bloc.add(
      SearchTripsSubmitted(
        originLocationId: _originId!,
        destinationLocationId: _destId!,
        travelDate: _formatDateOnly(_travelDate),
        passengers: _passengers,
        sortBy: _sortBy,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<LocaleCubit>().state;
    final l10n = AppLocalizations(lang);

    return BlocProvider.value(
      value: _bloc,
      child: Scaffold(
        appBar: AppBar(title: Text(l10n.searchTrips)),
        body: BlocConsumer<SearchBloc, SearchState>(
          listener: (context, state) {
            if (_originId == null && state.locations.length >= 2) {
              setState(() {
                _originId = state.locations.first.id;
                _destId = state.locations[1].id;
              });
            }
          },
          builder: (context, state) {
            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (_validationError != null || state.errorMessage != null)
                  Semantics(
                    liveRegion: true,
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      margin: const EdgeInsets.only(bottom: 12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEE2E2),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(_validationError ?? state.errorMessage!),
                    ),
                  ),
                DropdownButtonFormField<String>(
                  initialValue: _originId,
                  isExpanded: true,
                  decoration: InputDecoration(labelText: l10n.originCity),
                  items: state.locations
                      .map(
                        (loc) => DropdownMenuItem(
                          value: loc.id,
                          child: Text(
                            '${loc.displayName(lang)} (${loc.displayTerminal(lang)})',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      )
                      .toList(),
                  onChanged: (v) => setState(() => _originId = v),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _destId,
                  isExpanded: true,
                  decoration: InputDecoration(labelText: l10n.destinationCity),
                  items: state.locations
                      .map(
                        (loc) => DropdownMenuItem(
                          value: loc.id,
                          child: Text(
                            '${loc.displayName(lang)} (${loc.displayTerminal(lang)})',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      )
                      .toList(),
                  onChanged: (v) => setState(() => _destId = v),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 12,
                  runSpacing: 12,
                  children: [
                    OutlinedButton.icon(
                      icon: const Icon(Icons.calendar_today),
                      label: Text('${l10n.travelDate}: ${_formatDateOnly(_travelDate)}'),
                      onPressed: () async {
                        final picked = await showDatePicker(
                          context: context,
                          initialDate: _travelDate,
                          firstDate: DateTime.now(),
                          lastDate:
                              DateTime.now().add(const Duration(days: 90)),
                        );
                        if (picked != null) {
                          setState(() => _travelDate = picked);
                        }
                      },
                    ),
                    DropdownButton<int>(
                      value: _passengers,
                      items: [1, 2, 3, 4, 5]
                          .map(
                            (count) => DropdownMenuItem(
                              value: count,
                              child: Text('${l10n.passengersCount}: $count'),
                            ),
                          )
                          .toList(),
                      onChanged: (v) {
                        if (v != null) setState(() => _passengers = v);
                      },
                    ),
                    DropdownButton<String>(
                      value: _sortBy,
                      items: [
                        DropdownMenuItem(
                          value: 'departure_time_asc',
                          child: Text(l10n.sortDepartureAsc),
                        ),
                        DropdownMenuItem(
                          value: 'fare_asc',
                          child: Text(l10n.sortFareAsc),
                        ),
                        DropdownMenuItem(
                          value: 'fare_desc',
                          child: Text(l10n.sortFareDesc),
                        ),
                      ],
                      onChanged: (v) {
                        if (v != null) setState(() => _sortBy = v);
                      },
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                ElevatedButton(
                  onPressed: state.loading ? null : _runSearch,
                  child: state.loading
                      ? const CircularProgressIndicator(color: Colors.white)
                      : Text(l10n.searchTrips),
                ),
                if (state.operatorNames.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      FilterChip(
                        label: Text(l10n.allOperators),
                        selected: state.selectedOperator == null,
                        onSelected: (_) => _bloc
                            .add(const SearchOperatorFilterChanged(null)),
                      ),
                      ...state.operatorNames.map(
                        (opName) => FilterChip(
                          label: Text(opName),
                          selected: state.selectedOperator == opName,
                          onSelected: (_) =>
                              _bloc.add(SearchOperatorFilterChanged(opName)),
                        ),
                      ),
                    ],
                  ),
                ],
                const SizedBox(height: 16),
                if (state.hasSearched && !state.loading && state.visibleTrips.isEmpty)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: Text(l10n.noTripsFound),
                    ),
                  ),
                ...state.visibleTrips.map(
                  (trip) => Card(
                    margin: const EdgeInsets.only(bottom: 12),
                    child: InkWell(
                      onTap: () => context.push(
                        '/trips/${trip.id}/seats',
                        extra: trip,
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Wrap(
                              spacing: 8,
                              runSpacing: 4,
                              alignment: WrapAlignment.spaceBetween,
                              children: [
                                Text(
                                  trip.operatorName,
                                  style: Theme.of(context).textTheme.titleMedium,
                                ),
                                Chip(label: Text(trip.busClass)),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text(
                              '${trip.origin.displayName(lang)} -> ${trip.destination.displayName(lang)}',
                            ),
                            const SizedBox(height: 4),
                            Text('EAT: ${trip.departureTimeEat}'),
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 12,
                              runSpacing: 4,
                              children: [
                                Text(
                                  l10n.formatEtb(trip.baseFareEtb),
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 16,
                                  ),
                                ),
                                Text(
                                  '${trip.availableSeats} ${l10n.available}',
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}
