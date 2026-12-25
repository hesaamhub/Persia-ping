package com.persiaping.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.net.InetAddress

/**
 * Instrumented tests for the pure DNS/poison-guard helpers used by MainActivity.
 *
 * These run on a real device or emulator; PR CI only verifies they compile
 * (assembleDebugAndroidTest). The assertions mirror the security contract:
 * a poisoned carrier resolver's RFC1918/CGNAT answers must be treated as
 * untrustworthy, and a DoH answer list must be strictly validated.
 */
@RunWith(AndroidJUnit4::class)
class DohPolicyTest {

    @Test
    fun privateIpv4RangesAreFlaggedAsPoisoned() {
        val poisoned = listOf(
            "10.0.0.7",          // RFC1918
            "127.0.0.1",         // loopback
            "169.254.169.254",   // link-local / cloud metadata
            "172.16.5.1",        // 172.16/12
            "192.168.1.1",       // RFC1918
            "100.64.0.1",        // CGNAT 100.64/10
            "0.0.0.0",           // any
        )
        for (literal in poisoned) {
            assertTrue(
                "expected $literal to be flagged private/synthetic",
                DohPolicy.isPrivateOrSynthetic(InetAddress.getByName(literal))
            )
        }
    }

    @Test
    fun publicIpv4AddressesAreNotFlaggedPrivate() {
        val public = listOf("8.8.8.8", "1.1.1.1", "9.9.9.9", "93.184.216.34")
        for (literal in public) {
            assertFalse(
                "expected $literal to NOT be flagged private/synthetic",
                DohPolicy.isPrivateOrSynthetic(InetAddress.getByName(literal))
            )
        }
    }

    @Test
    fun parseDohAddressesExtractsValidAnswersOnly() {
        val payload = """
            {"Status":0,"Answer":[
              {"name":"example.com","type":1,"TTL":60,"data":"93.184.216.34"},
              {"name":"example.com","type":1,"TTL":60,"data":"not-an-ip"}
            ]}
        """.trimIndent()
        val addresses = DohPolicy.parseDohAddresses(payload)
        assertEquals(1, addresses.size)
        assertEquals("93.184.216.34", addresses.single().hostAddress)
    }

    @Test
    fun parseDohAddressesRejectsMalformedPayload() {
        assertTrue(DohPolicy.parseDohAddresses("").isEmpty())
        assertTrue(DohPolicy.parseDohAddresses("plain text").isEmpty())
        assertTrue(DohPolicy.parseDohAddresses("{\"Status\":0,\"Answer\":[]}").isEmpty())
    }
}
