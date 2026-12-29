"""Finding 9 — the documented rate-limit matrix must be the real one.

Nginx used to carry a comment claiming `api_auth: 30r/m` while the zone was `120r/m`, and
no document stated what the Redis-backed application limits actually are. Stale numbers in
security documentation are worse than none, so both tables in SECURITY.md are asserted
against the source of truth here: the nginx config files and every `limiter.hit(...)` call
in the API layer.
"""
from __future__ import annotations

import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SECURITY_DOC = REPO_ROOT / "SECURITY.md"
NGINX_CONF = REPO_ROOT / "deploy" / "nginx" / "nginx.conf"
API_CONF = REPO_ROOT / "deploy" / "nginx" / "conf.d" / "api.conf"
ADMIN_CONF = REPO_ROOT / "deploy" / "nginx" / "conf.d" / "admin.conf"
ROUTE_FILES = (
    REPO_ROOT / "backend" / "app" / "api" / "v1" / "routes.py",
    REPO_ROOT / "backend" / "app" / "api" / "admin" / "routes.py",
)

EDGE_ZONES = ("api_general", "api_auth", "admin_zone")


def _nginx_zones() -> dict[str, str]:
    return dict(
        re.findall(r"zone=([a-z_]+):10m rate=([0-9]+r/[sm])", NGINX_CONF.read_text())
    )


def _nginx_bursts() -> dict[str, str]:
    applied = API_CONF.read_text() + ADMIN_CONF.read_text()
    return dict(re.findall(r"limit_req zone=([a-z_]+) burst=(\d+) nodelay", applied))


def _code_limits() -> dict[str, tuple[str, str]]:
    """key prefix -> (limit expression, window_seconds) for every limiter.hit() call."""
    found: dict[str, tuple[str, str]] = {}
    for path in ROUTE_FILES:
        for match in re.finditer(r'limiter\.hit\(([^;]*?)window_seconds=[^,)]+', path.read_text(), re.S):
            segment = match.group(0)
            key = re.search(r'f?"([^"{}]+)', segment).group(1).split(":")[0]
            limit = re.search(r"limit=(.+?),", segment + ",").group(1).strip()
            window = re.search(r"window_seconds=(.+)", segment).group(1).strip().rstrip(")")
            found.setdefault(key, (limit, window))
    return found


def _edge_rows() -> dict[str, tuple[str, str]]:
    rows = {}
    for zone, rate, burst in re.findall(
        r"\|\s*`(api_general|api_auth|admin_zone)`\s*\|\s*`([0-9]+r/[sm])`\s*\|\s*`(\d+) nodelay`",
        SECURITY_DOC.read_text(),
    ):
        rows[zone] = (rate, burst)
    return rows


def _doc_lines() -> list[str]:
    return [line for line in SECURITY_DOC.read_text().splitlines() if line.strip().startswith("|")]


def test_nginx_zone_definitions_are_parsed_and_complete() -> None:
    zones, bursts = _nginx_zones(), _nginx_bursts()
    assert set(EDGE_ZONES) <= set(zones), f"missing zone definition: {sorted(set(EDGE_ZONES) - set(zones))}"
    assert set(EDGE_ZONES) <= set(bursts), f"zone declared but never applied: {sorted(set(EDGE_ZONES) - set(bursts))}"
    # The nginx.conf comment block must not contradict the executable directives: this is
    # exactly the drift that finding 9 reported (`api_auth: 30r/m` above a `120r/m` zone).
    comment = NGINX_CONF.read_text().split("limit_req_zone")[0]
    for zone, rate in zones.items():
        assert re.search(rf"{zone}:\s*{re.escape(rate)}\b", comment), (
            f"nginx.conf comment does not state the real {zone} rate ({rate})"
        )
    assert "limit_req_status 429" in NGINX_CONF.read_text()


def test_security_md_edge_table_matches_nginx_configuration() -> None:
    zones, bursts, rows = _nginx_zones(), _nginx_bursts(), _edge_rows()
    assert set(rows) == set(EDGE_ZONES), f"SECURITY.md edge table rows: {sorted(rows)}"
    for zone, (rate, burst) in rows.items():
        assert zones[zone] == rate, f"{zone}: doc says {rate}, nginx.conf says {zones[zone]}"
        assert bursts[zone] == burst, f"{zone}: doc says burst={burst}, conf.d says {bursts[zone]}"


