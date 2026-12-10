import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

/// Local SQLite database caching tickets, QR payloads, bookings, locations, and EN/AM preference (`ADR-03`, `FR-065`).
class LocalDatabase {
  LocalDatabase({
    DatabaseFactory? databaseFactoryOverride,
    this.dbPathOverride,
  }) : _factoryOverride = databaseFactoryOverride;

  final DatabaseFactory? _factoryOverride;
  final String? dbPathOverride;
  Database? _db;

  // Non-Android desktop/web previews use in-memory cache so Android SQLite (`sqflite`) needs no desktop FFI driver.
  String? _memoryPreferredLang;
  final Map<String, Map<String, dynamic>> _memoryLocations = {};
  final Map<String, ({String departureUtc, Map<String, dynamic> payload})>
      _memoryBookings = {};
  final Map<
      String,
      ({
        String bookingId,
        String departureUtc,
        Map<String, dynamic> payload,
      })> _memoryTickets = {};

  bool get _useMemoryFallback =>
      _factoryOverride == null &&
      (kIsWeb ||
          (defaultTargetPlatform != TargetPlatform.android &&
              defaultTargetPlatform != TargetPlatform.iOS));

  Future<Database> get database async {
    if (_db != null && _db!.isOpen) {
      return _db!;
    }
    final factory = _factoryOverride ?? databaseFactory;
    final path = dbPathOverride ??
        p.join(await getDatabasesPath(), 'busticket_passenger_v1.db');

    _db = await factory.openDatabase(
      path,
      options: OpenDatabaseOptions(
        version: 1,
        onCreate: (db, _) async {
          await db.execute('''
            CREATE TABLE app_prefs (
              key TEXT PRIMARY KEY,
              value TEXT NOT NULL
            )
          ''');
          await db.execute('''
            CREATE TABLE cached_locations (
              id TEXT PRIMARY KEY,
              payload_json TEXT NOT NULL,
              updated_at_utc TEXT NOT NULL
            )
          ''');
          await db.execute('''
            CREATE TABLE cached_bookings (
              booking_id TEXT PRIMARY KEY,
              booking_reference TEXT NOT NULL,
              departure_time_utc TEXT NOT NULL,
              payload_json TEXT NOT NULL,
              updated_at_utc TEXT NOT NULL
            )
          ''');
          await db.execute('''
            CREATE TABLE cached_tickets (
              ticket_id TEXT PRIMARY KEY,
              booking_id TEXT NOT NULL,
              booking_reference TEXT NOT NULL,
              departure_time_utc TEXT NOT NULL,
              payload_json TEXT NOT NULL,
              updated_at_utc TEXT NOT NULL
            )
          ''');
        },
      ),
    );
    return _db!;
  }

  Future<String?> getPreferredLanguage() async {
    if (_useMemoryFallback) {
      return _memoryPreferredLang;
    }
    final db = await database;
    final rows = await db.query(
      'app_prefs',
      where: 'key = ?',
      whereArgs: ['preferred_language'],
      limit: 1,
    );
    if (rows.isEmpty) {
      return null;
    }
    return rows.first['value'] as String?;
  }

