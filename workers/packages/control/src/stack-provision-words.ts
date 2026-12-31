/**
 * The relay-stack provisioner's closed word lists (docs/relay-stack-provisioner.md), re-exported by stack-provision.ts.
 * This file imports nothing, so the console's contract (workers/console/src/lane-stack/provision-contract.ts) and the
 * frontend's tests that read the contract take it without the workers/ workspace's dependencies, as
 * packages/lane-wire/src/stack-health.ts is for the health contract.
 */

/**
 * `rollout` (docs/design/relay-zero-downtime.md): a relay-signed image rollout or rollback, make before break: a second
 * instance of the relay's app boots the image, is sealed and serves, then the first drains and goes. `upgrade`
 * (docs/design/relay-release-zero-downtime.md): the same, onto the newest Gray release the relay accepted, queued by Gray
 * itself; the second instance gets the new release by a compose update of that instance before it boots for real.
 */
export const PROVISION_KINDS = ["deploy", "restart", "delete", "rollout", "upgrade"] as const;
export type ProvisionKind = (typeof PROVISION_KINDS)[number];

// ------------------------------------------------------------------------------------------------- operations (P5)

/** Each kind's steps, in the order the provisioner runs them; the panel shows "step N of M" from this list. */
export const PROVISION_STEPS = {
  deploy: ["check", "provision", "publish", "create", "watch"],
  restart: ["check", "restart", "watch"],
  delete: ["check", "unbind", "remove_vm", "unpublish"],
  // docs/design/relay-zero-downtime.md: a second instance of the relay's app (replicate, then its boot watched, the old
  // VM serving meanwhile), the deployment moved to it (shift), the old VM's requests finishing (drain), the old VM gone.
  rollout: ["check", "replicate", "watch", "shift", "drain", "remove_old"],
  // docs/design/relay-release-zero-downtime.md: as a rollout, the replica held (no value in its env) until `update` gives
  // that instance the new release's compose and its own env.
  upgrade: ["check", "replicate", "update", "watch", "shift", "drain", "remove_old"],
} as const satisfies Record<ProvisionKind, readonly string[]>;
/**
 * A phase-2 Deploy (docs/design/relay-no-always-on-host.md 3.2, 13.11 P5a-2): before the app is provisioned, `contract`
 * puts the relay's own contract on Base (deployed through the CREATE2 proxy, registered on Phala's DstackKms, the
 * guardian's pairing approvals submitted), whose address is the app id. A deploy queued for such a relay counts these.
 */
export const PHASE2_DEPLOY_STEPS = ["check", "contract", "provision", "publish", "create", "watch"] as const;
/**
 * P7 (docs/design/relay-no-always-on-host.md 13.4): a phase-2 VM's image rollout first waits for `copies`, Gray's copy of
 * the vault sealed for the designated image and of the boot box at the receipt's version, so the second instance can
 * open them; its Gray release move first waits for `awaiting_effective`, the release's compose hash effective on the
 * relay's contract, so the second instance's keys are released.
 */
export const PHASE2_ROLLOUT_STEPS = ["check", "copies", "replicate", "watch", "shift", "drain", "remove_old"] as const;
export const PHASE2_UPGRADE_STEPS = ["check", "awaiting_effective", "replicate", "update", "watch", "shift", "drain", "remove_old"] as const;
export type ProvisionStep =
  | (typeof PROVISION_STEPS)[ProvisionKind][number]
  | (typeof PHASE2_DEPLOY_STEPS)[number]
  | (typeof PHASE2_ROLLOUT_STEPS)[number]
  | (typeof PHASE2_UPGRADE_STEPS)[number];

/** The steps an operation of `kind` counts: a phase-2 Deploy's include `contract`, a rollout's `copies`, an upgrade's `awaiting_effective`. */
export function provisionStepsOf(kind: ProvisionKind, phase2: boolean): readonly string[] {
  if (!phase2) return PROVISION_STEPS[kind];
  return kind === "deploy" ? PHASE2_DEPLOY_STEPS : kind === "rollout" ? PHASE2_ROLLOUT_STEPS : kind === "upgrade" ? PHASE2_UPGRADE_STEPS : PROVISION_STEPS[kind];
}

