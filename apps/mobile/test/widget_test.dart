import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app/main.dart';

void main() {
  testWidgets('BusTicketApp renders Slice 0 shell', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(const BusTicketApp());

    expect(find.text('BusTicket Ethiopia'), findsOneWidget);
    expect(
      find.text('Passenger App — Slice 0 Scaffold Ready'),
      findsOneWidget,
    );
  });
}
