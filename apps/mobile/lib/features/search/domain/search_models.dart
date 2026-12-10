import 'package:equatable/equatable.dart';

class LocationModel extends Equatable {
  const LocationModel({
    required this.id,
    required this.nameEn,
    required this.nameAm,
    required this.region,
    required this.terminalNameEn,
    required this.terminalNameAm,
    required this.status,
  });

  factory LocationModel.fromJson(Map<String, dynamic> json) {
    return LocationModel(
      id: json['id'] as String,
      nameEn: json['nameEn'] as String? ?? '',
      nameAm: json['nameAm'] as String? ?? '',
      region: json['region'] as String? ?? '',
      terminalNameEn: json['terminalNameEn'] as String? ?? '',
      terminalNameAm: json['terminalNameAm'] as String? ?? '',
      status: json['status'] as String? ?? 'ACTIVE',
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'nameEn': nameEn,
        'nameAm': nameAm,
        'region': region,
        'terminalNameEn': terminalNameEn,
        'terminalNameAm': terminalNameAm,
        'status': status,
      };

  final String id;
  final String nameEn;
  final String nameAm;
  final String region;
  final String terminalNameEn;
  final String terminalNameAm;
  final String status;

  String displayName(String lang) => lang == 'am' ? nameAm : nameEn;
  String displayTerminal(String lang) =>
      lang == 'am' ? terminalNameAm : terminalNameEn;

  @override
  List<Object?> get props =>
      [id, nameEn, nameAm, region, terminalNameEn, terminalNameAm, status];
}

class TripSummaryModel extends Equatable {
  const TripSummaryModel({
    required this.id,
    required this.operatorId,
    required this.operatorName,
    required this.origin,
    required this.destination,
    required this.busPlateNumber,
    required this.busModel,
    required this.busClass,
    required this.departureTimeUtc,
    required this.departureTimeEat,
    required this.estimatedArrivalTimeUtc,
    required this.baseFareEtb,
    required this.status,
    required this.totalSeats,
    required this.availableSeats,
  });

  factory TripSummaryModel.fromJson(Map<String, dynamic> json) {
    final op = json['operator'] as Map<String, dynamic>? ?? const {};
    final bus = json['bus'] as Map<String, dynamic>? ?? const {};
    return TripSummaryModel(
      id: json['id'] as String,
      operatorId: op['id'] as String? ?? '',
      operatorName: op['legalName'] as String? ?? '',
      origin: LocationModel.fromJson(
        json['origin'] as Map<String, dynamic>? ?? const {},
      ),
      destination: LocationModel.fromJson(
        json['destination'] as Map<String, dynamic>? ?? const {},
      ),
      busPlateNumber: bus['plateNumber'] as String? ?? '',
      busModel: bus['model'] as String? ?? '',
      busClass: bus['busClass'] as String? ?? 'STANDARD',
      departureTimeUtc: json['departureTimeUtc'] as String? ?? '',
      departureTimeEat: json['departureTimeEat'] as String? ?? '',
      estimatedArrivalTimeUtc: json['estimatedArrivalTimeUtc'] as String? ?? '',
      baseFareEtb: (json['baseFareEtb'] as num?)?.toDouble() ?? 0,
      status: json['status'] as String? ?? 'PUBLISHED',
      totalSeats: (json['totalSeats'] as num?)?.toInt() ?? 0,
      availableSeats: (json['availableSeats'] as num?)?.toInt() ?? 0,
    );
  }

  final String id;
  final String operatorId;
  final String operatorName;
  final LocationModel origin;
  final LocationModel destination;
  final String busPlateNumber;
  final String busModel;
  final String busClass;
  final String departureTimeUtc;
  final String departureTimeEat;
  final String estimatedArrivalTimeUtc;
  final double baseFareEtb;
  final String status;
  final int totalSeats;
  final int availableSeats;

  @override
  List<Object?> get props => [
        id,
        operatorId,
        operatorName,
        origin,
        destination,
        departureTimeEat,
        baseFareEtb,
        status,
        availableSeats,
      ];
}
