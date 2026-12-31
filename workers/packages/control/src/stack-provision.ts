import { parsePlain } from "@gray/json";
import semver from "semver";
import { z } from "zod";
import { LANE_RELAY_ID_PATTERN } from "./endpoint.ts";
import { PEER_TUNNEL_PATH, STACK_IMAGE_STANDARD_PATTERN, STACK_KMS_CA_PUBKEY_PATTERN } from "./stack.ts";
import {
  ALERT_CLOSED_NO_VM,
  ALERT_CLOSED_PAUSED,
  BOOT_EVENTS,
  BOOT_FAILURE_CLASSES,
  DEPLOYMENT_STATES,
  failedVmRecoveryActionOf,
  isOfferRouteIssueReason,
  KIT_RUN,
  kitRun,
  LEASE_EXPIRED_FIX,
  LEASE_OVERDUE_FIX,
  NO_PRICED_MODEL,
  OFFER_ROUTE_ISSUE_REASONS,
  offerRouteIssueOf,
  offerRouteIssueTitle,
  PROVISION_ENV_SOURCES,
  PROVISION_KINDS,
  PROVISION_OP_STATES,
  RELAY_ALERT_KINDS,
  RELAY_ALERT_REQUIRED_KINDS,
  RELAY_RELEASE_NOTICE_KINDS,
  RELEASE_MOVE_BLOCKS,
  RELEASE_MOVE_STOPPED,
  TOKEN_SERVICE_CODES,
  WATCH_END_DETAILS,
  VM_APPROVED_FIX,
  VM_APPROVED_TITLE,
  VM_NOT_RENEWED_FAILED_ERROR,
  VM_NOT_RENEWED_FAILED_REASON,
  VM_RECLAIMED_FIX,
  VM_REFUSED_FIX,
  VM_REFUSED_TITLE,
  VM_RECLAIMED_KEPT,
  VM_NOTE_MAX_CHARS,
  VM_NOTE_RULE,
  vmNoteAccepted,
  type OfferRouteIssue,
  type OfferRouteIssueReason,
  type ReleaseMoveBlock,
  type RelayReleaseNoticeKind,
  type BootEvent,
  type BootFailureClass,
  type DeploymentState,
  type FailedVmRecoveryAction,
  type FailedVmRecoveryBilling,
  type ProvisionEnvSource,
  type ProvisionEnvValue,
  type ProvisionKind,
  type ProvisionOpState,
  type RelayAlertKind,
  type TokenServiceCode,
  type WatchEndDetail,
} from "./stack-provision-words.ts";

/**
 * The relay-stack provisioner's shared words (docs/relay-stack-provisioner.md): what gray-console stores and shows and
 * what gray-provisioner does and reads, so neither can drift from the other. Pure: no I/O, no clock except the
 * arguments, no randomness. A subpath export (`@gray/control/stack-provision`).
 *
 * - the operations (P5): Deploy, Restart, Delete, their steps in order, and their states;
 * - the release profile (P4): the measured app-compose Gray's operators publish, the env names it takes and where each
 *   value comes from, and the bridge key id template;
 * - the boot timeline (P8): the fixed serial status lines of the measured pre-launch and of dstack's compose service,
 *   as closed words, never the line's text;
 * - what a failure means for the relay in plain words, with the fix (P9);
 * - the containers' state as the guest agent reports it, and the crash-loop rule (P8);
 * - the relay alerts (P10).
 */

// The closed word lists, from a file that imports nothing (stack-provision-words.ts), so the console's contract and the
// frontend's tests that read it take them without this package's dependencies.
export {
  ALERT_CLOSED_NO_VM,
  ALERT_CLOSED_PAUSED,
  BOOT_EVENTS,
  BOOT_FAILURE_CLASSES,
  DEPLOYMENT_STATES,
  failedVmRecoveryActionOf,
  isOfferRouteIssueReason,
  KIT_RUN,
  kitRun,
  LEASE_EXPIRED_FIX,
  LEASE_OVERDUE_FIX,
  NO_PRICED_MODEL,
  OFFER_ROUTE_ISSUE_REASONS,
  offerRouteIssueOf,
  offerRouteIssueTitle,
  PROVISION_ENV_SOURCES,
  PROVISION_KINDS,
  PROVISION_OP_STATES,
  RELAY_ALERT_KINDS,
  RELAY_ALERT_REQUIRED_KINDS,
  RELAY_RELEASE_NOTICE_KINDS,
  RELEASE_MOVE_BLOCKS,
  RELEASE_MOVE_STOPPED,
  TOKEN_SERVICE_CODES,
  WATCH_END_DETAILS,
  VM_APPROVED_FIX,
  VM_APPROVED_TITLE,
  VM_NOT_RENEWED_FAILED_ERROR,
  VM_NOT_RENEWED_FAILED_REASON,
  VM_RECLAIMED_FIX,
  VM_REFUSED_FIX,
  VM_REFUSED_TITLE,
  VM_RECLAIMED_KEPT,
  VM_NOTE_MAX_CHARS,
  VM_NOTE_RULE,
  vmNoteAccepted,
  type OfferRouteIssue,
  type OfferRouteIssueReason,
  type ReleaseMoveBlock,
  type RelayReleaseNoticeKind,
  type BootEvent,
  type BootFailureClass,
  type DeploymentState,
  type FailedVmRecoveryAction,
  type FailedVmRecoveryBilling,
  type ProvisionEnvSource,
  type ProvisionEnvValue,
  type ProvisionKind,
  type ProvisionOpState,
  type RelayAlertKind,
  type TokenServiceCode,
  type WatchEndDetail,
};
export {
  ALL_PROVISION_STEPS,
  DEPLOYMENT_BILLING_STATUSES,
  PHASE2_DEPLOY_STEPS,
  PHASE2_ROLLOUT_STEPS,
  PHASE2_UPGRADE_STEPS,
  PROVISION_STEPS,
  provisionPlaceOf,
  provisionStepsCounted,
  provisionStepsOf,
  RETIRED_PROVISION_STEP_WORDS,
  VM_BILLING_STATUSES,
  type DeploymentBillingStatus,
  type ProvisionStep,
  type VmBillingStatus,
} from "./stack-provision-words.ts";

// ------------------------------------------------------------------------------------------------- operations (P5)

// The steps of each kind, their place and their words are closed word lists too: stack-provision-words.ts, re-exported
// above.

// ------------------------------------------------------------------------------------------------- release profile (P4)

/** dstack's env name rule (the compose's `allowed_envs`). */
export const PROVISION_ENV_NAME = /^[A-Z_][A-Z0-9_]{0,63}$/;
/** A Phala identifier (`tdx.large`, `dstack-0.6.1`): phala-deploy.mjs's `phalaToken`. */
export const PHALA_TOKEN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/**
 * A Phala KMS id (`kms_qaj3xMeb`), the selector `POST /cvms/provision` takes since 2026-11-07, when it began refusing
 * `node_id` and `teepod_id` (docs.phala.com/api-reference/cvms/provision-dstack-app.md; docs/relay-stack-provisioner.md).
 * `phala-deploy.mjs nodes` prints each KMS's id beside its slug and ca_pubkey.
 */
export const PHALA_KMS_ID = /^kms_[A-Za-z0-9]{1,64}$/;
/** The largest app-compose a profile carries: the c4 stack compose was 38 KiB. */
export const PROFILE_COMPOSE_MAX_BYTES = 256 * 1024;
/**
 * Template placeholders: the relay's DNS label, the dstack app id, and the VM's bridge key (the first 16 hex digits of
 * its Ed25519 public key). A release whose entrypoint names its bridge key `app-<app id>-<key>` (docs/design/relay-zero-
 * downtime.md) has the template `app-{app_id}-{key}`; one before it, `app-{app_id}`.
 */
export const TEMPLATE_PLACEHOLDERS = ["{relay}", "{app_id}", "{key}"] as const;

// A literal may be empty: the release's stack compose names ACME_EAB_KID / ACME_EAB_HMAC_KEY, and empty values are how a
// VM orders its certificate from Let's Encrypt rather than Google Trust Services (deploy/tee/release/README.md).
const envValue = z.union([z.enum(PROVISION_ENV_SOURCES), z.object({ literal: z.string().max(2048).regex(/^[!-~]*$/) }).strict()]);

/** A profile as an operator publishes it (`POST /api/v1/ops/lane-stack-profiles`). */
export const releaseProfileInputSchema = z
  .object({
    /** Null: every relay without one of its own (one measured compose per Gray release); set: that relay's own compose. */
    relay_id: z.string().regex(LANE_RELAY_ID_PATTERN).nullable(),
    /** The exact app-compose bytes Phala measures (`app-compose.mjs --layout stack --target phala`). */
    app_compose: z.string().min(1),
    env: z.record(z.string().regex(PROVISION_ENV_NAME), envValue),
    /** The VM's bridge key id: a literal, or with `{app_id}` / `{relay}` / `{key}`. */
    lane_key_id: z.string().min(1).max(128),
    instance_type: z.string().regex(PHALA_TOKEN),
    image_os: z.string().regex(PHALA_TOKEN),
    /**
     * The KMS Phala provisions the VM on (`PHALA_KMS_ID`): the one whose ca_pubkey is the compose's `key_provider_id`.
     * The provisioner checks the landed KMS's CA against the compose, so a wrong id refuses before a VM is made.
     */
    kms_id: z.string().regex(PHALA_KMS_ID),
    /**
     * 1 (the default): Phala's own KMS and the token service. 2 (docs/design/relay-no-always-on-host.md 13.11 P5a): an
     * on-chain KMS of the relays' chain under the relay's own contract; the compose names the KMS lease (lane's
     * LANE_KMS_URL, `app-compose.mjs --kms-url`), `kms_id` is one of the console's RELAY_CHAIN_KMS_IDS and
     * `os_image_hash` is set. A scope has one current profile per phase.
     */
    phase: z.union([z.literal(1), z.literal(2)]).optional(),
    /** Phase 2: the OS image hash the VMs measure (Phala's `os_image_hash` for `image_os`), 64 lower hex, no 0x. */
    os_image_hash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
    /** Optional minimum relay integration standard (`<major>.<minor>`) a relay's container image must meet before a release move proceeds. */
    min_standard: z.string().regex(STACK_IMAGE_STANDARD_PATTERN).nullable().optional(),
    /** Optional minimum gray-assistant semver a relay must run before a release move proceeds. */
    min_kit: z
      .string()
      .min(5)
      .max(80)
      .refine((v) => !/\s/.test(v) && semver.valid(v) !== null, { message: "a kit version is strict semver" })
      .nullable()
      .optional(),
    reason: z.string(),
  })
  .strict();
export type ReleaseProfileInput = z.infer<typeof releaseProfileInputSchema>;

/** What the profile's app-compose must hold for the provisioner (phala-deploy.mjs `readAppCompose`). */
export interface ProfileCompose {
  readonly allowedEnvs: readonly string[];
  readonly keyProviderId: string;
  readonly name: string | null;
}

export class ProfileProblem extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProfileProblem";
  }
}

/**
 * The checks the console makes before it stores a profile (the provisioner repeats the canonical-hash check, which
 * needs dstack's own hash function, before anything is sent): a JSON object with a docker compose, a measured
 * pre-launch script, a non-empty `allowed_envs` whose names the env map covers exactly, a KMS CA key as its
 * `key_provider_id`, none of the members Phala refuses, and a template that expands to a key id.
 */
export function checkProfile(input: ReleaseProfileInput): ProfileCompose {
  if (new TextEncoder().encode(input.app_compose).length > PROFILE_COMPOSE_MAX_BYTES) throw new ProfileProblem(`The app-compose is larger than ${PROFILE_COMPOSE_MAX_BYTES} bytes.`);
  let app: unknown;
  try {
    app = parsePlain(input.app_compose);
  } catch {
    throw new ProfileProblem("The app-compose is not JSON.");
  }
  if (app === null || typeof app !== "object" || Array.isArray(app)) throw new ProfileProblem("The app-compose is not a JSON object.");
  const a = app as Record<string, unknown>;
  if (typeof a.docker_compose_file !== "string" || a.docker_compose_file === "") throw new ProfileProblem("The app-compose has no docker_compose_file.");
  if (typeof a.pre_launch_script !== "string" || a.pre_launch_script.trim() === "") throw new ProfileProblem("The app-compose has no measured pre_launch_script.");
  if (!Array.isArray(a.allowed_envs) || a.allowed_envs.length === 0 || !a.allowed_envs.every((n) => typeof n === "string" && PROVISION_ENV_NAME.test(n))) {
    throw new ProfileProblem("The app-compose has no allowed_envs list of env names.");
  }
  const allowed = a.allowed_envs as string[];
  if (new Set(allowed).size !== allowed.length) throw new ProfileProblem("The app-compose's allowed_envs names one name twice.");
  const requirements = a.requirements;
  if ((requirements !== null && typeof requirements === "object" && Object.hasOwn(requirements, "platforms")) || Object.hasOwn(a, "storage_discard")) {
    throw new ProfileProblem("The app-compose still carries requirements.platforms or storage_discard, which Phala refuses: render it with --target phala.");
  }
  const kms = typeof a.key_provider_id === "string" ? a.key_provider_id.replace(/^0x/i, "").toLowerCase() : "";
  if (!STACK_KMS_CA_PUBKEY_PATTERN.test(kms)) throw new ProfileProblem("The app-compose's key_provider_id is not a KMS CA public key: render it with --kms-ca-pubkey.");
  const names = Object.keys(input.env);
  const missing = allowed.filter((n) => !names.includes(n));
  const extra = names.filter((n) => !allowed.includes(n));
  if (missing.length > 0 || extra.length > 0) {
    throw new ProfileProblem(`The env map must name exactly the app-compose's allowed_envs (${allowed.join(", ")})${missing.length > 0 ? `; missing ${missing.join(", ")}` : ""}${extra.length > 0 ? `; not allowed ${extra.join(", ")}` : ""}.`);
  }
  const sample = { relay: "relay-label", appId: "0".repeat(40), key: "0".repeat(16) };
  if (expandTemplate(input.lane_key_id, sample) === null || !/^[A-Za-z0-9._-]{1,64}$/.test(expandTemplate(input.lane_key_id, sample)!)) {
    throw new ProfileProblem("The bridge key id template must expand to 1 to 64 letters, digits, '.', '_' or '-'.");
  }
  return { allowedEnvs: allowed, keyProviderId: kms, name: typeof a.name === "string" ? a.name : null };
}

