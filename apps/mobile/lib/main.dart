import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'app/app_router.dart';
import 'core/di/service_locator.dart';
import 'core/l10n/locale_cubit.dart';
import 'core/theme/app_theme.dart';
import 'features/auth/bloc/auth_bloc.dart';
import 'features/auth/data/auth_repository.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await configureDependencies();
  final authBloc = AuthBloc(authRepository: sl<AuthRepository>())
    ..add(const AuthCheckRequested());

  runApp(BusTicketApp(authBloc: authBloc));
}

/// Root Material 3 Passenger Application (`en`/`am`, BLoC, TalkBack accessible).
class BusTicketApp extends StatelessWidget {
  const BusTicketApp({super.key, this.authBloc});

  final AuthBloc? authBloc;

  @override
  Widget build(BuildContext context) {
    final resolvedAuthBloc =
        authBloc ?? (AuthBloc(authRepository: sl<AuthRepository>())..add(const AuthCheckRequested()));
    final router = buildAppRouter(resolvedAuthBloc);

    return MultiBlocProvider(
      providers: [
        BlocProvider<LocaleCubit>.value(value: sl<LocaleCubit>()),
        BlocProvider<AuthBloc>.value(value: resolvedAuthBloc),
      ],
      child: BlocBuilder<LocaleCubit, String>(
        builder: (context, lang) {
          return MaterialApp.router(
            title: 'BusTicket Ethiopia',
            locale: Locale(lang),
            theme: AppTheme.lightTheme,
            routerConfig: router,
            debugShowCheckedModeBanner: false,
          );
        },
      ),
    );
  }
}
