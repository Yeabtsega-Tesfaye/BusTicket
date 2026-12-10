import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../core/di/service_locator.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_cubit.dart';
import '../../search/domain/search_models.dart';
import '../bloc/seat_hold_bloc.dart';
import '../data/seat_repository.dart';
import '../domain/seat_models.dart';

class SeatSelectionPage extends StatefulWidget {
  const SeatSelectionPage({
    super.key,
    required this.tripId,
    this.trip,
    this.blocOverride,
  });

  final String tripId;
  final TripSummaryModel? trip;
  final SeatHoldBloc? blocOverride;

  @override
  State<SeatSelectionPage> createState() => _SeatSelectionPageState();
}

class _SeatSelectionPageState extends State<SeatSelectionPage> {
  late final SeatHoldBloc _bloc;
  late final bool _ownsBloc;

  @override
  void initState() {
    super.initState();
    if (widget.blocOverride != null) {
      _bloc = widget.blocOverride!;
      _ownsBloc = false;
    } else {
      _bloc = SeatHoldBloc(seatRepository: sl<SeatRepository>())
        ..add(SeatMapLoadRequested(widget.tripId));
      _ownsBloc = true;
    }
  }

  @override
  void dispose() {
    if (_ownsBloc) {
      _bloc.close();
    }
    super.dispose();
  }