/**
 * `template` with its placeholders filled; null when it holds a brace that is not one of them, or `{key}` without a key
 * to fill it with.
 */
export function expandTemplate(template: string, values: { readonly relay: string; readonly appId: string; readonly key?: string }): string | null {
  let out = template.replaceAll("{relay}", values.relay).replaceAll("{app_id}", values.appId);
  if (values.key !== undefined) out = out.replaceAll("{key}", values.key);
  return /[{}]/.test(out) ? null : out;
}

/** Whether a bridge key id template names each VM's own key (`{key}`): only then may two instances of one app run. */
export function templateNamesKey(template: string): boolean {
  return template.includes("{key}");
}

/** The `{key}` of a bridge key id: the first 16 hex digits of the VM's Ed25519 bridge public key (64 hex). */
export function bridgeKeyTag(publicKeyHex: string): string {
  return publicKeyHex.toLowerCase().slice(0, 16);
}

/** A lower-case DNS name of labels of 1 to 63 letters, digits and inner hyphens, at most 253 characters. */
export function validHostname(name: string): boolean {
  if (name.length > 253) return false;
  const labels = name.split(".");
  return labels.length >= 2 && labels.every((l) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(l));
}

/**
 * The relay's DNS label for `{relay}`: its id when that is already a DNS label, else `r-` and the first 16 hex digits
 * of the id's SHA-256 (a relay id may hold `.`, `_`, `:` and capitals, which a hostname label cannot).
 */
export async function relayLabel(relayId: string): Promise<string> {
  if (/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(relayId)) return relayId;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(relayId)));
  return `r-${Array.from(digest.subarray(0, 8), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

// ------------------------------------------------------------------------------------------------- the boot timeline (P8)

/** pre-launch.stack.sh's status labels and their words (a label the table lacks is `prelaunch_other`, its text dropped). */
export const PRELAUNCH_STATUS: Readonly<Record<string, BootEvent>> = {
  "certificate directory ready": "prelaunch_cert_dir",
  "runtime state on tmpfs": "prelaunch_tmpfs",
  "relay bridges closed to the host": "prelaunch_bridges_closed",
  "Gray images pulled": "prelaunch_gray_images",
  "pull-token challenge received": "prelaunch_challenge",
  "quote taken": "prelaunch_quote",
  "pull token received": "prelaunch_token",
  "registry login done": "prelaunch_registry_login",
  "relay image pulled": "prelaunch_relay_image",
  "relay image declares no volume": "prelaunch_no_volume",
  "registry credential deleted": "prelaunch_credential_deleted",
  sealed: "prelaunch_sealed",
  // life/image (S51, S54): the relay identity and the relay's own image checked at boot.
  "relay identity measured": "prelaunch_identity",
  "relay image signature verified": "prelaunch_image_signature",
  "relay image in its slot": "prelaunch_image_slot",
  "relay image measured": "prelaunch_image_measured",
  // life/image's bounded token-service retry (S51a): one line per unanswered attempt, no value in it.
  "pull-token service not answering, retrying": "prelaunch_token_retry",
  // P2d: a phase-2 boot (no token service): Gray's copy or share retried, the boot box opened and its designation
  // checked, or the empty slot in place (`no boot box to run (<reason>): the empty slot` is read with its reason below).
  "boot box copy or share unavailable, retrying": "prelaunch_boot_box_retry",
  "boot box opened": "prelaunch_boot_box",
  "designation signature verified": "prelaunch_designation_signature",
  "empty slot in the relay's slot": "prelaunch_empty_slot",
  // Review 1109b design #2: the designated image's login or pull tried again, or an image the boot cannot run, which
  // boots the empty slot to wait for the relay's repair.
  "relay registry login refused, retrying": "prelaunch_relay_image_retry",
  "relay image pull failed, retrying": "prelaunch_relay_image_retry",
  "relay image cannot run (registry_login_failed): the empty slot, waiting for a repair": "prelaunch_relay_image_unusable",
  "relay image cannot run (image_pull_failed): the empty slot, waiting for a repair": "prelaunch_relay_image_unusable",
  "relay image cannot run (image_declares_volume): the empty slot, waiting for a repair": "prelaunch_relay_image_unusable",
  "already sealed in this boot; resuming containers": "prelaunch_sealed",
};

/** P2d: why a phase-2 boot runs the empty slot (pre-launch.stack.sh's closed list; the helper's EMPTY_SLOT_REASONS). */
export const PRELAUNCH_EMPTY_SLOT_REASONS = [
  "no_boot_box",
  "boot_box_missing",
  "boot_box_rolled_back",
  "boot_box_unopened",
  "boot_box_invalid",
  "designation_refused",
  "share_refused",
] as const;

/** pre-launch.stack.sh's failure labels (`gray-prelaunch: FAILED: <label>`), each with its class. */
export const PRELAUNCH_FAILURES: Readonly<Record<string, BootFailureClass>> = {
  "the pull-token challenge request": "token_service",
  "the pull-token challenge response": "token_service",
  "the pull-token request": "token_service",
  // life/image's bounded wait (S51a): the token service never answered within the boot's wait, which the provisioner
  // waits out with its restarts (PROVISION_TOKEN_RESTARTS); the other two are the script's own (a test seam, sleep).
  "the relay token service did not answer in time": "token_service",
  "the token wait is not whole seconds": "gray_platform",
  "waiting for the relay token service": "gray_platform",
  "waiting for the relay registry": "gray_platform",
  "removing the relay image that cannot run": "gray_platform",
  "opening the pull-token envelope": "token_service",
  "the registry login": "relay_registry",
  "pulling the relay image": "relay_registry",
  "deleting the registry credential": "gray_platform",
  "the relay image declares a volume": "relay_image",
  "the relay image in the pull-token answer": "relay_image",
  "the relay image signature": "relay_image",
  "tagging the relay image into its slot": "gray_platform",
  "measuring the relay image": "gray_platform",
  "the relay identity in the encrypted env": "gray_platform",
  "measuring the relay identity": "gray_platform",
  "the Gray registry login": "gray_registry",
  "the Gray registry credential is incomplete": "gray_registry",
  "pulling Gray's images": "gray_registry",
  "deleting the Gray registry login": "gray_platform",
  "reading Gray's images from the compose": "gray_platform",
  "reading x-gray-relay from the compose": "gray_platform",
  "taking the quote": "gray_platform",
  "computing report_data": "gray_platform",
  "making the pull key": "gray_platform",
  "deleting the pull key": "gray_platform",
  "making the work directory": "gray_platform",
  "removing the work directory": "gray_platform",
  "sealing pre-launch": "gray_platform",
  "stopping docker and containerd": "gray_platform",
  "starting containerd and docker": "gray_platform",
  "docker is not on the expected root and driver": "gray_platform",
  "preparing the certificate directory": "gray_platform",
  "mounting a tmpfs over a runtime directory": "gray_platform",
  "a runtime directory is not on tmpfs": "gray_platform",
  "binding the persistent directory": "gray_platform",
  "closing the relay bridges to the host": "gray_platform",
  "app-compose.json or the compose file is missing": "gray_platform",
  "a required tool is missing": "gray_platform",
  "/run is not on tmpfs": "gray_platform",
  // P2d: a phase-2 boot. The helper and the empty slot are Gray's; a designation pre-launch refuses itself is the image's.
  "the relay's data-disk directory": "gray_platform",
  "the boot box helper's inputs": "gray_platform",
  "the boot box helper's directory": "gray_platform",
  "the boot box helper": "gray_platform",
  "the boot box helper's answer": "gray_platform",
  "Gray's boot box copy or share did not answer in time": "gray_platform",
  "waiting for Gray's boot box copy or share": "gray_platform",
  "the designation in the boot box": "relay_image",
  "the designation signature": "relay_image",
  "preparing the empty slot": "gray_platform",
  "importing the empty slot": "gray_platform",
  "removing the empty slot's source container": "gray_platform",
  "the empty slot is not gray-idle alone": "gray_platform",
  "deleting the work directory": "gray_platform",
  // Same-boot pre-launch resume / dirty-RTMR3 fail-closed checks.
  "reading pre-launch measurements": "gray_platform",
  "pre-launch measurements are inconsistent": "gray_platform",
  "the sealed boot marker is missing or invalid": "gray_platform",
  "writing the sealed marker": "gray_platform",
  "the relay identity does not match the sealed boot": "gray_platform",
  "the persistent directory is missing": "gray_platform",
  "a required image is missing on resume": "gray_platform",
  "the relay slot does not match the sealed boot": "gray_platform",
  "resetting the isolation check": "gray_platform",
};

/**
 * The stack compose's services (deploy/tee/compose.stack.yaml) whose container lines the timeline keeps. `acme` is a
 * release before D133, which ran gray-acme as its own one-shot service; since D133 it runs inside `lane`.
 */
const CONTAINER_EVENTS: Readonly<Record<string, { readonly started: BootEvent; readonly exited?: BootEvent }>> = {
  egress: { started: "egress_started" },
  acme: { started: "acme_started", exited: "acme_exited" },
  lane: { started: "lane_started" },
  "isolation-check": { started: "isolation_check_started", exited: "isolation_check_exited" },
  relay: { started: "relay_started" },
};

/** One event read from the serial console: its word, the seconds since the kernel started, and a failure's class. */
export interface SerialEvent {
  readonly event: BootEvent;
  /** Seconds since the kernel started (the line's own stamp), or null for a line without one. */
  readonly uptimeS: number | null;
  readonly failure: BootFailureClass | null;
  /** For `prelaunch_failed`: the failure label as one of PRELAUNCH_FAILURES' keys, else null (never other text). */
  readonly step: string | null;
  /**
   * The relay token service's code a line names (`prelaunch_token_held`, and `prelaunch_failed` of class
   * `token_refused`): one of TOKEN_SERVICE_CODES, `other` for a code the list lacks, null for every other event.
   */
  readonly code: TokenServiceCode | "other" | null;
}

const STAMP = /^\[\s*(\d+)\.(\d+)\]\s/;
const KERNEL_FIRST = /^\[\s*0\.0+\]\s+Command line:/;
const PRELAUNCH = /\bgray-prelaunch: (FAILED: )?(.+)$/;
const CONTAINER = /^\s*Container (\S+)\s+(Started|Exited|Error)\s*$/;
/** pre-launch's wait on a token-service answer of 5xx or 429 that named a code (S51a): one line per attempt. */
const HELD = /^pull-token service held the boot \(([a-z0-9_]{1,64})\), retrying$/;
/** A failure label with the token service's refusal code after it: `the pull-token request (release_rejected)`. */
const REFUSED = /^(.+) \(([a-z0-9_]{1,64})\)$/;
/** P2d: a phase-2 boot with no boot box to run, and why (PRELAUNCH_EMPTY_SLOT_REASONS). */
const NO_BOOT_BOX = /^no boot box to run \(([a-z_]{1,64})\): the empty slot$/;

/** A code a line names, as a closed word: one of TOKEN_SERVICE_CODES, else `other` (its text dropped). */
export function tokenServiceCodeOf(text: string): TokenServiceCode | "other" {
  return (TOKEN_SERVICE_CODES as readonly string[]).includes(text) ? (text as TokenServiceCode) : "other";
}

/** Prefix of a synthetic boot_id for a reboot no provisioner operation started (direct Phala restart or host reboot). */
export const UNOWNED_BOOT_PREFIX = "ext_";

/**
 * The first positive kernel-timestamped line of the latest boot in `serial` (after the last `KERNEL_FIRST` line),
 * used to derive a deterministic synthetic boot_id that stays stable as later lines of the same boot arrive and
 * differs across boots by kernel microsecond timing. Null when no boot start or stamped line is in view.
 */
export function serialBootAnchor(serial: string): string | null {
  const lines = serial.split(/\r?\n/);
  let start = -1;
  for (let i = 0; i < lines.length; i++) if (KERNEL_FIRST.test(lines[i]!)) start = i;
  if (start < 0) return null;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]!;
    const stamp = STAMP.exec(line);
    if (stamp === null) continue;
    const uptime = Number(stamp[1]) + Number(`0.${stamp[2]}`);
    if (uptime > 0) return line.trim();
  }
  return null;
}

const CONTAINER_UPTIME_UNIT_MS: Readonly<Record<string, number>> = {
  second: 1_000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 7 * 86_400_000,
  month: 30 * 86_400_000,
  year: 365 * 86_400_000,
};

function parseContainerUptimeBounds(status: string): { readonly approxMs: number; readonly maxMs: number } | null {
  const clean = status.trim().replace(/(?:\s*\([^)]*\))+\s*$/, "");
  if (!/^Up\s+/i.test(clean)) return null;
  const rest = clean.replace(/^Up\s+/i, "").trim();
  if (/^less than a second$/i.test(rest)) return { approxMs: 1_000, maxMs: 1_000 };
  if (/^about a minute$/i.test(rest)) return { approxMs: 60_000, maxMs: 90_000 };
  if (/^about an hour$/i.test(rest)) return { approxMs: 3_600_000, maxMs: 5_400_000 };
  const match = /^(\d+)\s+(second|minute|hour|day|week|month|year)s?$/i.exec(rest);
  if (match === null) return null;
  const count = Number(match[1]);
  const factor = CONTAINER_UPTIME_UNIT_MS[match[2]!.toLowerCase()];
  if (!Number.isSafeInteger(count) || factor === undefined) return null;
  const approxMs = count * factor;
  const maxMs = (count + 1) * factor;
  return Number.isSafeInteger(approxMs) && Number.isSafeInteger(maxMs) ? { approxMs, maxMs } : null;
}

/**
 * Parses Docker's human-readable `Up ...` container status string from Phala's composition response into approximate
 * uptime in milliseconds (e.g. `Up 42 seconds`, `Up About a minute`, `Up 3 hours (healthy)`). Null for non-running
 * or unrecognized strings.
 */
export function parseContainerUptimeMs(status: string): number | null {
  return parseContainerUptimeBounds(status)?.approxMs ?? null;
}

/**
 * Inclusive upper bound in milliseconds for Docker's coarse `HumanDuration` container status string (e.g. `Up 2 hours`
 * covers up to 3 hours, `Up About an hour` covers up to 90 minutes). Used to avoid false-positive reboot detection on
 * long-running containers whose truncated display lags real uptime.
 */
export function parseContainerUptimeMaxMs(status: string): number | null {
  return parseContainerUptimeBounds(status)?.maxMs ?? null;
}

/**
 * The events of the latest boot in `serial` (Phala's serial log of the CVM, plain text): the lines after the last
 * kernel start (all of them when none is in view), each mapped to a closed word; any other line is skipped and no
 * line's text is kept. The compose
 * project name is the measured compose's (`gray-lane`), so a container line names `gray-lane-<service>-1`.
 */
export function bootEventsOf(serial: string): SerialEvent[] {
  const lines = serial.split(/\r?\n/);
  let start = -1;
  for (let i = 0; i < lines.length; i++) if (KERNEL_FIRST.test(lines[i]!)) start = i;
  // Without the kernel's first line in view (a long boot past the lines read), the lines read are the boot's tail.
  const out: SerialEvent[] = start < 0 ? [] : [{ event: "kernel_started", uptimeS: 0, failure: null, step: null, code: null }];
  const seen = new Set<string>(start < 0 ? [] : ["kernel_started"]);
  const add = (e: SerialEvent, key: string = e.event): void => {
    if (seen.has(key)) return;
    seen.add(key);
    out.push(e);
  };
  for (const line of lines.slice(start + 1)) {
    const stamp = STAMP.exec(line);
    const uptimeS = stamp === null ? null : Number(stamp[1]) + Number(`0.${stamp[2]}`);
    const body = stamp === null ? line : line.slice(stamp[0].length);
    const pre = PRELAUNCH.exec(body);
    if (pre !== null) {
      const label = pre[2]!.trim();
      if (pre[1] !== undefined) {
        const refused = REFUSED.exec(label);
        const base = refused !== null && PRELAUNCH_FAILURES[refused[1]!] !== undefined ? refused[1]! : label;
        const cls = PRELAUNCH_FAILURES[base];
        if (refused !== null && cls !== undefined) add({ event: "prelaunch_failed", uptimeS, failure: "token_refused", step: base, code: tokenServiceCodeOf(refused[2]!) });
        else add({ event: "prelaunch_failed", uptimeS, failure: cls ?? "gray_platform", step: cls === undefined ? null : label, code: null });
        continue;
      }
      const empty = NO_BOOT_BOX.exec(label);
      if (empty !== null) {
        // The reason, as a closed word in `step` (a reason the list lacks is `other`).
        const reason = (PRELAUNCH_EMPTY_SLOT_REASONS as readonly string[]).includes(empty[1]!) ? empty[1]! : "other";
        add({ event: "prelaunch_no_boot_box", uptimeS, failure: null, step: reason, code: null });
        continue;
      }
      const held = HELD.exec(label);
      if (held !== null) {
        // A boot held by its token service prints a line per attempt; the latest names what holds it now (the relay may
        // have fixed one cause and met the next), so it replaces the earlier one.
        const event: SerialEvent = { event: "prelaunch_token_held", uptimeS, failure: null, step: null, code: tokenServiceCodeOf(held[1]!) };
        const at = out.findIndex((e) => e.event === "prelaunch_token_held");
        if (at < 0) add(event);
        else out[at] = event;
        continue;
      }
      add({ event: PRELAUNCH_STATUS[label] ?? "prelaunch_other", uptimeS, failure: null, step: null, code: null }, PRELAUNCH_STATUS[label] ?? `other:${label}`);
      continue;
    }
    // dstack-util prints compose's own lines after its `dstack-util[<pid>]:` prefix.
    const after = body.replace(/^dstack-util\[\d+\]:/, "");
    const container = CONTAINER.exec(after);
    if (container !== null) {
      const match = /^gray-lane-(.+)-\d+$/.exec(container[1]!);
      const service = match === null ? undefined : CONTAINER_EVENTS[match[1]!];
      if (service === undefined) continue;
      if (container[2] === "Started") add({ event: service.started, uptimeS, failure: null, step: null, code: null });
      else if (service.exited !== undefined) add({ event: service.exited, uptimeS, failure: null, step: null, code: null });
      continue;
    }
    if (/Finished app-compose\.service\b/.test(body)) add({ event: "compose_finished", uptimeS, failure: null, step: null, code: null });
    else if (/Failed to start app-compose\.service\b/.test(body)) add({ event: "compose_failed", uptimeS, failure: "gray_platform", step: null, code: null });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------- plain words (P9)

/** What a failed step or boot means for the relay: the title the panel shows, the fix, and whose side it is on. */
export interface FailureWords {
  readonly title: string;
  readonly fix: string;
  /** Gray's own problem: Gray's operators were alerted and the relay waits; the relay's: Retry after the fix. */
  readonly side: "relay" | "gray";
  /**
   * The fix as an agent reads it (the setup API, an apply's refusal): one complete sentence with the command to run,
   * where `fix` is the panel's, which shows the release, the command and the pairing as parts of their own. Absent:
   * `fix` serves both.
   */
  readonly agent?: string;
}

export const BOOT_FAILURE_WORDS: Readonly<Record<BootFailureClass, FailureWords>> = {
  token_service: {
    title: "Your VM could not get its pull token from your token service.",
    fix: "Check that gray-assistant is running and that its token URL answers from the internet (gray-assistant doctor), then retry the boot.",
    side: "relay",
  },
  // The code's own words (TOKEN_SERVICE_CODE_WORDS) replace these whenever the boot event names a known code.
  token_refused: {
    title: "Your token service refused this boot.",
    fix: "gray-assistant's log names the refusal (pull_token_refused); fix what it names, then retry the boot.",
    side: "relay",
  },
  relay_registry: {
    title: "Your VM could not pull your image from your registry.",
    fix: "Check your registry token (gray-assistant doctor) and that the image digest you chose exists, then retry the boot.",
    side: "relay",
  },
  relay_image: {
    title: "Your VM refused the image you named.",
    fix: "Check gray-assistant stack status: the current image must be one of stack.relay_images, signed by your deployment key, and declare no VOLUME (the integration standard, section 5). Roll out a fixed image, then retry the boot.",
    side: "relay",
  },
  gray_registry: {
    title: "Your VM could not pull Gray's own images.",
    fix: "This is on Gray's side and Gray's operators have been told. You do not need to do anything; retry once Gray says it is fixed.",
    side: "gray",
  },
  gray_platform: {
    title: "Your VM's start-up check failed on Gray's side.",
    fix: "Gray's operators have been told. Retry the boot; if it fails the same way, wait for Gray.",
    side: "gray",
  },
  timeout: {
    title: "Your VM did not finish starting in time.",
    fix: "Retry the boot. If it stops at the same step again, the timeline shows where.",
    side: "relay",
  },
};

/**
 * A token-service code in plain words: the title says what holds or stopped the boot, `fix` the one action that clears
 * it, `side` whose action it is, `command` the relay's command for it when there is one (shown as a command the
 * operator copies; `<…>` is theirs to fill), and `waits`: whether a boot it holds keeps waiting for the fix (the
 * token service answers it 503, so pre-launch retries and the boot goes on once it is fixed, no restart).
 */
export interface TokenServiceWords extends FailureWords {
  readonly command: string | null;
  readonly waits: boolean;
}

const gray = (title: string, fix = "This is on Gray's side and Gray's operators have been told. You do not need to do anything; retry once Gray says it is fixed."): TokenServiceWords => ({
  title,
  fix,
  side: "gray",
  command: null,
  waits: false,
});

/**
 * The release codes (`release_rejected`, `release_not_accepted` and their OS-image twins) come only from a phase-1 token
 * service: a deployment with no release contract, whose gray-assistant kept a list of the releases it accepted.
 * `releases accept` left the CLI in kit 1.6.10, and a deployment decides releases on its contract now, so the fix is
 * STEP_FAILURE_WORDS.release_not_accepted's: pair again with the current kit, then Deploy. The `*_not_accepted` codes
 * still wait (the token service answers 503 and pre-launch asks again), though no command clears them in place any more.
 */
const phase1ReleaseWords = (title: string, approve: string, waits: boolean): TokenServiceWords => ({
  title,
  fix:
    "Your deployment was paired before release contracts (phase 1), and the current gray-assistant keeps no list of accepted releases: a deployment decides Gray's releases on its contract now. " +
    `Pair gray-assistant again with the current kit and a new code in Settings, under Pairing; the pairing makes the contract and approves the release and OS image it pairs on. Then Deploy. Later ones take effect when your guardian approves them (${approve}, in gray-assistant's kit directory) or when your release delay passes.`,
  side: "relay",
  command: null,
  waits,
});
const APPROVE_RELEASE = "releases approve with the release's compose hash";
const APPROVE_OS_IMAGE = "releases approve with the image's hash and --kind os_image";