/** Every step of every list, once: what a table of the steps' words must cover. */
export const ALL_PROVISION_STEPS: readonly ProvisionStep[] = [
  ...new Set<ProvisionStep>([...Object.values(PROVISION_STEPS).flat(), ...PHASE2_DEPLOY_STEPS, ...PHASE2_ROLLOUT_STEPS, ...PHASE2_UPGRADE_STEPS]),
];

/**
 * The list an operation's `step_index` is counted on, from the count it keeps (`step_count`): a kind's two lists differ
 * in length wherever they differ at all. What shows "step N of M" names its steps from this list, never from the kind's
 * phase-1 list alone.
 */
export function provisionStepsCounted(op: { readonly kind: ProvisionKind; readonly step_count: number }): readonly string[] {
  const phase2 = provisionStepsOf(op.kind, true);
  return op.step_count === phase2.length ? phase2 : provisionStepsOf(op.kind, false);
}

/**
 * Where `step` puts an operation as it starts: the list the operation counts on from here and the step's place in it
 * (from 1), or null when `step` is no step of the operation. The phase-2 list is the one the operation counted at its
 * request, or, when the relay became phase 2 between the request and the plan, the one its first phase-2 step (a
 * Deploy's `contract`, a rollout's `copies`, an upgrade's `awaiting_effective`) brings.
 */
export function provisionPlaceOf(op: { readonly kind: ProvisionKind; readonly step_count: number }, step: string): { readonly steps: readonly string[]; readonly index: number } | null {
  const phase1 = provisionStepsOf(op.kind, false);
  const phase2 = provisionStepsOf(op.kind, true);
  const steps = op.step_count === phase2.length || (!phase1.includes(step) && phase2.includes(step)) ? phase2 : phase1;
  const at = steps.indexOf(step);
  return at < 0 ? null : { steps, index: at + 1 };
}

/**
 * Steps no list has any more, in the words they had. An operation from before keeps such a step as its place (`step`),
 * and what names a step in words reads these after its own table, so an old operation never shows a step's identifier.
 * 2026-11-06: `dns` (a Deploy's) and `remove_dns` (a Delete's) went when the provisioner stopped writing DNS records.
 */
export const RETIRED_PROVISION_STEP_WORDS = {
  dns: "writing the lane's DNS records",
  remove_dns: "removing the DNS records",
} as const satisfies Readonly<Record<string, string>>;

/**
 * Why Gray does not move a relay's running VM to the release a Deploy would boot now (docs/design/relay-release-zero-
 * downtime.md section 2), as the panel's `release.move.blocked` names it:
 *
 * - `moves_off`: Gray has not turned release moves on (LANE_STACK_RELEASE_MOVES, or the rollout gate and the entry);
 * - `kit_below_rollout`: the relay's gray-assistant is below the rollout gate's kit (it would not seal a second instance);
 * - `not_running`: the VM is not running (failed, or Gray has no instance id for it);
 * - `busy`: an operation is queued or running;
 * - `not_outbound`, `key_per_app`, `os_image`, `kms`: the release is not one an instance of this app can take (a public
 *   name, one bridge key id per app, another OS image, another KMS); a Delete and Deploy boots it;
 * - `kit_outdated`, `image_standard_outdated`, `relay_incomplete`: the relay's kit, container image standard or settings do not yet meet the release's requirements;
 * - `retry_wait`: a move to it failed; Gray tries again at `retry_ms`;
 * - `retry_paused`: moves to it failed after making a VM too often (provision.ts RELEASE_MOVE_MADE_VM_MAX, since its last
 *   move that went through; a way back to an older OS image counts every failed move); Gray does not try again by itself, only on an operator's retry (`retry_ms` null).
 */
export const RELEASE_MOVE_BLOCKS = [
  "moves_off",
  "kit_below_rollout",
  "not_running",
  "busy",
  "not_outbound",
  "key_per_app",
  "os_image",
  "kms",
  "kit_outdated",
  "image_standard_outdated",
  "relay_incomplete",
  "retry_wait",
  "retry_paused",
] as const;
export type ReleaseMoveBlock = (typeof RELEASE_MOVE_BLOCKS)[number];