  void _announceHoldMilestone(
    BuildContext context,
    HoldAnnouncementMilestone milestone,
    AppLocalizations l10n,
  ) {
    final msg = milestone == HoldAnnouncementMilestone.twoMinutes
        ? l10n.holdTwoMinutesAnnouncement()
        : l10n.holdThirtySecondsAnnouncement();
    SemanticsService.sendAnnouncement(
      View.of(context),
      msg,
      Directionality.of(context),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<LocaleCubit>().state;
    final l10n = AppLocalizations(lang);

    return BlocProvider.value(
      value: _bloc,
      child: Scaffold(
        appBar: AppBar(title: Text(l10n.selectSeatsHint)),
        body: BlocConsumer<SeatHoldBloc, SeatHoldState>(
          listener: (context, state) {
            final milestone = state.pendingAnnouncement;
            if (milestone != null) {
              _announceHoldMilestone(context, milestone, l10n);
            }
          },
          builder: (context, state) {
            final seatMap = state.seatMap;
            final activeHold = state.activeHold;

            return Column(
              children: [
                if (activeHold != null)
                  Semantics(
                    liveRegion: true,
                    child: Container(
                      width: double.infinity,
                      color: state.holdExpired
                          ? const Color(0xFFFEE2E2)
                          : const Color(0xFFFEF3C7),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 10,
                      ),
                      child: Wrap(
                        spacing: 12,
                        runSpacing: 8,
                        alignment: WrapAlignment.spaceBetween,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(
                            state.holdExpired
                                ? l10n.holdExpired
                                : l10n.holdCountdownRemaining(
                                    state.remainingSeconds ~/ 60,
                                    state.remainingSeconds % 60,
                                  ),
                            style: const TextStyle(fontWeight: FontWeight.bold),
                          ),
                          OutlinedButton(
                            onPressed: () =>
                                _bloc.add(const SeatHoldReleaseRequested()),
                            child: Text(l10n.releaseHold),
                          ),
                        ],
                      ),
                    ),
                  ),
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: SegmentedButton<bool>(
                    segments: [
                      ButtonSegment<bool>(
                        value: false,
                        icon: const Icon(Icons.grid_view),
                        label: Text(l10n.seatMapMode),
                      ),
                      ButtonSegment<bool>(
                        value: true,
                        icon: const Icon(Icons.accessibility_new),
                        label: Text(l10n.accessibleListMode),
                      ),
                    ],
                    selected: {state.useAccessibleList},
                    onSelectionChanged: (sel) => _bloc.add(
                      SeatModeSwitched(useAccessibleList: sel.first),
                    ),
                  ),
                ),
                if (state.errorMessage != null)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    child: Semantics(
                      liveRegion: true,
                      child: Text(
                        state.errorMessage!,
                        style: const TextStyle(color: Color(0xFFB91C1C)),
                      ),
                    ),
                  ),
                Expanded(
                  child: seatMap == null
                      ? const Center(child: CircularProgressIndicator())
                      : state.useAccessibleList
                          ? _AccessibleSeatLinearList(
                              seats: seatMap.seats,
                              selectedLabels: state.selectedLabels,
                              lang: lang,
                              l10n: l10n,
                              onTapSeat: (lbl) => _bloc.add(SeatToggled(lbl)),
                            )
                          : _VisualSeatGrid(
                              seatMap: seatMap,
                              selectedLabels: state.selectedLabels,
                              lang: lang,
                              onTapSeat: (lbl) => _bloc.add(SeatToggled(lbl)),
                            ),
                ),
                SafeArea(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: SizedBox(
                      width: double.infinity,
                      child: activeHold == null
                          ? ElevatedButton(
                              onPressed: state.selectedLabels.isEmpty ||
                                      state.loading
                                  ? null
                                  : () => _bloc.add(
                                        SeatHoldRequested(widget.tripId),
                                      ),
                              child: Text(
                                '${l10n.holdSeatsContinue} (${state.selectedLabels.length})',
                              ),
                            )
                          : ElevatedButton(
                              onPressed: state.holdExpired
                                  ? null
                                  : () => context.push(
                                        '/bookings/new',
                                        extra: {
                                          'hold': activeHold,
                                          'trip': widget.trip,
                                        },
                                      ),
                              child: Text(l10n.proceedToCheckout),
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

class _VisualSeatGrid extends StatelessWidget {
  const _VisualSeatGrid({
    required this.seatMap,
    required this.selectedLabels,
    required this.lang,
    required this.onTapSeat,
  });

  final SeatMapResponseModel seatMap;
  final List<String> selectedLabels;
  final String lang;
  final ValueChanged<String> onTapSeat;

  @override
  Widget build(BuildContext context) {
    final sorted = List<SeatCellModel>.from(seatMap.seats)
      ..sort((a, b) {
        final r = a.rowNumber.compareTo(b.rowNumber);
        return r != 0 ? r : a.columnNumber.compareTo(b.columnNumber);
      });

    return GridView.builder(
      padding: const EdgeInsets.all(12),
      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: seatMap.layoutColumns,
        mainAxisSpacing: 8,
        crossAxisSpacing: 8,
        childAspectRatio: 1.0,
      ),
      itemCount: sorted.length,
      itemBuilder: (context, idx) {
        final cell = sorted[idx];
        if (!cell.isBookableSeat) {
          return Center(
            child: ExcludeSemantics(
              child: Text(
                cell.cellType == 'DRIVER' ? 'DRV' : '',
                style: const TextStyle(fontSize: 11, color: Color(0xFF475569)),
              ),
            ),
          );
        }

        final label = cell.seatLabel!;
        final isSelected = selectedLabels.contains(label);
        final available = cell.isAvailable;

        final bg = isSelected
            ? const Color(0xFF0369A1)
            : available
                ? Colors.white
                : cell.state == 'HELD'
                    ? const Color(0xFFFEF3C7)
                    : const Color(0xFFE2E8F0);
        final fg = isSelected ? Colors.white : const Color(0xFF0F172A);

        return Semantics(
          button: true,
          enabled: available,
          selected: isSelected,
          excludeSemantics: true,
          label: cell.localizedSemanticsLabel(lang),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
            child: InkWell(
              onTap: available ? () => onTapSeat(label) : null,
              borderRadius: BorderRadius.circular(8),
              child: Container(
                decoration: BoxDecoration(
                  color: bg,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: isSelected
                        ? const Color(0xFF0C4A6E)
                        : available
                            ? const Color(0xFF0369A1)
                            : const Color(0xFF64748B),
                    width: isSelected ? 2 : 1,
                  ),
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(
                      isSelected
                          ? Icons.check_circle
                          : available
                              ? Icons.event_seat
                              : Icons.lock_outline,
                      size: 16,
                      color: fg,
                    ),
                    Text(
                      label,
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: fg,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class _AccessibleSeatLinearList extends StatelessWidget {
  const _AccessibleSeatLinearList({
    required this.seats,
    required this.selectedLabels,
    required this.lang,
    required this.l10n,
    required this.onTapSeat,
  });

  final List<SeatCellModel> seats;
  final List<String> selectedLabels;
  final String lang;
  final AppLocalizations l10n;
  final ValueChanged<String> onTapSeat;

  @override
  Widget build(BuildContext context) {
    final bookable = seats.where((s) => s.isBookableSeat).toList()
      ..sort((a, b) {
        final r = a.rowNumber.compareTo(b.rowNumber);
        return r != 0 ? r : a.columnNumber.compareTo(b.columnNumber);
      });

    return ListView.separated(
      padding: const EdgeInsets.all(12),
      itemCount: bookable.length,
      separatorBuilder: (_, _) => const SizedBox(height: 8),
      itemBuilder: (context, index) {
        final cell = bookable[index];
        final label = cell.seatLabel!;
        final isSelected = selectedLabels.contains(label);
        final available = cell.isAvailable;

        return Semantics(
          button: true,
          enabled: available,
          selected: isSelected,
          excludeSemantics: true,
          label: cell.localizedSemanticsLabel(lang),
          child: Card(
            color: isSelected ? const Color(0xFFE0F2FE) : Colors.white,
            child: ListTile(
              minTileHeight: 56,
              leading: Icon(
                isSelected
                    ? Icons.check_box
                    : available
                        ? Icons.check_box_outline_blank
                        : Icons.block,
              ),
              title: Text(cell.localizedSemanticsLabel(lang)),
              trailing: Text(
                isSelected
                    ? l10n.selected
                    : available
                        ? l10n.available
                        : (cell.state ?? ''),
              ),
              onTap: available ? () => onTapSeat(label) : null,
            ),
          ),
        );
      },
    );
  }
}