def test_every_application_rate_limit_is_documented_with_the_same_numbers() -> None:
    limits = _code_limits()
    assert len(limits) >= 15, f"expected the full limiter.hit() inventory, parsed {len(limits)}"
    lines = _doc_lines()
    for key, (limit, window) in sorted(limits.items()):
        expected_limit = (
            "rate_limit_login_per_5m"
            if "login_limit" in limit
            else re.search(r"\d+", limit).group(0)
        )
        hits = [ln for ln in lines if f"`{key}:" in ln and f"`{window}s`" in ln and expected_limit in ln]
        assert hits, (
            f"SECURITY.md does not document `{key}` with limit={expected_limit} "
            f"window={window}s (code: {limit}/{window}s)"
        )


def test_security_md_documents_the_fail_closed_redis_behaviour() -> None:
    doc = SECURITY_DOC.read_text()
    assert "Rate Limiting Matrix" in doc
    assert "503" in doc and "Redis" in doc
    # The healthcheck must keep the password out of argv, as the runbook comment claims.
    compose = (REPO_ROOT / "deploy" / "docker-compose.yml").read_text()
    health = re.search(r"healthcheck:\s*\n\s*test: (\[[^\]]+\])", compose)
    assert health, "redis healthcheck not found in deploy/docker-compose.yml"
    assert "REDIS_PASSWORD" not in health.group(1), (
        f"redis healthcheck still embeds the password in argv: {health.group(1)}"
    )
    assert "REDISCLI_AUTH" in compose


# ---------------------------------------------------------------------------------------
# The same doc/code drift guard for the release evidence gate. The gate and the R8 rule are
# the thing the Android release process claims to prove, and the review found both claiming
# more than they actually verified. These assertions keep the runbook honest.
# ---------------------------------------------------------------------------------------

RUNBOOK = REPO_ROOT / "docs" / "runbooks" / "android-release-qa.md"
PROGUARD = REPO_ROOT / "flutter_app" / "android" / "app" / "proguard-rules.pro"
GATE_SCRIPT = REPO_ROOT / "flutter_app" / "scripts" / "verify-release-apk.sh"
GRADLE_SCRIPT = REPO_ROOT / "flutter_app" / "android" / "app" / "build.gradle.kts"
VPN_SERVICE = (
    REPO_ROOT / "flutter_app" / "android" / "app" / "src" / "main" / "kotlin"
    / "com" / "persiaping" / "app" / "PersiaVpnService.kt"
)

LOG_EMISSION_METHODS = ("v", "d", "i", "w", "e", "wtf", "println")


def test_r8_log_rule_lists_emission_method_signatures() -> None:
    rule = PROGUARD.read_text()
    block = re.search(r"-assumenosideeffects class android\.util\.Log\s*\{([^}]*)\}", rule)
    assert block, "proguard-rules.pro must scope -assumenosideeffects to explicit Log members"
    body = block.group(1)
    for method in LOG_EMISSION_METHODS:
        assert re.search(rf"public static int {method}\(\.\.\.\);", body), f"{method} missing from the R8 rule"
    # A bare class-level rule would also strip non-emitting helpers; assert it is gone.
    assert not re.search(r"-assumenosideeffects class android\.util\.Log\s*$", rule, re.M)


def test_release_gate_counts_only_log_emission_call_sites() -> None:
    gate = GATE_SCRIPT.read_text()
    assert '"${DEXDUMP}" -d' in gate, "the log gate must disassemble each dex instead of grepping raw bytes"
    emission_line = re.search(r"EMISSION='([^']*)'", gate)
    assert emission_line, "the emission pattern must be assigned to EMISSION"
    # Order-independent: the alternation must list every emission method, in any order.
    alternation = re.search(r"\(([^)]*)\)", emission_line.group(1))
    assert alternation, f"no method alternation in {emission_line.group(1)}"
    listed = sorted(m for m in alternation.group(1).split("|") if m)
    assert listed == sorted(LOG_EMISSION_METHODS), (
        f"emission alternation {listed} does not match the documented methods "
        f"{sorted(LOG_EMISSION_METHODS)}"
    )
    # The match must end at a method descriptor, not at any ':' - otherwise a field read such as
    # `Landroid/util/Log;.v:Ljava/lang/Integer;` counts as an emission and valid APKs are rejected.
    assert ":?[(]" in emission_line.group(1), (
        "emission match must require '(' (optionally through ':') after the method name, so "
        "isLoggable, getStackTraceString and field reads are never counted"
    )
    assert "[.>-]" in emission_line.group(1), (
        "emission match must accept both dexdump member separators: `Log;.e:(` and `Log;->e:(`"
    )
    assert "getStackTraceString" in gate and "isLoggable" in gate


