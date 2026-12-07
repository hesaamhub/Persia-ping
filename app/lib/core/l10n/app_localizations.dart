import 'package:flutter/widgets.dart';

/// Complete Persian (default, RTL) and English (LTR) localization catalog.
/// Zero marketing fluff, zero panel/protocol jargon, zero unverified claims.
class AppLocalizations {
  const AppLocalizations(this.locale);

  final Locale locale;

  bool get isFa => locale.languageCode == 'fa';

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations) ??
        const AppLocalizations(Locale('fa'));
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  String t(String fa, String en) => isFa ? fa : en;

  // Brand
  String get appName => t('پرشیا پینگ', 'Persia Ping');

  // Navigation
  String get navLocations => t('مکان‌ها', 'Locations');
  String get navHome => t('خانه', 'Home');
  String get navSpeed => t('سرعت', 'Speed');
  String get navAccount => t('حساب', 'Account');

  // Onboarding (4 slides, exact copy from specification)
  String get skip => t('رد کردن', 'Skip');
  String get next => t('بعدی', 'Next');
  String get getStarted => t('شروع', 'Get Started');

  String get onboarding1Title => t('به پرشیا پینگ خوش آمدید', 'Welcome to Persia Ping');
  String get onboarding1Subtitle => t('اتصال سریع و امن', 'Fast, secure connection');

  String get onboarding2Title => t('با یک ضربه وصل شوید', 'Connect with one tap');
  String get onboarding2Subtitle =>
      t('خودکار به سریع‌ترین سرور متصل می‌شوید', 'Automatically selects the fastest server');

  String get onboarding3Title => t('سرورهای متنوع، پینگ پایین', 'Global servers, low ping');
  String get onboarding3Subtitle =>
      t('بهینه برای وب‌گردی، بازی و پایداری', 'Tuned for browsing, gaming, and stability');
  String get chipLocations => t('مکان‌ها', 'Locations');
  String get chipGaming => t('گیمینگ', 'Gaming');
  String get chipAutoSelect => t('انتخاب خودکار', 'Auto-select');

  String get onboarding4Title => t('امنیت شما اولویت ماست', 'Your security comes first');
  String get onboarding4Subtitle =>
      t('حفاظت از ترافیک و حریم خصوصی در هر شبکه', 'Protecting traffic and privacy on every network');
  String get chipEncrypted => t('رمزگذاری‌شده', 'Encrypted');
  String get chipDnsProtection => t('محافظت DNS', 'DNS protection');
  String get chipKillSwitch => t('قطع اضطراری', 'Kill Switch');
  String get chipNoActivityLogs => t('بدون ثبت فعالیت', 'No activity logs');

  // Login
  String get loginTitleLead => t('ورود به', 'Sign in to');
  String get loginTitleMuted => t('پرشیا پینگ', 'Persia Ping');
  String get continueWithGoogle => t('ادامه با گوگل', 'Continue with Google');
  String get orWithEmail => t('یا با ایمیل', 'or with email');
  String get emailLabel => t('ایمیل', 'Email');
  String get emailHint => 'name@example.com';
  String get sendCode => t('ارسال کد یک‌بارمصرف', 'Send one-time code');
  String get enterCode => t('کد ۶ رقمی ارسال‌شده به ایمیل را وارد کنید', 'Enter the 6-digit code sent to your email');
  String get verifyCode => t('تایید و ورود', 'Verify & continue');
  String get resendCode => t('ارسال مجدد کد', 'Resend code');
  String get changeEmail => t('تغییر ایمیل', 'Change email');

  // Home
  String get homeTitleLead => t('اتصال امن', 'Secure Your');
  String get homeTitleMuted => t('شما', 'Connection');
  String get statusDisconnected => t('متصل نیست', 'Not Connected');
  String get statusConnecting => t('در حال اتصال...', 'Connecting...');
  String get statusConnected => t('متصل', 'Connected');
  String get statusError => t('خطا در اتصال', 'Connection Error');
  String get tapToConnect => t('برای اتصال لمس کنید', 'Tap to connect');
  String get tapToDisconnect => t('برای قطع اتصال لمس کنید', 'Tap to disconnect');
  String get autoFastest => t('خودکار (کمترین پینگ)', 'Auto (Lowest Ping)');
  String get connectChip => t('اتصال', 'Connect');
  String get activeChip => t('فعال', 'Active');
  String get locationsCarouselTitle => t('سرورهای پیشنهادی', 'Quick Locations');
  String get trialBadge => t('آزمایشی', 'Trial');
  String daysLeftText(int days) => t('$days روز باقی‌مانده', '$days days left');

  // Locations
  String get locationsTitleLead => t('انتخاب', 'Select');
  String get locationsTitleMuted => t('مکان', 'Location');
  String get searchHint => t('جستجوی کشور یا شهر...', 'Search country or city...');
  String get favoritesOnly => t('علاقه‌مندی‌ها', 'Favorites');
  String get serversUpdated => t('لیست سرورها به‌روزرسانی شد', 'Server list updated');
  String get noServersFound => t('سروری یافت نشد', 'No servers found');
  String get iranSubtitle => t('ویژه ایرانیان خارج از کشور', 'For Iranians abroad');
  String get refreshPing => t('تست پینگ', 'Test ping');

  // Speed
  String get speedTitleLead => t('تست', 'Speed');
  String get speedTitleMuted => t('سرعت', 'Monitor');
  String get startSpeedTest => t('شروع تست سرعت', 'Start Speed Test');
  String get testingSpeed => t('در حال اندازه‌گیری...', 'Measuring...');
  String get downloadLabel => t('دانلود', 'Download');
  String get uploadLabel => t('آپلود', 'Upload');
  String get pingLabel => t('پینگ', 'Ping');
  String get ipLabel => t('آی‌پی', 'IP Address');

  // Account
  String get accountTitleLead => t('حساب', 'Your');
  String get accountTitleMuted => t('کاربری', 'Account');
  String get currentPlan => t('اشتراک فعلی', 'Current Plan');
  String get claimFreeTrial => t('دریافت ۷ روز تست رایگان (۵ گیگابایت)', 'Claim 7-Day Free Trial (5 GB)');
  String get buyOrRenew => t('خرید یا تمدید اشتراک', 'Buy / Renew Plan');
  String get deviceSlots => t('دستگاه‌های متصل', 'Device Slots');
  String get removeDevice => t('حذف', 'Remove');
  String get currentDevice => t('این دستگاه', 'This device');
  String get support => t('پشتیبانی تلگرام', 'Telegram Support');
  String get logout => t('خروج از حساب', 'Log Out');
  String get deleteAccount => t('حذف دائمی حساب', 'Delete Account');
  String get deleteConfirmTitle => t('حذف حساب کاربری؟', 'Delete account?');
  String get deleteConfirmBody => t(
        'با حذف حساب، اشتراک و دسترسی همه دستگاه‌ها لغو می‌شود. این کار قابل بازگشت نیست.',
        'Deleting your account removes your subscription access across all devices. This cannot be undone.',
      );
  String get cancel => t('انصراف', 'Cancel');
  String get confirmDelete => t('حذف حساب', 'Delete');
  String get unlimitedLabel => t('نامحدود', 'Unlimited');
  String get tomanCurrency => t('تومان', 'Toman');

  // Settings
  String get settingsTitle => t('تنظیمات', 'Settings');
  String get language => t('زبان', 'Language');
  String get theme => t('پوسته', 'Theme');
  String get themeSystem => t('سیستم', 'System');
  String get themeLight => t('روشن', 'Light');
  String get themeDark => t('تیره', 'Dark');
  String get connectionMode => t('حالت اتصال', 'Connection mode');
  String get modeAuto => t('خودکار', 'Auto');
  String get modeManual => t('دستی', 'Manual');
  String get autoConnect => t('اتصال خودکار هنگام ورود', 'Auto-connect on launch');
  String get killSwitch => t('قطع اضطراری (Kill Switch)', 'Kill Switch');
  String get killSwitchDesc => t(
        'برای جلوگیری از نشت ترافیک، گزینه‌های Always-on VPN و Block connections without VPN را در تنظیمات اندروید فعال کنید.',
        'Enable Always-on VPN and Block connections without VPN in Android settings to prevent leaks.',
      );
  String get openAndroidVpn => t('باز کردن تنظیمات VPN اندروید', 'Open Android VPN Settings');
  String get splitTunneling => t('تونل‌زنی انتخابی (Split Tunneling)', 'Split Tunneling');
  String get splitOff => t('غیرفعال (همه برنامه‌ها)', 'Off (All apps)');
  String get splitExclude => t('مستثنی کردن برنامه‌های انتخابی', 'Exclude selected apps');
  String get splitInclude => t('فقط برنامه‌های انتخابی', 'Include only selected apps');
  String get dnsSetting => t('تنظیمات DNS', 'DNS');
  String get about => t('درباره برنامه', 'About');
  String get privacy => t('حریم خصوصی', 'Privacy Policy');
  String get terms => t('قوانین استفاده', 'Terms of Service');
}

class _AppLocalizationsDelegate extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  bool isSupported(Locale locale) => ['fa', 'en'].contains(locale.languageCode);

  @override
  Future<AppLocalizations> load(Locale locale) async => AppLocalizations(locale);

  @override
  bool shouldReload(covariant LocalizationsDelegate<AppLocalizations> old) => false;
}
