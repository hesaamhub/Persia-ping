package com.persiaping.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import android.util.Log

/**
 * VpnService shell for the Persia Ping tunnel.
 *
 * IMPORTANT — honesty contract:
 * A `VpnService` that only calls `Builder.establish()` does NOT protect the device.
 * Without a forwarding core reading/writing the TUN file descriptor, the OS simply
 * drops outbound traffic while the UI happily reports "connected". That is a
 * safety bug, not a cosmetic one, so this service refuses to enter the CONNECTED
 * state unless a real core is attached.
 *
 * The forwarding core (sing-box `libbox.aar`) is attached in [attachCore]. Until it
 * is bundled, [startTunnel] tears the interface down again and returns
 * [StartOutcome.CORE_MISSING], which the MethodChannel surfaces to Dart as a
 * non-connected result with a human-readable reason.
 */
class PersiaVpnService : VpnService() {

    enum class StartOutcome {
        /** Tunnel established AND a forwarding core is running. */
        CONNECTED,

        /** TUN was created but no core is attached, so it was torn down again. */
        CORE_MISSING,

        /** The OS refused to create the interface (revoked permission, port clash...). */
        ESTABLISH_FAILED,
    }

    companion object {
        private const val TAG = "PersiaPingVpn"

        const val ACTION_CONNECT = "com.persiaping.app.VPN_CONNECT"
        const val ACTION_DISCONNECT = "com.persiaping.app.VPN_DISCONNECT"
        const val EXTRA_SERVER_NAME = "server_name"
        const val EXTRA_SERVER_HOST = "server_host"
        const val EXTRA_SERVER_PORT = "server_port"

        private const val CHANNEL_ID = "persia_ping_vpn_channel"
        private const val NOTIFICATION_ID = 1001

        /**
         * Set to true only when a forwarding core is actually pumping packets.
         * `MainActivity` reports this to Dart so the UI can never show a false
         * "protected" state.
         */
        @Volatile
        var isRunning: Boolean = false
            private set

        @Volatile
        var currentServerName: String = ""
            private set

        @Volatile
        var connectedSinceMs: Long = 0L
            private set

        /** Machine-readable reason exposed to Dart when the tunnel cannot start. */
        @Volatile
        var lastError: String = ""
            private set

        /** Clears the previous outcome before a new start attempt (see MainActivity). */
        fun resetLastError() {
            lastError = ""
        }
    }

    private var vpnInterface: ParcelFileDescriptor? = null
    private var forwardingCore: TunnelCore? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_DISCONNECT -> {
                stopTunnel()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_CONNECT -> {
                val serverName = intent.getStringExtra(EXTRA_SERVER_NAME) ?: "Persia Ping"
                val outcome = startTunnel(serverName)
                if (outcome == StartOutcome.CONNECTED) {
                    return START_STICKY
                }
                stopSelf()
                return START_NOT_STICKY
            }
        }
        return START_NOT_STICKY
    }

    /**
     * Establishes the TUN interface and attaches the forwarding core.
     *
     * The core is attached BEFORE the interface is published as connected, and the
     * whole thing is rolled back if anything fails. Callers must treat every
     * outcome other than [StartOutcome.CONNECTED] as "not protected".
     */
    fun startTunnel(serverName: String): StartOutcome {
        stopTunnel()

        val established = try {
            Builder()
                .setSession("Persia Ping - $serverName")
                .addAddress("10.88.0.2", 32)
                .addRoute("0.0.0.0", 0)
                .addDnsServer("1.1.1.1")
                .addDnsServer("8.8.8.8")
                .setMtu(1400)
                .also { builder ->
                    // Keep control-plane API calls outside the tunnel.
                    try {
                        builder.addDisallowedApplication(packageName)
                    } catch (ignored: Exception) {
                    }
                }
                .establish()
        } catch (t: Throwable) {
            Log.e(TAG, "Failed to establish TUN interface", t)
            null
        }

        if (established == null) {
            recordFailure("ESTABLISH_FAILED")
            return StartOutcome.ESTABLISH_FAILED
        }
        vpnInterface = established

        val core = attachCore(established)
        if (core == null) {
            // No core => traffic would be black-holed while the UI says "connected".
            Log.w(TAG, "No forwarding core available; refusing to report connected")
            stopTunnel()
            recordFailure("VPN_CORE_UNAVAILABLE")
            return StartOutcome.CORE_MISSING
        }

        forwardingCore = core
        createNotificationChannel()
        startForeground(NOTIFICATION_ID, buildNotification(serverName))
        lastError = ""
        currentServerName = serverName
        connectedSinceMs = System.currentTimeMillis()
        isRunning = true
        return StartOutcome.CONNECTED
    }

    /**
     * Attaches the real sing-box core.
     *
     * Wire this to `io.nekohasekai.libbox.Libbox.newService(...)` once `libbox.aar`
     * is bundled in `android/app/libs/`. It must return null (never a fake object)
     * when the core is unavailable so [startTunnel] can refuse the false state.
     */
    private fun attachCore(tun: ParcelFileDescriptor): TunnelCore? {
        // TODO(sing-box): return LibboxTunnelCore(tun) after wiring libbox.aar.
        // Intentionally unimplemented: reporting a tunnel we cannot forward is worse
        // than reporting "VPN unavailable".
        Log.i(TAG, "libbox core not bundled in this build (tun fd=${tun.fd})")
        return null
    }

    private fun recordFailure(reason: String) {
        lastError = reason
        isRunning = false
        currentServerName = ""
        connectedSinceMs = 0L
        // Remove the notification if it was already posted on a retry.
        try {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } catch (ignored: Exception) {
        }
    }

    private fun stopTunnel() {
        try {
            forwardingCore?.stop()
        } catch (t: Throwable) {
            Log.w(TAG, "Error while stopping forwarding core", t)
        } finally {
            forwardingCore = null
        }
        try {
            vpnInterface?.close()
        } catch (t: Throwable) {
            Log.w(TAG, "Error while closing TUN interface", t)
        } finally {
            vpnInterface = null
        }
        isRunning = false
        currentServerName = ""
        connectedSinceMs = 0L
        try {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } catch (ignored: Exception) {
        }
    }

    override fun onDestroy() {
        stopTunnel()
        super.onDestroy()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Persia Ping VPN",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Active Persia Ping VPN protection status"
            }
            val nm = getSystemService(NotificationManager::class.java)
            nm?.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(serverName: String): Notification {
        val openIntent = Intent(this, MainActivity::class.java)
        val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val contentIntent = PendingIntent.getActivity(this, 0, openIntent, pendingFlags)

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }

        return builder
            .setContentTitle("Persia Ping محافظت فعال")
            .setContentText("متصل به $serverName")
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setOngoing(true)
            .setContentIntent(contentIntent)
            .build()
    }
}

/** Minimal contract for a packet-forwarding tunnel implementation (sing-box libbox). */
interface TunnelCore {
    fun stop()
}
