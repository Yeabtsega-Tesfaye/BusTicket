import 'package:equatable/equatable.dart';
import '../../search/domain/search_models.dart';

class TravelerInput extends Equatable {
  const TravelerInput({
    required this.seatLabel,
    required this.fullName,
    required this.phone,
    this.idReference,
  });

  final String seatLabel;
  final String fullName;
  final String phone;
  final String? idReference;

  Map<String, dynamic> toJson() => {
        'seatLabel': seatLabel,
        'fullName': fullName.trim(),
        'phone': phone.trim(),
        if (idReference != null && idReference!.trim().isNotEmpty)
          'idReference': idReference!.trim(),
      };

  @override
  List<Object?> get props => [seatLabel, fullName, phone, idReference];
}

class BookingTravelerModel extends Equatable {
  const BookingTravelerModel({
    required this.seatLabel,
    required this.fullName,
    required this.phone,
    required this.idReference,
    required this.ticketId,
    required this.ticketStatus,
  });

  factory BookingTravelerModel.fromJson(Map<String, dynamic> json) {
    return BookingTravelerModel(
      seatLabel: json['seatLabel'] as String? ?? '',
      fullName: json['fullName'] as String? ?? '',
      phone: json['phone'] as String? ?? '',
      idReference: json['idReference'] as String?,
      ticketId: json['ticketId'] as String?,
      ticketStatus: json['ticketStatus'] as String?,
    );
  }

  final String seatLabel;
  final String fullName;
  final String phone;
  final String? idReference;
  final String? ticketId;
  final String? ticketStatus;

  @override
  List<Object?> get props =>
      [seatLabel, fullName, phone, idReference, ticketId, ticketStatus];
}

class BookingDetailModel extends Equatable {
  const BookingDetailModel({
    required this.id,
    required this.bookingReference,
    required this.trip,
    required this.bookingStatus,
    required this.latestPaymentStatus,
    required this.unitFareEtb,
    required this.seatCount,
    required this.totalAmountEtb,
    required this.holdExpiresAtUtc,
    required this.travelers,
    required this.createdAtUtc,
  });

  factory BookingDetailModel.fromJson(Map<String, dynamic> json) {
    final rawTravelers = json['travelers'] as List<dynamic>? ?? const [];
    return BookingDetailModel(
      id: json['id'] as String,
      bookingReference: json['bookingReference'] as String? ?? '',
      trip: TripSummaryModel.fromJson(
        json['trip'] as Map<String, dynamic>? ?? const {},
      ),
      bookingStatus: json['bookingStatus'] as String? ?? 'PENDING_PAYMENT',
      latestPaymentStatus: json['latestPaymentStatus'] as String?,
      unitFareEtb: (json['unitFareEtb'] as num?)?.toDouble() ?? 0,
      seatCount: (json['seatCount'] as num?)?.toInt() ?? 0,
      totalAmountEtb: (json['totalAmountEtb'] as num?)?.toDouble() ?? 0,
      holdExpiresAtUtc: json['holdExpiresAtUtc'] as String?,
      travelers: rawTravelers
          .map((e) => BookingTravelerModel.fromJson(e as Map<String, dynamic>))
          .toList(),
      createdAtUtc: json['createdAtUtc'] as String? ?? '',
    );
  }

  final String id;
  final String bookingReference;
  final TripSummaryModel trip;
  final String bookingStatus;
  final String? latestPaymentStatus;
  final double unitFareEtb;
  final int seatCount;
  final double totalAmountEtb;
  final String? holdExpiresAtUtc;
  final List<BookingTravelerModel> travelers;
  final String createdAtUtc;

  @override
  List<Object?> get props => [
        id,
        bookingReference,
        trip,
        bookingStatus,
        latestPaymentStatus,
        totalAmountEtb,
        travelers,
      ];
}

class RefundRecordModel extends Equatable {
  const RefundRecordModel({
    required this.id,
    required this.paymentId,
    required this.bookingId,
    required this.refundAmountEtb,
    required this.refundPercentage,
    required this.reason,
    required this.status,
    required this.providerReference,
    required this.createdAtUtc,
    required this.completedAtUtc,
  });

  factory RefundRecordModel.fromJson(Map<String, dynamic> json) {
    return RefundRecordModel(
      id: json['id'] as String,
      paymentId: json['paymentId'] as String,
      bookingId: json['bookingId'] as String,
      refundAmountEtb: (json['refundAmountEtb'] as num?)?.toDouble() ?? 0,
      refundPercentage: (json['refundPercentage'] as num?)?.toInt() ?? 0,
      reason: json['reason'] as String? ?? '',
      status: json['status'] as String? ?? 'PENDING',
      providerReference: json['providerReference'] as String?,
      createdAtUtc: json['createdAtUtc'] as String? ?? '',
      completedAtUtc: json['completedAtUtc'] as String?,
    );
  }

  final String id;
  final String paymentId;
  final String bookingId;
  final double refundAmountEtb;
  final int refundPercentage;
  final String reason;
  final String status;
  final String? providerReference;
  final String createdAtUtc;
  final String? completedAtUtc;

  @override
  List<Object?> get props => [id, status, refundAmountEtb, refundPercentage];
}
