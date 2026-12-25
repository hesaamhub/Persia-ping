package com.persiaping.app

import java.net.InetAddress
import java.net.UnknownHostException

/**
 * Pure helpers for DNS-over-HTTPS answer handling and guarding against poisoned carrier resolvers.
 *
 * Extracted from MainActivity so instrumented tests can exercise them without booting the
 * Flutter engine. Behavior is unchanged from the inline private functions.
 */
object DohPolicy {
    /**
     * Returns true for addresses a poisoned carrier resolver might return in place of a real
     * answer: RFC1918, loopback, link-local, the cloud 169.254/16 range, CGNAT 100.64/10 and a
     * few synthetic/administrative ranges. A public host must not silently resolve to these.
     */
    fun isPrivateOrSynthetic(address: InetAddress): Boolean {
        if (address.isAnyLocalAddress || address.isLoopbackAddress || address.isLinkLocalAddress || address.isSiteLocalAddress) return true
        val bytes = address.address
        if (bytes.size == 4) {
            val a = bytes[0].toInt() and 0xff
            val b = bytes[1].toInt() and 0xff
            return a == 10 || a == 127 || (a == 169 && b == 254) ||
                (a == 172 && b in 16..31) || (a == 192 && b == 168) ||
                (a == 100 && b in 64..127)
        }
        return false
    }

    /**
     * Extracts usable IPv4/IPv6 literals from a DNS-over-HTTPS JSON response body.
     *
     * Google, Cloudflare and Quad9 JSON replies share one shape:
     * {"Status":0,"Answer":[{"name":"...","type":1,"TTL":60,"data":"1.2.3.4"}]}
     * Malformed payloads and malformed `data` entries are skipped, never thrown.
     */
    fun parseDohAddresses(payload: String): List<InetAddress> {
        if (!payload.contains("\"type\"")) return emptyList()
        val addresses = mutableListOf<InetAddress>()
        for (match in Regex("\"data\"\\s*:\\s*\"([0-9a-fA-F.:]+)\"").findAll(payload)) {
            val literal = match.groupValues[1]
            if (!literal.contains('.') && !literal.contains(':')) continue
            try {
                addresses.add(InetAddress.getByName(literal))
            } catch (_: UnknownHostException) {
                // ignore malformed answer
            }
        }
        return addresses
    }
}
