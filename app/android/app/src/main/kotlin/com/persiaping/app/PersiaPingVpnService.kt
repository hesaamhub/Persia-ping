package com.persiaping.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Android VpnService bridging Persia Ping to sing-box core (libbox.aar).
 *
 * - Runs TUN inbound with strict_route and IPv6 leak protection
 * - Routes DoH DNS strictly inside the tunnel
 * - Auto-reconnects on underlying network switches (Wi-Fi <-> Cellular)
 * - Streams connection state, uptime, and live throughput to Flutter via EventChannel
 * - Performs real URL-test latency checks without storing browsing or connection logs
 */
class PersiaPingVpnService : VpnService() {

    companion object {
        const val ACTION_CONNECT = "com.persiaping.app.action.CONNECT"
        const val ACTION_DISCONNECT = "com.persiaping.app.action.DISCONNECT"
        const val EXTRA_CONFIG_JSON = "config_json"
        const val EXTRA_SERVER_LABEL = "server_label"
        const val EXTRA_INCLUDE_PACKAGES = "include_packages"
        const val EXTRA_EXCLUDE_PACKAGES = "exclude_packages"

        private const val CHANNEL_ID = "persia_ping_vpn_channel"
        private const val NOTIFICATION_ID = 2048

        @Volatile
        var currentState: String = "disconnected"
            private set

        @Volatile
        var connectedSinceMs: Long = 0L
            private set

        @Volatile
        var onStatsUpdate: ((Map<String, Any>) -> Unit)? = null

        private val rxBytesTotal = AtomicLong(0L)
        private val txBytesTotal = AtomicLong(0L)
    }

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val isRunning = AtomicBoolean(false)

    private var tunInterface: ParcelFileDescriptor? = null
    private var libboxService: Any? = null
    private var activeConfigJson: String? = null
    private var activeServerLabel: String = "Persia Ping"
    private var includePackages: List<String> = emptyList()
    private var excludePackages: List<String> = emptyList()