export const PROVISION_OP_STATES = ["queued", "running", "succeeded", "failed"] as const;
export type ProvisionOpState = (typeof PROVISION_OP_STATES)[number];

/** A relay's deployment as the panel shows it (lane_stack_deployments.state). */
export const DEPLOYMENT_STATES = ["none", "deploying", "running", "failed", "restarting", "deleting", "deleted"] as const;
export type DeploymentState = (typeof DEPLOYMENT_STATES)[number];

/**
 * Where one encrypted env value comes from (P4). The provisioner fills every name of the profile's `allowed_envs` from
 * exactly one of these; a literal is for a public value the profile fixes (a bridge URL), never a secret.
 * - `bridge_seed`: the VM's bridge key seed, made inside the create step and stored nowhere (P2);
 * - `gray_registry`, `gray_registry_username`, `gray_registry_password`: Gray's image-pull credential (the
 *   provisioner's vars and its one registry secret, S8a), named only by the profile of a release on the earlier
 *   private lane image; a release on the public ghcr.io/gray-ai-dev/gray-lane maps the three names to empty literals;
 * - `relay_id`, `relay_token_url`, `relay_registry`, `relay_public_key`: the relay's record and its lane record's
 *   signing key (lifecycle §3.2: the relay's identity comes at boot);
 * - `lane_hostname`, `lane_origin`, `lane_key_id`: the deployment's own values, from the profile's templates.
 */
export const PROVISION_ENV_SOURCES = [
  "bridge_seed",
  "gray_registry",
  "gray_registry_username",
  "gray_registry_password",
  "relay_id",
  "relay_token_url",
  "relay_registry",
  "relay_public_key",
  "lane_hostname",
  "lane_origin",
  "lane_key_id",
] as const;
export type ProvisionEnvSource = (typeof PROVISION_ENV_SOURCES)[number];
export type ProvisionEnvValue = ProvisionEnvSource | { readonly literal: string };

/**
 * The boot timeline's closed words, in the order a good boot reaches them. The provisioner writes the first two itself;
 * the serial console gives the rest: the kernel's first line, the measured pre-launch's fixed status lines
 * (`gray-prelaunch: <label>`, deploy/tee/pre-launch.stack.sh), dstack's compose service's container lines, and the
 * lane's /healthz answering (`serving`). A failure is `prelaunch_failed`, `compose_failed` or `boot_timed_out`.
 * `token_service_waiting` is the provisioner's own: the relay's token service did not answer, and the VM is restarted
 * after a wait (P8a); it opens the next boot's timeline, its `step` the attempt (`2/4`).
 */
export const BOOT_EVENTS = [
  "requested",
  "vm_created",
  "kernel_started",
  "prelaunch_cert_dir",
  "prelaunch_tmpfs",
  "prelaunch_bridges_closed",
  "prelaunch_gray_images",
  "prelaunch_challenge",
  "prelaunch_quote",
  "prelaunch_token",
  "prelaunch_registry_login",
  "prelaunch_relay_image",
  "prelaunch_no_volume",
  "prelaunch_credential_deleted",
  "prelaunch_sealed",
  "prelaunch_identity",
  "prelaunch_image_signature",
  "prelaunch_image_slot",
  "prelaunch_image_measured",
  "prelaunch_token_retry",
  "prelaunch_token_held",
  // P2d (docs/design/relay-no-always-on-host.md 13.11): a phase-2 boot opens the sealed boot box instead of asking a token
  // service, or runs the empty slot (its reason in `step`).
  "prelaunch_boot_box_retry",
  "prelaunch_boot_box",
  "prelaunch_designation_signature",
  "prelaunch_no_boot_box",
  "prelaunch_empty_slot",
  // Review 1109b design #2: the designated image's login or pull retried, or an image the boot cannot run (the empty
  // slot, waiting for the relay's repair; the reason in `step`).
  "prelaunch_relay_image_retry",
  "prelaunch_relay_image_unusable",
  "prelaunch_other",
  "egress_started",
  "acme_started",
  "acme_exited",
  "lane_started",
  "isolation_check_started",
  "isolation_check_exited",
  "relay_started",
  "compose_finished",
  "serving",
  "prelaunch_failed",
  "compose_failed",
  "boot_timed_out",
  "token_service_waiting",
] as const;
export type BootEvent = (typeof BOOT_EVENTS)[number];

