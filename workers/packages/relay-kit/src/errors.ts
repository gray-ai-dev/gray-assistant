/**
 * The closed failure vocabulary of the relay's tooling.
 *
 * A message never carries a secret: no seed, no token, no credential value and no fragment of a file
 * that may hold one. Where a lower layer throws, the caller maps it to a code and, at most, the JSON
 * path of the member that failed (for example `accounts.2.credential`), which is the account's own
 * metadata and never its value. This is why a JSON syntax error from a secret-bearing file is
 * replaced by "not JSON" instead of the platform's message: V8 echoes a snippet of the input in
 * some of its parse errors.
 */

/** Why a `gray-assistant` command stopped. */
export type RelayKitErrorCode =
  | "usage"
  | "io"
  | "invalid_key_file"
  | "unsafe_key_file"
  | "invalid_version"
  | "invalid_module"
  | "invalid_templates"
  | "invalid_accounts"
  | "invalid_token"
  | "invalid_policy_bundle"
  | "invalid_verified_report"
  | "report_unverified"
  | "report_unpinned"
  | "report_stale"
  | "report_tampered"
  | "report_origin_mismatch"
  | "tls_spki_mismatch"
  /** Gray's entry answered the tunnel route (`/v1/peer/tunnel/<relay>`) with a refusal instead of opening it. */
  | "tunnel_refused"
  | "duplicate_replica"
  | "invalid_envelope"
  | "invalid_scheduler_config"
  | "invalid_source_config"
  | "source_unreachable"
  | "source_unauthorized"
  | "source_not_found"
  | "source_bad_response"
  | "source_shape_changed"
  | "source_unsupported"
  | "attestation_failed"
  | "upload_failed"
  | "unsupported_document"
  | "relay_connector"
  | "relay_policy"
  /** The relay's contract answered, and the answer refuses the step (wrong code, chain, guardian; not effective; paused). */
  | "chain_refused"
  /** An RPC endpoint of the relay's chain could not be read. */
  | "chain_unreachable"
  /** The two RPC endpoints answered the same question differently. */
  | "chain_disagreement"
  /** The two endpoints' latest blocks are too far apart, or the block both have is too old, to read the chain as it is now. */
  | "chain_stale"
  /** A chain transaction was broadcast (or attempted), but the two RPC endpoints have not agreed on the target state at the latest block. */
  | "chain_unconfirmed"
  /** The two RPC endpoints agree the target state is active at the latest block, but the command exited before both agreed at the finalized block. */
  | "chain_head_agreed_not_finalized"
  /** The command was interrupted by a signal (SIGINT / SIGTERM) before anything was broadcast. */
  | "interrupted";

/** An error the CLI prints as `gray-assistant: <code>[: <detail>]`, never with a secret in it. */
export class RelayKitError extends Error {
  override readonly name = "RelayKitError";
  readonly code: RelayKitErrorCode;
  /** A safe member path or fixed sentence; never a value read from a secret-bearing file. */
  readonly detail: string | null;

  constructor(code: RelayKitErrorCode, detail: string | null = null) {
    super(detail === null ? `relay-kit/${code}` : `relay-kit/${code}: ${detail}`);
    this.code = code;
    this.detail = detail;
  }
}

/** Whether an error is one this package produced (and may print). */
export function isRelayKitError(error: unknown): error is RelayKitError {
  return error instanceof RelayKitError;
}

/** The exit code a `RelayKitError` maps to: usage and I/O are 2, unconfirmed chain broadcast is 3, head-agreed before finality is 4, pre-broadcast interrupt is 130, every other refusal is 1. */
export function exitCodeFor(error: RelayKitError): number {
  if (error.code === "usage" || error.code === "io") return 2;
  if (error.code === "chain_unconfirmed") return 3;
  if (error.code === "chain_head_agreed_not_finalized") return 4;
  if (error.code === "interrupted") return 130;
  return 1;
}