  Future<void> setPreferredLanguage(String langCode) async {
    if (_useMemoryFallback) {
      _memoryPreferredLang = langCode;
      return;
    }
    final db = await database;
    await db.insert(
      'app_prefs',
      {'key': 'preferred_language', 'value': langCode},
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<void> saveLocations(List<Map<String, dynamic>> locations) async {
    if (_useMemoryFallback) {
      for (final loc in locations) {
        final id = loc['id'] as String?;
        if (id != null) {
          _memoryLocations[id] = Map<String, dynamic>.from(loc);
        }
      }
      return;
    }
    final db = await database;
    final nowIso = DateTime.now().toUtc().toIso8601String();
    final batch = db.batch();
    for (final loc in locations) {
      final id = loc['id'] as String?;
      if (id == null) continue;
      batch.insert(
        'cached_locations',
        {
          'id': id,
          'payload_json': jsonEncode(loc),
          'updated_at_utc': nowIso,
        },
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
    }
    await batch.commit(noResult: true);
  }

  Future<List<Map<String, dynamic>>> getCachedLocations() async {
    if (_useMemoryFallback) {
      return _memoryLocations.values
          .map((item) => Map<String, dynamic>.from(item))
          .toList();
    }
    final db = await database;
    final rows = await db.query('cached_locations');
    return rows
        .map((r) => jsonDecode(r['payload_json'] as String) as Map<String, dynamic>)
        .toList();
  }

  Future<void> saveBookings(List<Map<String, dynamic>> bookings) async {
    if (_useMemoryFallback) {
      final nowIso = DateTime.now().toUtc().toIso8601String();
      for (final booking in bookings) {
        final id = booking['id'] as String?;
        if (id == null) continue;
        final trip = booking['trip'] as Map<String, dynamic>?;
        final depUtc = (trip?['departureTimeUtc'] as String?) ?? nowIso;
        _memoryBookings[id] = (
          departureUtc: depUtc,
          payload: Map<String, dynamic>.from(booking),
        );
      }
      return;
    }
    final db = await database;
    final nowIso = DateTime.now().toUtc().toIso8601String();
    final batch = db.batch();
    for (final booking in bookings) {
      final id = booking['id'] as String?;
      final ref = booking['bookingReference'] as String? ?? '';
      final trip = booking['trip'] as Map<String, dynamic>?;
      final depUtc = (trip?['departureTimeUtc'] as String?) ?? nowIso;
      if (id == null) continue;
      batch.insert(
        'cached_bookings',
        {
          'booking_id': id,
          'booking_reference': ref,
          'departure_time_utc': depUtc,
          'payload_json': jsonEncode(booking),
          'updated_at_utc': nowIso,
        },
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
    }
    await batch.commit(noResult: true);
  }

  Future<List<Map<String, dynamic>>> getCachedBookings() async {
    if (_useMemoryFallback) {
      final entries = _memoryBookings.values.toList()
        ..sort((a, b) => b.departureUtc.compareTo(a.departureUtc));
      return entries.map((e) => Map<String, dynamic>.from(e.payload)).toList();
    }
    final db = await database;
    final rows = await db.query(
      'cached_bookings',
      orderBy: 'departure_time_utc DESC',
    );
    return rows
        .map((r) => jsonDecode(r['payload_json'] as String) as Map<String, dynamic>)
        .toList();
  }

  Future<void> saveTicketsForBooking(
    String bookingId,
    List<Map<String, dynamic>> tickets,
  ) async {
    if (_useMemoryFallback) {
      final nowIso = DateTime.now().toUtc().toIso8601String();
      for (final t in tickets) {
        final ticketId = (t['ticketId'] as String?) ?? (t['id'] as String?);
        if (ticketId == null) continue;
        final depUtc = (t['departureTimeUtc'] as String?) ?? nowIso;
        _memoryTickets[ticketId] = (
          bookingId: bookingId,
          departureUtc: depUtc,
          payload: Map<String, dynamic>.from(t),
        );
      }
      return;
    }
    final db = await database;
    final nowIso = DateTime.now().toUtc().toIso8601String();
    final batch = db.batch();
    for (final t in tickets) {
      final ticketId = (t['ticketId'] as String?) ?? (t['id'] as String?);
      if (ticketId == null) continue;
      batch.insert(
        'cached_tickets',
        {
          'ticket_id': ticketId,
          'booking_id': bookingId,
          'booking_reference': (t['bookingReference'] as String?) ?? '',
          'departure_time_utc': (t['departureTimeUtc'] as String?) ?? nowIso,
          'payload_json': jsonEncode(t),
          'updated_at_utc': nowIso,
        },
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
    }
    await batch.commit(noResult: true);
  }

  Future<List<Map<String, dynamic>>> getCachedTicketsForBooking(
    String bookingId,
  ) async {
    if (_useMemoryFallback) {
      return _memoryTickets.values
          .where((e) => e.bookingId == bookingId)
          .map((e) => Map<String, dynamic>.from(e.payload))
          .toList();
    }
    final db = await database;
    final rows = await db.query(
      'cached_tickets',
      where: 'booking_id = ?',
      whereArgs: [bookingId],
    );
    return rows
        .map((r) => jsonDecode(r['payload_json'] as String) as Map<String, dynamic>)
        .toList();
  }

  Future<List<Map<String, dynamic>>> getAllCachedTickets() async {
    if (_useMemoryFallback) {
      final entries = _memoryTickets.values.toList()
        ..sort((a, b) => b.departureUtc.compareTo(a.departureUtc));
      return entries.map((e) => Map<String, dynamic>.from(e.payload)).toList();
    }
    final db = await database;
    final rows = await db.query(
      'cached_tickets',
      orderBy: 'departure_time_utc DESC',
    );
    return rows
        .map((r) => jsonDecode(r['payload_json'] as String) as Map<String, dynamic>)
        .toList();
  }

  Future<void> clearCachedTravelData() async {
    if (_useMemoryFallback) {
      _memoryTickets.clear();
      _memoryBookings.clear();
      return;
    }
    final db = await database;
    await db.delete('cached_tickets');
    await db.delete('cached_bookings');
  }

  Future<void> close() async {
    if (_useMemoryFallback) {
      return;
    }
    if (_db != null && _db!.isOpen) {
      await _db!.close();
    }
    _db = null;
  }
}