export const TOKEN_SERVICE_CODE_WORDS: Readonly<Record<TokenServiceCode, TokenServiceWords>> = {
  method_not_allowed: gray("Your VM's start-up asked your token service the wrong way."),
  request_too_large: gray("Your VM's start-up sent your token service a request it does not take."),
  request_invalid: gray("Your VM's start-up sent your token service a request it does not take."),
  spki_invalid: gray("Your VM's start-up sent your token service a key it does not take."),
  challenge_capacity: {
    title: "Your token service is answering too many boots at once.",
    fix: "The boot asks again by itself. If it keeps happening, check that only your own VM calls your token service.",
    side: "relay",
    command: null,
    waits: true,
  },
  registry_credential_expired: {
    title: "The registry token gray-assistant hands out has expired.",
    fix: "Make a new read-only pull token, put it in stack.registry.password_file, set stack.registry.expires_at and restart gray-assistant. The waiting boot then goes on.",
    side: "relay",
    command: kitRun("doctor"),
    waits: true,
  },
  relay_image_unlisted: {
    title: "This image is not in your relay_images list.",
    fix: "Add it to stack.relay_images and restart gray-assistant, then run gray-assistant stack rollout with it. The waiting boot then goes on.",
    side: "relay",
    command: kitRun("stack rollout <image>"),
    waits: true,
  },
  verifier_busy: {
    title: "Your token service was checking another boot.",
    fix: "The boot asks again by itself; nothing to do.",
    side: "relay",
    command: null,
    waits: true,
  },
  nonce_unknown: {
    title: "Your token service did not know the boot's challenge.",
    fix: "gray-assistant restarted between the boot's two calls. Keep gray-assistant running while the VM starts, then retry the boot.",
    side: "relay",
    command: null,
    waits: false,
  },
  nonce_used: gray("The boot's challenge was used twice.", "Retry the boot. If it happens again, Gray's operators look at it."),
  nonce_expired: {
    title: "The boot's challenge expired before it asked for its token.",
    fix: "Retry the boot. If it happens again, check that gray-assistant's host is not overloaded (gray-assistant doctor).",
    side: "relay",
    command: null,
    waits: false,
  },
  quote_invalid: gray("Your token service could not verify the VM's attestation."),
  tee_not_tdx: gray("Your token service found the VM is not an Intel TDX VM."),
  tcb_not_up_to_date: gray("The VM's host is not on Intel's current security level."),
  event_log_invalid: gray("Your token service could not read the VM's measurements."),
  rtmr3_mismatch: gray("The VM's measurements do not match its attestation."),
  event_log_after_system_ready: gray("The VM asked for its token after its start-up was sealed."),
  stack_identity_missing: gray("The VM did not measure which deployment it serves."),
  stack_identity_invalid: gray("The VM measured an unreadable deployment identity."),
  stack_identity_mismatch: {
    title: "The VM was deployed for another deployment key or token address than gray-assistant has.",
    fix: "If you paired gray-assistant again after Deploy, Deploy again; otherwise check stack.token_url (gray-assistant doctor).",
    side: "relay",
    command: kitRun("doctor"),
    waits: false,
  },
  report_data_mismatch: gray("The VM's attestation is not bound to this boot."),
  compose_hash_mismatch: gray("The VM's start-up document does not match its measurement."),
  release_list_unavailable: {
    title: "gray-assistant cannot read Gray's release list.",
    fix: "Check that gray-assistant's host reaches the internet (gray-assistant doctor, release_list). If it does, the problem is on Gray's side. The waiting boot then goes on.",
    side: "relay",
    command: kitRun("doctor"),
    waits: true,
  },
  compose_not_listed: gray("The VM runs a Gray release your release list does not name."),
  release_rejected: phase1ReleaseWords("You rejected the Gray release this VM runs.", APPROVE_RELEASE, false),
  release_not_accepted: phase1ReleaseWords("This Gray release waits for your acceptance.", APPROVE_RELEASE, true),
  os_image_missing: gray("The VM's OS image is not in Gray's release list."),
  os_image_not_listed: gray("The VM's OS image is not in Gray's release list."),
  os_image_rejected: phase1ReleaseWords("You rejected the VM's OS image.", APPROVE_OS_IMAGE, false),
  os_image_dev: gray("The VM runs a development OS image."),
  os_image_unverified: gray("The VM's OS image could not be verified."),
  os_image_not_accepted: phase1ReleaseWords("The VM's OS image waits for your acceptance.", APPROVE_OS_IMAGE, true),
  os_image_retiring: gray("The VM's OS image is being retired."),
  os_image_measurements: gray("The VM's measurements are not those Gray's release list names."),
  app_id_mismatch: {
    title: "The VM is not the lane instance gray-assistant holds.",
    fix: "gray-assistant takes the instance from Gray after Deploy (gray-assistant doctor, stack_instance); a config with stack.instance \"config\" names it in lane.instances.",
    side: "relay",
    command: kitRun("doctor"),
    waits: false,
  },
  key_provider_mismatch: {
    title: "The VM took its keys from another key service than gray-assistant expects.",
    fix: "gray-assistant takes the instance from Gray after Deploy (gray-assistant doctor, stack_instance); a config with stack.instance \"config\" names it in lane.instances.",
    side: "relay",
    command: kitRun("doctor"),
    waits: false,
  },
  release_not_stack: gray("The VM runs a Gray release that is not for confidential VMs."),
  pre_launch_not_pinned: {
    title: "stack.pre_launch_sha256 in your config pins another start-up script.",
    fix: "Remove stack.pre_launch_sha256 or set it to this release's, restart gray-assistant, then retry the boot.",
    side: "relay",
    command: null,
    waits: false,
  },
  app_compose_refused: gray("Your token service refused the VM's start-up document."),
  issue_record_failed: {
    title: "gray-assistant could not write its pull-token record.",
    fix: "Check the disk and the directory of stack.issue_log on gray-assistant's host. The waiting boot then goes on.",
    side: "relay",
    command: kitRun("doctor"),
    waits: true,
  },
};

