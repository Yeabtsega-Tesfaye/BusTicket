import 'package:equatable/equatable.dart';

class ElectronicTicketModel extends Equatable {
  const ElectronicTicketModel({
    required this.id,
    required this.ticketId,
    required this.bookingReference,
    required this.tripId,
    required this.operatorName,
    required this.originEn,
    required this.originAm,
    required this.destinationEn,
    required this.destinationAm,
    required this.departureTimeUtc,
    required this.departureTimeEat,
    required this.travelerName,
    required this.seatLabel,
    required this.status,
    required this.signedQrPayload,
    required this.issuedAtUtc,
    required this.usedAtUtc,
  });

  factory ElectronicTicketModel.fromJson(Map<String, dynamic> json) {
    return ElectronicTicketModel(
      id: json['id'] as String? ?? '',
      ticketId: json['ticketId'] as String? ?? '',
      bookingReference: json['bookingReference'] as String? ?? '',
      tripId: json['tripId'] as String? ?? '',
      operatorName: json['operatorName'] as String? ?? '',
      originEn: json['originEn'] as String? ?? '',
      originAm: json['originAm'] as String? ?? '',
      destinationEn: json['destinationEn'] as String? ?? '',
      destinationAm: json['destinationAm'] as String? ?? '',
      departureTimeUtc: json['departureTimeUtc'] as String? ?? '',
      departureTimeEat: json['departureTimeEat'] as String? ?? '',
      travelerName: json['travelerName'] as String? ?? '',
      seatLabel: json['seatLabel'] as String? ?? '',
      status: json['status'] as String? ?? 'ACTIVE',
      signedQrPayload: json['signedQrPayload'] as String? ?? '',
      issuedAtUtc: json['issuedAtUtc'] as String? ?? '',
      usedAtUtc: json['usedAtUtc'] as String?,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'ticketId': ticketId,
        'bookingReference': bookingReference,
        'tripId': tripId,
        'operatorName': operatorName,
        'originEn': originEn,
        'originAm': originAm,
        'destinationEn': destinationEn,
        'destinationAm': destinationAm,
        'departureTimeUtc': departureTimeUtc,
        'departureTimeEat': departureTimeEat,
        'travelerName': travelerName,
        'seatLabel': seatLabel,
        'status': status,
        'signedQrPayload': signedQrPayload,
        'issuedAtUtc': issuedAtUtc,
        'usedAtUtc': usedAtUtc,
      };

  final String id;
  final String ticketId;
  final String bookingReference;
  final String tripId;
  final String operatorName;
  final String originEn;
  final String originAm;
  final String destinationEn;
  final String destinationAm;
  final String departureTimeUtc;
  final String departureTimeEat;
  final String travelerName;
  final String seatLabel;
  final String status;
  final String signedQrPayload;
  final String issuedAtUtc;
  final String? usedAtUtc;

  String routeDisplay(String lang) =>
      lang == 'am' ? '$originAm -> $destinationAm' : '$originEn -> $destinationEn';

  @override
  List<Object?> get props => [
        id,
        ticketId,
        bookingReference,
        seatLabel,
        status,
        signedQrPayload,
      ];
}
