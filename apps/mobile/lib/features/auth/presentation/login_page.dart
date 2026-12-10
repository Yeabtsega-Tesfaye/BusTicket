import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../core/di/service_locator.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_cubit.dart';
import '../bloc/auth_bloc.dart';
import '../data/auth_repository.dart';

class LoginPage extends StatefulWidget {
  const LoginPage({super.key});

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final _identifierCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();

  bool _isRegisterMode = false;
  String? _otpIdentifier;

  @override
  void dispose() {
    _identifierCtrl.dispose();
    _passwordCtrl.dispose();
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _phoneCtrl.dispose();
    _otpCtrl.dispose();
    super.dispose();
  }

  void _openForgotPasswordDialog(AppLocalizations l10n) {
    final idCtrl = TextEditingController();
    final tokenCtrl = TextEditingController();
    final newPwCtrl = TextEditingController();
    var sent = false;
    String? dialogErr;

    showDialog<void>(
      context: context,
      builder: (dialogCtx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(l10n.forgotPassword),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (dialogErr != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(
                      dialogErr!,
                      style: const TextStyle(color: Colors.red),
                    ),
                  ),
                TextField(
                  controller: idCtrl,
                  decoration: InputDecoration(labelText: l10n.emailOrPhone),
                ),
                if (sent) ...[
                  const SizedBox(height: 12),
                  TextField(
                    controller: tokenCtrl,
                    decoration: InputDecoration(labelText: l10n.otpCode),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: newPwCtrl,
                    obscureText: true,
                    decoration: InputDecoration(labelText: l10n.password),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () async {
                try {
                  if (!sent) {
                    await sl<AuthRepository>().forgotPassword(idCtrl.text);
                    setDialogState(() => sent = true);
                  } else {
                    await sl<AuthRepository>().resetPassword(
                      identifier: idCtrl.text,
                      token: tokenCtrl.text,
                      newPassword: newPwCtrl.text,
                    );
                    if (ctx.mounted) Navigator.of(ctx).pop();
                  }
                } catch (e) {
                  setDialogState(() => dialogErr = e.toString());
                }
              },
              child: Text(sent ? 'Reset' : 'Send Code'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<LocaleCubit>().state;
    final l10n = AppLocalizations(lang);

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.appTitle),
        actions: [
          Semantics(
            button: true,
            label: l10n.languageLabel,
            child: TextButton(
              onPressed: () {
                context.read<LocaleCubit>().setLanguage(
                      lang == 'en' ? 'am' : 'en',
                      syncBackend: false,
                    );
              },
              child: Text(
                lang == 'en' ? 'አማርኛ' : 'English',
                style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ),
        ],
      ),
      body: BlocConsumer<AuthBloc, AuthState>(
        listener: (context, state) {
          if (state is AuthOtpRequired) {
            setState(() => _otpIdentifier = state.identifier);
          } else if (state is AuthAuthenticated) {
            context.go('/search');
          }
        },
        builder: (context, state) {
          final isLoading = state is AuthLoading;
          final err = state is AuthUnauthenticated ? state.errorMessage : null;

          return SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  _otpIdentifier != null
                      ? l10n.verifyAccount
                      : (_isRegisterMode ? l10n.register : l10n.signIn),
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
                const SizedBox(height: 16),
                if (err != null)
                  Semantics(
                    liveRegion: true,
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      margin: const EdgeInsets.only(bottom: 16),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEE2E2),
                        border: Border.all(color: const Color(0xFFB91C1C)),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        err,
                        style: const TextStyle(color: Color(0xFF7F1D1D)),
                      ),
                    ),
                  ),
                if (_otpIdentifier != null) ...[
                  TextField(
                    controller: _otpCtrl,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    decoration: InputDecoration(labelText: l10n.otpCode),
                  ),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    onPressed: isLoading
                        ? null
                        : () {
                            context.read<AuthBloc>().add(
                                  AuthVerifyOtpSubmitted(
                                    identifier: _otpIdentifier!,
                                    code: _otpCtrl.text,
                                  ),
                                );
                          },
                    child: Text(l10n.verifyAccount),
                  ),
                ] else if (_isRegisterMode) ...[
                  TextField(
                    controller: _nameCtrl,
                    decoration: InputDecoration(labelText: l10n.fullName),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _emailCtrl,
                    keyboardType: TextInputType.emailAddress,
                    decoration: InputDecoration(labelText: l10n.email),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _phoneCtrl,
                    keyboardType: TextInputType.phone,
                    decoration: InputDecoration(labelText: l10n.phone),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _passwordCtrl,
                    obscureText: true,
                    decoration: InputDecoration(labelText: l10n.password),
                  ),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    onPressed: isLoading
                        ? null
                        : () {
                            context.read<AuthBloc>().add(
                                  AuthRegisterSubmitted(
                                    fullName: _nameCtrl.text,
                                    email: _emailCtrl.text,
                                    phone: _phoneCtrl.text,
                                    password: _passwordCtrl.text,
                                    preferredLanguage: lang,
                                  ),
                                );
                          },
                    child: Text(l10n.register),
                  ),
                ] else ...[
                  TextField(
                    controller: _identifierCtrl,
                    decoration: InputDecoration(labelText: l10n.emailOrPhone),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _passwordCtrl,
                    obscureText: true,
                    decoration: InputDecoration(labelText: l10n.password),
                  ),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    onPressed: isLoading
                        ? null
                        : () {
                            context.read<AuthBloc>().add(
                                  AuthLoginSubmitted(
                                    identifier: _identifierCtrl.text,
                                    password: _passwordCtrl.text,
                                  ),
                                );
                          },
                    child: isLoading
                        ? const SizedBox(
                            height: 20,
                            width: 20,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : Text(l10n.signIn),
                  ),
                  const SizedBox(height: 8),
                  TextButton(
                    onPressed: () => _openForgotPasswordDialog(l10n),
                    child: Text(l10n.forgotPassword),
                  ),
                ],
                const SizedBox(height: 8),
                OutlinedButton(
                  onPressed: () {
                    setState(() {
                      _otpIdentifier = null;
                      _isRegisterMode = !_isRegisterMode;
                    });
                  },
                  child: Text(_isRegisterMode ? l10n.signIn : l10n.register),
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  icon: const Icon(Icons.qr_code_2),
                  onPressed: () => context.push('/offline-tickets'),
                  label: Text(l10n.myTickets),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