/**
 * Whose side a failed boot is on, and so what the relay can do about it (P9). `token_service`: the relay's token
 * service did not answer; `token_refused`: it answered with a refusal, whose code (TOKEN_SERVICE_CODES) the boot event
 * carries and whose words (`TOKEN_SERVICE_CODE_WORDS`) say whose side that one is on.
 */
export const BOOT_FAILURE_CLASSES = ["token_service", "token_refused", "relay_registry", "relay_image", "gray_registry", "gray_platform", "timeout"] as const;
export type BootFailureClass = (typeof BOOT_FAILURE_CLASSES)[number];

/**
 * The relay's token service's refusal codes (relay-kit `PULL_TOKEN_REFUSALS`, whose test holds the two lists equal):
 * what a refusal answers as `{"error": "<code>"}`, what the measured pre-launch prints on the serial console when it
 * reads one (`gray-prelaunch: pull-token service held the boot (<code>), retrying` for a 5xx or 429 it waits out,
 * `gray-prelaunch: FAILED: the pull-token request (<code>)` for any other), and what gray-assistant's agent status reports
 * as its latest (`boot`). A code outside the list is read as `other`, its text dropped.
 */
/**
 * How a boot the provisioner's watch ended without a failure line of its own (no `gray-prelaunch: FAILED`): Phala
 * reported the VM stopped with nothing in progress (`vm_stopped`), nothing in progress and no serial line of the boot
 * (`vm_silent`), Phala held the VM `awaiting_finality` past the watch's ceiling for it (`awaiting_finality`), or the
 * watch ran out (`timeout`). The provisioner sends it as the failure's detail, the console keeps it as `failure_detail`
 * (0037), so a failed Deploy says which (staging 2026-12-16: three Deploys ended `gray_platform` with an empty detail
 * and only the boot events said `vm_silent`). The console reads a new word before a provisioner sends it: it deploys first.
 */
export const WATCH_END_DETAILS = ["vm_silent", "vm_stopped", "awaiting_finality", "timeout"] as const;
export type WatchEndDetail = (typeof WATCH_END_DETAILS)[number];

export const TOKEN_SERVICE_CODES = [
  "method_not_allowed",
  "request_too_large",
  "request_invalid",
  "spki_invalid",
  "challenge_capacity",
  "registry_credential_expired",
  "relay_image_unlisted",
  "verifier_busy",
  "nonce_unknown",
  "nonce_used",
  "nonce_expired",
  "quote_invalid",
  "tee_not_tdx",
  "tcb_not_up_to_date",
  "event_log_invalid",
  "rtmr3_mismatch",
  "event_log_after_system_ready",
  "stack_identity_missing",
  "stack_identity_invalid",
  "stack_identity_mismatch",
  "report_data_mismatch",
  "compose_hash_mismatch",
  "release_list_unavailable",
  "compose_not_listed",
  "release_rejected",
  "release_not_accepted",
  "os_image_missing",
  "os_image_not_listed",
  "os_image_rejected",
  "os_image_dev",
  "os_image_unverified",
  "os_image_not_accepted",
  "os_image_retiring",
  "os_image_measurements",
  "app_id_mismatch",
  "key_provider_mismatch",
  "release_not_stack",
  "pre_launch_not_pinned",
  "app_compose_refused",
  "issue_record_failed",
] as const;
export type TokenServiceCode = (typeof TOKEN_SERVICE_CODES)[number];

/**
 * Phase 2's release notices (docs/design/relay-no-always-on-host.md 3.2 "How the relay learns of a proposal", 13.11
 * P5b-2): a Gray release proposed on the relay's contract, a reminder two days before it takes effect while it is still undecided (for a wait of 3 days or more), and the
 * release taking effect, and a day before the release's traffic window closes while the VM still serves an older one
 * (`relay_release_traffic`, @gray/control release-traffic.ts). Each is told once per release (lane_stack_relay_releases), not an open/resolved condition.
 */
export const RELAY_RELEASE_NOTICE_KINDS = ["relay_release_proposed", "relay_release_reminder", "relay_release_effective", "relay_release_traffic"] as const;
export type RelayReleaseNoticeKind = (typeof RELAY_RELEASE_NOTICE_KINDS)[number];

