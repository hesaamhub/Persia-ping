/// Bounded auto-reconnect policy for the VPN tunnel.
///
/// The native foreground service already re-registers sing-box's physical
/// network adapters whenever the network goes available again (see
/// PersiaVpnService - `boxService?.resetNetwork()`), so a tunnel that survives a
/// carrier switch stays up without Dart involvement.
///
/// What Dart must add is a *bounded* retry loop for tunnel drops caused by a
/// process kill or a hard network loss: when the tunnel was established and the
/// connection disappears without a user action, the controller schedules a
/// retry with exponential backoff instead of leaving the user stranded behind a
/// false "connected" UI state.
///
/// The policy itself is pure and side-effect-free so it can be unit-tested
/// without a device:
///
///   ReconnectPolicy.delayForAttempt(0) == Duration(seconds: 2)
///   ReconnectPolicy.delayForAttempt(1) == Duration(seconds: 4)
///   ReconnectPolicy.delayForAttempt(2) == Duration(seconds: 8)
///   ReconnectPolicy.delayForAttempt(3) == Duration(seconds: 16)
///   ReconnectPolicy.delayForAttempt(4) == null
class ReconnectPolicy {
  ReconnectPolicy._();

  /// Maximum number of automatic retry attempts before giving up and surfacing
  /// the last error to the user.
  static const maxAttempts = 4;

  /// Exponential backoff between attempts: 2s, 4s, 8s, 16s.
  static List<Duration> schedule() => const [
        Duration(seconds: 2),
        Duration(seconds: 4),
        Duration(seconds: 8),
        Duration(seconds: 16),
      ];

  /// The delay before attempt [attempt] (0-based), or null when the budget is spent.
  static Duration? delayForAttempt(int attempt) {
    if (attempt < 0 || attempt >= maxAttempts) return null;
    return schedule()[attempt];
  }
}

/// Minimal auto-reconnect lifecycle tracker.
///
/// The controller asks "do we have budget?" before each retry, and reports what
/// happened afterwards (fired / succeeded / failed / reset).
class ReconnectMachine {
  ReconnectMachine({int? maxAttempts})
      : _maxAttempts = maxAttempts ?? ReconnectPolicy.maxAttempts;

  final int _maxAttempts;
  int _attempt = 0;

  /// Number of retry attempts fired since the last reset.
  int get attempts => _attempt;

  /// True when the next retry would exceed the attempt budget.
  bool get isExhausted => _attempt >= _maxAttempts;

  /// The delay for the next pending retry, or null when the budget is spent.
  Duration? get nextDelay =>
      _attempt < _maxAttempts ? ReconnectPolicy.delayForAttempt(_attempt) : null;

  /// Record that a retry will fire now. Advances the attempt counter so the
  /// following drop waits longer (or stops when the budget is spent).
  void fire() => _attempt++;

  /// Reset the attempt budget after a successful re-establishment or a user
  /// action.
  void reset() => _attempt = 0;
}
