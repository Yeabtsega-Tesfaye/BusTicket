import 'package:equatable/equatable.dart';

class PassengerUser extends Equatable {
  const PassengerUser({
    required this.id,
    required this.fullName,
    required this.role,
    required this.preferredLanguage,
  });

  factory PassengerUser.fromJson(Map<String, dynamic> json) {
    return PassengerUser(
      id: json['id'] as String,
      fullName: json['fullName'] as String? ?? '',
      role: json['role'] as String? ?? 'PASSENGER',
      preferredLanguage: json['preferredLanguage'] as String? ?? 'en',
    );
  }

  final String id;
  final String fullName;
  final String role;
  final String preferredLanguage;

  @override
  List<Object?> get props => [id, fullName, role, preferredLanguage];
}

class PassengerProfile extends Equatable {
  const PassengerProfile({
    required this.id,
    required this.fullName,
    required this.email,
    required this.phone,
    required this.preferredLanguage,
    required this.pushEnabled,
    required this.emailNotificationsEnabled,
  });

  factory PassengerProfile.fromJson(Map<String, dynamic> json) {
    return PassengerProfile(
      id: json['id'] as String,
      fullName: json['fullName'] as String? ?? '',
      email: json['email'] as String?,
      phone: json['phone'] as String?,
      preferredLanguage: json['preferredLanguage'] as String? ?? 'en',
      pushEnabled: json['pushEnabled'] as bool? ?? true,
      emailNotificationsEnabled:
          json['emailNotificationsEnabled'] as bool? ?? true,
    );
  }

  final String id;
  final String fullName;
  final String? email;
  final String? phone;
  final String preferredLanguage;
  final bool pushEnabled;
  final bool emailNotificationsEnabled;

  @override
  List<Object?> get props => [
        id,
        fullName,
        email,
        phone,
        preferredLanguage,
        pushEnabled,
        emailNotificationsEnabled,
      ];
}
