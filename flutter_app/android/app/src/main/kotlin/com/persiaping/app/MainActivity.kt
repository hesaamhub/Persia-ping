package com.persiaping.app

import android.app.Activity
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.os.Handler
import android.os.Looper
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.IntegrityTokenRequest
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import okhttp3.CertificatePinner
import okhttp3.Headers
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import java.net.URI
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : FlutterActivity() {
    companion object {
        private const val CHANNEL = "com.persiaping.app/native"
        private const val VPN_EVENTS_CHANNEL = "com.persiaping.app/vpn_events"
        private const val VPN_PERMISSION_REQUEST_CODE = 4201
        private const val CONNECT_TIMEOUT_MS = 15_000L
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val ioExecutor = Executors.newCachedThreadPool()

    private var pendingVpnResult: MethodChannel.Result? = null
    private var pendingVpnArgs: Map<String, Any?>? = null
    private var vpnEventSink: EventChannel.EventSink? = null
    private var streamListener: ((Map<String, Any?>) -> Unit)? = null

    private val httpClient: OkHttpClient by lazy {
        val builder = OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .writeTimeout(25, TimeUnit.SECONDS)

        // Release builds enforce CA/SPKI certificate pinning (never leaf cert).
        // Debug builds leave pinning OFF for local inspection.
        if (!BuildConfig.DEBUG) {
            val pinner = CertificatePinner.Builder()
                .add("api.echshop.dpdns.org", "sha256/brzvtCELCIZUo4sD/qPX0ccRtPsd3DY6RfmxpOU9oB4=") // Let's Encrypt YE1
                .add("api.echshop.dpdns.org", "sha256/sCkq5UWXjg+7mKu9lMhhYF5bGLsy7VI/UNW3tccdR7w=") // Let's Encrypt Root YE
                .add("api.echshop.dpdns.org", "sha256/diGVwiVYbubAI3RW4hB9xU8e/CH2GnkuvVFZE8zmgzI=") // ISRG Root X2
                .add("api.echshop.dpdns.org", "sha256/C5+lpZ7tcVwmwQIMcRtPbsQtWLABXhQzejna0wHFr8M=") // Backup ISRG Root X1
                .add("api.echshop.dpdns.org", "sha256/NYbU7645c230c02v55z1k1rH89M1k1n7+5o8/3Q6J6g=") // Backup E5
                .add("api.echshop.dpdns.org", "sha256/kIdp6NNEd8wsugYyyIYFsi1ylMCED3hZbSR8ZFsa/A4=") // Backup E6
                .build()
            builder.certificatePinner(pinner)
        }
        builder.build()
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        EventChannel(flutterEngine.dartExecutor.binaryMessenger, VPN_EVENTS_CHANNEL)
            .setStreamHandler(object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                    vpnEventSink = events
                    val listener: (Map<String, Any?>) -> Unit = { payload ->
                        mainHandler.post { vpnEventSink?.success(payload) }
                    }
                    streamListener = listener
                    PersiaVpnService.addStateListener(listener)
                    mainHandler.post { events?.success(PersiaVpnService.currentSnapshot()) }
                }

                override fun onCancel(arguments: Any?) {
                    streamListener?.let { PersiaVpnService.removeStateListener(it) }
                    streamListener = null
                    vpnEventSink = null
                }
            })

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "httpRequest" -> handleHttpRequest(call.arguments as? Map<*, *>, result)
                    "requestIntegrityToken" -> {
                        val nonce = call.argument<String>("nonce") ?: ""
                        requestIntegrityToken(nonce, result)
                    }
                    "getRiskSignals" -> result.success(collectRiskSignals())
                    "getDeviceLabel" -> result.success(collectDeviceLabel())
                    "getAppVersion" -> result.success(
                        mapOf(
                            "versionName" to BuildConfig.VERSION_NAME,
                            "versionCode" to BuildConfig.VERSION_CODE,
                            "isDebug" to BuildConfig.DEBUG,
                            "pinningEnabled" to !BuildConfig.DEBUG,
                            "coreEngine" to "sing-box",
                            "coreVersion" to PersiaVpnService.getCoreVersion()
                        )
                    )
                    "connectVpn" -> {
                        @Suppress("UNCHECKED_CAST")
                        val args = (call.arguments as? Map<String, Any?>) ?: emptyMap()
                        prepareAndConnectVpn(args, result)
                    }
                    "disconnectVpn" -> {
                        val intent = Intent(this, PersiaVpnService::class.java).apply {
                            action = PersiaVpnService.ACTION_DISCONNECT
                        }
                        startService(intent)
                        result.success(mapOf("connected" to false, "state" to "disconnected"))
                    }
                    "getVpnStatus" -> result.success(PersiaVpnService.currentSnapshot())
                    else -> result.notImplemented()
                }
            }
    }

    private fun handleHttpRequest(args: Map<*, *>?, result: MethodChannel.Result) {
        if (args == null) {
            result.error("INVALID_ARGS", "Missing HTTP request arguments", null)
            return
        }
        val method = (args["method"] as? String ?: "GET").uppercase()
        val url = args["url"] as? String ?: run {
            result.error("INVALID_URL", "Missing URL", null)
            return
        }
        val body = args["body"] as? String
        val headersMap = (args["headers"] as? Map<*, *>)?.entries?.associate {
            it.key.toString() to (it.value?.toString() ?: "")
        } ?: emptyMap()

        ioExecutor.execute {
            try {
                val parsed = URI(url)
                if (!BuildConfig.DEBUG && parsed.scheme?.lowercase() != "https") {
                    runOnUiThread {
                        result.error("INSECURE_SCHEME", "Release builds require HTTPS", null)
                    }
                    return@execute
                }

                val headersBuilder = Headers.Builder()
                headersMap.forEach { (k, v) -> headersBuilder.add(k, v) }

                val reqBuilder = Request.Builder()
                    .url(url)
                    .headers(headersBuilder.build())

                if (method == "POST" || method == "PUT" || method == "PATCH") {
                    val reqBody = if (body != null) {
                        body.toRequestBody("application/json; charset=utf-8".toMediaType())
                    } else {
                        "".toRequestBody(null)
                    }
                    reqBuilder.method(method, reqBody)
                } else if (method == "DELETE") {
                    if (body != null) {
                        val mediaType = "application/json; charset=utf-8".toMediaType()
                        reqBuilder.delete(body.toRequestBody(mediaType))
                    } else {
                        reqBuilder.delete()
                    }
                } else {
                    reqBuilder.get()
                }

                httpClient.newCall(reqBuilder.build()).execute().use { response ->
                    val respHeaders = mutableMapOf<String, String>()
                    response.headers.names().forEach { name ->
                        response.headers[name]?.let { value ->
                            respHeaders[name.lowercase()] = value
                        }
                    }
                    val responseBody = response.body?.string() ?: ""
                    val payload = mapOf(
                        "statusCode" to response.code,
                        "body" to responseBody,
                        "headers" to respHeaders
                    )
                    runOnUiThread { result.success(payload) }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    result.error("HTTP_ERROR", e.message ?: "Network error", e.javaClass.simpleName)
                }
            }
        }
    }

    private fun requestIntegrityToken(nonce: String, result: MethodChannel.Result) {
        if (nonce.isBlank()) {
            result.success(mapOf("available" to false, "token" to null, "reason" to "empty_nonce"))
            return
        }
        try {
            val manager = IntegrityManagerFactory.create(applicationContext)
            val request = IntegrityTokenRequest.builder()
                .setNonce(nonce)
                .build()
            manager.requestIntegrityToken(request)
                .addOnSuccessListener { response ->
                    result.success(
                        mapOf(
                            "available" to true,
                            "token" to response.token(),
                            "reason" to "ok"
                        )
                    )
                }
                .addOnFailureListener { err ->
                    result.success(
                        mapOf(
                            "available" to false,
                            "token" to null,
                            "reason" to (err.message ?: err.javaClass.simpleName)
                        )
                    )
                }
        } catch (e: Exception) {
            result.success(
                mapOf(
                    "available" to false,
                    "token" to null,
                    "reason" to (e.message ?: "integrity_unavailable")
                )
            )
        }
    }

    private fun collectRiskSignals(): Map<String, Any> {
        val suPaths = listOf(
            "/system/bin/su",
            "/system/xbin/su",
            "/sbin/su",
            "/system/app/Superuser.apk",
            "/data/local/xbin/su"
        )
        val isRooted = suPaths.any { File(it).exists() } ||
            (Build.TAGS?.contains("test-keys") == true)
        val isEmulator = Build.FINGERPRINT.startsWith("generic") ||
            Build.FINGERPRINT.lowercase().contains("vbox") ||
            Build.MODEL.contains("Emulator") ||
            Build.MODEL.contains("Android SDK built for x86") ||
            Build.MANUFACTURER.contains("Genymotion") ||
            Build.HARDWARE.contains("ranchu") ||
            Build.HARDWARE.contains("goldfish")
        val isDebuggerAttached = android.os.Debug.isDebuggerConnected() ||
            android.os.Debug.waitingForDebugger()
        val isHookingDetected = detectHookingSignals()
        return mapOf(
            "is_rooted" to isRooted,
            "is_emulator" to isEmulator,
            "is_debugger_attached" to isDebuggerAttached,
            "is_hooking_detected" to isHookingDetected
        )
    }

    private fun detectHookingSignals(): Boolean {
        val hookingMarkers = listOf("frida", "xposed", "lsposed", "substrate")
        val mapsHit = runCatching {
            File("/proc/self/maps").useLines { lines ->
                lines.any { line ->
                    val lower = line.lowercase()
                    hookingMarkers.any { marker -> lower.contains(marker) }
                }
            }
        }.getOrDefault(false)
        if (mapsHit) return true

        val xposedBridgeLoaded = runCatching {
            Class.forName("de.robv.android.xposed.XposedBridge")
            true
        }.getOrDefault(false)
        return xposedBridgeLoaded
    }

    private fun collectDeviceLabel(): String {
        val manufacturer = (Build.MANUFACTURER ?: "").trim()
        val model = (Build.MODEL ?: "").trim()
        val combined = when {
            manufacturer.isEmpty() && model.isEmpty() -> "Android Device"
            model.startsWith(manufacturer, ignoreCase = true) -> model
            manufacturer.isEmpty() -> model
            model.isEmpty() -> manufacturer
            else -> "${manufacturer.replaceFirstChar { it.uppercase() }} $model"
        }.trim()
        return combined.ifEmpty { "Android Device" }.take(100)
    }

    private fun prepareAndConnectVpn(args: Map<String, Any?>, result: MethodChannel.Result) {
        val configJson = args["configJson"] as? String
        if (configJson.isNullOrBlank()) {
            result.success(
                mapOf(
                    "connected" to false,
                    "state" to "error",
                    "errorCode" to "EMPTY_CONFIG",
                    "errorMessage" to "No sing-box tunnel configuration was provided."
                )
            )
            return
        }

        val intent = VpnService.prepare(this)
        if (intent != null) {
            pendingVpnResult = result
            pendingVpnArgs = args
            @Suppress("DEPRECATION")
            startActivityForResult(intent, VPN_PERMISSION_REQUEST_CODE)
        } else {
            startVpnAndAwaitRealOutcome(args, result)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == VPN_PERMISSION_REQUEST_CODE) {
            val cb = pendingVpnResult
            val args = pendingVpnArgs ?: emptyMap()
            pendingVpnResult = null
            pendingVpnArgs = null
            if (resultCode == Activity.RESULT_OK && cb != null) {
                startVpnAndAwaitRealOutcome(args, cb)
            } else {
                cb?.success(
                    mapOf(
                        "connected" to false,
                        "state" to "error",
                        "denied" to true,
                        "errorCode" to "VPN_PERMISSION_DENIED",
                        "errorMessage" to "VPN permission was declined by the user."
                    )
                )
            }
        }
    }

    /**
     * Dispatches ACTION_CONNECT to PersiaVpnService and resolves `result` ONLY after
     * PersiaVpnService confirms either `connected` (sing-box + TUN live) or `error`.
     */
    private fun startVpnAndAwaitRealOutcome(
        args: Map<String, Any?>,
        result: MethodChannel.Result
    ) {
        val completed = AtomicBoolean(false)
        lateinit var oneShotListener: (Map<String, Any?>) -> Unit

        val timeoutRunnable = Runnable {
            if (completed.compareAndSet(false, true)) {
                PersiaVpnService.removeStateListener(oneShotListener)
                val stopIntent = Intent(this, PersiaVpnService::class.java).apply {
                    action = PersiaVpnService.ACTION_DISCONNECT
                }
                runCatching { startService(stopIntent) }
                result.success(
                    mapOf(
                        "connected" to false,
                        "state" to "error",
                        "errorCode" to "CONNECT_TIMEOUT",
                        "errorMessage" to "Timed out waiting for sing-box tunnel startup."
                    )
                )
            }
        }

        oneShotListener = { payload ->
            val state = payload["state"] as? String
            if (state == "connected" || state == "error") {
                if (completed.compareAndSet(false, true)) {
                    mainHandler.removeCallbacks(timeoutRunnable)
                    PersiaVpnService.removeStateListener(oneShotListener)
                    mainHandler.post { result.success(payload) }
                }
            }
        }

        PersiaVpnService.addStateListener(oneShotListener)
        mainHandler.postDelayed(timeoutRunnable, CONNECT_TIMEOUT_MS)

        val serviceIntent = Intent(this, PersiaVpnService::class.java).apply {
            action = PersiaVpnService.ACTION_CONNECT
            putExtra(PersiaVpnService.EXTRA_SERVER_NAME, args["serverName"] as? String ?: "Persia Ping")
            putExtra(PersiaVpnService.EXTRA_CONFIG_JSON, args["configJson"] as? String ?: "")
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(serviceIntent)
            } else {
                startService(serviceIntent)
            }
        } catch (e: Exception) {
            if (completed.compareAndSet(false, true)) {
                mainHandler.removeCallbacks(timeoutRunnable)
                PersiaVpnService.removeStateListener(oneShotListener)
                result.success(
                    mapOf(
                        "connected" to false,
                        "state" to "error",
                        "errorCode" to "SERVICE_START_FAILED",
                        "errorMessage" to (e.message ?: "Failed to start foreground VPN service")
                    )
                )
            }
        }
    }

    override fun onDestroy() {
        streamListener?.let { PersiaVpnService.removeStateListener(it) }
        streamListener = null
        super.onDestroy()
    }
}