/**
 * What moves a kit directory to the published gray-assistant `image`, run in that directory on the relay's host (the
 * console guide §10, "Upgrade"; deploy/relay/GUIDE.en.md section 10). Nothing runs there between commands (phase 2), so
 * the upgrade is the whole step; the relay then pairs again, which records the new kit with the pairing.
 */
export function kitUpgradeCommand(image: string): string {
  return `docker run --rm -v "$PWD:/work" ${image} upgrade --dir /work --image ${image}`;
}

/**
 * The version of a published kit archive from its URL: deploy/relay/kit/publish.sh names every archive
 * `gray-assistant-kit-<version>.tar.gz` and refuses one whose VERSIONS says another kit, so the file name is the version.
 * The kits up to 1.1.1 were published under the program's old name (gray-relay-kit-1.1.1.tar.gz) and stay there.
 * Null when the name is not that form or the version is not semver (node-semver, strict).
 */
export function publishedKitVersionOf(url: string): string | null {
  let name: string;
  try {
    name = new URL(url).pathname.split("/").at(-1) ?? "";
  } catch {
    return null;
  }
  const m = /^gray-(?:assistant|relay)-kit-(.+)\.tar\.gz$/.exec(name);
  return m === null ? null : semver.valid(m[1]!);
}

/** The gray-assistant Gray publishes (RELAY_KIT_URL's kit, LANE_STACK_AGENT_IMAGE's image): what an old relay upgrades to. */
export interface PublishedKitRef {
  readonly version: string;
  readonly image: string;
  readonly url: string;
}

/**
 * `kit_outdated`'s words (docs/design/relay-outbound-only.md decision R10). With the needed kit known:
 * - Gray publishes a kit at or above it: the relay upgrades to exactly that one (`kitUpgradeCommand`, then pairs again
 *   with a new code, the console guide §5 and §10), on its side;
 * - Gray has not published one yet (the published kit is below the minimum, or none is configured): nothing the relay
 *   can do, Deploy waits for Gray, which is Gray's side; it is never told to upgrade to a kit that does not exist.
 * Without it (a failed operation's words, which know neither), the general words.
 */
export function kitOutdatedWords(needed: string | null, published: PublishedKitRef | null): FailureWords {
  const title = "Your gray-assistant is too old for this Gray release.";
  if (needed === null) {
    return { title, fix: "This release's VM has no public address; only a newer gray-assistant reaches it, through Gray's entry. Upgrade gray-assistant to the kit Gray publishes (your VM page names its image), then Deploy.", side: "relay" };
  }
  if (published === null || !kitAtLeast(published.version, needed)) {
    return {
      title: "Gray has not published the gray-assistant this release needs yet.",
      fix: `This release's VM has no public address, and only gray-assistant ${needed} or later reaches it. Gray has not published that gray-assistant yet, so Deploy waits for it; there is nothing to do on your side now.`,
      side: "gray",
    };
  }
  return {
    title,
    fix:
      `This release's VM has no public address; only gray-assistant ${needed} or later reaches it, through Gray's entry. Upgrade to the kit Gray publishes, ${published.version}: ` +
      `on your gray-assistant host, in its kit directory, run ${kitUpgradeCommand(published.image)}, then pair again with a new pairing code in Settings, under Pairing ` +
      `(the signed kit: ${published.url}; the operator guide, section 10 "Limits and updates"). The pairing records the new kit; then Deploy.`,
    side: "relay",
  };
}

/**
 * A gray-assistant command that signs with the relay's guardian key (`releases approve|reject|delay`, `pause`,
 * `unpause`), as a relay runs it in its kit directory. `--config` names the config where the kit's compose mounts the
 * kit directory (relay-kit init.ts: KIT_MOUNT, INIT_FILES.config): the config's `chain.guardian_key` is relative to the
 * config file, and the default config path (/etc/gray-assistant/, the config file alone) has no key beside it, so the
 * command without it ends in "cannot read guardian key" (staging, 2026-11-14).
 */
export const KIT_GUARDIAN_CONFIG = "/run/secrets/gray-assistant.jsonc";
export const kitGuardianRun = (command: string): string => `${kitRun(command)} --config ${KIT_GUARDIAN_CONFIG}`;

/**
 * `no_quota` by what the relay's quota is: asked and not decided yet is a wait for Gray, refused is Gray's answer; the
 * table's words ("has no VM quota", "Ask Gray for a VM") are for a relay that never asked (staging rehearsal of
 * 2026-11-14: a relay that had asked was told to ask).
 */
export const QUOTA_REQUESTED_WORDS: FailureWords = {
  title: "Gray's operators are deciding your VM request.",
  fix: "Nothing to do until they decide: Gray leaves a message on your Messages page then, and Deploy works once they approve.",
  side: "gray",
};
/**
 * Said once, before `QUOTA_REQUESTED_WORDS`, by the Deploy that handed a relay's unused automatic approval back to Gray's
 * operators (the console's `handBackQuota`: the approval held no place any more, never deployed within
 * LANE_STACK_AUTO_VM_HOLD_DAYS or its VM deleted, and every automatic VM was taken since). After it the relay reads the
 * wait for Gray it read before its approval.
 */
export const QUOTA_HANDED_BACK = "Your VM's automatic approval no longer holds a place, and every automatically approved VM is taken now, so Gray's operators decide it.";
export const QUOTA_REFUSED_WORDS: FailureWords = { title: "Gray did not approve a VM for this relay.", fix: "Ask Gray before asking again.", side: "gray" };
export const noQuotaWords = (quotaState: string | null | undefined): FailureWords | null => (quotaState === "requested" ? QUOTA_REQUESTED_WORDS : quotaState === "refused" ? QUOTA_REFUSED_WORDS : null);

/**
 * `retry_later` (the console's LANE_STACK_DEPLOY_RETRY_SECONDS): a Deploy asked within the wait after the relay's last
 * Deploy ended in failure. The panel's words leave the seconds to its Deploy button, which counts them down; the
 * agent's sentence, and a refused request's message, name them (`secondsLeft`).
 */
export const DEPLOY_RETRY_LATER = "retry_later";
export const DEPLOY_RETRY_LATER_WORDS: FailureWords = {
  title: "The last Deploy just failed, so Deploy waits a moment.",
  fix: "The Deploy button shows the seconds left. If the failure says what you need to do, do that first: deploying again without it fails the same way.",
  side: "relay",
  agent: "Ask for Deploy again in <seconds> s. If the last failure names something for you to do, do that first: a Deploy asked again without it fails the same way.",
};
export const deployRetryLaterWords = (secondsLeft: number): FailureWords & { agent: string } => ({ ...DEPLOY_RETRY_LATER_WORDS, agent: DEPLOY_RETRY_LATER_WORDS.agent!.replace("<seconds>", String(secondsLeft)) });

/** `no_vm` refusing a Delete: the table's words are a Restart's (and a rollout's), which a Delete's would misname. */
export const NO_VM_TO_DELETE_WORDS: FailureWords = { title: "There is no VM to delete.", fix: "Nothing to do: Deploy makes one when you need it.", side: "relay" };

/** Default public-stack wording for `NO_PRICED_MODEL` (`STEP_FAILURE_WORDS`); pool-aware and failed-VM variants live in console `lane-stack/served.ts`. */
const NO_PRICED_MODEL_PUBLIC_WORDS: FailureWords = {
  title: "Add at least one model and its price before deploying.",
  fix: "Your VM can connect to Gray only once this deployment has at least one active model with a price. Then deploy.",
  agent: "Your VM can connect to Gray only once this deployment has at least one active model with a price. Add at least one model and its offer in relay_stack.models, then apply again to deploy.",
  side: "relay",
};

