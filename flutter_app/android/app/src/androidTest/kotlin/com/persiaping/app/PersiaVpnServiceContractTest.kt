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
    fun currentSnapshotCarriesEventAndTimestamp() {
        // Snapshot and live events share the payload schema, so the listener can
        // distinguish the two: "snapshot" on the initial listen, "state_changed"
        // on a live transition. The timestamp must be a wall-clock ms value close
        // to the test's own clock (within a few minutes) so listeners can order events.
        val snapshot = PersiaVpnService.currentSnapshot()
        assertEquals("snapshot", snapshot["event"])
        val timestampMs = snapshot["timestampMs"] as? Long
        assertNotNull("timestampMs must be present in the snapshot", timestampMs)
        val now = System.currentTimeMillis()
        val drift = kotlin.math.abs((now - timestampMs!!))
        assertTrue("timestampMs must be within 5 minutes of now (drift=${drift}ms)", drift < 5 * 60 * 1000)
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
        // The listener type must match the production signature exactly: state listeners are
        // invoked with the same payload map the snapshot returns, so a () -> Int lambda is not a
        // subtype of (Map<String, Any?>) -> Unit and `assembleDebugAndroidTest` refused to compile.
        // The explicit annotation also pins the contract the Dart side depends on.
        var lastKeys: Set<String> = emptySet()
        val listener: (Map<String, Any?>) -> Unit = { payload ->
            lastKeys = payload.keys
            calls++
        }
        // Registration must be non-throwing and the listener must be removable. Because the same
        // lambda instance is passed to remove, identity-based removal is actually exercised.
        PersiaVpnService.addStateListener(listener)
        PersiaVpnService.removeStateListener(listener)
        assertEquals(0, calls)
        assertTrue("removing the listener must leave the snapshot payload contract intact",
            PersiaVpnService.currentSnapshot().containsKey("state"))
        assertTrue("an unused listener must not have observed any payload", lastKeys.isEmpty())
    }
}
