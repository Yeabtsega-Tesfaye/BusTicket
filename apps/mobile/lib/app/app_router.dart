import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../core/l10n/app_localizations.dart';
import '../../core/l10n/locale_cubit.dart';
import '../../features/auth/bloc/auth_bloc.dart';
import '../../features/auth/presentation/login_page.dart';
import '../../features/booking/domain/booking_models.dart';
import '../../features/booking/presentation/booking_detail_page.dart';
import '../../features/booking/presentation/my_bookings_page.dart';
import '../../features/booking/presentation/travelers_form_page.dart';
import '../../features/notifications/presentation/notifications_page.dart';
import '../../features/payment/presentation/chapa_checkout_page.dart';
import '../../features/profile/presentation/profile_settings_page.dart';
import '../../features/search/domain/search_models.dart';
import '../../features/search/presentation/home_search_page.dart';
import '../../features/seat_selection/domain/seat_models.dart';
import '../../features/seat_selection/presentation/seat_selection_page.dart';
import '../../features/tickets_offline/domain/ticket_models.dart';
import '../../features/tickets_offline/presentation/booking_tickets_page.dart';
import '../../features/tickets_offline/presentation/full_screen_qr_page.dart';

class _BlocRefreshStream extends ChangeNotifier {
  _BlocRefreshStream(Stream<dynamic> stream) {
    _sub = stream.asBroadcastStream().listen((_) => notifyListeners());
  }

  late final StreamSubscription<dynamic> _sub;

  @override
  void dispose() {
    _sub.cancel();
    super.dispose();
  }
}

GoRouter buildAppRouter(AuthBloc authBloc) {
  final refreshListenable = _BlocRefreshStream(authBloc.stream);
  return GoRouter(
    initialLocation: '/search',
    refreshListenable: refreshListenable,
    redirect: (context, state) {
      final authState = authBloc.state;
      final loc = state.matchedLocation;
      final isPublic = loc == '/login' || loc == '/offline-tickets';
      if (authState is AuthUnauthenticated && !isPublic) {
        return '/login';
      }
      if (authState is AuthAuthenticated && loc == '/login') {
        return '/search';
      }
      return null;
    },
    routes: [
      GoRoute(
        path: '/login',
        builder: (_, _) => const LoginPage(),
      ),
      GoRoute(
        path: '/offline-tickets',
        builder: (_, _) => const BookingTicketsPage(),
      ),
      ShellRoute(
        builder: (context, state, child) =>
            _PassengerNavigationShell(location: state.matchedLocation, child: child),
        routes: [
          GoRoute(
            path: '/search',
            builder: (_, _) => const HomeSearchPage(),
          ),
          GoRoute(
            path: '/bookings',
            builder: (_, _) => const MyBookingsPage(),
          ),
          GoRoute(
            path: '/notifications',
            builder: (_, _) => const NotificationsPage(),
          ),
          GoRoute(
            path: '/profile',
            builder: (_, _) => const ProfileSettingsPage(),
          ),
        ],
      ),
      GoRoute(
        path: '/trips/:tripId/seats',
        builder: (_, state) => SeatSelectionPage(
          tripId: state.pathParameters['tripId']!,
          trip: state.extra is TripSummaryModel
              ? state.extra as TripSummaryModel
              : null,
        ),
      ),
      GoRoute(
        path: '/bookings/new',
        builder: (_, state) {
          final extra = state.extra as Map<String, dynamic>;
          return TravelersFormPage(hold: extra['hold'] as SeatHoldModel);
        },
      ),
      GoRoute(
        path: '/payments/checkout',
        builder: (_, state) =>
            ChapaCheckoutPage(booking: state.extra as BookingDetailModel),
      ),
      GoRoute(
        path: '/bookings/:bookingId',
        builder: (_, state) =>
            BookingDetailPage(bookingId: state.pathParameters['bookingId']!),
      ),
      GoRoute(
        path: '/bookings/:bookingId/tickets',
        builder: (_, state) =>
            BookingTicketsPage(bookingId: state.pathParameters['bookingId']),
      ),
      GoRoute(
        path: '/tickets/fullscreen',
        builder: (_, state) =>
            FullScreenQrPage(ticket: state.extra as ElectronicTicketModel),
      ),
    ],
  );
}

class _PassengerNavigationShell extends StatelessWidget {
  const _PassengerNavigationShell({
    required this.location,
    required this.child,
  });

  final String location;
  final Widget child;

  int get _selectedIndex {
    if (location.startsWith('/bookings')) return 1;
    if (location.startsWith('/notifications')) return 2;
    if (location.startsWith('/profile')) return 3;
    return 0;
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<LocaleCubit>().state;
    final l10n = AppLocalizations(lang);

    return Scaffold(
      body: child,
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedIndex,
        onDestinationSelected: (idx) {
          switch (idx) {
            case 0:
              context.go('/search');
            case 1:
              context.go('/bookings');
            case 2:
              context.go('/notifications');
            case 3:
              context.go('/profile');
          }
        },
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.search),
            label: l10n.navSearch,
          ),
          NavigationDestination(
            icon: const Icon(Icons.confirmation_number),
            label: l10n.navBookings,
          ),
          NavigationDestination(
            icon: const Icon(Icons.notifications),
            label: l10n.navNotifications,
          ),
          NavigationDestination(
            icon: const Icon(Icons.person),
            label: l10n.navProfile,
          ),
        ],
      ),
    );
  }
}