/** A step's own failures the provisioner names (closed codes), each with its words for the panel. */
export const STEP_FAILURE_WORDS: Readonly<Record<string, FailureWords>> = {
  not_admitted: { title: "Your workspace is not an approved supplier yet.", fix: "Gray reviews supplier applications; Deploy works once yours is approved.", side: "gray" },
  no_quota: { title: "Your deployment has no VM quota.", fix: "Ask Gray for a VM on the VM page; Gray's operators decide it.", side: "gray" },
  billing_past_due: {
    title: "Your prepaid VM is past due and its grace period has ended.",
    fix: "Add credits to the workspace and deploy again.",
    side: "relay",
  },
  // No paid period runs: one charged and waiting for a VM that serves, or one a Delete or a refund ended. Deploy starts it.
  billing_inactive: {
    title: "Your prepaid VM has no paid period running.",
    fix: "Deploy again to start a paid period. If this period was already paid, Deploy does not charge it again.",
    side: "relay",
  },
  // A relay has one VM: Deploy makes it, Restart and Delete act on it.
  vm_exists: { title: "Your VM is already running.", fix: "Restart it, or Delete it first to deploy anew.", side: "relay" },
  // Gray's operators stopped new VMs (the console's cf_settings `relay_new_vms_paused`): refused before a prepaid VM's charge.
  new_vms_paused: { title: "Gray has paused new VMs for now.", fix: "There is nothing to do on your side, and you are not charged for a new VM meanwhile. Deploy works again once Gray lifts the pause.", side: "gray" },
  no_profile: { title: "Gray has no release published for confidential VMs yet.", fix: "Gray's operators publish one; nothing to do on your side.", side: "gray" },
  // Relay standard v1.7 item 9, for a relay with no contract (phase 1): the VM is not made for a release the relay's agent
  // status does not list as accepted. A relay accepts releases on its contract now (phase 2: the pairing approves the
  // release it pairs on, `releases approve` a later one), and no kit sends an accepted list (the agent process that did,
  // relay-kit run.ts, has not run since kit 1.4.6, and `releases accept` left the CLI in 1.6.10). So the fix is the pairing.
  release_not_accepted: {
    title: "You have not accepted the Gray release the VM would run.",
    fix: "Your deployment accepts Gray's releases on its release contract, and it has none: it was paired before contracts (phase 1). Pair gray-assistant again with the current kit and a new code in Settings, under Pairing; the pairing makes the contract and approves the release it pairs on. Then Deploy.",
    side: "relay",
  },
  // The same relay before any agent status listed its acceptances: no kit sends that list now, so it never comes.
  release_unreported: {
    title: "Gray has no list of the Gray releases your deployment accepts.",
    fix: "It was paired before release contracts (phase 1), and the current gray-assistant sends no such list: a deployment accepts Gray's releases on its contract now. Pair gray-assistant again with the current kit and a new code in Settings, under Pairing; the pairing makes the contract and approves the release it pairs on. Then Deploy.",
    side: "relay",
  },
  relay_incomplete: { title: "Your deployment record is missing what the VM needs.", fix: "Pair gray-assistant with this deployment and fill in its image and registry under Settings.", side: "relay" },
  [NO_PRICED_MODEL]: NO_PRICED_MODEL_PUBLIC_WORDS,
  // docs/design/relay-outbound-only.md decision R10: a VM of this release has no public address, and only a gray-assistant
  // with the tunnel transport reaches it; an older one could not renew the VM's lease and its accounts would stop.
  kit_outdated: kitOutdatedWords(null, null),
  image_standard_outdated: {
    title: "Your container image does not meet this Gray release's integration standard.",
    fix: "Update your container image to meet the required integration standard, verify it with the conformance harness, and roll it out with gray-assistant stack rollout --standard <version> before Gray moves your VM.",
    side: "relay",
  },
  // LANE_STACK_PHASE2_MIN_KIT: the kit the relay paired with (or reports) cannot finish a phase-2 delivery.
  phase2_kit_outdated: {
    title: "Your gray-assistant is too old for phase 2.",
    fix: "It cannot finish delivering your accounts to a phase-2 VM. Update gray-assistant to the kit Gray publishes, pair it again with a new code in Settings, under Pairing, then Deploy.",
    side: "relay",
  },
  // Stored phase-2 pairing whose contract address does not match the current GrayRelayAppAuth implementation
  // (e.g. paired before PR #2584) or lacks a recovery address: the provisioner cannot deploy it, so pair again.
  phase2_pairing_outdated: {
    title: "This relay’s pairing is out of date, so it cannot deploy.",
    fix: "Update gray-assistant to kit 1.14.0 or later. Make a new pairing code in Settings, under Pairing. Run init --pair again with that code, then Deploy.",
    side: "relay",
  },
  // Phase 2 (docs/design/relay-no-always-on-host.md 13.11 P5a-2): Deploy's `contract` step on Base.
  chain_unconfigured: { title: "Gray cannot deploy your contract in this environment yet.", fix: "Gray's operators have been told; nothing was deployed. Retry later.", side: "gray" },
  chain_unavailable: { title: "Base did not answer Gray's requests.", fix: "Retry in a few minutes; a step done before is not repeated.", side: "gray" },
  // Review 2026-11-09b chain #1: the relayer's gas ceiling or a day's spend cap (the timeline names which part and limit).
  relayer_limit: {
    title: "Gray does not pay for this transaction of your contract.",
    fix: "It is past what Gray's relayer pays for one transaction or for a day. Submit it yourself from a key with Base ETH, or retry tomorrow; Deploy finds what is done on Base and does not send it again.",
    side: "relay",
  },
  contract_mismatch: { title: "The address of your contract holds other code.", fix: "Gray's operators have been told; nothing was started. Pair again with a new code, then Deploy.", side: "gray" },
  approval_refused: {
    title: "Your guardian's approvals from pairing can no longer be submitted.",
    fix: "They expire 30 days after pairing, and a later decision on the release supersedes them. Pair again with a new code (it signs fresh approvals), then Deploy.",
    side: "relay",
  },
  phala_refused: {
    title: "The cloud provider refused the request.",
    fix: "Gray's operators have been told. Do not retry yet; another attempt is likely to be refused until Gray fixes this.",
    side: "gray",
  },
  phala_unavailable: { title: "The cloud provider did not answer.", fix: "Retry in a few minutes.", side: "gray" },
  kms_untrusted: { title: "The VM landed on a key service Gray does not trust.", fix: "Gray's operators have been told; nothing was started. Retry later.", side: "gray" },
  dns_failed: { title: "The lane's DNS records could not be written.", fix: "Gray's operators have been told. Retry later.", side: "gray" },
  no_vm: { title: "There is no VM to restart.", fix: "Deploy first.", side: "relay" },
  busy: { title: "Another Deploy, Restart or Delete is still running.", fix: "Wait for it to finish; the timeline shows its progress.", side: "relay" },
  // A Deploy asked again too soon after one that failed (`deployRetryLaterWords` names the seconds).
  [DEPLOY_RETRY_LATER]: DEPLOY_RETRY_LATER_WORDS,
  // P7 (docs/design/relay-no-always-on-host.md 13.4): a phase-2 rollout that stops before a second VM because Gray's copy
  // of the accounts' vault for the designated image did not arrive. Two ways here, each with its own next step: a VM
  // still waiting for its first delivery that was sent an image without accounts (`stack rollout` of a kit before
  // 1.6.6, where operators were told to run "the stack command" again, which could never work), and a serving VM whose
  // copy was late.
  vault_not_uploaded: {
    title: "Gray did not receive your accounts' vault for the image you designated, so no new VM was started.",
    fix:
      `Nothing changed on your side. If your VM is still waiting for its first delivery, run ${kitRun("deliver")} (not stack rollout): ` +
      "it sends your accounts with the image. If your VM already runs an image, it keeps serving: run the same command again. If it fails " +
      `again, run ${kitRun("doctor")} and send Gray what it prints.`,
    side: "relay",
  },
  // When a Gray release moves a VM that holds no accounts yet and the relay's first delivery reaches the
  // old instance while the new one is starting, the instance with the accounts stays.
  accounts_delivered: {
    title: "Your accounts reached your VM while Gray was moving it to a new release, so Gray kept the VM that has them.",
    fix: "Nothing to do: your VM serves with your accounts. Gray moves it to the release at its next try, without downtime.",
    side: "gray",
  },
  release_vetoed: { title: "Your contract vetoed (or removed) the Gray release this move needed.", fix: "Your VM keeps its release and serves. Gray proposes the next release.", side: "relay" },
  release_not_proposed: { title: "The Gray release this move needs is not proposed on your contract yet.", fix: "Your VM keeps its release and serves. Gray proposes it, and tries again.", side: "gray" },
  // The KMS reads the relay's contract at Base's finalized block, about 20 minutes behind the latest (production,
  // 2026-11-25): a release in effect at the latest block is not yet in effect there, and a contract a first Deploy has
  // just made is not there at all (staging, 2026-11-24). A release move and a Deploy both wait for it before anything is
  // made, and end with this past PROVISION_KMS_WAIT_MS (45 minutes).
  kms_not_ready: {
    title: "The key service did not see your contract allow the new VM in time, so no VM was started.",
    fix: "The key service reads your contract at Base's finalized block, about 20 minutes behind the latest. Nothing was created on the cloud. A VM that was serving keeps serving, and Gray tries a release move again; after a Deploy, Deploy again. Gray's operators have been told.",
    side: "gray",
  },
  kms_refused: {
    title: "The key service refused the new VM its keys.",
    fix: "It reads your contract at Base's finalized block, about 20 minutes behind the latest, and did not find the release in effect there, or found the contract paused. A VM that was serving keeps serving. If you paused your contract, unpause it; otherwise Gray's operators have been told. Retry in about 20 minutes.",
    side: "gray",
  },
  internal: { title: "Something failed on Gray's side.", fix: "Gray's operators have been told. Retry later.", side: "gray" },
  // A phase-2 relay's first Deploy boots the release it paired on, even superseded, unless Phala closed its KMS node
  // (2026-11-12; RELAY_CHAIN_KMS_CLOSED_IDS) or its OS image (2026-11-24; RELAY_CHAIN_OS_IMAGES_CLOSED) to new VMs: then a
  // newer release effective on the relay's contract. `<compose hash>` is what Gray proposed there and the guardian
  // approves, which the panel names: the release's compose hash, or its OS image hash when only that is not in effect.
  release_retired_proposed: {
    title: "The Gray release this deployment paired on can no longer be deployed.",
    fix: "It can't start new VMs any more. Gray proposed a newer release on your contract: approve it with your guardian, then Deploy.",
    agent:
      "Phala no longer starts new VMs on the key service node or the OS image it runs on. Gray proposed release <compose hash> on your contract: approve it with your guardian, in gray-assistant's kit directory " +
      `(${kitGuardianRun("releases approve <compose hash>")}), or wait for your release delay to pass. Then Deploy: Gray reads your contract when you do.`,
    side: "relay",
  },
  // The pairing's release is on a key service node closed to new VMs and the relay's contract is not on chain (no
  // Deploy made it), so Gray can propose nothing there: a new pairing takes the current release.
  release_retired_pair_again: {
    title: "The Gray release this deployment paired on can no longer be deployed.",
    fix: "It can't start new VMs any more. Pair gray-assistant again: the new pairing takes Gray's current release. Nothing is lost: the deployment has no VM yet, and its settings stay.",
    agent:
      "Phala no longer starts new VMs on the key service node or the OS image it runs on, and your contract is not on chain yet (no Deploy has made it), so no newer release can be approved there. " +
      "Pair gray-assistant again: the new pairing takes Gray's current release, and nothing is lost (the deployment has no VM and nothing on chain; its settings stay). " +
      "Apply with relay_stack.registry_user: the answer's pairing.command pairs the kit directory you have (relay-workspace, with its relay-key.json) again. Then apply again: it queues Deploy.",
    side: "relay",
  },
  release_retired_unproposed: {
    title: "The Gray release this deployment paired on can no longer be deployed.",
    fix: "It can't start new VMs any more, and Gray has not proposed a newer release on your contract yet. Gray's operators have been told. There is nothing to do on your side until Gray proposes one.",
    agent: "Phala no longer starts new VMs on the key service node or the OS image it runs on, and Gray has not proposed a newer release on your contract yet. Gray's operators have been told: Gray proposes one, you approve it with your guardian (or wait for your release delay to pass), then Deploy.",
    side: "gray",
  },
  // The relay's own release profile names an OS image Phala creates no new VM on (dstack-0.6.1 from 2026-11-24;
  // RELAY_CHAIN_OS_IMAGES_CLOSED): Gray chose that profile for it, so the fix is Gray's.
  os_image_closed: {
    title: "The Gray release chosen for this deployment runs on an OS image the cloud no longer starts new VMs on.",
    fix: "Nothing was started. Gray's operators have been told: Gray gives this deployment a release on a current image. There is nothing to do on your side.",
    side: "gray",
  },
  // The provisioner's own look at the contract before it boots a release other than the pairing's.
  release_not_effective: {
    title: "The Gray release this Deploy boots is not in effect on your contract.",
    fix: "Nothing was started. Approve it with your guardian (releases approve with its hash, in gray-assistant's kit directory; your Releases page names it) or wait for your release delay to pass, then Deploy.",
    side: "relay",
  },
};

/**
 * Phala's error code (`ERR-02-030`) a refused request names, as a failure's closed detail (`phala_err_02_030`): the
 * deployment's `failure_detail` takes closed lower-case words only, and the code is what tells one refusal from another.
 * Phala's message stays in the step's audit (lane_stack_provision_steps). Null when the text names no code.
 */
export type PhalaErrorDetail = `phala_err_${string}`;
export const PHALA_ERROR_DETAIL = /^phala_err_\d{2}_\d{3}$/;

/** A failed operation's detail (`failure_detail`, 0037): a token service's code, Phala's error code, or how a watch ended. */
export type ProvisionFailureDetail = TokenServiceCode | "other" | PhalaErrorDetail | WatchEndDetail;
export function phalaErrorDetailOf(text: string): PhalaErrorDetail | null {
  const m = /\bERR-(\d{2})-(\d{3})\b/.exec(text);
  return m === null ? null : `phala_err_${m[1]}_${m[2]}`;
}

/** Plain words for the Phala error codes Gray has met (seen 2026-11-12: ERR-02-030 on `POST /cvms/provision`). */
export const PHALA_ERROR_WORDS: Readonly<Record<string, FailureWords>> = {
  phala_err_02_030: {
    title: "The cloud provider no longer takes new VMs on the key service node this release uses.",
    fix: "Phala retired that node for new deployments (Phala error ERR-02-030). Gray's operators have been told: Gray moves the release to another node, and Deploy boots it once it is in effect on your contract.",
    side: "gray",
  },
};

/** A refused Delete: the VM is still there and its usage has not ended, so nobody is told to leave it. */
const DELETE_REFUSED_WORDS: FailureWords = {
  ...STEP_FAILURE_WORDS.phala_refused!,
  fix: "Gray's operators have been told. Try Delete again later: until it goes through, the VM may keep running and incurring charges.",
};

/**
 * `phala_refused`'s words with its detail: a known Phala code's own, else the general ones naming the code. `step`, the
 * step the operation failed at, tells a refused Delete (`remove_vm`) from the rest.
 */
export function phalaRefusedWords(detail: string | null, step: string | null = null): FailureWords {
  const deleting = step === "remove_vm";
  const base = deleting ? DELETE_REFUSED_WORDS : STEP_FAILURE_WORDS.phala_refused!;
  if (detail === null || !PHALA_ERROR_DETAIL.test(detail)) return base;
  const known = deleting ? undefined : PHALA_ERROR_WORDS[detail];
  if (known !== undefined) return known;
  const code = detail.slice("phala_".length).toUpperCase().replaceAll("_", "-");
  return { ...base, fix: `Phala answered ${code}. ${base.fix}` };
}

/**
 * Whether an operation failure is attributed to Gray's side (`side === "gray"` in the canonical
 * failure word tables: `gray_platform`, `gray_registry`, Gray-side `token_refused` codes,
 * `phala_refused`, `phala_unavailable`, `kms_*`, `dns_failed`, `internal`, etc.). Customer-caused
 * classes (`relay_image`, `relay_registry`, `token_service`, relay-side `token_refused`, `timeout`,
 * `approval_refused`, `release_not_effective`, etc.) return `false`.
 */
export function isGraySideFailure(
  failure: { readonly code: string; readonly class: BootFailureClass | string | null; readonly detail?: string | null } | null,
): boolean {
  if (failure === null) return false;
  if (failure.code === "boot_failed" && failure.class !== null && (BOOT_FAILURE_CLASSES as readonly string[]).includes(failure.class)) {
    const own =
      failure.class === "token_refused" && failure.detail != null && (TOKEN_SERVICE_CODES as readonly string[]).includes(failure.detail)
        ? TOKEN_SERVICE_CODE_WORDS[failure.detail as TokenServiceCode]
        : null;
    if (own !== null) return own.side === "gray";
    return BOOT_FAILURE_WORDS[failure.class as BootFailureClass].side === "gray";
  }
  if (failure.code === "phala_refused") return phalaRefusedWords(failure.detail ?? null).side === "gray";
  return (STEP_FAILURE_WORDS[failure.code] ?? STEP_FAILURE_WORDS.internal!).side === "gray";
}

