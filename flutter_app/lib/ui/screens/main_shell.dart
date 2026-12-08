import 'package:flutter/material.dart';
import '../../core/i18n/app_strings.dart';
import '../../core/theme/app_theme.dart';
import '../../state/app_controller.dart';
import 'account_screen.dart';
import 'home_screen.dart';
import 'locations_screen.dart';
import 'settings_screen.dart';
import 'speed_test_screen.dart';

class MainShell extends StatefulWidget {
  final AppController controller;
  const MainShell({super.key, required this.controller});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _tabIndex = 0;

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(widget.controller.isPersian);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final screens = [
      HomeScreen(
        controller: widget.controller,
        onOpenLocations: () => setState(() => _tabIndex = 1),
        onOpenAccount: () => setState(() => _tabIndex = 3),
      ),
      LocationsScreen(
        controller: widget.controller,
        onServerSelected: () => setState(() => _tabIndex = 0),
      ),
      SpeedTestScreen(controller: widget.controller),
      AccountScreen(controller: widget.controller),
      SettingsScreen(controller: widget.controller),
    ];

    return Scaffold(
      extendBody: true,
      body: IndexedStack(
        index: _tabIndex,
        children: screens,
      ),
      bottomNavigationBar: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(26),
          child: NavigationBar(
            height: 68,
            selectedIndex: _tabIndex,
            backgroundColor: isDark
                ? const Color(0xE60B1A34)
                : Colors.white.withValues(alpha: 0.94),
            indicatorColor: PersiaColors.primaryBlue.withValues(alpha: 0.16),
            onDestinationSelected: (idx) => setState(() => _tabIndex = idx),
            destinations: [
              NavigationDestination(
                icon: const Icon(Icons.shield_outlined),
                selectedIcon: const Icon(
                  Icons.shield_rounded,
                  color: PersiaColors.primaryBlue,
                ),
                label: s.navHome,
              ),
              NavigationDestination(
                icon: const Icon(Icons.public_outlined),
                selectedIcon: const Icon(
                  Icons.public_rounded,
                  color: PersiaColors.primaryBlue,
                ),
                label: s.navLocations,
              ),
              NavigationDestination(
                icon: const Icon(Icons.speed_outlined),
                selectedIcon: const Icon(
                  Icons.speed_rounded,
                  color: PersiaColors.primaryBlue,
                ),
                label: s.navSpeed,
              ),
              NavigationDestination(
                icon: const Icon(Icons.person_outline_rounded),
                selectedIcon: const Icon(
                  Icons.person_rounded,
                  color: PersiaColors.primaryBlue,
                ),
                label: s.navAccount,
              ),
              NavigationDestination(
                icon: const Icon(Icons.tune_rounded),
                selectedIcon: const Icon(
                  Icons.tune_rounded,
                  color: PersiaColors.primaryBlue,
                ),
                label: s.navSettings,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