def test_release_gate_proves_its_emission_pattern_actually_matches() -> None:
    """Section 3 asserts a count of zero, so a regex that matches nothing is indistinguishable from
    a correctly stripped build. The gate therefore has to prove its own pattern fires, using probes
    that are independent of the APK under test."""
    gate = GATE_SCRIPT.read_text()
    assert "matches no known call site" in gate, "a non-matching pattern must fail the gate"
    assert "over-matches a reference that writes nothing" in gate, "the decoys must be asserted too"
    assert "getStackTraceString:(Ljava/lang/Throwable" in gate
    assert ".v:Ljava/lang/Integer" in gate, "field reads must be part of the negative control"


def test_release_gate_resolves_the_renamed_security_config_resource() -> None:
    gate = GATE_SCRIPT.read_text()
    assert "dump resources" in gate, (
        "the gate must read the resource table (AGP renames res/xml/* in release builds)"
    )
    # The literal path may only survive as the fallback, never as the single source.
    fixed_use = re.findall(r'dump xmltree --file res/xml/network_security_config\.xml', gate)
    assert not fixed_use, "the hardcoded resource path is the false negative this gate used to have"
    assert 'RESOURCE_PATH="res/xml/network_security_config.xml"' in gate, (
        "a conventional-path fallback is still required for unshrunken builds"
    )


def test_vpn_notification_uses_notificationcompat_and_declares_androidx_core() -> None:
    service = VPN_SERVICE.read_text()
    assert "import androidx.core.app.NotificationCompat" in service
    assert "NotificationCompat.Builder(this, CHANNEL_ID)" in service
    assert "setSilent(notificationsPaused)" in service
    # The platform builder has no setSilent(); it must not be what the call targets.
    assert "Notification.Builder(this, CHANNEL_ID)" not in service
    gradle = GRADLE_SCRIPT.read_text()
    assert re.search(r'implementation\("androidx\.core:core:[0-9.]+"\)', gradle), \
        "androidx.core must be declared explicitly for NotificationCompat"


def test_gradle_kts_does_not_qualify_java_time_inline() -> None:
    gradle = GRADLE_SCRIPT.read_text()
    assert "import java.time.LocalDate" in gradle
    # Strip comment lines and the import itself: the notes explain the rule and necessarily
    # quote `java.time.*`. Kotlin comments are '//' or '/* */', never '#'.
    code = "\n".join(
        line for line in gradle.splitlines()
        if not line.lstrip().startswith(("//", "/*", "*", "#"))
        and not line.startswith("import java.time")
    )
    assert "java.time." not in code, (
        "qualified `java.time.*` expressions resolve against the Gradle `java` extension "
        "accessor and fail to compile in the Kotlin DSL"
    )


def test_android_runbook_describes_the_gate_it_ships() -> None:
    doc = RUNBOOK.read_text()
    assert "dexdump" in doc and "getStackTraceString" in doc, (
        "row 3 of the release runbook must describe the emission-only log check"
    )
    assert "aapt2 dump resources" in doc, (
        "row 2 of the release runbook must describe resource-table lookup, not a fixed path"
    )


ANDROID_WORKFLOW = REPO_ROOT / ".github" / "workflows" / "build-android-apk.yml"


def test_android_debug_build_publishes_the_failure_reason() -> None:
    """The signed job is event-gated to pushes on main, so on a pull request the debug job is
    the only Android compile that runs — and it has to say why it failed. Runner logs are only
    reachable through a signed blob URL that API clients often cannot fetch, so the decisive
    lines must be published as workflow annotations."""
    wf = ANDROID_WORKFLOW.read_text()
    assert "name: Report Android build failure" in wf
    assert re.search(r"if:\s*failure\(\)", wf), "the reporter must run only on failure"
    assert 'RUNNER_TEMP}/debug-assemble.log' in wf, "the assemble step must capture its output"
    assert "set -o pipefail" in wf, "tee must not mask the flutter/gradle exit status"
    # GitHub workflow-command messages escape '%' and newlines, never ':'.
    assert "msg=\"${msg//\\%/%25}\"" in wf, "annotation text must escape % for the command syntax"
    assert "title=Android build error::" in wf


def test_android_debug_build_still_runs_on_pull_requests() -> None:
    wf = ANDROID_WORKFLOW.read_text()
    # If the debug leg ever gets event-gated like the release leg, no PR would compile Kotlin at
    # all — which is how two compile errors reached main in the first place.
    assert re.search(r"if:\s*github\.event_name\s*==\s*'pull_request'", wf), (
        "android-debug-build must keep running on pull requests"
    )
    assert re.search(r"if:\s*github\.event_name\s*!=\s*'pull_request'", wf), (
        "the signing job must stay gated off pull requests so secrets are never exposed"
    )