/** Boot failure classes that are always customer-side regardless of detail (derived from `BOOT_FAILURE_WORDS`). */
export const NON_GRAY_BOOT_FAILURE_CLASSES: readonly BootFailureClass[] = BOOT_FAILURE_CLASSES.filter(
  (c) => c !== "token_refused" && BOOT_FAILURE_WORDS[c].side !== "gray",
);

/** Non-boot step failure codes that are always customer-side (derived from `STEP_FAILURE_WORDS`). */
export const NON_GRAY_STEP_FAILURE_CODES: readonly string[] = Object.entries(STEP_FAILURE_WORDS)
  .filter(([code, words]) => code !== "boot_failed" && code !== "phala_refused" && words.side !== "gray")
  .map(([code]) => code);

// ------------------------------------------------------------------------------------------------- containers (P8)

/**
 * One container as the guest agent lists it (dstack GuestApi.ListContainers, which Phala relays to the app's owner as
 * `GET /cvms/{id}/composition`): docker's `state` and `status` strings. Nothing else is kept (no image, no command).
 */
export interface ContainerObservation {
  readonly service: string;
  readonly state: string;
  /** The exit code docker's status names (`Exited (137) …`, `Restarting (1) …`), else null. */
  readonly exitCode: number | null;
}

/** The services the timeline and the crash-loop rule know (`acme`: releases before D133); any other container is not reported. */
export const STACK_SERVICES = ["acme", "egress", "isolation-check", "lane", "peerlink", "relay"] as const;
/** The one-shot services (restart: "no"), whose exit with 0 is their job done. */
export const ONE_SHOT_SERVICES: readonly string[] = ["acme", "isolation-check"];

/** The stack's containers from a composition answer's `containers` (names `gray-lane-<service>-1`, `/`-prefixed or not). */
export function containersOf(containers: unknown): ContainerObservation[] {
  if (!Array.isArray(containers)) return [];
  const out: ContainerObservation[] = [];
  for (const c of containers) {
    if (c === null || typeof c !== "object") continue;
    const names = (c as { names?: unknown }).names;
    const first = Array.isArray(names) && typeof names[0] === "string" ? names[0].replace(/^\//, "") : null;
    const match = first === null ? null : /^gray-lane-(.+)-\d+$/.exec(first);
    const service = match?.[1];
    if (service === undefined || !(STACK_SERVICES as readonly string[]).includes(service)) continue;
    const state = typeof (c as { state?: unknown }).state === "string" ? (c as { state: string }).state.toLowerCase() : "unknown";
    const status = typeof (c as { status?: unknown }).status === "string" ? (c as { status: string }).status : "";
    const code = /^(?:Exited|Restarting) \((-?\d+)\)/.exec(status);
    out.push({ service, state: /^[a-z]{1,16}$/.test(state) ? state : "unknown", exitCode: code === null ? null : Number(code[1]) });
  }
  return out.sort((a, b) => a.service.localeCompare(b.service));
}

/**
 * The crash-loop rule over a service's last observations (newest last) with hysteresis:
 * - Enter crash-loop when at least `CRASH_LOOP_OBSERVATIONS` (3) of the last `CRASH_LOOP_WINDOW` (4) polls see the
 *   service `restarting` or `exited` with a non-zero exit code. A single S21 config-reload exit does not count, while
 *   a 61 s restart loop that lands a single `running` poll still triggers.
 * - Once active, stay in crash-loop until `CRASH_LOOP_CLEAR_OBSERVATIONS` (3) consecutive polls are healthy (`running`,
 *   or `exited` with code 0 for `isolation-check`), so a minute poll landing inside a brief startup window cannot
 *   falsely resolve and re-open the alert.
 * - `isolation-check` is a one-shot whose exit 0 is healthy, while a non-zero exit blocks `relay` permanently and
 *   counts as failing. Legacy `acme` (retired before D133) is never counted.
 */
export const CRASH_LOOP_OBSERVATIONS = 3;
export const CRASH_LOOP_WINDOW = 4;
export const CRASH_LOOP_CLEAR_OBSERVATIONS = 3;
export const CRASH_LOOP_HISTORY_LIMIT = 6;

const isFailingContainer = (o: ContainerObservation): boolean => o.state === "restarting" || (o.state === "exited" && o.exitCode !== 0);
const isHealthyContainer = (service: string, o: ContainerObservation): boolean =>
  o.state === "running" || (service === "isolation-check" && o.state === "exited" && o.exitCode === 0);

export function crashLooping(service: string, history: readonly ContainerObservation[], active: boolean = false): boolean {
  if (service === "acme") return false;
  const samples = history.filter((o) => o.service === service);
  if (active) {
    const tail = samples.slice(-CRASH_LOOP_CLEAR_OBSERVATIONS);
    return !(tail.length === CRASH_LOOP_CLEAR_OBSERVATIONS && tail.every((o) => isHealthyContainer(service, o)));
  }
  const window = samples.slice(-CRASH_LOOP_WINDOW);
  return window.filter(isFailingContainer).length >= CRASH_LOOP_OBSERVATIONS;
}

// ------------------------------------------------------------------------------------------------- relay alerts (P10)

export const RELAY_ALERT_WORDS: Readonly<Record<RelayAlertKind, { readonly title: string; readonly resolved: string }>> = {
  boot_failed: { title: "Your VM failed to start", resolved: "Your VM started" },
  registry_token_expiring: { title: "Your registry token expires within 14 days", resolved: "Your registry token was renewed" },
  release_list_stale: { title: "Gray's release list is out of date", resolved: "Gray's release list is current again" },
  release_pending: { title: "A Gray release is waiting for your decision", resolved: "No Gray release is waiting for you" },
  // One per release (its key `compose:<hash>`), open across Gray's tries; the move's end resolves it.
  release_move_failed: { title: "Your VM has not moved to a new Gray release yet", resolved: "Your VM moved to the new Gray release" },
  container_crash_loop: { title: "A container in your VM keeps restarting", resolved: "The containers in your VM are running" },
  account_health: { title: "Accounts in your deployment need attention", resolved: "Your accounts are healthy again" },
  lease_expiring: { title: "Your VM's credential lease hasn't been renewed", resolved: "gray-assistant renewed your VM's credential lease" },
  relay_failing: { title: "Most requests to your deployment are failing", resolved: "Requests to your deployment are completing again" },
  // One per relay (key `connection_resets`): opens when the first account holds the connection reset warning, resolves
  // when none does; accounts joining or leaving while it is open change its detail without a message.
  account_connection_resets: { title: "Connections to the vendor are being reset on accounts in your deployment", resolved: "Connection resets on your deployment's accounts are below the warning again" },
  // One per saturated model (key `model:<model>`): opens after 10 minutes of sustained pacing/429 saturation or
  // low active account availability (< 20% serving), with a 6-hour per-model notification cooldown and a recovery notice.
  capacity_saturated: { title: "Capacity for a model in your deployment is saturated", resolved: "Capacity for a model in your deployment has recovered" },
  relay_ejected: { title: "Gray took your deployment out of routing", resolved: "Gray put your deployment back into routing" },
  relay_violation: { title: "Gray found your software changing a request or an answer", resolved: "Gray closed its report of a change by your software" },
  // Told once, when the operators' delete of the VM ends; never resolved, `resolved` is not sent.
  vm_reclaimed: { title: "Gray reclaimed your VM", resolved: "" },
  // Prepaid VM renewal failed during the lead window or grace period; resolved once renewal succeeds or the VM is deleted.
  vm_billing_past_due: { title: "Your prepaid VM renewal payment failed", resolved: "Your prepaid VM renewal payment succeeded" },
  // Active approved model offers that do not meet Gray's current offer submission policy; auto-resolves once updated.
  offer_action_required: { title: "Active model prices need an update", resolved: "Your active model prices meet Gray's current pricing rules" },
  // Told once per decision of Gray's operators on the VM the relay asked for (the message's own title says which:
  // VM_APPROVED_TITLE, VM_REFUSED_TITLE); never resolved, `resolved` is not sent.
  vm_decided: { title: "Gray approved or refused your VM", resolved: "" },
  // Phase 2's release notices (P5b-2): told once each, never resolved; `resolved` is not sent.
  relay_release_proposed: { title: "Gray proposed a release for your deployment", resolved: "" },
  relay_release_reminder: { title: "A proposed Gray release takes effect in 2 days", resolved: "" },
  // A fact of the relay's contract: the VM moves to the release after it (release_move_failed while that fails).
  relay_release_effective: { title: "A Gray release took effect on your contract", resolved: "" },
  relay_release_traffic: { title: "Your deployment stops receiving traffic in a day", resolved: "" },
};

// ------------------------------------------------------------------------------------------------- the store's RPC (P3)

/** The deployment's columns the provisioner writes (and the plan carries back to it). */
export const DEPLOYMENT_FIELDS = [
  "profile_id",
  "compose_hash",
  "app_id",
  "app_name",
  "cvm_id",
  "vm_uuid",
  "kms_slug",
  "kms_url",
  "kms_k256_pubkey",
  "kms_ca_pubkey",
  "app_env_encrypt_pubkey",
  "instance_type",
  "image_os",
  "lane_key_id",
  "boot_id",
  "boot_started_ms",
  // docs/design/relay-zero-downtime.md (migration 0058): during a rollout, the app's new instance until `shift` moves the
  // deployment to it; after it, the old instance until `remove_old` deletes it.
  "next_cvm_id",
  "next_vm_uuid",
  "next_lane_key_id",
  "retiring_cvm_id",
  "retiring_vm_uuid",
  "retiring_lane_key_id",
  "retiring_since_ms",
] as const;
export type DeploymentField = (typeof DEPLOYMENT_FIELDS)[number];
/** The deployment fields that are milliseconds; every other one is text. */
export type DeploymentTimeField = "boot_started_ms" | "retiring_since_ms";
export type DeploymentRecord = { readonly state: DeploymentState } & { readonly [K in DeploymentField]: K extends DeploymentTimeField ? number | null : string | null };

// ------------------------------------------------------------------------------------------------- outbound-only VMs

/**
 * How Gray reaches a relay's VM (docs/design/relay-outbound-only.md section 6): `origin`, today's VM with a public name
 * and certificate that the entry dials, or `outbound`, a VM that takes no inbound connection and dials the entry itself
 * (peerlink). It is read from the release's measured app-compose, never declared beside it, so it cannot disagree with
 * what the VM is: a compose that turns the dstack gateway off, or restricts its ports to none (section 13 item 1's
 * fallback), takes no inbound connection. Anything else, an unreadable compose included, is `origin`.
 */
export type StackChannel = "origin" | "outbound";

export function composeChannelOf(appCompose: string): StackChannel {
  let app: unknown;
  try {
    app = parsePlain(appCompose);
  } catch {
    return "origin";
  }
  if (app === null || typeof app !== "object" || Array.isArray(app)) return "origin";
  const a = app as Record<string, unknown>;
  if (a.gateway_enabled === false) return "outbound";
  const policy = a.port_policy as { restrict_mode?: unknown; ports?: unknown } | null | undefined;
  return policy !== null && typeof policy === "object" && policy.restrict_mode === true && Array.isArray(policy.ports) && policy.ports.length === 0 ? "outbound" : "origin";
}

/** The entry's tunnel route (section 5): gray-assistant's lane origin for an outbound relay, `<entry>/v1/peer/tunnel/<relay>`. */
export { PEER_TUNNEL_PATH };

export function tunnelOriginOf(entryOrigin: string, relayId: string): string {
  return `${entryOrigin}${PEER_TUNNEL_PATH}${relayId}`;
}

/** The entry's public health route of a relay (section 5, R4): the VM's /healthz through its pinned session. */
export function entryHealthUrlOf(entryOrigin: string, relayId: string): string {
  return `${entryOrigin}/v1/peer/relays/${relayId}/healthz`;
}

/** The entry's boots route of a relay (docs/design/relay-zero-downtime.md): every boot with a session, newest first. */
export function entryBootsUrlOf(entryOrigin: string, relayId: string): string {
  return `${entryOrigin}/v1/peer/relays/${relayId}/boots`;
}

/** One boot of a relay as the entry's boots route answers it: what a rollout's watch and drain read. */
export interface EntryBoot {
  readonly keyset: string;
  /** The boot's dstack app id, null before the entry attested it. */
  readonly appId: string | null;
  /** The boot's dstack instance id (one VM of the app), null before the entry attested it. */
  readonly instanceId: string | null;
  /** Open streams on its sessions at the entry: requests in flight and tunnels. */
  readonly streams: number;
  /** Pinned, usable and holding the relay's sealed credentials: it takes new requests first. */
  readonly ready: boolean;
  /**
   * The boot is the empty slot (docs/design/relay-no-always-on-host.md 13.x): it runs no relay image and holds no sealed
   * credentials, so no request was ever sent to it, and a stream it holds is the relay's own tunnel to it (its
   * deliveries). False for a boot that runs an image, and for an entry that does not say (one from before phase 2).
   */
  readonly emptySlot?: boolean;
  /** Sessions the entry attested and pinned to this boot; 0 for a boot not attested yet, and for an entry that does not say. */
  readonly pinned?: number;
  /**
   * Whether the boot holds the relay's sealed credentials, as the entry last found: false for one that holds none (a VM
   * still waiting for its relay's first delivery), null while the entry has not looked, or does not say.
   */
  readonly sealed?: boolean | null;
}

/** The boots of a boots-route answer (`{relay_id, boots: [...]}`), or null for an answer that is not one. */
export function entryBootsOf(value: unknown, relayId: string): EntryBoot[] | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as { relay_id?: unknown; boots?: unknown };
  if (v.relay_id !== relayId || !Array.isArray(v.boots)) return null;
  const out: EntryBoot[] = [];
  for (const row of v.boots) {
    if (row === null || typeof row !== "object") return null;
    const b = row as { keyset?: unknown; app_id?: unknown; instance_id?: unknown; streams?: unknown; ready?: unknown; relay_image?: unknown; sealed?: unknown; sessions?: unknown };
    const streams = typeof b.streams === "bigint" ? Number(b.streams) : b.streams;
    const pinnedRaw = b.sessions !== null && typeof b.sessions === "object" ? (b.sessions as { pinned?: unknown }).pinned : undefined;
    const pinnedCount = typeof pinnedRaw === "bigint" ? Number(pinnedRaw) : pinnedRaw;
    const pinned = typeof pinnedCount === "number" && Number.isSafeInteger(pinnedCount) && pinnedCount > 0 ? pinnedCount : 0;
    if (typeof b.keyset !== "string" || !/^[0-9a-f]{64}$/.test(b.keyset)) return null;
    if (b.app_id !== null && (typeof b.app_id !== "string" || !/^[0-9a-f]{40}$/.test(b.app_id))) return null;
    // An entry from before instance ids answers none: the boot's instance is unknown, not refused.
    const instanceId = typeof b.instance_id === "string" && /^[0-9a-f]{40}$/.test(b.instance_id) ? b.instance_id : null;
    if (typeof streams !== "number" || !Number.isSafeInteger(streams) || streams < 0 || typeof b.ready !== "boolean") return null;
    out.push({ keyset: b.keyset, appId: b.app_id, instanceId, streams, ready: b.ready, emptySlot: b.relay_image === null && b.sealed === false, pinned, sealed: typeof b.sealed === "boolean" ? b.sealed : null });
  }
  return out;
}

