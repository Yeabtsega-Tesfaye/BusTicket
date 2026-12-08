import 'package:flutter/material.dart';

void main() {
  runApp(const BusTicketApp());
}

/// Minimal Slice 0 Flutter Android application shell (API 26+).
class BusTicketApp extends StatelessWidget {
  const BusTicketApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'BusTicket Ethiopia',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF0369A1)),
        useMaterial3: true,
      ),
      home: const Scaffold(
        body: Center(
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  'BusTicket Ethiopia',
                  style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
                ),
                SizedBox(height: 8),
                Text('Passenger App — Slice 0 Scaffold Ready'),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
