/// Bilingual English (`en`) and Amharic (`am`) string dictionary (`FR-106`, `NFR-018`).
class AppLocalizations {
  const AppLocalizations(this.languageCode);

  final String languageCode;

  bool get isAmharic => languageCode == 'am';

  String get appTitle =>
      isAmharic ? 'ባስ ቲኬት ኢትዮጵያ' : 'BusTicket Ethiopia';

  String get navSearch => isAmharic ? 'ጉዞ ፈልግ' : 'Search';
  String get navBookings => isAmharic ? 'ቦታ ማስያዞች' : 'Bookings';
  String get navNotifications => isAmharic ? 'ማሳወቂያዎች' : 'Alerts';
  String get navProfile => isAmharic ? 'መገለጫ' : 'Profile';

  String get signIn => isAmharic ? 'ግባ' : 'Sign In';
  String get register => isAmharic ? 'ተመዝገብ' : 'Create Account';
  String get verifyAccount => isAmharic ? 'መለያ አረጋግጥ' : 'Verify OTP';
  String get forgotPassword => isAmharic ? 'የይለፍ ቃል ረሳሁ' : 'Forgot Password?';
  String get logout => isAmharic ? 'ውጣ' : 'Log Out';

  String get emailOrPhone =>
      isAmharic ? 'ኢሜይል ወይም ስልክ ቁጥር' : 'Email or Ethiopian Phone';
  String get fullName => isAmharic ? 'ሙሉ ስም' : 'Full Name';
  String get email => isAmharic ? 'ኢሜይል' : 'Email';
  String get phone => isAmharic ? 'ስልክ ቁጥር (+251/0)' : 'Phone Number (+251/0)';
  String get password => isAmharic ? 'የይለፍ ቃል' : 'Password';
  String get otpCode => isAmharic ? 'ባለ 6 አሃዝ ኮድ' : '6-Digit Verification Code';

  String get originCity => isAmharic ? 'መነሻ ከተማ' : 'Origin City';
  String get destinationCity => isAmharic ? 'መድረሻ ከተማ' : 'Destination City';
  String get travelDate => isAmharic ? 'የጉዞ ቀን (EAT)' : 'Travel Date (EAT)';
  String get passengersCount => isAmharic ? 'የተጓዦች ብዛት (1-5)' : 'Passengers (1-5)';
  String get searchTrips => isAmharic ? 'ጉዞዎችን ፈልግ' : 'Search Trips';
  String get noTripsFound => isAmharic
      ? 'ለዚህ ቀን እና መስመር ምንም ጉዞ አልተገኘም።'
      : 'No bookable direct trips matched your search.';

  String get sortDepartureAsc =>
      isAmharic ? 'መነሻ ሰዓት (ቀድሞ)' : 'Earliest Departure';
  String get sortFareAsc => isAmharic ? 'ዋጋ (ዝቅተኛ)' : 'Lowest Fare';
  String get sortFareDesc => isAmharic ? 'ዋጋ (ከፍተኛ)' : 'Highest Fare';
  String get allOperators => isAmharic ? 'ሁሉም አጓጓዦች' : 'All Operators';

  String get seatMapMode => isAmharic ? '2D መቀመጫ ካርታ' : '2D Seat Map';
  String get accessibleListMode =>
      isAmharic ? 'የድምፅ አንባቢ ዝርዝር' : 'Screen Reader List';
  String get selectSeatsHint => isAmharic
      ? 'ከ1 እስከ 5 ነፃ መቀመጫዎችን ይምረጡ'
      : 'Select 1 to 5 available seats';
  String get holdSeatsContinue =>
      isAmharic ? 'መቀመጫዎችን ለ10 ደቂቃ ያዝ' : 'Hold Seats (10 Min)';
  String get releaseHold => isAmharic ? 'መቀመጫ ልቀቅ' : 'Release Hold';

  String get available => isAmharic ? 'ነፃ' : 'Available';
  String get held => isAmharic ? 'ተይዟል' : 'Held';
  String get booked => isAmharic ? 'ተሸጧል' : 'Booked';
  String get selected => isAmharic ? 'ተመርጧል' : 'Selected';