/**
 * The kit gate (section 9 step 3, decision R10): whether gray-assistant's reported `agent_version` is at or above `minimum`
 * (`major.minor.patch`, LANE_STACK_OUTBOUND_MIN_KIT). Compared as semver: the three numbers in order, and a pre-release
 * of the minimum itself (`1.1.0-rc.1`) is below it; build metadata is ignored. A version that does not start with three
 * numbers, or none at all, is below every minimum: the relay must report a kit Gray can read before its VM moves.
 */
export function kitAtLeast(version: string | null, minimum: string): boolean {
  // node-semver (npm's own parser), strict: `1.1` or `dev` is no version; `semver.gte` orders pre-releases below their
  // release and ignores build metadata, as semver.org 2.0.0 section 11 says.
  const want = semver.valid(minimum);
  if (want === null) throw new Error(`${minimum} is not a kit version`);
  const have = version === null ? null : semver.valid(version);
  return have !== null && semver.gte(have, want);
}

/**
 * Whether a relay container image's integration standard (`<major>.<minor>`) is at or above `minimum`.
 * Compares major and minor numerically (`4.10` > `4.9`). Null, undefined or malformed values are below every minimum.
 */
export function standardAtLeast(version: string | null | undefined, minimum: string): boolean {
  const parse = (text: string): [number, number] | null => {
    const match = /^([0-9]{1,4})\.([0-9]{1,4})$/.exec(text);
    return match === null ? null : [Number(match[1]), Number(match[2])];
  };
  const want = parse(minimum);
  if (want === null) throw new Error(`${minimum} is not a standard version`);
  if (version === null || version === undefined) return false;
  const have = parse(version);
  if (have === null) return false;
  return have[0] !== want[0] ? have[0] > want[0] : have[1] >= want[1];
}

/** Highest valid semver among `versions`, or null when none is valid semver. */
export function highestKitVersion(...versions: readonly (string | null | undefined)[]): string | null {
  let best: string | null = null;
  for (const raw of versions) {
    if (typeof raw !== "string") continue;
    const parsed = semver.valid(raw);
    if (parsed === null) continue;
    if (best === null || semver.gt(parsed, semver.valid(best)!)) best = raw;
  }
  return best;
}

/** What the provisioner's first step reads for one operation (the ProvisionerStore `plan`). */
export interface ProvisionPlan {
  readonly opId: string;
  readonly kind: ProvisionKind;
  /** A member's user id, or `relay-signed:<request id>` for a restart the relay signed (S53). */
  readonly requestedBy: string;
  readonly relayId: string;
  readonly workspaceId: string;
  /** `{relay}` for the profile's templates (@gray/control/stack-provision `relayLabel`). */
  readonly relayLabel: string;
  readonly deployment: DeploymentRecord;
  readonly profile: {
    readonly profileId: string;
    readonly appCompose: string;
    readonly composeHash: string;
    readonly env: Readonly<Record<string, ProvisionEnvValue>>;
    readonly allowedEnvs: readonly string[];
    readonly kmsCaPubkey: string;
    /**
     * The Phala KMS to provision on (`kms_…`, the profile's `kms_id`), sent as `kms_id`. Null for a profile published
     * before 2026-11-07 (migration 0054): no selector is sent, and the landed KMS's CA check decides.
     */
    readonly kmsId: string | null;
    readonly laneKeyId: string;
    readonly instanceType: string;
    readonly imageOs: string;
    /**
     * Phase 2: the release's OS image hash, 64 lower hex (the profile's `os_image_hash`), which the VM measures and the
     * relay's contract must hold in effect. A phase-2 Deploy boots the pairing's release while it is current, else a newer
     * one effective on the contract, so this may differ from `chain.osImageHash`. Absent or null: phase 1, or a console
     * from before it (the chain's is used).
     */
    readonly osImageHash?: string | null;
    /**
     * Relay standard v1.7 item 9: the relay's latest signed agent status lists this profile's compose hash
     * (`accepted_compose`). The console plans only an accepted profile; the provisioner refuses `release_not_accepted`
     * before any VM is made for a plan that does not say so.
     */
    readonly accepted: boolean;
  } | null;
  readonly relay: { readonly tokenUrl: string | null; readonly registry: string | null; readonly signingPublicKey: string | null };
  readonly quota: { readonly payer: "gray" | "relay"; readonly instanceType: string | null } | null;
  /**
   * How the VM is reached (`composeChannelOf`): a deploy's from its profile, a restart's or delete's from the deployed
   * release. Absent (a console from before it): `origin`.
   */
  readonly channel?: StackChannel;
  /** LANE_STACK_ENTRY_ORIGIN: the entry an outbound VM's health and gray-assistant's tunnel go through; null when unset. */
  readonly entryOrigin?: string | null;
  /**
   * LANE_STACK_ENTRY_ORIGINS (docs/design/entry-replicas.md ER11): the entries the provisioner reads the VM at one by
   * one, each replica by its own name; "serving" and a rollout's watch need the VM at every one in service (an entry
   * being released or down is skipped), and its drain sums the streams each holds. `entryOrigin` stays the shared name of the tunnel lane origin. Absent or empty (a console from
   * before replicas): `entryOrigin` alone.
   */
  readonly entryOrigins?: readonly string[];
  /**
   * Phase 2 (docs/design/relay-no-always-on-host.md 13.11 P5a-2): a Deploy of a relay whose pairing gave a guardian part
   * (lane_stack_relay_guardians), with the phase-2 switch on for it. The app id is `contract`; the profile is the release
   * the guardian approved at pairing while it is current, else a newer release effective on the contract (the chain part
   * stays the pairing's: the contract's address and the approvals are the pairing's). Absent or null: phase 1.
   */
  readonly chain?: ProvisionChain | null;
  /**
   * P7 (docs/design/relay-no-always-on-host.md 13.4): a rollout or upgrade of a VM on its relay's phase-2 contract (the
   * deployed profile is phase 2 and the app id is the contract the relay paired). `rollout` is the relay-signed request's
   * image and the boot box version its VM's receipt named, for the `copies` wait; null for an upgrade. Absent or null:
   * phase 1.
   */
  readonly phase2?: { readonly contract: string; readonly chainId: number; readonly rollout: { readonly image: string; readonly bootVersion: number } | null } | null;
}

/**
 * P7: what Gray's copy store holds of a relay's app (ProvisionerStore `vaultCopies`): each record's version and, for the
 * vault, the image its clear header names. Null for a record Gray does not hold.
 */
export interface VaultCopyHeads {
  readonly vault: { readonly version: number; readonly image: string | null } | null;
  readonly vault_prev: { readonly version: number; readonly image: string | null } | null;
  readonly boot: { readonly version: number } | null;
  /** P7 (13.4, the final mark): the draining key whose final mark Gray's pair carries, else null. */
  readonly finalFrom?: string | null;
}

/** What a phase-2 Deploy deploys on the relays' chain: the pairing's guardian part as the console checked it. */
export interface ProvisionChain {
  readonly chainId: number;
  /** Gray's release proposer, 0x and 40 hex. */
  readonly proposer: string;
  /** Gray's proposer recovery key, 0x and 40 hex. */
  readonly proposerRecovery: string;
  readonly guardian: string;
  readonly recovery: string | null;
  /** The relay's contract (CREATE2), the app id. */
  readonly contract: string;
  /** The relay's release delay in seconds, decimal (13.13), part of the address; absent: 7 days. */
  readonly delaySeconds?: string;
  /** The approved release, 64 lower hex each (the profile's compose hash and its OS image hash). */
  readonly composeHash: string;
  readonly osImageHash: string;
  /** The guardian's EIP-712 approvals in submission order (integers as decimal strings). */
  readonly approvals: readonly { readonly kind: "compose" | "os_image"; readonly hash: string; readonly version: string; readonly nonce: string; readonly deadline: string; readonly signature: string }[];
}

export type PlanAnswer = { readonly ok: true; readonly plan: ProvisionPlan } | { readonly ok: false; readonly code: string };

/** One step outcome on the operation's audit (lane_stack_provision_steps). */
export type StepOutcome = "started" | "done" | "skipped" | "retrying" | "failed";

/** A boot event as the store takes it. */
export interface BootEventRow {
  readonly event: BootEvent;
  readonly at_ms: number;
  readonly uptime_ms: number | null;
  readonly failure_class: BootFailureClass | null;
  readonly step: string | null;
  /** The token service's code (SerialEvent `code`), null for an event that names none. */
  readonly code: TokenServiceCode | "other" | null;
}

/**
 * gray-console's ProvisionerStore entrypoint as gray-provisioner calls it through its CONSOLE service binding
 * (workers/console/src/lane-stack/provisioner-entrypoint.ts): every write names the operation, from which the console
 * reads the relay, so a call cannot reach another relay than its operation's.
 */
export interface ProvisionerStoreRpc {
  claim(input: { readonly limit: number }): Promise<{ readonly queued: readonly string[]; readonly running: readonly { readonly opId: string; readonly startedMs: number }[] }>;
  plan(input: { readonly opId: string }): Promise<PlanAnswer>;
  step(input: { readonly opId: string; readonly step: string; readonly outcome: StepOutcome; readonly detail: Readonly<Record<string, string | number | boolean | null>> }): Promise<void>;
  patchDeployment(input: { readonly opId: string; readonly fields: Partial<Record<DeploymentField, string | number | null>> }): Promise<void>;
  /**
   * Step `unbind` (and a rollout's `remove_old`): the keys the provisioner installed for the deployment's app, or, with
   * `keyId`, that key only (a rollout's old or failed new instance: the other instance of the app keeps its own).
   */
  removeKeys(input: { readonly opId: string; readonly keyId?: string }): Promise<number>;
  /** The relay's instance values (S12): the deployment's tunnel lane origin on publish, null on unpublish. */
  setInstance(input: { readonly opId: string; readonly app_id: string | null; readonly lane_origin: string | null; readonly kms_ca_pubkey: string | null }): Promise<void>;
  installKey(input: { readonly opId: string; readonly keyId: string; readonly publicKey: string; readonly appId: string }): Promise<void>;
  startUsage(input: { readonly opId: string; readonly appId: string; readonly cvmId: string; readonly instanceType: string; readonly payer: "gray" | "relay" }): Promise<void>;
  /** The VM's billing row ends: every open row of the app, or, with `cvmId`, that instance's only. */
  endUsage(input: { readonly opId: string; readonly appId: string; readonly cvmId?: string }): Promise<void>;
  bootEvents(input: { readonly opId: string; readonly bootId: string; readonly events: readonly BootEventRow[] }): Promise<number>;
  /**
   * The operation's end. A failure's `detail` (S58) is the relay token service's code of a boot it refused (class
   * `token_refused`: one of TOKEN_SERVICE_CODES or `other`), Phala's error code of a request it refused, or how the watch
   * ended a boot with no failure line (WATCH_END_DETAILS), else null; the console keeps it as `failure_detail` (0037).
   */
  finish(input: {
    readonly opId: string;
    readonly outcome: "succeeded" | "failed";
    readonly failure: { readonly code: string; readonly class: BootFailureClass | null; readonly step: string | null; readonly detail: ProvisionFailureDetail | null } | null;
  }): Promise<void>;
  watched(): Promise<
    readonly {
      readonly relayId: string;
      readonly cvmId: string;
      readonly bootId?: string | null;
      readonly bootStartedMs?: number | null;
      readonly vmBootMinuteMs?: number | null;
      readonly activeOp?: boolean;
      readonly entryOrigins?: readonly string[];
      readonly unownedIncomplete?: boolean;
    }[]
  >;
  /**
   * The failed deployments that may have left a CVM at Phala no record names (Audit 1 F-06d): an app recorded, no CVM
   * recorded, and the deployment `failed` (so no operation queued or running). The minute pass lists each app's CVMs and pages operations
   * (`lane_stack_vm_orphan_cvm`) for one Phala still runs.
   */
  orphanApps(): Promise<readonly { readonly relayId: string; readonly workspaceId: string; readonly appId: string }[]>;
  /**
   * Records boot events observed for a reboot no provisioner operation started (direct Phala restart or host reboot).
   * Optional so a newer provisioner degrades cleanly against an older console.
   */
  observedBoot?(input: {
    readonly relayId: string;
    readonly bootId: string;
    readonly bootStartedMs: number;
    readonly events: readonly BootEventRow[];
  }): Promise<{ readonly bootId: string; readonly added: number; readonly switched: boolean }>;
  /**
   * A restart the relay signed (S53, life/image's restart requests): queued as `relay-signed:<request id>`, or the
   * code that refuses it now (`busy`: an operation already runs, which boots the VM with the relay's current image).
   */
  queueSignedRestart(input: { readonly relayId: string; readonly requestId: string; readonly appId: string }): Promise<{ readonly opId: string } | { readonly refused: string }>;
  /** P7: Gray's copies of the operation's relay's app (`stack.vault.*`), headers only; a console before it throws. */
  vaultCopies?(input: { readonly opId: string }): Promise<VaultCopyHeads>;
  /**
   * docs/design/relay-release-zero-downtime.md: an `upgrade` queued for each relay (at most `limit`) whose running VM
   * should move to the newest Gray release the relay accepted, when every condition of the move holds.
   */
  queueReleaseMoves(input: { readonly limit: number }): Promise<{ readonly queued: readonly string[] }>;
  containers(input: { readonly relayId: string; readonly online: boolean; readonly containers: unknown }): Promise<{ readonly crashLoop: readonly string[] }>;
  /**
   * The minute pass's read of a running operation whose Workflow ended without writing its end (gray-provisioner
   * src/pass.ts `removeOrphanReplica`): the operation's kind, its deployment's three instances and keys, and which
   * operation started the usage row of the recorded new instance. Null once the operation is not running. Optional so a
   * newer provisioner degrades cleanly against an older console (no read, nothing removed).
   */
  replicaRecord?(input: { readonly opId: string }): Promise<ReplicaRecord | null>;
}

