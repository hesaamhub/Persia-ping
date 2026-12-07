package com.persiaping.app

import android.app.Activity
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.VpnService
import android.os.Build
import android.os.Debug
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.WindowManager
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.IntegrityTokenRequest
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

class MainActivity : FlutterActivity() {

    companion object {
        private const val VPN_CHANNEL = "com.persiaping.app/vpn"
        private const val VPN_STATS_CHANNEL = "com.persiaping.app/vpn_stats"
        private const val SECURITY_CHANNEL = "com.persiaping.app/security"
        private const val VPN_PERMISSION_REQUEST_CODE = 7401
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private var pendingVpnResult: MethodChannel.Result? = null
    private var pendingConnectArgs: Map<String, Any?>? = null
    private var statsSink: EventChannel.EventSink? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        // 1. VPN Control Platform Channel
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, VPN_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "connect" -> {
                        val args = call.arguments as? Map<String, Any?> ?: emptyMap()
                        val prepIntent = VpnService.prepare(this)
                        if (prepIntent != null) {
                            pendingVpnResult = result
                            pendingConnectArgs = args
                            @Suppress("DEPRECATION")
                            startActivityForResult(prepIntent, VPN_PERMISSION_REQUEST_CODE)
                        } else {
                            dispatchVpnStart(args)
                            result.success(true)
                        }
                    }
                    "disconnect" -> {
                        val intent = Intent(this, PersiaPingVpnService::class.java).apply {
                            action = PersiaPingVpnService.ACTION_DISCONNECT
                        }
                        startService(intent)
                        result.success(true)
                    }
                    "getState" -> {
                        result.success(
                            mapOf(
                                "state" to PersiaPingVpnService.currentState,
                                "connectedSinceMs" to PersiaPingVpnService.connectedSinceMs
                            )
                        )
                    }
                    "urlTest" -> {
                        val testUrl = call.argument<String>("url") ?: "https://www.gstatic.com/generate_204"
                        ioScope.launch {
                            val pingMs = CoreUrlTester.measureLatencyMs(testUrl)
                            withContext(Dispatchers.Main) {
                                result.success(pingMs)
                            }
                        }
                    }
                    else -> result.notImplemented()
                }
            }

        // 2. Live VPN State & Throughput Stream
        EventChannel(flutterEngine.dartExecutor.binaryMessenger, VPN_STATS_CHANNEL)
            .setStreamHandler(object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                    statsSink = events
                    PersiaPingVpnService.onStatsUpdate = { payload ->
                        mainHandler.post { statsSink?.success(payload) }
                    }
                }

                override fun onCancel(arguments: Any?) {
                    PersiaPingVpnService.onStatsUpdate = null
                    statsSink = null
                }
            })

        // 3. Security, Play Integrity, Kill Switch Settings & Split Tunneling Channel
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, SECURITY_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "setFlagSecure" -> {
                        val enabled = call.argument<Boolean>("enabled") ?: false
                        mainHandler.post {
                            if (enabled) {
                                window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                            } else {
                                window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                            }
                            result.success(true)
                        }
                    }
                    "getRiskSignals" -> {
                        result.success(collectSoftRiskSignals())
                    }
                    "requestPlayIntegrityToken" -> {
                        val nonce = call.argument<String>("nonce")
                        val cloudProjectNumber = call.argument<Number>("cloudProjectNumber")?.toLong()
                        if (nonce.isNullOrBlank()) {
                            result.error("INVALID_NONCE", "Attestation nonce is required", null)
                            return@setMethodCallHandler
                        }
                        val manager = IntegrityManagerFactory.create(applicationContext)
                        val reqBuilder = IntegrityTokenRequest.builder().setNonce(nonce)
                        if (cloudProjectNumber != null && cloudProjectNumber > 0L) {
                            reqBuilder.setCloudProjectNumber(cloudProjectNumber)
                        }
                        manager.requestIntegrityToken(reqBuilder.build())
                            .addOnSuccessListener { response -> result.success(response.token()) }
                            .addOnFailureListener { err ->
                                // Soft fallback error code handled by backend according to PLAY_INTEGRITY_ENFORCE
                                result.error("INTEGRITY_UNAVAILABLE", err.message, null)
                            }
                    }
                    "openVpnSettings" -> {
                        val intent = Intent(Settings.ACTION_VPN_SETTINGS).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        startActivity(intent)
                        result.success(true)
                    }
                    "getInstalledApps" -> {
                        ioScope.launch {
                            val apps = queryLaunchableApps()
                            withContext(Dispatchers.Main) { result.success(apps) }
                        }
                    }
                    else -> result.notImplemented()
                }
            }
    }

    private fun dispatchVpnStart(args: Map<String, Any?>) {
        val configJson = args["configJson"] as? String ?: return
        val serverLabel = args["serverLabel"] as? String ?: "Persia Ping"
        val includes = (args["includePackages"] as? List<*>)?.mapNotNull { it as? String } ?: emptyList()
        val excludes = (args["excludePackages"] as? List<*>)?.mapNotNull { it as? String } ?: emptyList()

        val intent = Intent(this, PersiaPingVpnService::class.java).apply {
            action = PersiaPingVpnService.ACTION_CONNECT
            putExtra(PersiaPingVpnService.EXTRA_CONFIG_JSON, configJson)
            putExtra(PersiaPingVpnService.EXTRA_SERVER_LABEL, serverLabel)
            putStringArrayListExtra(PersiaPingVpnService.EXTRA_INCLUDE_PACKAGES, ArrayList(includes))
            putStringArrayListExtra(PersiaPingVpnService.EXTRA_EXCLUDE_PACKAGES, ArrayList(excludes))
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(intent)
        } else {
            startService(intent)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == VPN_PERMISSION_REQUEST_CODE) {
            val res = pendingVpnResult
            val args = pendingConnectArgs
            pendingVpnResult = null
            pendingConnectArgs = null
            if (resultCode == Activity.RESULT_OK && args != null) {
                dispatchVpnStart(args)
                res?.success(true)
            } else {
                res?.error("VPN_DENIED", "User declined VPN permission", null)
            }
        }
    }

    /**
     * Collect soft root / emulator / debugger risk signals to send to the backend.
     * Never hard-blocks the user on the client.
     */
    private fun collectSoftRiskSignals(): Map<String, Boolean> {
        val suPaths = listOf(
            "/system/app/Superuser.apk",
            "/sbin/su",
            "/system/bin/su",
            "/system/xbin/su",
            "/data/local/xbin/su",
            "/data/local/bin/su",
            "/su/bin/su"
        )
        val isRooted = suPaths.any { File(it).exists() } ||
            (Build.TAGS?.contains("test-keys") == true)

        val isEmulator = Build.FINGERPRINT.startsWith("generic") ||
            Build.FINGERPRINT.lowercase().contains("emulator") ||
            Build.MODEL.contains("Emulator") ||
            Build.MODEL.contains("Android SDK built for x86") ||
            Build.HARDWARE.contains("goldfish") ||
            Build.HARDWARE.contains("ranchu")

        val isDebugger = Debug.isDebuggerConnected() || Debug.waitingForDebugger()
        val isHookingDetected = detectSoftHookingSignals()

        return mapOf(
            "is_rooted" to isRooted,
            "is_emulator" to isEmulator,
            "is_debugger_attached" to isDebugger,
            "is_hooking_detected" to isHookingDetected
        )
    }

    private fun detectSoftHookingSignals(): Boolean {
        val hookArtifacts = listOf(
            "/data/local/tmp/frida-server",
            "/data/local/tmp/re.frida.server",
            "/system/framework/XposedBridge.jar",
            "/sbin/.magisk"
        )
        if (hookArtifacts.any { File(it).exists() }) return true

        val procMaps = runCatching { File("/proc/self/maps").readText() }.getOrNull() ?: return false
        val lower = procMaps.lowercase()
        return lower.contains("frida") ||
            lower.contains("xposed") ||
            lower.contains("substrate") ||
            lower.contains("lsposed")
    }

    private fun queryLaunchableApps(): List<Map<String, String>> {
        val pm = packageManager
        return pm.getInstalledApplications(0)
            .filter { (it.flags and ApplicationInfo.FLAG_SYSTEM) == 0 && it.packageName != packageName }
            .map { info ->
                mapOf(
                    "packageName" to info.packageName,
                    "label" to pm.getApplicationLabel(info).toString()
                )
            }
            .sortedBy { it["label"]?.lowercase() }
    }

    override fun onDestroy() {
        ioScope.cancel()
        super.onDestroy()
    }
}
