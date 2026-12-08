import 'package:flutter/material.dart';
import '../../core/i18n/app_strings.dart';
import '../../core/theme/app_theme.dart';
import '../../state/app_controller.dart';

class SettingsScreen extends StatelessWidget {
  final AppController controller;
  const SettingsScreen({super.key, required this.controller});

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(controller.isPersian);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final ver = controller.appVersion;

    return SafeArea(
      bottom: false,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 110),
        children: [
          Text(
            s.settingsTitle,
            style: Theme.of(context)
                .textTheme
                .headlineSmall
                ?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 16),
          _SettingsCard(
            isDark: isDark,
            children: [
              ListTile(
                leading: const Icon(Icons.language_rounded),
                title: Text(s.languageSetting),
                trailing: TextButton(
                  onPressed: controller.toggleLanguage,
                  child: Text(controller.isPersian ? 'فارسی (RTL)' : 'English'),
                ),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.palette_outlined),
                title: Text(s.themeSetting),
                trailing: TextButton(
                  onPressed: controller.toggleTheme,
                  child: Text(controller.isDark ? s.darkTheme : s.lightTheme),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          _SettingsCard(
            isDark: isDark,
            children: [
              SwitchListTile(
                secondary: const Icon(Icons.autorenew_rounded),
                title: Text(s.autoReconnect),
                value: controller.autoReconnect,
                onChanged: controller.setAutoReconnect,
              ),
              const Divider(height: 1),
              SwitchListTile(
                secondary: const Icon(Icons.security_rounded),
                title: Text(s.killSwitch),
                value: controller.killSwitch,
                onChanged: controller.setKillSwitch,
              ),
            ],
          ),
          const SizedBox(height: 14),
          _SettingsCard(
            isDark: isDark,
            children: [
              ListTile(
                leading: Icon(
                  ver.pinningEnabled
                      ? Icons.verified_user_outlined
                      : Icons.bug_report_outlined,
                  color: ver.pinningEnabled
                      ? PersiaColors.mintSuccess
                      : PersiaColors.syncSlate,
                ),
                title: Text(s.securityInfo),
                subtitle: Text(
                  ver.pinningEnabled ? s.pinningActive : s.pinningOff,
                ),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.memory_rounded),
                title: Text(s.vpnCoreLabel),
                trailing: Text('${ver.coreEngine} ${ver.coreVersion}'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.info_outline_rounded),
                title: Text(s.appVersionLabel),
                trailing: Text('${ver.versionName} (${ver.versionCode})'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _SettingsCard extends StatelessWidget {
  final bool isDark;
  final List<Widget> children;

  const _SettingsCard({required this.isDark, required this.children});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: isDark ? Colors.white.withValues(alpha: 0.06) : Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: isDark
              ? Colors.white.withValues(alpha: 0.10)
              : const Color(0xFFE2E8F0),
        ),
      ),
      child: Column(children: children),
    );
  }
}