def test_android_test_coordinates_are_real_artifacts() -> None:
    """AndroidX publishes the Test core library as the `core` artifact of the `androidx.test`
    group; `androidx.test.core:core` is a group id that does not exist, and Gradle only trips on
    it while resolving the androidTest classpath - which is how the PR-only debug leg stayed red
    across releases. (Note `androidx.core:core` *is* a real coordinate, so a generic
    "group must not end with the artifact name" heuristic would be wrong here.)"""
    gradle = GRADLE_SCRIPT.read_text()
    # The explanatory comment in the build script quotes the broken coordinate, so only
    # executable lines may be scanned (the same trap as the java.time guard above).
    code = "\n".join(
        line for line in gradle.splitlines() if not line.lstrip().startswith(("//", "/*", "*"))
    )
    assert "androidx.test.core:" not in code, (
        "'androidx.test.core' is not a published AndroidX group id"
    )
    coords = set(
        m.groups()
        for m in re.finditer(
            r'(?:implementation|testImplementation|androidTestImplementation)\("([^"]+):([^"]+):([^"]+)"\)',
            gradle,
        )
    )
    assert ("androidx.test", "core", "1.6.1") in coords, f"androidTest core dependency missing: {sorted(coords)}"
    assert ("androidx.test.ext", "junit", "1.2.1") in coords, f"androidTest JUnit extension missing: {sorted(coords)}"
    assert ("androidx.core", "core", "1.17.0") in coords, (
        "NotificationCompat lives in androidx.core; it must stay declared explicitly"
    )


def test_android_failure_reporter_surfaces_the_gradle_cause_block() -> None:
    """`What went wrong:` is the only place Gradle prints the actionable reason, and a keyword grep
    for compiler lines alone misses dependency-resolution failures entirely (the androidTest break
    produced no `e:` line at all). The reporter must expand that block."""
    wf = ANDROID_WORKFLOW.read_text()
    assert "grep -hA 6" in wf, "the reporter must print the lines after 'What went wrong', not the header"
    assert "Could not (resolve|find|download)" in wf, "resolution failures must be matched"
    assert "grep -vE '^--$'" in wf, "grep's group separator must not be emitted as an annotation"


ANDROID_TEST = (
    REPO_ROOT / "flutter_app" / "android" / "app" / "src" / "androidTest" / "kotlin"
    / "com" / "persiaping" / "app" / "PersiaVpnServiceContractTest.kt"
)


def test_androidtest_listener_type_matches_the_production_signature() -> None:
    """The instrumented test is only ever *compiled* in CI, never run, and its lambda was written
    as `() -> Int` against a `(Map<String, Any?>) -> Unit` API - which broke
    `assembleDebugAndroidTest`. Function-type arity and return type are part of the contract the
    Dart side receives, so the two files are asserted to agree."""
    service = VPN_SERVICE.read_text()
    declared = re.search(r"fun addStateListener\(listener:(.*?)\)\s*\{", service, re.S)
    assert declared, "addStateListener must declare an explicit listener type"
    signature = re.sub(r"\s+", "", declared.group(1))
    assert signature == "(Map<String,Any?>)->Unit", f"unexpected listener signature: {signature}"

    test = ANDROID_TEST.read_text()
    used = re.search(r"val listener:(.*?)=\s*\{", test, re.S)
    assert used, "the test must annotate the listener with its declared function type"
    assert re.sub(r"\s+", "", used.group(1)) == signature, (
        "PersiaVpnServiceContractTest passes a listener whose type does not match addStateListener"
    )
    assert re.search(r"val listener:.*?=\s*\{\s*\w+\s*->", test, re.S), (
        "the lambda must consume the payload parameter, otherwise the arity error is only latent"
    )


# ---------------------------------------------------------------------------------------
# Release provenance. The independent review of 794f1e9 confirmed the APK and the gate are
# sound, and found the one thing they could not be wrong about anyway: the release *tag*.
# android-v1.0.0-b139 resolves to 3cbc707 while its own notes name b848fa2, because
# `gh release create <tag>` without --target tags the default branch, not the built commit.
# ---------------------------------------------------------------------------------------


