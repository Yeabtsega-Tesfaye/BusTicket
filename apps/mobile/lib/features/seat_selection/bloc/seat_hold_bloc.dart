import 'dart:async';
import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../data/seat_repository.dart';
import '../domain/seat_models.dart';

enum HoldAnnouncementMilestone { twoMinutes, thirtySeconds }

sealed class SeatHoldEvent extends Equatable {
  const SeatHoldEvent();
  @override
  List<Object?> get props => [];
}

class SeatMapLoadRequested extends SeatHoldEvent {
  const SeatMapLoadRequested(this.tripId);
  final String tripId;
  @override
  List<Object?> get props => [tripId];
}

class SeatToggled extends SeatHoldEvent {
  const SeatToggled(this.seatLabel);
  final String seatLabel;
  @override
  List<Object?> get props => [seatLabel];
}

class SeatModeSwitched extends SeatHoldEvent {
  const SeatModeSwitched({required this.useAccessibleList});
  final bool useAccessibleList;
  @override
  List<Object?> get props => [useAccessibleList];
}

class SeatHoldRequested extends SeatHoldEvent {
  const SeatHoldRequested(this.tripId);
  final String tripId;
  @override
  List<Object?> get props => [tripId];
}

class HoldCountdownTicked extends SeatHoldEvent {
  const HoldCountdownTicked();
}

class SeatHoldReleaseRequested extends SeatHoldEvent {
  const SeatHoldReleaseRequested();
}

class SeatHoldState extends Equatable {
  const SeatHoldState({
    this.seatMap,
    this.selectedLabels = const [],
    this.useAccessibleList = false,
    this.activeHold,
    this.remainingSeconds = 0,
    this.holdExpired = false,
    this.announcedTwoMinutes = false,
    this.announcedThirtySeconds = false,
    this.pendingAnnouncement,
    this.loading = false,
    this.errorMessage,
  });

  final SeatMapResponseModel? seatMap;
  final List<String> selectedLabels;
  final bool useAccessibleList;
  final SeatHoldModel? activeHold;
  final int remainingSeconds;
  final bool holdExpired;
  final bool announcedTwoMinutes;
  final bool announcedThirtySeconds;
  final HoldAnnouncementMilestone? pendingAnnouncement;
  final bool loading;
  final String? errorMessage;

  SeatHoldState copyWith({
    SeatMapResponseModel? seatMap,
    List<String>? selectedLabels,
    bool? useAccessibleList,
    SeatHoldModel? Function()? activeHold,
    int? remainingSeconds,
    bool? holdExpired,
    bool? announcedTwoMinutes,
    bool? announcedThirtySeconds,
    HoldAnnouncementMilestone? Function()? pendingAnnouncement,
    bool? loading,
    String? Function()? errorMessage,
  }) {
    return SeatHoldState(
      seatMap: seatMap ?? this.seatMap,
      selectedLabels: selectedLabels ?? this.selectedLabels,
      useAccessibleList: useAccessibleList ?? this.useAccessibleList,
      activeHold: activeHold != null ? activeHold() : this.activeHold,
      remainingSeconds: remainingSeconds ?? this.remainingSeconds,
      holdExpired: holdExpired ?? this.holdExpired,
      announcedTwoMinutes: announcedTwoMinutes ?? this.announcedTwoMinutes,
      announcedThirtySeconds:
          announcedThirtySeconds ?? this.announcedThirtySeconds,
      pendingAnnouncement: pendingAnnouncement != null
          ? pendingAnnouncement()
          : this.pendingAnnouncement,
      loading: loading ?? this.loading,
      errorMessage: errorMessage != null ? errorMessage() : this.errorMessage,
    );
  }

  @override
  List<Object?> get props => [
        seatMap,
        selectedLabels,
        useAccessibleList,
        activeHold,
        remainingSeconds,
        holdExpired,
        announcedTwoMinutes,
        announcedThirtySeconds,
        pendingAnnouncement,
        loading,
        errorMessage,
      ];
}

class SeatHoldBloc extends Bloc<SeatHoldEvent, SeatHoldState> {
  SeatHoldBloc({
    required SeatRepository seatRepository,
    DateTime Function()? clock,
  })  : _seatRepository = seatRepository,
        _clock = clock ?? DateTime.now,
        super(const SeatHoldState()) {
    on<SeatMapLoadRequested>(_onLoadSeatMap);
    on<SeatToggled>(_onToggleSeat);
    on<SeatModeSwitched>(_onSwitchMode);
    on<SeatHoldRequested>(_onHoldSeats);
    on<HoldCountdownTicked>(_onTick);
    on<SeatHoldReleaseRequested>(_onReleaseHold);
  }

  final SeatRepository _seatRepository;
  final DateTime Function() _clock;
  Timer? _countdownTimer;

