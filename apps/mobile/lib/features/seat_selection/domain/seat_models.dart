import 'package:equatable/equatable.dart';

class SeatCellModel extends Equatable {
  const SeatCellModel({
    required this.seatLabel,
    required this.rowNumber,
    required this.columnNumber,
    required this.cellType,
    required this.positionType,
    required this.state,
    required this.accessibilityLabelEn,
    required this.accessibilityLabelAm,
  });

  factory SeatCellModel.fromJson(Map<String, dynamic> json) {
    return SeatCellModel(
      seatLabel: json['seatLabel'] as String?,
      rowNumber: (json['rowNumber'] as num?)?.toInt() ?? 1,
      columnNumber: (json['columnNumber'] as num?)?.toInt() ?? 1,
      cellType: json['cellType'] as String? ?? 'EMPTY',
      positionType: json['positionType'] as String?,
      state: json['state'] as String?,
      accessibilityLabelEn: json['accessibilityLabelEn'] as String? ?? '',
      accessibilityLabelAm: json['accessibilityLabelAm'] as String? ?? '',
    );
  }

  final String? seatLabel;
  final int rowNumber;
  final int columnNumber;
  final String cellType;
  final String? positionType;
  final String? state;
  final String accessibilityLabelEn;
  final String accessibilityLabelAm;

  bool get isBookableSeat => cellType == 'SEAT' && seatLabel != null;
  bool get isAvailable => isBookableSeat && state == 'AVAILABLE';

  String localizedSemanticsLabel(String lang) =>
      lang == 'am' && accessibilityLabelAm.isNotEmpty
          ? accessibilityLabelAm
          : accessibilityLabelEn;

  @override
  List<Object?> get props => [
        seatLabel,
        rowNumber,
        columnNumber,
        cellType,
        positionType,
        state,
        accessibilityLabelEn,
        accessibilityLabelAm,
      ];
}

class SeatMapResponseModel extends Equatable {
  const SeatMapResponseModel({
    required this.tripId,
    required this.busClass,
    required this.layoutRows,
    required this.layoutColumns,
    required this.seats,
  });

  factory SeatMapResponseModel.fromJson(Map<String, dynamic> json) {
    final bus = json['bus'] as Map<String, dynamic>? ?? const {};
    final rawSeats = json['seats'] as List<dynamic>? ?? const [];
    return SeatMapResponseModel(
      tripId: json['tripId'] as String,
      busClass: bus['busClass'] as String? ?? 'STANDARD',
      layoutRows: (bus['layoutRows'] as num?)?.toInt() ?? 1,
      layoutColumns: (bus['layoutColumns'] as num?)?.toInt() ?? 3,
      seats: rawSeats
          .map((e) => SeatCellModel.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }

  final String tripId;
  final String busClass;
  final int layoutRows;
  final int layoutColumns;
  final List<SeatCellModel> seats;

  @override
  List<Object?> get props => [tripId, busClass, layoutRows, layoutColumns, seats];
}

class SeatHoldModel extends Equatable {
  const SeatHoldModel({
    required this.holdId,
    required this.tripId,
    required this.seatLabels,
    required this.status,
    required this.expiresAtUtc,
    required this.remainingSeconds,
  });

  factory SeatHoldModel.fromJson(Map<String, dynamic> json) {
    return SeatHoldModel(
      holdId: json['holdId'] as String,
      tripId: json['tripId'] as String,
      seatLabels: (json['seatLabels'] as List<dynamic>? ?? const [])
          .map((e) => e.toString())
          .toList(),
      status: json['status'] as String? ?? 'ACTIVE',
      expiresAtUtc: json['expiresAtUtc'] as String,
      remainingSeconds: (json['remainingSeconds'] as num?)?.toInt() ?? 0,
    );
  }

  final String holdId;
  final String tripId;
  final List<String> seatLabels;
  final String status;
  final String expiresAtUtc;
  final int remainingSeconds;

  DateTime get expiresAtDateTime => DateTime.parse(expiresAtUtc).toUtc();

  @override
  List<Object?> get props =>
      [holdId, tripId, seatLabels, status, expiresAtUtc, remainingSeconds];
}