def _publish_step_body() -> str:
    """Only the `run:` script body of the publish step - the step's own `env:` block legitimately
    contains GitHub expressions, and the doc comment quotes `gh release create` as prose."""
    wf = ANDROID_WORKFLOW.read_text()
    start = wf.index("Publish direct-download APK to GitHub Release")
    body = wf.index("run: |", start) + len("run: |")
    end = wf.index("- name: Clean up sensitive keystore files", start)
    return wf[body:end]


def _publish_code() -> list[str]:
    return [ln for ln in _publish_step_body().splitlines() if not ln.strip().startswith("#")]


def test_release_creation_pins_the_tag_to_the_built_commit() -> None:
    lines = _publish_code()
    starts = [i for i, ln in enumerate(lines) if ln.strip().startswith("gh release create")]
    assert len(starts) == 1, f"expected exactly one release-creation call, found {len(starts)}"
    # Walk the shell line continuations instead of regexing them: `[^\n]*` happily eats the
    # trailing backslash, which makes a continuation pattern silently match nothing.
    call_lines = []
    for ln in lines[starts[0]:]:
        call_lines.append(ln)
        if not ln.rstrip().endswith("\\"):
            break
    call = "\n".join(call_lines)
    assert "--target" in call, f"gh release create without --target tags the default branch: {call}"
    # `$GITHUB_SHA` and `${GITHUB_SHA}` are the same expansion.
    assert re.search(r"--target\s+\"\$\{?GITHUB_SHA\}?\"", call), (
        f"--target must be the commit the job actually checked out: {call}"
    )


def test_release_provenance_is_verified_after_creation() -> None:
    body = _publish_step_body()
    assert "git/ref/tags/" in body, "the workflow must resolve the tag it just created"
    assert "git/tags/" in body, "annotated tags must be dereferenced to their commit"
    assert "targetCommitish" in body, "the release object's own target must be compared too"
    assert body.count("::error title=Release provenance mismatch::") == 2, (
        "both the tag ref and the release target must fail the build when they drift"
    )


def test_publish_channel_can_stay_unpromoted() -> None:
    """Publishing a corrected build must not silently move `Latest`: the review's own decision is
    HOLD until physical-device QA, and `--latest` on a main push/dispatch would skip that gate."""
    wf = ANDROID_WORKFLOW.read_text()
    assert re.search(r"publish_channel:\s*\n(?:.*\n)*?\s+default: 'auto'", wf), (
        "a publish_channel input must exist and default to the historical behaviour"
    )
    for opt in ("auto", "prerelease", "latest"):
        assert re.search(rf"^\s+- {opt}$", wf, re.M), f"publish_channel must offer {opt}"
    code = "\n".join(_publish_code())
    assert re.search(r'case "\$\{PUBLISH_CHANNEL:-auto\}"', code), "channel must be selectable"
    assert re.search(r"CHANNEL=latest", code) and re.search(r"CHANNEL=prerelease", code)
    assert '"--${CHANNEL}"' in code, "the chosen channel must reach gh release create"
    assert "Unknown publish_channel" in code, "an invalid channel must fail instead of defaulting"


def test_publish_step_is_locally_executable() -> None:
    """A `run:` block stitched together from GitHub expressions cannot be executed outside Actions
    (and expressions are substituted even inside comments). Environment variables can."""
    body = _publish_step_body()
    assert "${{" not in body, (
        f"placeholders make the step untestable: {[l.strip() for l in body.splitlines() if '${{' in l]}"
    )
    assert "${GITHUB_REF}" in body and "${GITHUB_RUN_NUMBER}" in body


def test_title_ref_branch_test_uses_the_full_ref() -> None:
    body = _publish_step_body()
    assert "=~ ^refs/tags/" not in body, (
        "GITHUB_REF_NAME is the bare ref: a tag push reports the tag name, so matching "
        "^refs/tags/ on it can never be true"
    )
    assert '"${GITHUB_REF}" == refs/tags/*' in body


def test_runbook_records_the_provenance_gate_and_hold_policy() -> None:
    doc = RUNBOOK.read_text()
    assert "--target" in doc and "targetCommitish" in doc, (
        "row 8 of the release runbook must describe the tag-to-commit pinning and its self-check"
    )
    assert "android-v1.0.0-b139" in doc, "the mis-tagged pre-release must stay on the audit record"
    assert "7fc21d2651d2c60e20261ab60febf0c6653a4367e0032bc4748185bee2a96789" in doc, (
        "the published APK's SHA-256 is the thing that ties the audit to the binary"
    )
    assert "publish_channel" in doc, "the HOLD policy needs the unpromoted-publish path documented"
