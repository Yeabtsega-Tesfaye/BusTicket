import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../data/search_repository.dart';
import '../domain/search_models.dart';

sealed class SearchEvent extends Equatable {
  const SearchEvent();
  @override
  List<Object?> get props => [];
}

class SearchLocationsRequested extends SearchEvent {
  const SearchLocationsRequested();
}

class SearchTripsSubmitted extends SearchEvent {
  const SearchTripsSubmitted({
    required this.originLocationId,
    required this.destinationLocationId,
    required this.travelDate,
    this.passengers = 1,
    this.busClass,
    this.sortBy = 'departure_time_asc',
  });

  final String originLocationId;
  final String destinationLocationId;
  final String travelDate;
  final int passengers;
  final String? busClass;
  final String sortBy;

  @override
  List<Object?> get props => [
        originLocationId,
        destinationLocationId,
        travelDate,
        passengers,
        busClass,
        sortBy,
      ];
}

class SearchOperatorFilterChanged extends SearchEvent {
  const SearchOperatorFilterChanged(this.operatorName);
  final String? operatorName;
  @override
  List<Object?> get props => [operatorName];
}

class SearchState extends Equatable {
  const SearchState({
    this.locations = const [],
    this.allTrips = const [],
    this.selectedOperator,
    this.loading = false,
    this.hasSearched = false,
    this.errorMessage,
  });

  final List<LocationModel> locations;
  final List<TripSummaryModel> allTrips;
  final String? selectedOperator;
  final bool loading;
  final bool hasSearched;
  final String? errorMessage;

  List<String> get operatorNames =>
      allTrips.map((t) => t.operatorName).toSet().toList()..sort();

  List<TripSummaryModel> get visibleTrips {
    if (selectedOperator == null || selectedOperator!.isEmpty) {
      return allTrips;
    }
    return allTrips
        .where((t) => t.operatorName == selectedOperator)
        .toList();
  }

  SearchState copyWith({
    List<LocationModel>? locations,
    List<TripSummaryModel>? allTrips,
    String? Function()? selectedOperator,
    bool? loading,
    bool? hasSearched,
    String? Function()? errorMessage,
  }) {
    return SearchState(
      locations: locations ?? this.locations,
      allTrips: allTrips ?? this.allTrips,
      selectedOperator:
          selectedOperator != null ? selectedOperator() : this.selectedOperator,
      loading: loading ?? this.loading,
      hasSearched: hasSearched ?? this.hasSearched,
      errorMessage: errorMessage != null ? errorMessage() : this.errorMessage,
    );
  }

  @override
  List<Object?> get props => [
        locations,
        allTrips,
        selectedOperator,
        loading,
        hasSearched,
        errorMessage,
      ];
}

class SearchBloc extends Bloc<SearchEvent, SearchState> {
  SearchBloc({required SearchRepository searchRepository})
      : _searchRepository = searchRepository,
        super(const SearchState()) {
    on<SearchLocationsRequested>(_onLoadLocations);
    on<SearchTripsSubmitted>(_onSearchTrips);
    on<SearchOperatorFilterChanged>(_onFilterOperator);
  }

  final SearchRepository _searchRepository;

  Future<void> _onLoadLocations(
    SearchLocationsRequested event,
    Emitter<SearchState> emit,
  ) async {
    emit(state.copyWith(loading: true, errorMessage: () => null));
    try {
      final locs = await _searchRepository.getLocations();
      emit(state.copyWith(locations: locs, loading: false));
    } catch (e) {
      emit(state.copyWith(loading: false, errorMessage: () => e.toString()));
    }
  }

  Future<void> _onSearchTrips(
    SearchTripsSubmitted event,
    Emitter<SearchState> emit,
  ) async {
    emit(
      state.copyWith(
        loading: true,
        hasSearched: true,
        selectedOperator: () => null,
        errorMessage: () => null,
      ),
    );
    try {
      final trips = await _searchRepository.searchTrips(
        originLocationId: event.originLocationId,
        destinationLocationId: event.destinationLocationId,
        travelDate: event.travelDate,
        passengers: event.passengers,
        busClass: event.busClass,
        sortBy: event.sortBy,
      );
      emit(state.copyWith(allTrips: trips, loading: false));
    } catch (e) {
      emit(state.copyWith(loading: false, errorMessage: () => e.toString()));
    }
  }

  void _onFilterOperator(
    SearchOperatorFilterChanged event,
    Emitter<SearchState> emit,
  ) {
    emit(state.copyWith(selectedOperator: () => event.operatorName));
  }
}