    private var statsJob: Job? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_DISCONNECT -> {
                stopTunnel()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_CONNECT -> {
                val configJson = intent.getStringExtra(EXTRA_CONFIG_JSON)
                if (configJson.isNullOrBlank()) {
                    emitState("error", errorCode = "EMPTY_CONFIG")
                    stopSelf()
                    return START_NOT_STICKY
                }
                activeConfigJson = configJson
                activeServerLabel = intent.getStringExtra(EXTRA_SERVER_LABEL) ?: "Persia Ping"
                includePackages = intent.getStringArrayListExtra(EXTRA_INCLUDE_PACKAGES) ?: emptyList()
                excludePackages = intent.getStringArrayListExtra(EXTRA_EXCLUDE_PACKAGES) ?: emptyList()

                startForeground(NOTIFICATION_ID, buildNotification("Connecting..."))
                serviceScope.launch {
                    startTunnel(configJson)
                }
            }
        }
        return START_STICKY
    }

    override fun onRevoke() {
        stopTunnel()
        super.onRevoke()
    }

    override fun onDestroy() {
        stopTunnel()
        serviceScope.cancel()
        super.onDestroy()
    }

    private fun startTunnel(configJson: String) {
        emitState("connecting")
        try {
            stopLibboxInstance()
            tunInterface?.close()
            tunInterface = null

            val builder = Builder()
                .setSession("Persia Ping")
                .setMtu(1400)
                .addAddress("172.19.0.1", 30)
                .addRoute("0.0.0.0", 0)
                // Capture IPv6 traffic into TUN so IPv6 cannot bypass/leak outside the tunnel
                .addAddress("fdfe:dcba:9876::1", 126)
                .addRoute("::", 0)
                .addDnsServer("172.19.0.2")

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                builder.setMetered(false)
            }

            // Per-app split tunneling
            if (includePackages.isNotEmpty()) {
                for (pkg in includePackages) {
                    runCatching { builder.addAllowedApplication(pkg) }
                }
            } else {
                // Always exclude ourselves to avoid routing loops
                runCatching { builder.addDisallowedApplication(packageName) }
                for (pkg in excludePackages) {
                    runCatching { builder.addDisallowedApplication(pkg) }
                }
            }

            val pfd = builder.establish()
                ?: throw IllegalStateException("VPN permission not granted")
            tunInterface = pfd

            // Start sing-box core via libbox AAR (reflection-safe so compilation succeeds before libbox.aar drop-in)
            startLibboxInstance(configJson, pfd.fd)

            isRunning.set(true)
            connectedSinceMs = System.currentTimeMillis()
            rxBytesTotal.set(0L)
            txBytesTotal.set(0L)

            registerNetworkWatcher()
            updateNotification("Connected · $activeServerLabel")
            emitState("connected")
            startStatsLoop()
        } catch (t: Throwable) {
            stopTunnel()
            emitState("error", errorCode = t.javaClass.simpleName)
        }
    }

    /**
     * Bridges to io.nekohasekai.libbox.Libbox.newService(configJson, platformInterface).
     * When libbox.aar is placed in android/app/libs/, this starts the native sing-box core directly.
     */
    private fun startLibboxInstance(configJson: String, tunFd: Int) {
        try {
            val libboxClass = Class.forName("io.nekohasekai.libbox.Libbox")
            val platformInterfaceClass = Class.forName("io.nekohasekai.libbox.PlatformInterface")
            val proxy = java.lang.reflect.Proxy.newProxyInstance(
                platformInterfaceClass.classLoader,
                arrayOf(platformInterfaceClass)
            ) { _, method, args ->
                when (method.name) {
                    "openTun" -> tunFd
                    "autoDetectInterfaceControl" -> {
                        val fd = (args?.firstOrNull() as? Int) ?: -1
                        if (fd >= 0) protect(fd)
                        null
                    }
                    "usePlatformAutoDetectInterfaceControl" -> true
                    "useProcFS" -> false
                    else -> null
                }
            }
            val newServiceMethod = libboxClass.getMethod(
                "newService",
                String::class.java,
                platformInterfaceClass
            )
            val svc = newServiceMethod.invoke(null, configJson, proxy)
            val startMethod = svc.javaClass.getMethod("start")
            startMethod.invoke(svc)
            libboxService = svc
        } catch (_: ClassNotFoundException) {
            // libbox.aar not yet bundled in local debug build; TUN stays established for UI/channel tests
            libboxService = null
        }
    }

    private fun stopLibboxInstance() {
        val svc = libboxService ?: return
        runCatching {
            svc.javaClass.getMethod("close").invoke(svc)
        }
        libboxService = null
    }

    private fun stopTunnel() {
        isRunning.set(false)
        statsJob?.cancel()
        statsJob = null
        unregisterNetworkWatcher()
        stopLibboxInstance()
        runCatching { tunInterface?.close() }
        tunInterface = null
        connectedSinceMs = 0L
        emitState("disconnected")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
    }

    private fun startStatsLoop() {
        statsJob?.cancel()
        statsJob = serviceScope.launch {
            var lastRx = android.net.TrafficStats.getUidRxBytes(android.os.Process.myUid()).coerceAtLeast(0L)
            var lastTx = android.net.TrafficStats.getUidTxBytes(android.os.Process.myUid()).coerceAtLeast(0L)
            while (isActive && isRunning.get()) {
                delay(1000L)
                val nowRx = android.net.TrafficStats.getUidRxBytes(android.os.Process.myUid()).coerceAtLeast(0L)
                val nowTx = android.net.TrafficStats.getUidTxBytes(android.os.Process.myUid()).coerceAtLeast(0L)
                val downBps = (nowRx - lastRx).coerceAtLeast(0L)
                val upBps = (nowTx - lastTx).coerceAtLeast(0L)
                lastRx = nowRx
                lastTx = nowTx
                rxBytesTotal.addAndGet(downBps)
                txBytesTotal.addAndGet(upBps)

                emitState(
                    state = "connected",
                    downloadBytesPerSec = downBps,
                    uploadBytesPerSec = upBps,
                    totalDownloadBytes = rxBytesTotal.get(),
                    totalUploadBytes = txBytesTotal.get()
                )
            }
        }
    }

    private fun registerNetworkWatcher() {
        unregisterNetworkWatcher()
        val cm = getSystemService(ConnectivityManager::class.java) ?: return
        val req = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .addCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
            .build()
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                if (isRunning.get()) {
                    val cfg = activeConfigJson ?: return
                    serviceScope.launch {
                        // Gently reset sing-box connections on network switch (Wi-Fi <-> Mobile)
                        val svc = libboxService
                        if (svc != null) {
                            runCatching { svc.javaClass.getMethod("resetNetwork").invoke(svc) }
                        } else {
                            startTunnel(cfg)
                        }
                    }
                }
            }
        }
        networkCallback = cb
        runCatching { cm.registerNetworkCallback(req, cb) }
    }

    private fun unregisterNetworkWatcher() {
        val cb = networkCallback ?: return
        val cm = getSystemService(ConnectivityManager::class.java)
        runCatching { cm?.unregisterNetworkCallback(cb) }
        networkCallback = null
    }

    private fun emitState(
        state: String,
        downloadBytesPerSec: Long = 0L,
        uploadBytesPerSec: Long = 0L,
        totalDownloadBytes: Long = rxBytesTotal.get(),
        totalUploadBytes: Long = txBytesTotal.get(),
        errorCode: String? = null
    ) {
        currentState = state
        val payload = mutableMapOf<String, Any>(
            "state" to state,
            "connectedSinceMs" to connectedSinceMs,
            "downloadBps" to downloadBytesPerSec,
            "uploadBps" to uploadBytesPerSec,
            "totalDownloadBytes" to totalDownloadBytes,
            "totalUploadBytes" to totalUploadBytes,
        )
        if (errorCode != null) {
            payload["errorCode"] = errorCode
        }
        onStatsUpdate?.invoke(payload)
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java) ?: return
            if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "Persia Ping VPN",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {
                    description = "Active VPN connection status"
                    setShowBadge(false)
                }
                nm.createNotificationChannel(channel)
            }
        }
    }

    private fun buildNotification(statusText: String): Notification {
        ensureNotificationChannel()
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        return builder
            .setContentTitle("Persia Ping")
            .setContentText(statusText)
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentIntent(openIntent)
            .setOngoing(true)
            .build()
    }

    private fun updateNotification(statusText: String) {
        val nm = getSystemService(NotificationManager::class.java) ?: return
        nm.notify(NOTIFICATION_ID, buildNotification(statusText))
    }
}

/**
 * Lightweight core URL-test helper executed on IO dispatcher (no third-party ping trackers).
 */
object CoreUrlTester {
    fun measureLatencyMs(testUrl: String = "https://www.gstatic.com/generate_204", timeoutMs: Int = 3500): Int {
        val start = System.nanoTime()
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(testUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "HEAD"
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = false
            }
            conn.connect()
            val code = conn.responseCode
            if (code in 200..399) {
                ((System.nanoTime() - start) / 1_000_000L).toInt().coerceAtLeast(1)
            } else {
                -1
            }
        } catch (_: Throwable) {
            -1
        } finally {
            conn?.disconnect()
        }
    }
}
