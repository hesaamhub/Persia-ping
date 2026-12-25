package com.persiaping.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Instrumented tests for the static VPN-service contract: fail-closed snapshot and a
 * non-throwing core-version getter. These run on a real device or emulator; PR CI only
 * verifies they compile (assembleDebugAndroidTest).
 */
@RunWith(AndroidJUnit4::class)
class PersiaVpnServiceContractTest {

    @Test
    fun currentSnapshotReturnsFailClosedShape() {
        val snapshot = PersiaVpnService.currentSnapshot()
        assertNotNull(snapshot)
        assertNotNull(snapshot["state"] as? String)
        assertNotNull(snapshot["connected"] as? Boolean)
        assertNotNull(snapshot["serverName"] as? String)
        assertNotNull(snapshot["connectedSinceMs"] as? Long)
        assertNotNull(snapshot["coreVersion"] as? String)
        assertTrue(snapshot.containsKey("errorCode"))
        assertTrue(snapshot.containsKey("errorMessage"))
        assertTrue(snapshot.containsKey("coreLogHint"))
        // Fail-closed: a service not in the "connected" state must report not connected.
        if (snapshot["state"] != "connected") {
            assertEquals(false, snapshot["connected"])
        }
    }

    @Test
    fun getCoreVersionNeverThrowsAndReturnsAString() {
        // The native libbox core is reachable only on a device with the AAR bundled;
        // either way the getter must return a string and never throw.
        val version = PersiaVpnService.getCoreVersion()
        assertNotNull(version)
        assertTrue(version.isNotEmpty())
    }

    @Test
    fun listenersCanBeAddedAndRemoved() {
        var calls = 0
        val listener = { calls++ }
        // Registration must be non-throwing and the listener must be removable.
        PersiaVpnService.addStateListener(listener)
        PersiaVpnService.removeStateListener(listener)
        assertEquals(0, calls)
    }
}
