import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../core/di/service_locator.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_cubit.dart';
import '../../auth/bloc/auth_bloc.dart';
import '../../auth/data/auth_repository.dart';
import '../../auth/domain/auth_models.dart';

class ProfileSettingsPage extends StatefulWidget {
  const ProfileSettingsPage({super.key});

  @override
  State<ProfileSettingsPage> createState() => _ProfileSettingsPageState();
}

class _ProfileSettingsPageState extends State<ProfileSettingsPage> {
  PassengerProfile? _profile;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadProfile();
  }

  Future<void> _loadProfile() async {
    try {
      final p = await sl<AuthRepository>().getMyProfile();
      if (mounted) {
        setState(() {
          _profile = p;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<LocaleCubit>().state;
    final l10n = AppLocalizations(lang);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.navProfile)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_loading)
            const LinearProgressIndicator()
          else if (_profile != null)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _profile!.fullName,
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                    if (_profile!.email != null) Text(_profile!.email!),
                    if (_profile!.phone != null) Text(_profile!.phone!),
                  ],
                ),
              ),
            ),
          const SizedBox(height: 16),
          Card(
            child: Column(
              children: [
                ListTile(
                  title: Text(l10n.languageLabel),
                  subtitle: Text(
                    lang == 'am' ? l10n.amharicOption : l10n.englishOption,
                  ),
                ),
                RadioGroup<String>(
                  groupValue: lang,
                  onChanged: (v) {
                    if (v != null) {
                      context.read<LocaleCubit>().setLanguage(v);
                    }
                  },
                  child: Column(
                    children: [
                      RadioListTile<String>(
                        title: Text(l10n.englishOption),
                        value: 'en',
                      ),
                      RadioListTile<String>(
                        title: Text(l10n.amharicOption),
                        value: 'am',
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          if (_profile != null) ...[
            const SizedBox(height: 12),
            Card(
              child: Column(
                children: [
                  SwitchListTile(
                    title: const Text('Push Notifications'),
                    value: _profile!.pushEnabled,
                    onChanged: (v) async {
                      final updated = await sl<AuthRepository>().updateMyProfile(
                        pushEnabled: v,
                      );
                      setState(() => _profile = updated);
                    },
                  ),
                  SwitchListTile(
                    title: const Text('Email Notifications'),
                    value: _profile!.emailNotificationsEnabled,
                    onChanged: (v) async {
                      final updated = await sl<AuthRepository>().updateMyProfile(
                        emailNotificationsEnabled: v,
                      );
                      setState(() => _profile = updated);
                    },
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 16),
          OutlinedButton.icon(
            icon: const Icon(Icons.qr_code_2),
            onPressed: () => context.push('/offline-tickets'),
            label: Text(l10n.myTickets),
          ),
          const SizedBox(height: 12),
          ElevatedButton.icon(
            icon: const Icon(Icons.logout),
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFB91C1C),
            ),
            onPressed: () {
              context.read<AuthBloc>().add(const AuthLogoutRequested());
              context.go('/login');
            },
            label: Text(l10n.logout),
          ),
        ],
      ),
    );
  }
}