/**
 * What a relay is told about by e-mail and webhook (lifecycle §3.7): a failed boot (the token service unreachable is
 * its `token_service` class), its registry token near its end (only once gray-assistant reports it), Gray's release list
 * stale, a release waiting for the relay, a move of its VM to a Gray release that failed and is tried again
 * (`release_move_failed`, docs/design/relay-release-zero-downtime.md), a container crash loop, account-health problems
 * (S46's states), and the VM's credential lease past its renewal (S45, the credentials list's `lease_expiring`), most of
 * its calls failing for a few
 * minutes (`relay_failing`, its container's own failures included), connection resets on its accounts over the last
 * hour (`account_connection_resets`, console failures.ts `connectionResetWarning`), sustained per-model capacity
 * saturation (`capacity_saturated`, console capacity-saturation.ts), and a non-compliant change: the relay
 * taken out of routing (`relay_ejected`), or the change recorded with the relay left routing (`relay_violation`).
 */
export const RELAY_ALERT_KINDS = [
  "boot_failed",
  "registry_token_expiring",
  "release_list_stale",
  "release_pending",
  "release_move_failed",
  "container_crash_loop",
  "account_health",
  "lease_expiring",
  "relay_failing",
  "account_connection_resets",
  "capacity_saturated",
  "relay_ejected",
  "relay_violation",
  "vm_billing_past_due",
  "offer_action_required",
  "vm_reclaimed",
  "vm_decided",
  ...RELAY_RELEASE_NOTICE_KINDS,
] as const;
/**
 * The kinds a relay cannot turn off (docs/design/relay-ejection.md): Gray took the relay out of routing for a
 * non-compliant change to a request or an answer, which only Gray's operators undo (`relay_ejected`), or, while the
 * console runs LANE_STACK_EJECTION=record, recorded such a change and left the relay routing (`relay_violation`); and
 * active model offers Gray's routing passes over under today's rules, a long-context threshold above the model's
 * (`offer_action_required`); and
 * Gray's operators deleted the relay's VM (`vm_reclaimed`, told once when the delete ends, with their reason); and
 * Gray's operators approved or refused the VM the relay asked for (`vm_decided`, told once per decision: the wait is
 * hours to a day, long after the agent's setup session ended, and nothing else tells the relay it can go on).
 */
/**
 * A gray-assistant command as the relay's host runs it: the kit is a docker compose project and nothing of it runs
 * between commands, so each is one container in the kit directory (the kit's AGENTS.md). Every command Gray gives a
 * relay (a notice's `command`, a refusal's, the Set up checklist's) is spelled through this; no `gray-assistant`
 * binary is on the host's PATH.
 */
export const KIT_RUN = "docker compose run --rm --no-deps agent";
export const kitRun = (command: string): string => `${KIT_RUN} ${command}`;

export const RELAY_ALERT_REQUIRED_KINDS = ["relay_ejected", "relay_violation", "vm_billing_past_due", "offer_action_required", "vm_reclaimed", "vm_decided"] as const satisfies readonly (typeof RELAY_ALERT_KINDS)[number][];
export type RelayAlertKind = (typeof RELAY_ALERT_KINDS)[number];

/** Shared alert closure titles used when an alert ends without the underlying condition recovering. */
export const ALERT_CLOSED_NO_VM = "An alert is closed because your deployment has no VM now";
/** An `account_health` alert that ends while an account it named is paused: pausing fixes nothing. */
export const ALERT_CLOSED_PAUSED = "Account alert closed because the affected accounts were paused, not fixed";
export const RELEASE_MOVE_STOPPED = "Gray is no longer moving your VM to this release";

/**
 * Route-level sub-reasons emitted under `offer_action_required` with alert key `<reason>:<model>`.
 * Pricing-rule compliance alerts use key `"offers"` and match none of these.
 */
export const OFFER_ROUTE_ISSUE_REASONS = [
  "all_requests_declined",
  "no_covering_account",
  "checks_failing",
  "unserved_for_days",
] as const;
export type OfferRouteIssueReason = (typeof OFFER_ROUTE_ISSUE_REASONS)[number];

