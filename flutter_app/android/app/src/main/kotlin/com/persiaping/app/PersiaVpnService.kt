package com.persiaping.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor

class PersiaVpnService : VpnService() {
    companion object {
        const val ACTION_CONNECT = "com.persiaping.app.VPN_CONNECT"
        const val ACTION_DISCONNECT = "com.persiaping.app.VPN_DISCONNECT"
        const val EXTRA_SERVER_NAME = "server_name"
        const val EXTRA_SERVER_HOST = "server_host"
        const val EXTRA_SERVER_PORT = "server_port"

        private const val CHANNEL_ID = "persia_ping_vpn_channel"
        private const val NOTIFICATION_ID = 1001

        @Volatile
        var isRunning: Boolean = false

        @Volatile
        var currentServerName: String = ""

        @Volatile
        var connectedSinceMs: Long = 0L
    }

    private var vpnInterface: ParcelFileDescriptor? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_DISCONNECT -> {
                stopTunnel()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_CONNECT -> {
                val serverName = intent.getStringExtra(EXTRA_SERVER_NAME) ?: "Persia Ping"
                startTunnel(serverName)
                return START_STICKY
            }
        }
        return START_NOT_STICKY
    }

    private fun startTunnel(serverName: String) {
        stopTunnel()
        createNotificationChannel()
        startForeground(NOTIFICATION_ID, buildNotification(serverName))

        try {
            val builder = Builder()
                .setSession("Persia Ping - $serverName")
                .addAddress("10.88.0.2", 32)
                .addDnsServer("1.1.1.1")
                .addDnsServer("8.8.8.8")
                .setMtu(1400)

            // Keep own app out of tunnel loop during control-plane API calls
            try {
                builder.addDisallowedApplication(packageName)
            } catch (_: Exception) {
            }

            vpnInterface = builder.establish()
            isRunning = vpnInterface != null
            currentServerName = if (isRunning) serverName else ""
            connectedSinceMs = if (isRunning) System.currentTimeMillis() else 0L
        } catch (_: Exception) {
            isRunning = false
            currentServerName = ""
            connectedSinceMs = 0L
        }
    }

    private fun stopTunnel() {
        try {
            vpnInterface?.close()
        } catch (_: Exception) {
        } finally {
            vpnInterface = null
            isRunning = false
            currentServerName = ""
            connectedSinceMs = 0L
        }
        stopForeground(STOP_FOREGROUND_REMOVE)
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
