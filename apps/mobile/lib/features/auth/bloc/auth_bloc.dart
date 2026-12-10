import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../data/auth_repository.dart';
import '../domain/auth_models.dart';

sealed class AuthEvent extends Equatable {
  const AuthEvent();
  @override
  List<Object?> get props => [];
}

class AuthCheckRequested extends AuthEvent {
  const AuthCheckRequested();
}

class AuthLoginSubmitted extends AuthEvent {
  const AuthLoginSubmitted({
    required this.identifier,
    required this.password,
  });
  final String identifier;
  final String password;
  @override
  List<Object?> get props => [identifier, password];
}

class AuthRegisterSubmitted extends AuthEvent {
  const AuthRegisterSubmitted({
    required this.fullName,
    required this.email,
    required this.phone,
    required this.password,
    required this.preferredLanguage,
  });
  final String fullName;
  final String email;
  final String phone;
  final String password;
  final String preferredLanguage;
  @override
  List<Object?> get props => [fullName, email, phone, preferredLanguage];
}

class AuthVerifyOtpSubmitted extends AuthEvent {
  const AuthVerifyOtpSubmitted({
    required this.identifier,
    required this.code,
  });
  final String identifier;
  final String code;
  @override
  List<Object?> get props => [identifier, code];
}

class AuthLogoutRequested extends AuthEvent {
  const AuthLogoutRequested();
}

sealed class AuthState extends Equatable {
  const AuthState();
  @override
  List<Object?> get props => [];
}

class AuthInitial extends AuthState {
  const AuthInitial();
}

class AuthLoading extends AuthState {
  const AuthLoading();
}

class AuthAuthenticated extends AuthState {
  const AuthAuthenticated({this.user});
  final PassengerUser? user;
  @override
  List<Object?> get props => [user];
}

class AuthOtpRequired extends AuthState {
  const AuthOtpRequired(this.identifier);
  final String identifier;
  @override
  List<Object?> get props => [identifier];
}

class AuthUnauthenticated extends AuthState {
  const AuthUnauthenticated({this.errorMessage});
  final String? errorMessage;
  @override
  List<Object?> get props => [errorMessage];
}

class AuthBloc extends Bloc<AuthEvent, AuthState> {
  AuthBloc({required AuthRepository authRepository})
      : _authRepository = authRepository,
        super(const AuthInitial()) {
    on<AuthCheckRequested>(_onCheck);
    on<AuthLoginSubmitted>(_onLogin);
    on<AuthRegisterSubmitted>(_onRegister);
    on<AuthVerifyOtpSubmitted>(_onVerifyOtp);
    on<AuthLogoutRequested>(_onLogout);
  }

  final AuthRepository _authRepository;

  Future<void> _onCheck(
    AuthCheckRequested event,
    Emitter<AuthState> emit,
  ) async {
    final hasSession = await _authRepository.hasStoredSession();
    if (hasSession) {
      emit(const AuthAuthenticated());
    } else {
      emit(const AuthUnauthenticated());
    }
  }

  Future<void> _onLogin(
    AuthLoginSubmitted event,
    Emitter<AuthState> emit,
  ) async {
    emit(const AuthLoading());
    try {
      final user = await _authRepository.login(
        identifier: event.identifier,
        password: event.password,
      );
      emit(AuthAuthenticated(user: user));
    } catch (e) {
      emit(AuthUnauthenticated(errorMessage: e.toString()));
    }
  }

  Future<void> _onRegister(
    AuthRegisterSubmitted event,
    Emitter<AuthState> emit,
  ) async {
    emit(const AuthLoading());
    try {
      await _authRepository.registerPassenger(
        fullName: event.fullName,
        email: event.email,
        phone: event.phone,
        password: event.password,
        preferredLanguage: event.preferredLanguage,
      );
      emit(AuthOtpRequired(event.email));
    } catch (e) {
      emit(AuthUnauthenticated(errorMessage: e.toString()));
    }
  }

  Future<void> _onVerifyOtp(
    AuthVerifyOtpSubmitted event,
    Emitter<AuthState> emit,
  ) async {
    emit(const AuthLoading());
    try {
      final user = await _authRepository.verifyAccount(
        identifier: event.identifier,
        code: event.code,
      );
      emit(AuthAuthenticated(user: user));
    } catch (e) {
      emit(AuthUnauthenticated(errorMessage: e.toString()));
    }
  }

  Future<void> _onLogout(
    AuthLogoutRequested event,
    Emitter<AuthState> emit,
  ) async {
    emit(const AuthLoading());
    await _authRepository.logout();
    emit(const AuthUnauthenticated());
  }
}
