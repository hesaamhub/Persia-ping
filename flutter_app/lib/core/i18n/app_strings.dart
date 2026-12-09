class AppStrings {
  final bool fa;
  const AppStrings(this.fa);

  String get appName => 'Persia Ping';

  // Onboarding
  String get onboardingTitle1 =>
      fa ? 'اتصال سریع و امن در یک لمس' : 'Fast & Private Connection in One Tap';
  String get onboardingBody1 => fa
      ? 'ترافیک شما با پروتکل‌های مدرن رمزنگاری می‌شود تا در هر شبکه‌ای ایمن بمانید.'
      : 'Your traffic is encrypted with modern protocols to keep you safe on every network.';
  String get onboardingTitle2 =>
      fa ? 'سرورهای بهینه با پینگ پایین' : 'Low-Latency Optimized Locations';
  String get onboardingBody2 => fa
      ? 'به بهترین سرورهای اروپا و منطقه با پایداری بالا و انتخاب خودکار متصل شوید.'
      : 'Connect to stable regional and European servers with automatic smart selection.';
  String get onboardingTitle3 =>
      fa ? 'شروع با ۳ روز تست رایگان' : 'Start with a 3-Day Free Trial';
  String get onboardingBody3 => fa
      ? 'روزانه ۱ گیگابایت ترافیک رایگان در ۳ روز اول، و سپس سهمیه روزانه رایگان.'
      : 'Enjoy 1 GB/day free during your first 3 days, plus daily free allowance after.';
  String get continueBtn => fa ? 'ادامه' : 'Continue';
  String get getStartedBtn => fa ? 'شروع کنید' : 'Get Started';
  String get skipBtn => fa ? 'رد کردن' : 'Skip';

  // Maintenance & Force Update
  String get maintenanceTitle =>
      fa ? 'سرویس در حال به‌روزرسانی است' : 'Service Under Maintenance';
  String get maintenanceDefaultBody => fa
      ? 'پرشیا پینگ در حال انجام تعمیرات برنامه‌ریزی‌شده است. لطفاً کمی بعد دوباره تلاش کنید.'
      : 'Persia Ping is undergoing scheduled maintenance. Please try again shortly.';
  String get retryBtn => fa ? 'تلاش مجدد' : 'Retry';
  String get updateRequiredTitle =>
      fa ? 'به‌روزرسانی برنامه الزامی است' : 'App Update Required';
  String get updateRequiredBody => fa
      ? 'این نسخه از پرشیا پینگ دیگر پشتیبانی نمی‌شود. لطفاً آخرین نسخه را نصب کنید.'
      : 'This version of Persia Ping is no longer supported. Please install the latest release.';
  String get updateNowBtn => fa ? 'دریافت نسخه جدید' : 'Get Latest Version';

  // Login & Session
  String get loginTitle => fa ? 'ورود به پرشیا پینگ' : 'Sign in to Persia Ping';
  String get loginSubtitle => fa
      ? 'برای فعال‌سازی اشتراک، سهمیه رایگان و همگام‌سازی دستگاه‌ها وارد شوید.'
      : 'Sign in to activate your trial, free allowance, and sync your devices.';
  String get continueWithGoogle =>
      fa ? 'ورود با حساب گوگل' : 'Continue with Google';
  String get orEmailOtp => fa ? 'یا ورود با کد ایمیل' : 'Or sign in with Email OTP';
  String get emailLabel => fa ? 'ایمیل' : 'Email';
  String get sendCode => fa ? 'ارسال کد تأیید' : 'Send verification code';
  String get verifyCode => fa ? 'تأیید و ورود' : 'Verify & Sign In';
  String get otpCodeLabel => fa ? 'کد ۶ رقمی' : '6-digit code';
  String get apiMissingError => fa
      ? 'آدرس API_BASE_URL هنگام ساخت برنامه تنظیم نشده است.'
      : 'API_BASE_URL was not supplied at build time.';
  String get sessionExpiredMessage => fa
      ? 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.'
      : 'Your session expired. Please sign in again.';

  // Navigation
  String get navHome => fa ? 'خانه' : 'Home';
  String get navLocations => fa ? 'لوکیشن‌ها' : 'Locations';
  String get navSpeed => fa ? 'تست سرعت' : 'Speed';
  String get navAccount => fa ? 'اشتراک' : 'Account';
  String get navSettings => fa ? 'تنظیمات' : 'Settings';

  // Home
  String get statusUnprotected =>
      fa ? 'شما محافظت نشده‌اید' : 'You are not protected';
  String get statusConnecting =>
      fa ? 'در حال برقراری اتصال...' : 'Connecting...';
  String get statusProtected => fa ? 'اتصال شما ایمن است' : 'You are protected';
  String get pillOff => fa ? 'محافظت غیرفعال' : 'Protection Off';
  String get pillConnecting => fa ? 'در حال همگام‌سازی' : 'Syncing';
  String get pillOn => fa ? 'محافظت فعال' : 'Protected';
  String get quickConnect => fa ? 'اتصال سریع' : 'Quick Connect';
  String get disconnect => fa ? 'قطع اتصال' : 'Disconnect';
  String get cancelConnect => fa ? 'لغو اتصال' : 'Cancel';
  String get dailyAllowance => fa ? 'سهمیه روزانه رایگان' : 'Free Daily Allowance';
  String get unlimitedPlan => fa ? 'اشتراک نامحدود فعال' : 'Unlimited Plan Active';
  String get claimTrial => fa ? 'فعال‌سازی ۳ روز تست رایگان' : 'Activate 3-Day Free Trial';

  // Locations
  String get locationsTitle => fa ? 'لوکیشن‌های سرور' : 'Server Locations';
  String get searchLocations => fa ? 'جستجوی کشور یا شهر...' : 'Search country or city...';
  String get refreshServers => fa ? 'به‌روزرسانی لیست' : 'Refresh servers';
  String get autoOptimal => fa ? 'انتخاب هوشمند بهترین سرور' : 'Smart Optimal Server';

  // Speed test
  String get speedTestTitle => fa ? 'تست سرعت و پینگ' : 'Speed & Ping Test';
  String get runSpeedTest => fa ? 'شروع تست سرعت' : 'Run Speed Test';
  String get testingSpeed => fa ? 'در حال اندازه‌گیری...' : 'Measuring...';
  String get latencyLabel => fa ? 'پینگ' : 'Latency';
  String get downloadLabel => fa ? 'دانلود' : 'Download';
  String get jitterLabel => fa ? 'جیتر' : 'Jitter';
  String get measuredThroughput =>
      fa ? 'سرعت واقعی دانلود اندازه‌گیری‌شده' : 'Measured download throughput';
  String get speedTestFailed => fa
      ? 'اندازه‌گیری سرعت دانلود ناموفق بود. اتصال خود را بررسی کنید.'
      : 'Could not measure download throughput. Check your connection.';
  String get speedTestSignInRequired => fa
      ? 'برای اندازه‌گیری سرعت دانلود وارد حساب خود شوید.'
      : 'Sign in to measure download throughput.';

  // Account & Plans
  String get accountTitle => fa ? 'حساب کاربری و پلن‌ها' : 'Account & Plans';
  String get activeSubscription => fa ? 'وضعیت اشتراک' : 'Subscription Status';
  String get availablePlans => fa ? 'پلن‌های اشتراک' : 'Available Plans';
  String get buyPlan => fa ? 'خرید اشتراک' : 'Subscribe';
  String get signOut => fa ? 'خروج از حساب' : 'Sign Out';
  String get tomanCurrency => fa ? 'تومان' : 'Toman';
  String get paymentConfirmed => fa
      ? 'پرداخت تأیید شد و اشتراک شما فعال است.'
      : 'Payment confirmed and your subscription is active.';
  String get paymentPending => fa
      ? 'پرداخت هنوز در انتظار تأیید درگاه است.'
      : 'Payment is still awaiting gateway confirmation.';

  // Settings
  String get settingsTitle => fa ? 'تنظیمات' : 'Settings';
  String get languageSetting => fa ? 'زبان برنامه' : 'App Language';
  String get themeSetting => fa ? 'پوسته ظاهری' : 'Appearance';
  String get darkTheme => fa ? 'تیره' : 'Dark';
  String get lightTheme => fa ? 'روشن' : 'Light';
  String get autoReconnect => fa ? 'اتصال مجدد خودکار' : 'Auto-Reconnect';
  String get killSwitch => fa ? 'محافظت قطع ناگهانی (Kill Switch)' : 'Kill Switch Guard';
  String get securityInfo => fa ? 'امنیت ارتباط و گواهی' : 'Transport Security';
  String get pinningActive => fa ? 'پینینگ CA فعال (Release)' : 'CA Pinning Active (Release)';
  String get pinningOff => fa ? 'پینینگ خاموش (Debug)' : 'Pinning Off (Debug)';
  String get appVersionLabel => fa ? 'نسخه برنامه' : 'App Version';
  String get vpnCoreLabel => fa ? 'هسته تونل VPN' : 'VPN Tunnel Core';
  String get noServersAvailable => fa
      ? 'هیچ سروری بارگذاری نشده است. برای دریافت سرورهای فعال روی به‌روزرسانی بزنید.'
      : 'No servers loaded yet. Tap refresh to fetch active servers.';
}