  String holdCountdownRemaining(int minutes, int seconds) {
    final mm = minutes.toString().padLeft(2, '0');
    final ss = seconds.toString().padLeft(2, '0');
    return isAmharic ? 'የመቆያ ጊዜ: $mm:$ss' : 'Hold Expires In: $mm:$ss';
  }

  String holdTwoMinutesAnnouncement() => isAmharic
      ? 'የመቀመጫ ማቆያዎ ከ2 ደቂቃ በኋላ ያበቃል። እባክዎ ቦታ ማስያዝዎን ያጠናቅቁ።'
      : 'Two minutes remaining on your seat hold. Complete booking soon.';

  String holdThirtySecondsAnnouncement() => isAmharic
      ? 'የመቀመጫ ማቆያዎ ከ30 ሰከንድ በኋላ ያበቃል።'
      : 'Thirty seconds remaining on your seat hold.';

  String get holdExpired => isAmharic
      ? 'የ10 ደቂቃ የመቀመጫ ማቆያ ጊዜው አልፏል።'
      : 'Your 10-minute seat hold expired.';

  String get travelerDetailsTitle =>
      isAmharic ? 'የተጓዦች መረጃ' : 'Traveler Details';
  String get optionalIdRef =>
      isAmharic ? 'መታወቂያ ቁጥር (አማራጭ)' : 'ID / Passport Reference (Optional)';
  String get proceedToCheckout =>
      isAmharic ? 'ቦታ አስይዝ እና ክፍያ ቀጥል' : 'Confirm Details & Pay';

  String get payWithChapa =>
      isAmharic ? 'በቻፓ (Chapa) ክፈል' : 'Open Chapa Checkout';
  String get checkPaymentStatus =>
      isAmharic ? 'የክፍያ ሁኔታ አረጋግጥ' : 'Verify Payment Status';
  String get paymentConfirmed => isAmharic
      ? 'ክፍያው ተረጋግጧል! ኢ-ቲኬቶችዎ ተዘጋጅተዋል።'
      : 'Payment confirmed! Your QR e-tickets are ready.';
  String get paymentReconciliation => isAmharic
      ? 'ክፍያው ከማቆያ ጊዜው በኋላ ደርሷል። ሙሉ ተመላሽ ገንዘብ ተመድቧል።'
      : 'Hold expired before settlement; 100% reconciliation refund queued.';

  String get myTickets => isAmharic ? 'የእኔ ቲኬቶች (ከመስመር ውጭ ዝግጁ)' : 'My E-Tickets';
  String get offlineBanner => isAmharic
      ? 'ከመስመር ውጭ ሁኔታ — የተቀመጡ ቲኬቶች እየታዩ ነው'
      : 'Offline Mode — Showing Cached E-Tickets';
  String get fullScreenQr =>
      isAmharic ? 'ሙሉ ስክሪን QR (ከፍተኛ ብርሃን)' : 'Full-Screen Bright QR';
  String get cancelBooking => isAmharic ? 'ቦታ ማስያዝ ሰርዝ' : 'Cancel Booking';
  String get viewRefunds => isAmharic ? 'ተመላሽ ገንዘብ' : 'View Refunds';
  String get cancellationPolicyNote => isAmharic
      ? 'ከ48 ሰዓት በፊት 100%፣ ከ24-48 ሰዓት 80% ተመላሽ (ከ24 ሰዓት በታች አይቻልም)'
      : '100% refund >=48h before departure; 80% 24-48h before departure.';

  String get languageLabel => isAmharic ? 'ቋንቋ (Language)' : 'Language (ቋንቋ)';
  String get englishOption => 'English (en)';
  String get amharicOption => 'አማርኛ (am)';

  String get networkErrorMessage => isAmharic
      ? 'ከአገልጋዩ ጋር መገናኘት አልተቻለም። ግንኙነትዎን ያረጋግጡ።'
      : 'Unable to reach BusTicket Ethiopia server. Check your connection.';

  String formatEtb(double amount) =>
      isAmharic ? '${amount.toStringAsFixed(2)} ብር' : '${amount.toStringAsFixed(2)} ETB';

  String ticketCodeTalkBack(String ticketCode) => ticketCode.split('').join(' ');
}
