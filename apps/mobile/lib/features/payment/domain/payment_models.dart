import 'package:equatable/equatable.dart';

class PaymentInitiationModel extends Equatable {
  const PaymentInitiationModel({
    required this.paymentId,
    required this.bookingId,
    required this.txRef,
    required this.amountEtb,
    required this.status,
    required this.checkoutUrl,
  });

  factory PaymentInitiationModel.fromJson(Map<String, dynamic> json) {
    return PaymentInitiationModel(
      paymentId: json['paymentId'] as String,
      bookingId: json['bookingId'] as String,
      txRef: json['txRef'] as String,
      amountEtb: (json['amountEtb'] as num?)?.toDouble() ?? 0,
      status: json['status'] as String? ?? 'PENDING',
      checkoutUrl: json['checkoutUrl'] as String? ?? '',
    );
  }

  final String paymentId;
  final String bookingId;
  final String txRef;
  final double amountEtb;
  final String status;
  final String checkoutUrl;

  @override
  List<Object?> get props => [paymentId, bookingId, txRef, status, checkoutUrl];
}

class PaymentStatusModel extends Equatable {
  const PaymentStatusModel({
    required this.paymentId,
    required this.txRef,
    required this.bookingId,
    required this.paymentStatus,
    required this.bookingStatus,
    required this.amountEtb,
    required this.verifiedAtUtc,
  });

  factory PaymentStatusModel.fromJson(Map<String, dynamic> json) {
    return PaymentStatusModel(
      paymentId: json['paymentId'] as String,
      txRef: json['txRef'] as String,
      bookingId: json['bookingId'] as String,
      paymentStatus: json['paymentStatus'] as String? ?? 'PENDING',
      bookingStatus: json['bookingStatus'] as String? ?? 'PENDING_PAYMENT',
      amountEtb: (json['amountEtb'] as num?)?.toDouble() ?? 0,
      verifiedAtUtc: json['verifiedAtUtc'] as String?,
    );
  }

  final String paymentId;
  final String txRef;
  final String bookingId;
  final String paymentStatus;
  final String bookingStatus;
  final double amountEtb;
  final String? verifiedAtUtc;

  @override
  List<Object?> get props => [paymentId, txRef, paymentStatus, bookingStatus];
}