export interface OfferRouteIssue {
  readonly reason: OfferRouteIssueReason;
  readonly model: string;
}

export function isOfferRouteIssueReason(value: unknown): value is OfferRouteIssueReason {
  return typeof value === "string" && (OFFER_ROUTE_ISSUE_REASONS as readonly string[]).includes(value);
}

/**
 * Extracts the route-level sub-reason and model of an `offer_action_required` alert from `detail` or `alertKey`
 * (`<reason>:<model>`). Returns null for pricing-compliance alerts (`key === "offers"`).
 */
export function offerRouteIssueOf(
  alertKey?: string | null,
  detail?: Readonly<Record<string, unknown>> | null,
): OfferRouteIssue | null {
  if (detail != null && isOfferRouteIssueReason(detail.reason) && typeof detail.model === "string" && detail.model !== "") {
    return { reason: detail.reason, model: detail.model };
  }
  if (typeof alertKey === "string") {
    const colon = alertKey.indexOf(":");
    if (colon > 0) {
      const prefix = alertKey.slice(0, colon);
      const model = alertKey.slice(colon + 1);
      if (isOfferRouteIssueReason(prefix) && model !== "") {
        return { reason: prefix, model };
      }
    }
  }
  return null;
}

/** Canonical opened/resolved title for a route-level `offer_action_required` alert in English or Chinese. */
export function offerRouteIssueTitle(
  issue: OfferRouteIssue,
  event: "opened" | "resolved",
  lang: "en" | "zh" = "en",
): string {
  if (lang === "zh") {
    switch (issue.reason) {
      case "all_requests_declined":
        return event === "resolved"
          ? `部署已恢复接收 ${issue.model} 的请求`
          : `部署拒绝了 ${issue.model} 的全部请求`;
      case "no_covering_account":
        return event === "resolved"
          ? `健康账户已恢复覆盖 ${issue.model}`
          : `没有健康账户覆盖 ${issue.model}`;
      case "checks_failing":
        return event === "resolved"
          ? `${issue.model} 的模型检查已重新通过`
          : `${issue.model} 的模型检查持续失败`;
      case "unserved_for_days":
        return event === "resolved"
          ? `${issue.model} 已恢复提供服务`
          : `${issue.model} 已连续 3 天未能提供服务`;
    }
  }
  switch (issue.reason) {
    case "all_requests_declined":
      return event === "resolved"
        ? `Your deployment is accepting requests for ${issue.model} again`
        : `Your deployment declined all requests for ${issue.model}`;
    case "no_covering_account":
      return event === "resolved"
        ? `A healthy account covers ${issue.model} again`
        : `No healthy account covers ${issue.model}`;
    case "checks_failing":
      return event === "resolved"
        ? `Checks for ${issue.model} are passing again`
        : `Checks for ${issue.model} are failing`;
    case "unserved_for_days":
      return event === "resolved"
        ? `${issue.model} is serving again`
        : `${issue.model} has not been served for 3 days`;
  }
}
/**
 * Gray's operators reclaimed a relay's VM (`vm_reclaimed`; POST /api/v1/ops/lane-stacks/{relay}/vm/reclaim): what the
 * relay keeps and how it comes back, in the notice (the console's message, the e-mail and the webhook) after the
 * operators' reason. The panel's VM tab and Overview say the same beside Deploy (frontend relay-stack-provision.ts).
 */
/**
 * Gray's operators decided the VM a relay asked for (`vm_decided`; provision.ts `decideQuota`): the notice's title by
 * the decision, and what to do. A refusal's message carries the operators' reason before it.
 */
export const VM_APPROVED_TITLE = "Gray approved your VM";
export const VM_REFUSED_TITLE = "Gray did not approve your VM";
export const VM_APPROVED_FIX = "Press Deploy on the VM tab, or have your agent apply the deployment again.";
export const VM_REFUSED_FIX = "Ask Gray before asking again.";
export const VM_RECLAIMED_KEPT = "Your deployment's record, models, prices and pairing are kept.";
export const VM_RECLAIMED_FIX = "When you are ready, press Deploy on the VM tab (or have your agent apply the deployment again), then deliver your accounts again.";
/**
 * What to do about the VM's lease past its renewal (`lease_expiring`), in the alert's e-mail and webhook; the panel's
 * Overview, Credentials and Alerts say the same (frontend relay-stack-health.ts, whose test holds the two together).
 */
