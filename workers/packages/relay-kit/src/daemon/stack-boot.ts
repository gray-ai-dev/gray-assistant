/**
 * What the daemon holds a verified attestation to before it talks to the replica, shared with the CLI commands that
 * talk to the relay's stack VM themselves (`gray-assistant debug get`), so the two cannot disagree on which boot is the
 * relay's. Verification itself (the quote, the replay, the release pinning, the instance) is `DaemonAttest`'s; these
 * are the comparisons after it.
 */
import { isRelayDesignationClaim, type StackBootFacts } from "@gray/lane-verify";
import { rewriteRetiredTunnelTokenUrl } from "../chain/trust.ts";
import { tunnelOriginOf } from "../lane-origin.ts";
import type { StackConfig } from "./config.ts";
import type { DaemonAttestation, StackIssueRecord } from "./types.ts";

/** Why a verified attestation is not this origin's boot, as the replica's `attest_*` error; null when it is. */
export type AttestationMismatch = "attest_origin_mismatch" | "attest_relay_mismatch" | "attest_keyset_mismatch" | "attest_spki_mismatch";

/**
 * The report is the origin's, its keyset and TLS key are the ones it signed, and through Gray's entry
 * (docs/design/relay-outbound-only.md §5), where the origin names the entry and not the VM, the tunnel's relay and the
 * boot's identity are both this relay.
 */
export function attestationMismatch(result: DaemonAttestation, origin: string, relayId: string): AttestationMismatch | null {
  if (result.checked.file.origin !== origin) return "attest_origin_mismatch";
  const tunnel = tunnelOriginOf(origin);
  if (tunnel !== null && (tunnel.relayId !== relayId || result.stackBoot?.identity.relayId !== relayId)) return "attest_relay_mismatch";
  if (result.keysetDigest !== result.checked.file.verification.keysetDigest) return "attest_keyset_mismatch";
  if (result.tlsSpkiSha256 !== result.checked.file.verification.tlsSpkiSha256) return "attest_spki_mismatch";
  return null;
}

/**
 * S54: a relay-stack boot is the relay's when pre-launch sealed it, its identity names this relay, its token service
 * and its key, its image is one of `stack.relay_images`, and this relay's own pull-token record issued that image to
 * that boot (its nonce) for the same compose. The code is the replica's error without its `attest_` prefix.
 *
 * P2d (docs/design/relay-no-always-on-host.md §3.5): a phase-2 boot measures the relay-signed designation from its boot
 * box (`gray-relay-image` v2) instead of a token service's answer. Its signature by the identity's key is
 * `verifyStackBoot`'s, and the identity's key is this relay's (checked here), so a listed image needs no issue log: no
 * token service issued it. A phase-2 boot in the empty slot (no boot box opened, `image: null`) runs no relay image and
 * serves nothing: `stack_boot_empty_slot`, which the daemon treats like any boot it does not serve; the one-shot
 * `deliver` (P4) is what accepts it.
 */
export async function stackBootDecision(input: {
  readonly facts: StackBootFacts | null;
  readonly composeHash: string | null;
  readonly relayId: string;
  /** The relay's Ed25519 public key, 64 lower hex; null before the daemon derived it. */
  readonly relayPublicKeyHex: string | null;
  readonly stack: StackConfig | null;
  readonly stackIssue: ((nonce: string) => Promise<StackIssueRecord | null>) | undefined;
}): Promise<{ readonly ok: true; readonly image: string } | { readonly ok: false; readonly code: string }> {
  const { facts, stack } = input;
  if (stack === null) return { ok: false, code: "stack_not_configured" };
  if (facts === null) return { ok: false, code: "stack_boot_missing" };
  if (facts.phase === "empty_slot") return { ok: false, code: "stack_boot_empty_slot" };
  if (facts.phase !== "sealed") return { ok: false, code: "stack_boot_not_sealed" };
  const identity = facts.identity;
  // Pre-cutover phase-2 VMs measured GRAY_STACK_TOKEN_URL on the retired usefallback.com tunnel zone into RTMR3;
  // treat the exact retired -> gray.ai tunnel pair as equivalent for phase-2 designation boots so upgrading the kit
  // before redeploying (or redeploying before upgrading) does not break login, UI sign-in, or debug get.
  const tokenUrlMatches =
    identity.tokenUrl === stack.tokenUrl ||
    (isRelayDesignationClaim(facts.image) &&
      (rewriteRetiredTunnelTokenUrl(identity.tokenUrl) === stack.tokenUrl ||
        rewriteRetiredTunnelTokenUrl(stack.tokenUrl) === identity.tokenUrl));
  if (identity.relayId !== input.relayId || !tokenUrlMatches || identity.publicKey !== input.relayPublicKeyHex) {
    return { ok: false, code: "stack_identity_mismatch" };
  }
  const image = facts.image.image;
  if (!stack.relayImages.includes(image)) return { ok: false, code: "relay_image_unlisted" };
  if (isRelayDesignationClaim(facts.image)) return { ok: true, image };
  let issued: StackIssueRecord | null;
  try {
    issued = input.stackIssue === undefined ? null : await input.stackIssue(facts.image.nonce);
  } catch {
    return { ok: false, code: "relay_image_issue_log_unreadable" };
  }
  if (issued === null || issued.relayImage !== image || issued.composeHash !== input.composeHash) return { ok: false, code: "relay_image_not_issued" };
  return { ok: true, image };
}
