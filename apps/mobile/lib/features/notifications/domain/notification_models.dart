import 'package:equatable/equatable.dart';

class NotificationModel extends Equatable {
  const NotificationModel({
    required this.id,
    required this.eventType,
    required this.title,
    required this.body,
    required this.language,
    required this.readAtUtc,
    required this.createdAtUtc,
  });

  factory NotificationModel.fromJson(Map<String, dynamic> json) {
    return NotificationModel(
      id: json['id'] as String,
      eventType: json['eventType'] as String? ?? '',
      title: json['title'] as String? ?? '',
      body: json['body'] as String? ?? '',
      language: json['language'] as String? ?? 'en',
      readAtUtc: json['readAtUtc'] as String?,
      createdAtUtc: json['createdAtUtc'] as String? ?? '',
    );
  }

  final String id;
  final String eventType;
  final String title;
  final String body;
  final String language;
  final String? readAtUtc;
  final String createdAtUtc;

  bool get isRead => readAtUtc != null;

  @override
  List<Object?> get props => [id, eventType, title, body, readAtUtc, createdAtUtc];
}