export const LEASE_OVERDUE_FIX = `gray-assistant normally renews it well before then. Past it the VM serves no account. On your machine, in gray-assistant's kit directory, run ${kitRun("doctor")}.`;
export const LEASE_EXPIRED_FIX = `The VM serves no account until gray-assistant renews it. On your machine, in gray-assistant's kit directory, run ${kitRun("doctor")}.`;

// ------------------------------------------------------------------------------------------------- VM quota note

/** The most characters (code points) the note of a VM quota request holds (the console's `requestQuota`). */
export const VM_NOTE_MAX_CHARS = 500;
/** What the console answers for a note past VM_NOTE_MAX_CHARS or with a control character (a line break, a tab). */
export const VM_NOTE_RULE = "A note is at most 500 characters on one line.";
/** Whether the console takes `note` as a VM quota request's note: at most VM_NOTE_MAX_CHARS characters, on one line. */
export function vmNoteAccepted(note: string): boolean {
  return [...note].length <= VM_NOTE_MAX_CHARS && !/[\u0000-\u001f\u007f]/.test(note);
}

// ------------------------------------------------------------------------------------------------- prepaid VM billing

/** Closed refusal and diagnostic code when a deployment has no publishable model and price yet. */
export const NO_PRICED_MODEL = "no_priced_model";

/** Canonical `lane_stack_vm_billing.last_renew_error` recorded when a failed, non-serving prepaid VM is not renewed at cycle end. */
export const VM_NOT_RENEWED_FAILED_ERROR = "Not renewed: this VM has failed and is not serving.";
/** Canonical `lane_stack_provision_ops.reclaim_reason` when a failed prepaid VM is reclaimed at grace end without renewal. */
export const VM_NOT_RENEWED_FAILED_REASON = "The VM had still not recovered when the grace window ended, so it was not renewed (no renewal charge).";

/** Which VM action brings an existing failed VM back to Running given `blocked.restart` and billing state. */
export type FailedVmRecoveryAction = "restart" | "restart_renew" | "deploy" | "deploy_new_cycle" | "deploy_billing";

export type FailedVmRecoveryBilling = {
  readonly status: DeploymentBillingStatus;
  readonly paid_until_ms: number | null;
  readonly last_renew_error: string | null;
};

export function failedVmRecoveryActionOf(
  restartRefusal: string | null | undefined,
  billing?: FailedVmRecoveryBilling | null,
  nowMs: number = Date.now(),
): FailedVmRecoveryAction {
  if (restartRefusal === "billing_inactive") {
    if (billing != null) {
      const hasPaidCycle =
        billing.status === "pending_activation" ||
        ((billing.status === "active" || billing.status === "inactive") && billing.paid_until_ms !== null && billing.paid_until_ms > nowMs);
      return hasPaidCycle ? "deploy" : "deploy_new_cycle";
    }
    return "deploy";
  }
  if (restartRefusal === "billing_past_due") {
    if (billing?.last_renew_error === VM_NOT_RENEWED_FAILED_ERROR) return "deploy_new_cycle";
    return "deploy_billing";
  }
  if (
    billing != null &&
    ((billing.status === "past_due" && billing.last_renew_error === VM_NOT_RENEWED_FAILED_ERROR) ||
      (billing.status === "active" && billing.paid_until_ms !== null && billing.paid_until_ms <= nowMs))
  ) {
    return "restart_renew";
  }
  return "restart";
}

/** Canonical `lane_stack_vm_billing.status` values shared across console, OpenAPI contract, and frontend. */
export const VM_BILLING_STATUSES = ["pending_activation", "active", "inactive", "past_due", "reclaimed"] as const;
export type VmBillingStatus = (typeof VM_BILLING_STATUSES)[number];

/** Canonical `Deployment.billing.status` values exposed by `GET /api/v1/provider/lane-stacks/{relay}/deployment`. */
export const DEPLOYMENT_BILLING_STATUSES = ["none", ...VM_BILLING_STATUSES] as const;
export type DeploymentBillingStatus = (typeof DEPLOYMENT_BILLING_STATUSES)[number];
