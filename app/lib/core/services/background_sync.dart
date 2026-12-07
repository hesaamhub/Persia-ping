import 'package:workmanager/workmanager.dart';

import '../network/api_client.dart';
import '../storage/secure_storage.dart';

const String kPeriodicServerSyncTask = 'com.persiaping.app.sync_servers_6h';

@pragma('vm:entry-point')
void persiaPingCallbackDispatcher() {
  Workmanager().executeTask((taskName, inputData) async {
    if (taskName == kPeriodicServerSyncTask) {
      final vault = SecureVault();
      final token = await vault.getAccessToken();
      if (token == null || token.isEmpty) {
        return true;
      }
      final api = PersiaApiClient(vault: vault);
      try {
        await api.fetchServers();
      } catch (_) {
        // Non-fatal background failure; app will retry on next launch or 6h cycle
      }
    }
    return true;
  });
}

class BackgroundSyncScheduler {
  const BackgroundSyncScheduler._();

  static Future<void> initializeAndSchedule() async {
    await Workmanager().initialize(
      persiaPingCallbackDispatcher,
      isInDebugMode: false,
    );
    await Workmanager().registerPeriodicTask(
      kPeriodicServerSyncTask,
      kPeriodicServerSyncTask,
      frequency: const Duration(hours: 6),
      existingWorkPolicy: ExistingWorkPolicy.keep,
      constraints: Constraints(
        networkType: NetworkType.connected,
      ),
    );
  }
}
