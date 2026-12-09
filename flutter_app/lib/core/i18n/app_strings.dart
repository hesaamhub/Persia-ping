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

  // Account Deletion (two-step destructive confirmation)
  String get cancelBtn => fa ? 'انصراف' : 'Cancel';
  String get closeBtn => fa ? 'بستن' : 'Close';
  String get deleteAccount => fa ? 'حذف دائمی حساب کاربری' : 'Delete Account';
  String get deleteAccountStep1Title =>
      fa ? 'حذف حساب کاربری؟' : 'Delete your account?';
  String get deleteAccountStep1Body => fa
      ? 'با حذف حساب، تمامی دستگاه‌ها قطع شده و اشتراک فعال و اطلاعات حساب شما به صورت دائمی پاک می‌شوند. این عملیات قابل بازگشت نیست.'
      : 'Deleting your account permanently removes your profile, revokes all devices, and terminates any active subscription. This cannot be undone.';
  String get deleteAccountStep1Confirm => fa ? 'ادامه برای تأیید نهایی' : 'Continue';
  String get deleteAccountStep2Title =>
      fa ? 'تأیید نهایی حذف حساب' : 'Final confirmation';
  String get deleteAccountStep2Body => fa
      ? 'آیا کاملاً مطمئن هستید که می‌خواهید حساب پرشیا پینگ خود را برای همیشه حذف کنید؟'
      : 'Are you completely sure you want to permanently delete your Persia Ping account?';
  String get deleteAccountStep2Confirm =>
      fa ? 'بله، حساب را دائمی حذف کن' : 'Yes, delete permanently';
  String get accountDeletedMessage => fa
      ? 'حساب کاربری شما با موفقیت حذف شد.'
      : 'Your account has been permanently deleted.';

  // Second-Device Limit, Cooldown & Paywall
  String get deviceLimitReachedMessage => fa
      ? 'ظرفیت دستگاه‌های فعال این اشتراک پر شده است. برای اتصال در این دستگاه، پلن خود را ارتقا دهید یا یک دستگاه قدیمی را حذف کنید.'
      : 'All device slots on your plan are in use. Upgrade your plan or remove an existing device to connect here.';
  String slotCooldownMessage(int? retryAfterSeconds) {
    if (retryAfterSeconds != null && retryAfterSeconds > 0) {
      final hours = (retryAfterSeconds / 3600).ceil();
      if (hours >= 1) {
        return fa
            ? 'این اسلات دستگاه به تازگی آزاد شده و پس از حدود $hours ساعت دوباره قابل اتصال است. برای اتصال فوری می‌توانید پلن با ظرفیت بیشتر تهیه کنید.'
            : 'This device slot was recently freed and can be re-bound in about $hours hour(s). Upgrade your plan to connect immediately.';
      }
      final mins = (retryAfterSeconds / 60).ceil();
      return fa
          ? 'این اسلات دستگاه پس از حدود $mins دقیقه دوباره قابل اتصال است.'
          : 'This device slot can be re-bound in about $mins minute(s).';
    }
    return fa
        ? 'پس از حذف هر دستگاه، اسلات آزادشده به مدت ۲۴ ساعت در دوره انتظار قرار می‌گیرد.'
        : 'After removing a device, the freed slot has a 24-hour re-bind cooldown.';
  }

  String get upgradeOrManageTitle =>
      fa ? 'نیاز به اسلات دستگاه جدید' : 'Device Slot Required';
  String get upgradeOrManageSubtitle => fa
      ? 'برای استفاده همزمان روی چند دستگاه، پلن مناسب انتخاب کنید یا دستگاه‌های قبلی را مدیریت کنید.'
      : 'Choose a multi-device plan or manage your connected devices to free a slot.';
  String get manageDevicesBtn => fa ? 'مدیریت دستگاه‌ها' : 'Manage Devices';
  String get viewPlansBtn => fa ? 'مشاهده پلن‌ها' : 'View Plans';

  // Devices Screen
  String get devicesTitle => fa ? 'دستگاه‌های متصل' : 'Connected Devices';
  String get devicesSubtitle => fa
      ? 'دستگاه‌های واردشده به حساب شما'
      : 'Devices signed in to your account';
  String get currentDeviceBadge => fa ? 'دستگاه فعلی' : 'Current Device';
  String get currentDeviceNonRemovable => fa
      ? 'دستگاه فعلی قابل حذف نیست'
      : 'Current device cannot be removed';
  String get removeDeviceBtn => fa ? 'حذف دستگاه' : 'Remove';
  String get removeDeviceDialogTitle =>
      fa ? 'حذف این دستگاه؟' : 'Remove this device?';
  String get removeDeviceDialogBody => fa
      ? 'نشست این دستگاه فوراً لغو می‌شود و اسلات آن به مدت ۲۴ ساعت پیش از اتصال دستگاه جدید در حالت انتظار قرار می‌گیرد.'
      : 'This device will be signed out immediately and its slot will enter a 24-hour cooldown before a new device can bind to it.';
  String get deviceRemovedMessage => fa
      ? 'دستگاه با موفقیت حذف شد. اسلات آن پس از ۲۴ ساعت مجدداً آزاد می‌شود.'
      : 'Device removed. Its slot will be available to re-bind after 24 hours.';
  String get noDevicesFound =>
      fa ? 'هیچ دستگاه فعالی ثبت نشده است.' : 'No active devices found.';
  String slotLabel(int slot) => fa ? 'اسلات $slot' : 'Slot $slot';
  String get unassignedSlot => fa ? 'بدون اسلات متصل' : 'No bound slot';
  String get cooldownNoticeTitle =>
      fa ? 'قانون ۲۴ ساعته تغییر دستگاه' : '24-Hour Re-bind Cooldown';
  String get cooldownNoticeBody => fa
      ? 'پس از حذف یک دستگاه، اسلات آزادشده برای جلوگیری از سوءاستفاده به مدت ۲۴ ساعت قفل می‌ماند و سپس برای دستگاه جدید در دسترس قرار می‌گیرد.'
      : 'When you remove a device, its freed slot enters a 24-hour cooldown before another device can claim it.';

  // About & Open-Source Licenses
  String get aboutLicensesTitle =>
      fa ? 'درباره برنامه و مجوزها' : 'About & Licenses';
  String get aboutLicensesSubtitle => fa
      ? 'اطلاعات نسخه، هسته sing-box، کد منبع و مجوزهای متن‌باز'
      : 'App version, sing-box credit, source code & open-source notices';
  String get appLicenseLabel =>
      fa ? 'مجوز کلاینت اندروید' : 'Android Client License';
  String get appLicenseValue => 'GNU GPL v3.0';
  String get trademarkNotice => fa
      ? 'نام و لوگوی Persia Ping علائم تجاری محفوظ هستند و تحت مجوز GPL-3.0 برای استفاده مجدد واگذار نمی‌شوند.'
      : 'The Persia Ping name and logo are reserved trademarks and are not licensed for reuse under GPL-3.0.';
  String get singboxCreditTitle => 'sing-box (SagerNet)';
  String get singboxCreditSubtitle => fa
      ? 'هسته تونل VPN تحت مجوز GPL-3.0-or-later — مشاهده مخزن رسمی'
      : 'VPN tunnel core licensed under GPL-3.0-or-later — View upstream repository';
  String get sourceCodeTitle => fa ? 'کد منبع کلاینت' : 'Client Source Code';
  String get sourceCodeSubtitle => fa
      ? 'مشاهده کد منبع کلاینت اندروید پرشیا پینگ (GPL-3.0)'
      : 'View the Persia Ping Android client source code (GPL-3.0)';
  String get openSourceComponentsTitle =>
      fa ? 'اجزا و کتابخانه‌های متن‌باز' : 'Open-Source Components';
  String get viewAllPackageLicensesBtn =>
      fa ? 'مشاهده تمام مجوزهای بسته‌ها' : 'View All Package Licenses';
}
