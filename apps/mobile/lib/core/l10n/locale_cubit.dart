import 'package:flutter_bloc/flutter_bloc.dart';
import '../storage/local_database.dart';

typedef SyncLanguageCallback = Future<void> Function(String code);

/// Persists passenger UI language (`en` / `am`) locally and optionally syncs to backend profile (`FR-106`).
class LocaleCubit extends Cubit<String> {
  LocaleCubit({
    required LocalDatabase localDatabase,
    SyncLanguageCallback? onSyncLanguage,
  })  : _localDatabase = localDatabase,
        _onSyncLanguage = onSyncLanguage,
        super('en');

  final LocalDatabase _localDatabase;
  SyncLanguageCallback? _onSyncLanguage;

  void attachBackendSync(SyncLanguageCallback callback) {
    _onSyncLanguage = callback;
  }

  Future<void> loadSavedLocale() async {
    final saved = await _localDatabase.getPreferredLanguage();
    if (saved != null && (saved == 'en' || saved == 'am')) {
      emit(saved);
    }
  }

  Future<void> setLanguage(String code, {bool syncBackend = true}) async {
    if (code != 'en' && code != 'am') {
      return;
    }
    emit(code);
    await _localDatabase.setPreferredLanguage(code);
    if (syncBackend && _onSyncLanguage != null) {
      await _onSyncLanguage!(code);
    }
  }
}