/** What `replicaRecord` answers: the console's own records, read in one transaction. */
export interface ReplicaRecord {
  readonly kind: ProvisionKind;
  readonly relayId: string;
  readonly appId: string | null;
  readonly cvmId: string | null;
  readonly laneKeyId: string | null;
  readonly retiringCvmId: string | null;
  readonly retiringLaneKeyId: string | null;
  readonly nextCvmId: string | null;
  readonly nextLaneKeyId: string | null;
  /** The `op_id` of the usage row (lane_stack_vm_usage) of the app's `nextCvmId`, null when there is none. */
  readonly nextUsageOpId: string | null;
}

// ------------------------------------------------------------------------------------------------- Gray's relayer (phase 2, P5a-3)

const evmAddress = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const uintText = z.string().regex(/^(0|[1-9][0-9]{0,77})$/);

/**
 * A guardian's signed decision for Gray's relayer (docs/design/relay-no-always-on-host.md 3.2, 13.11 P5a-3): the JSON
 * gray-assistant prints for `releases approve|reject`, `pause` and `unpause` (relay-kit `signedActionJson`; its
 * `function` and `calldata` members may come along and are recomputed, never sent as given). `kind` and `hash` for an
 * approve or veto (of a compose, an OS image or an upgrade of the contract); null for a pause or unpause. The relay never
 * removes (a veto can be undone, a removal cannot). The signature is the guardian key's 65 bytes (ECDSA). The relay's
 * own settings (13.13): `set_delay` names `new_delay` (seconds, at most 7 days; the guardian or the recovery key signs),
 * `set_guardian` and `set_recovery` name `new_address` (the recovery key signs); kind and hash are null for them.
 */
export const relayerActionSchema = z
  .object({
    action: z.enum(["approve", "veto", "pause", "unpause", "set_delay", "set_guardian", "set_recovery"]),
    kind: z.enum(["compose", "os_image", "implementation"]).nullable(),
    hash: z.string().regex(/^0x[0-9a-f]{64}$/).nullable(),
    new_delay: z.string().regex(/^(0|[1-9][0-9]{0,6})$/).refine((v) => Number(v) <= 604_800, "at most 7 days").optional(),
    new_address: evmAddress.optional(),
    chain_id: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    contract: evmAddress,
    version: uintText,
    signer: evmAddress,
    nonce: uintText,
    deadline: uintText,
    signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/),
    function: z.string().max(64).optional(),
    calldata: z.string().max(20_000).optional(),
  })
  .strict()
  .refine(
    (a) =>
      (a.action === "approve" || a.action === "veto" ? a.kind !== null && a.hash !== null : a.kind === null && a.hash === null) &&
      (a.new_delay !== undefined) === (a.action === "set_delay") &&
      (a.new_address !== undefined) === (a.action === "set_guardian" || a.action === "set_recovery"),
    {
      message: "an approve or veto names its kind and hash; set_delay its new_delay, set_guardian and set_recovery their new_address; nothing else names any",
      path: ["kind"],
    },
  );
export type RelayerAction = z.infer<typeof relayerActionSchema>;

/** The first line of a relayer request the relay key signs (the restart request's form, S53). */
export const RELAYER_REQUEST_DOMAIN = "gray-relay-stack-relayer/v1";

/**
 * gray-assistant's default for a guardian's decision: `POST /v1/lane-stack/relayer` with the decision and the relay key's
 * Ed25519 signature over `relayerRequestMessage`, verified with the key the relay registered, as its restart requests are.
 */
export const relayerRequestSchema = z
  .object({ relay_id: z.string().regex(LANE_RELAY_ID_PATTERN), decision: relayerActionSchema, signature: z.string().regex(/^[0-9a-f]{128}$/) })
  .strict();
export type RelayerRequest = z.infer<typeof relayerRequestSchema>;

/**
 * The bytes the relay key signs: the domain, the relay id and each signed member of the decision, one a line; a
 * `set_*` decision's new value last (the action, on line 3, says whether the line is there).
 */
export function relayerRequestMessage(relayId: string, d: RelayerAction): Uint8Array {
  const lines = [RELAYER_REQUEST_DOMAIN, relayId, d.action, d.kind ?? "", d.hash ?? "", String(d.chain_id), d.contract, d.version, d.signer, d.nonce, d.deadline, d.signature];
  const value = d.new_delay ?? d.new_address;
  if (value !== undefined) lines.push(value);
  return new TextEncoder().encode(lines.join("\n"));
}

/**
 * Why Gray's relayer did not submit a decision, each with the HTTP status the console answers and the words the panel
 * and gray-assistant show. `not_sponsored`, `unavailable`, `busy` and `over_limit` are Gray's side (the relay may `--submit` itself);
 * the rest are the decision's own.
 */
export const RELAYER_REFUSALS = {
  not_sponsored: { status: 503, text: "Gray does not submit guardian decisions here. Send it yourself: gray-assistant ... --submit --rpc <url> (a few cents of Base ETH from the guardian key)." },
  unavailable: { status: 503, text: "Gray could not reach Base just now. Retry in a minute, or send it yourself with --submit." },
  busy: { status: 503, text: "Gray's relayer has a transaction waiting to be mined. Retry in a minute, or send it yourself with --submit." },
  // Review 2026-11-09b chain #1: past the relayer's gas ceiling or a day's spend cap nothing is sent.
  over_limit: { status: 503, text: "Gray does not pay for this; submit it yourself: gray-assistant ... --submit --rpc <url> (a few cents of Base ETH from the guardian key)." },
  chain: { status: 422, text: "The decision is signed for another chain than your contract is on." },
  no_contract: { status: 422, text: "There is no contract at that address on Base yet: Deploy deploys it." },
  not_guardian: { status: 422, text: "The signer is neither your contract's guardian nor its recovery address." },
  superseded: { status: 422, text: "A later decision on the same release (or on pause) superseded this signature. Sign it again." },
  nonce: { status: 422, text: "The signature names another nonce than the signer's next one. Sign it again (gray-assistant reads the nonce)." },
  expired: { status: 422, text: "The signature's deadline has passed. Sign it again." },
  reverted: { status: 422, text: "Your contract would refuse this decision (a bad signature, or a release not proposed or removed)." },
  not_proposer: { status: 422, text: "The message is not signed by the contract's proposer, Gray's release key." },
} as const;
export type RelayerRefusal = keyof typeof RELAYER_REFUSALS;

/** Operator-facing text for the `sent_unconfirmed` outcome (not a refusal: the transaction was recorded/broadcast). */
export const RELAYER_SENT_UNCONFIRMED_TEXT = "Gray's relayer broadcast the transaction, but its receipt was not confirmed in time. Confirm it on Base before retrying.";

export type RelayerAnswer =
  | { readonly ok: true; readonly transactionHash: string }
  | { readonly ok: false; readonly code: "sent_unconfirmed"; readonly transactionHash: string; readonly detail: string | null }
  | { readonly ok: false; readonly code: RelayerRefusal; readonly detail: string | null; readonly transactionHash?: string };

/** Ledger status of a relayer transaction looked up by hash (original or fee-bumped replacement). */
export type RelayerTxStatusState = "pending" | "mined_success" | "mined_reverted" | "replaced" | "dropped" | "unknown";

export interface RelayerTxStatus {
  readonly status: RelayerTxStatusState;
  readonly hash?: string;
}

/**
 * One signed item of the release tool's proposals file (`gray-release-proposals/1`, deploy/tee/release/proposals.mjs,
 * `@gray/relay-app-auth` `proposerItemJson`): Gray's proposer's `Propose` or `Remove` of a release on one relay's
 * contract (docs/design/relay-no-always-on-host.md 13.11 P5b). The digest is checked against the fields
 * (`parseProposerItem`) wherever the item is read; `typed_data` is the offline signer's and is not carried.
 */
export const relayerProposalSchema = z
  .object({
    relay_id: z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/),
    chain_id: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    contract: evmAddress,
    action: z.enum(["propose", "remove"]),
    kind: z.enum(["compose", "os_image"]),
    hash: z.string().regex(/^0x[0-9a-f]{64}$/),
    version: uintText,
    proposer: evmAddress,
    nonce: uintText,
    deadline: uintText,
    digest: z.string().regex(/^0x[0-9a-f]{64}$/),
    signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/),
  })
  .strict();
export type RelayerProposal = z.infer<typeof relayerProposalSchema>;

/**
 * gray-provisioner's `Operations` entrypoint, for the console's PROVISIONER binding: `wake` starts what the console just
 * queued without waiting for the provisioner's minute pass. It takes nothing and decides nothing; the pass starts
 * whatever a wake missed.
 */
export interface ProvisionerWakeRpc {
  wake(): Promise<{ readonly started: number; readonly restarts: number }>;
}

/**
 * gray-provisioner's Relayer entrypoint as the console calls it through its RELAYER binding (P5a-3): the provisioner
 * holds the relayer key and the chain; the console has checked the relay's session, that the contract is the relay's,
 * the chain and the deadline, and the rate.
 */
export interface RelayerRpc {
  submit(input: { readonly relayId: string; readonly action: RelayerAction }): Promise<RelayerAnswer>;
  /**
   * Gray's proposer's signed `Propose` or `Remove` (P5b), from an operator's route only: the console has checked the
   * operator, that the contract is the relay's and the chain. The provisioner checks the signer is the contract's
   * `proposer()`, the nonce, a `Remove`'s version and the simulated call, sends it and waits for its receipt up to
   * `deadlineMs` (or `RELAY_CHAIN_RECEIPT_TIMEOUT_MS`); if broadcast was recorded but receipt confirmation did not
   * complete in time or hit an ambiguous broadcast RPC error, it answers `sent_unconfirmed` with `transactionHash`.
   */
  propose(input: { readonly relayId: string; readonly proposal: RelayerProposal; readonly deadlineMs?: number }): Promise<RelayerAnswer>;
  /**
   * Read-only lookup of a relayer transaction's ledger state by hash (matching the original hash or any fee-bumped
   * replacement): lets the console's release cron clear a `pending_confirmation` row only once the ledger has
   * definitively settled it as dropped, replaced, or reverted (or once the signed proposal deadline has passed).
   * Optional on the interface for staged rollouts and older test stubs.
   */
  status?(input: { readonly hash: string }): Promise<RelayerTxStatus>;
}

// ------------------------------------------------------------------------------------------------- the agent channel (P12)

/**
 * The relay's lane instance as Gray's console answers gray-assistant's signed agent status (`POST /v1/lane-stack/agent-
 * status`, member `instance`): the values the provisioner published on the relay's record (S12's `lane.instances`:
 * app id, lane origin, KMS CA key; null until a Deploy, and again after a Delete) and the deployment's state. The
 * answer is not signed: gray-assistant adopts an instance only once the lane at that origin attests with these values
 * (docs/relay-stack-provisioner.md section 9), which is the check the relay's operator's hand copy never made either.
 */
export const stackInstanceAnswerSchema = z
  .object({
    app_id: z.string().regex(/^[0-9a-f]{40}$/).nullable(),
    // A published origin names no port; a test lane's does (deploy/tee/e2e: `https://127.0.0.1:<port>`).
    // An outbound relay's is the entry's tunnel route (docs/design/relay-outbound-only.md section 5), which only a kit with
    // the tunnel transport is given (the kit gate, R10).
    lane_origin: z.string().regex(/^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?(\/v1\/peer\/tunnel\/[A-Za-z0-9._:-]{1,128})?$/).nullable(),
    kms_ca_pubkey: z.string().regex(STACK_KMS_CA_PUBKEY_PATTERN).nullable(),
    deployment: z.enum(DEPLOYMENT_STATES),
  })
  .strict();
export type StackInstanceAnswer = z.infer<typeof stackInstanceAnswerSchema>;