  Future<void> _onLoadSeatMap(
    SeatMapLoadRequested event,
    Emitter<SeatHoldState> emit,
  ) async {
    emit(state.copyWith(loading: true, errorMessage: () => null));
    try {
      final map = await _seatRepository.getTripSeats(event.tripId);
      emit(state.copyWith(seatMap: map, loading: false, selectedLabels: const []));
    } catch (e) {
      emit(state.copyWith(loading: false, errorMessage: () => e.toString()));
    }
  }

  void _onToggleSeat(SeatToggled event, Emitter<SeatHoldState> emit) {
    if (state.activeHold != null) {
      return;
    }
    final next = List<String>.from(state.selectedLabels);
    if (next.contains(event.seatLabel)) {
      next.remove(event.seatLabel);
    } else if (next.length < 5) {
      next.add(event.seatLabel);
    } else {
      emit(
        state.copyWith(
          errorMessage: () => 'Maximum 5 seats permitted per booking (OD-002).',
        ),
      );
      return;
    }
    emit(state.copyWith(selectedLabels: next, errorMessage: () => null));
  }

  void _onSwitchMode(SeatModeSwitched event, Emitter<SeatHoldState> emit) {
    emit(state.copyWith(useAccessibleList: event.useAccessibleList));
  }

  Future<void> _onHoldSeats(
    SeatHoldRequested event,
    Emitter<SeatHoldState> emit,
  ) async {
    if (state.selectedLabels.isEmpty) {
      return;
    }
    emit(state.copyWith(loading: true, errorMessage: () => null));
    try {
      final hold = await _seatRepository.holdSeats(
        tripId: event.tripId,
        seatLabels: state.selectedLabels,
      );
      final remaining = _computeRemainingSeconds(hold);
      _startTimer();
      emit(
        state.copyWith(
          activeHold: () => hold,
          remainingSeconds: remaining,
          holdExpired: remaining <= 0,
          announcedTwoMinutes: remaining <= 120,
          announcedThirtySeconds: remaining <= 30,
          pendingAnnouncement: () => null,
          loading: false,
        ),
      );
    } catch (e) {
      emit(state.copyWith(loading: false, errorMessage: () => e.toString()));
    }
  }

  void _onTick(HoldCountdownTicked event, Emitter<SeatHoldState> emit) {
    final hold = state.activeHold;
    if (hold == null) {
      _countdownTimer?.cancel();
      return;
    }
    final remaining = _computeRemainingSeconds(hold);

    if (remaining <= 0) {
      _countdownTimer?.cancel();
      emit(
        state.copyWith(
          remainingSeconds: 0,
          holdExpired: true,
          pendingAnnouncement: () => null,
        ),
      );
      return;
    }

    HoldAnnouncementMilestone? nextMilestone;
    var announced2m = state.announcedTwoMinutes;
    var announced30s = state.announcedThirtySeconds;

    if (!announced2m && remaining <= 120 && remaining > 30) {
      announced2m = true;
      nextMilestone = HoldAnnouncementMilestone.twoMinutes;
    } else if (!announced30s && remaining <= 30) {
      announced30s = true;
      announced2m = true;
      nextMilestone = HoldAnnouncementMilestone.thirtySeconds;
    }

    emit(
      state.copyWith(
        remainingSeconds: remaining,
        announcedTwoMinutes: announced2m,
        announcedThirtySeconds: announced30s,
        pendingAnnouncement: () => nextMilestone,
      ),
    );
  }

  Future<void> _onReleaseHold(
    SeatHoldReleaseRequested event,
    Emitter<SeatHoldState> emit,
  ) async {
    final hold = state.activeHold;
    _countdownTimer?.cancel();
    if (hold != null) {
      try {
        await _seatRepository.releaseHold(hold.holdId);
      } catch (_) {
        // Ignore if already expired on server
      }
    }
    emit(
      state.copyWith(
        activeHold: () => null,
        remainingSeconds: 0,
        holdExpired: false,
        announcedTwoMinutes: false,
        announcedThirtySeconds: false,
        pendingAnnouncement: () => null,
        selectedLabels: const [],
      ),
    );
    if (state.seatMap != null) {
      add(SeatMapLoadRequested(state.seatMap!.tripId));
    }
  }

  int _computeRemainingSeconds(SeatHoldModel hold) {
    final diff = hold.expiresAtDateTime.difference(_clock().toUtc()).inSeconds;
    return diff > 0 ? diff : 0;
  }

  void _startTimer() {
    _countdownTimer?.cancel();
    _countdownTimer = Timer.periodic(
      const Duration(seconds: 1),
      (_) {
        if (!isClosed) {
          add(const HoldCountdownTicked());
        }
      },
    );
  }

  @override
  Future<void> close() {
    _countdownTimer?.cancel();
    return super.close();
  }
}
