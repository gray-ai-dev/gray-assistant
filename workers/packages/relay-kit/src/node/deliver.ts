/**
 * Phase 2's one-shot deliveries (docs/design/relay-no-always-on-host.md §3.3, §3.5, 13.3; P4b): what the relay runs on
 * a laptop, once, for a VM that keeps no host of the relay's.
 *
 *     gray-assistant deliver                 the first delivery (the VM waits in the empty slot), or after any change
 *     gray-assistant accounts push           the accounts only (a serving VM)
 *     gray-assistant registry set            a new registry login under the designation the VM runs
 *     gray-assistant stack rollout <image>   a new designation, then the restart
 *     gray-assistant stack rollback          the designation's previous image again, then the restart
 *     gray-assistant stack restart           the restart alone, accepted on the new boot's own attestation
 *
 * The first delivery of a paired kit (`stack.instance: "gray"`, no VM adopted) asks Gray which VM it deployed (the
 * answer to a signed agent status, P12), requires its app to be `chain.contract`'s and its lane origin the entry's
 * tunnel to this relay, and adopts it into control.json once the VM's quote proves it (step 1) and the checks below pass.
 *
 * Each, for a config with a `chain` member and a `stack` section:
 *
 * 1. **Attest** the relay's stack VM through Gray's entry with the agent's own attestation (`createDaemonAttest`: the
 *    quote, the replay, the signed release list, the instance, whose app id must be `chain.contract`), accepting a
 *    phase-2 boot in the empty slot (`allowEmptySlot`, this command's alone), and hold the boot to this relay: its
 *    identity names this relay and this relay key, and a sealed boot runs a designation (phase 2), not a token
 *    service's image (phase 1).
 * 2. **Check the contract** from the config's two RPC endpoints, which must agree (`checkRelayContract`, P4a): the code,
 *    the guardian, the delay, the KMS registration, not paused, and the compose hash and OS image hash this VM measured
 *    `effective`. Before it (P6), the compose the VM measured is checked by its text, which Gray's signed release list
 *    publishes (`app_compose`): it hashes to the measured hash, passes `@gray/lane-compose`'s closed policy with the
 *    list's expectation, names the KMS of the relay's app as its key provider, keeps the KMS lease (`LANE_KMS_URL`) and
 *    binds the vault (`../chain/release-compose.ts`). A list that does not publish the text refuses the delivery.
 * 3. **Build** what to send: the designation (`seq` one above the highest this relay issued, kept in `designation.json`
 *    beside the state file and written before anything is sent, under its lock so two commands never sign one seq, and
 *    above the one the VM runs; `previous` the image the VM attests it runs, never one only signed here), signed with
 *    the relay key, with the registry login of `stack.registry` (its password file), as the boot
 *    box (`@gray/relay-connector/boot-box`); the accounts read once from the source (`./deliver-accounts.ts`). Accounts
 *    for the image the VM runs now go only while it is one of `stack.relay_images`.
 * 4. **Send** them sealed to the attested boot's intake key, signed by the relay key: the boot box to
 *    `/v1/aci/relay-boot-box`, then the accounts to `/v1/aci/relay-credentials`, each pinned to the TLS key the VM
 *    attested (Gray's entry carries ciphertext only), and print the VM's receipts.
 * 5. **Restart** when the receipt says so (the empty slot, or another image): the relay-signed restart request (S53) to
 *    Gray, which the provisioner runs; the relay signs it, Gray only carries it out (`RESTART_WORDS`, measured
 *    2026-11-10: a first delivery about 3 minutes, an image change about 4 when Gray boots a second VM, a plain restart
 *    about 90 s), and the panel shows it. Unless `--no-wait`, the command then attests the VM again until it runs the
 *    designated image.
 *
 * Exit codes: 0 done, 1 refused (an unattested VM, the contract, the VM's refusal, a restart Gray refused, a timeout),
 * 2 usage or I/O. stdout gets sentences and one JSON line; nothing secret is printed (the registry password, the
 * accounts' credentials and the seeds stay in this process).
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { bytesToLowerHex, ed25519PublicKey, ed25519Sign } from "@gray/attest";
import { stackInstanceAnswerSchema } from "@gray/control/stack-provision";
import { get, isObject, parseStrict, parseStrictBytes, toJsonString, type Json, type JsonObject } from "@gray/json";
import { readCappedText } from "@gray/json/read-capped";
import { isRelayDesignationClaim, type StackBootFacts } from "@gray/lane-verify";
import { type CredentialBundle } from "@gray/relay-connector";
import { sealBootBoxDelivery, sealCredentialBundle } from "@gray/relay-connector/seal";
import { BOOT_BOX_DELIVERY_PATH, imageRegistry, type BootBox } from "@gray/relay-connector/boot-box";
import { designationMessage, type Designation } from "@gray/relay-connector/vault";
import type { Hex } from "viem";
import type { ChainCheckResult } from "../chain/checks.ts";
import type { ReleaseContentResult } from "../chain/release-compose.ts";
import { GRAY_PRODUCTION_API_ORIGIN, isRetiredProductionApiOrigin } from "../chain/trust.ts";
import { AGENT_STATUS_PATH, agentStatusDocument, signAgentStatus } from "../daemon/agent-status.ts";
import { credentialFormatHint } from "../daemon/eligibility.ts";
import { failedChecksClause, failedChecksJson, failedChecksText } from "../daemon/failed-checks.ts";
import { attestationMismatch } from "../daemon/stack-boot.ts";
import type { TunnelTicketProvider } from "./peer-tunnel.ts";
import { createTunnelTicketProvider } from "./tunnel-ticket.ts";
import { DaemonTransportError, type DaemonAttestResult, type DaemonFetch, type DaemonSourceAccount, type DaemonStackInstance } from "../daemon/types.ts";
import { LANE_ENDPOINTS, RELAY_KIT_VERSION } from "../endpoints.ts";
import { RelayKitError } from "../errors.ts";
import { isLaneBinding, type LaneBinding } from "../lane-binding.ts";
import { tunnelOriginOf } from "../lane-origin.ts";
import { normalizeHttpsOrigin } from "../verified-report.ts";
import type { ChainContext } from "./chain.ts";
import type { LoadedRelayConfig } from "./config-file.ts";
import { acquireControlLock } from "./control-lock.ts";
import { controlFileBeside, inspectControlFile } from "./daemon/control-file.ts";
import { writeAtomicPrivateFile } from "./daemon/atomic-file.ts";
import { debugStackVm } from "./debug.ts";
import type { ReadAccounts, SkippedAccount } from "./deliver-accounts.ts";
import { readControlView, setStackImageState, setStackInstanceState } from "./control.ts";
import { signedStackRestartRequest, stackRestartRequest, STACK_RESTART_REQUEST_PATH, type StackPost } from "./stack.ts";
import { isStackImageConfirmed, STACK_IMAGE_NOT_CONFIRMED, unconfirmedConfiguredImageGuidance } from "./stack-images.ts";
import { agentCli } from "./agent-cli.ts";

export type DeliverAction = "deliver" | "accounts" | "registry" | "rollout" | "rollback" | "restart";

/** The relay's own record of the designations it issued, beside the state file (0600, not secret). */
export const DESIGNATION_STATE_FILE = "designation.json";
/**
 * What the commands say a restart takes, as measured on 2026-11-10: a first delivery's (Gray boots a second VM for the
 * empty slot) 2 min 42 s, an image rollout's 3 min 44 s, a plain restart's about 90 s.
 */
const RESTART_WORDS = {
  first: "about 3 minutes; it serves nothing until then",
  image: "about 4 minutes when Gray boots a second VM, which takes over once it serves; about 90 s when Gray restarts this one, which serves nothing meanwhile",
  restart: "about 90 s; the entry routes nothing to it meanwhile",
} as const;

/** How long a restart is waited for by default: a second VM's boot (~4 minutes measured) and an image pull, with room. */
export const DELIVER_WAIT_DEFAULT_MS = 15 * 60_000;
const DELIVER_WAIT_POLL_MS = 10_000;
/** What `missing_credential` asks for, beside the account it names: a secret, or the type that has none. */
/** What `unknown_proxy` asks for, beside the account it leaves out. */
const UNKNOWN_PROXY_HINT = `its \`proxy\` names an id accounts.json's \`proxies\` list lacks: \`${agentCli()} proxies\` lists them, \`${agentCli()} accounts proxy\` gives the account another`;

const MISSING_CREDENTIAL_HINT =
  'the source gave no secret for it: give it one there, or list an account that signs in inside the VM with "credential": {"type": "sign_in"}';
/** The largest answer the VM gives (a receipt, a refusal). */
const ANSWER_MAX_BYTES = 64 * 1024;

export interface DeliverIo {
  readonly stdout: (line: string) => void;
  readonly stderr: (line: string) => void;
  readonly now: () => number;
  readonly random: (length: number) => Uint8Array;
  readonly sleep: (ms: number) => Promise<void>;
}

/** One attestation of the stack VM (the CLI's fetches the signed release list and loads the quote verifier first). */
export type DeliverAttest = (input: { readonly origin: string; readonly instance?: LaneBinding; readonly nowSecs: bigint; readonly allowEmptySlot: boolean }) => Promise<DaemonAttestResult>;

export interface DeliverOptions {
  readonly config: LoadedRelayConfig;
  readonly chain: ChainContext;
  /** The relay key's seed. */
  readonly seed: Uint8Array;
  readonly io: DeliverIo;
  readonly action: DeliverAction;
  /** `stack rollout <image>`'s image. */
  readonly image?: string | null;
  /** Integration standard version (`<major>.<minor>`) declared for this rollout (overrides `stack.image_standard`). */
  readonly imageStandard?: string | null;
  readonly wait: boolean;
  readonly timeoutMs?: number;
  /** Tests replace the attestation, the pinned fetch, Gray's POST, the chain read, the source and the password file. */
  readonly attest?: DeliverAttest;
  readonly fetch?: DaemonFetch;
  readonly post?: StackPost;
  readonly chainCheck?: (composeHash: Hex | null, osImageHash: Hex | null) => Promise<ChainCheckResult>;
  /** P6: the check of the measured compose's published text (bare hex hash); by default from Gray's signed list. */
  readonly releaseContent?: (composeHash: string) => Promise<ReleaseContentResult>;
  readonly readAccounts?: () => Promise<ReadAccounts>;
  readonly registryPassword?: () => string;
  /**
   * The first delivery with `stack.instance: "gray"` and no adopted VM: Gray's answer naming the relay's lane instance
   * (`instance` of its answer to a signed agent status), by default posted to `stack.report_origin`.
   */
  readonly stackInstance?: () => Promise<unknown>;
  /** Gray's agent-status route (`stack.report_origin` + AGENT_STATUS_PATH): the signed statuses this command posts. */
  readonly agentStatusPost?: StackPost;
  /**
   * P0-16 two-step rollout gate: Step 1 warns on stderr without breaking existing deployed relays; Step 2 flips this
   * to true so `deliver` refuses unconfirmed image digests with `stack_image_not_confirmed`.
   */
  readonly enforceImageConfirmation?: boolean;
}

/** What `designation.json` holds: the highest seq issued and the last designation, with its signature. */
export interface DesignationState {
  readonly seq: number;
  readonly designation: Designation | null;
  readonly signature: string | null;
}

const COMMAND_NAMES: Readonly<Record<DeliverAction, string>> = {
  deliver: "deliver",
  accounts: "accounts push",
  registry: "registry set",
  rollout: "stack rollout",
  rollback: "stack rollback",
  restart: "stack restart",
};
const RELAY_ID = /^[A-Za-z0-9_.:-]{1,128}$/;
/** How long a command waits for another one's designation (its read, sign and write take milliseconds). */
const DESIGNATION_LOCK_TIMEOUT_MS = 30_000;
/**
 * Gray's deployments whose named instance the first delivery adopts once the VM's quote proves it (P12 rule 3).
 * Includes `failed` when Gray still names the VM (`app_id`, `lane_origin`, `kms_ca_pubkey` set), so a provider whose
 * VM timed out before any model and price were added can add them and run `deliver` without deleting the VM.
 */
const DELIVERABLE_DEPLOYMENTS: ReadonlySet<string> = new Set(["deploying", "running", "restarting", "failed"]);
/**
 * Attestation transport codes eligible for entry-origin rediscovery: `io` covers entry-unreachable errors (DNS, TCP,
 * outer TLS) as well as inner-tunnel timeout/close/TLS/no-certificate failures from `peer-tunnel.ts`, while
 * `tunnel_refused` covers HTTP upgrade refusals on a retired or empty entry. Never includes `tls_spki_mismatch`,
 * `attestation_failed`, `verification`, `pinning`, `report`, `clock`, or any trust failure: those always fail
 * closed. Security holds even when `io` occurs mid-tunnel because any rediscovered candidate must still match
 * `chain.contract` and the adopted `kmsCaPubkey` and pass full quote, compose, and on-chain contract verification
 * before `control.json` is updated.
 */
const REDISCOVERABLE_TRANSPORT_CODES: ReadonlySet<string> = new Set(["io", "tunnel_refused", "unreachable"]);

function isRediscoverableTransportFailure(result: DaemonAttestResult): result is Extract<DaemonAttestResult, { readonly ok: false }> & { readonly stage: "transport" } {
  return !result.ok && result.stage === "transport" && REDISCOVERABLE_TRANSPORT_CODES.has(result.code);
}

export function designationStatePath(config: LoadedRelayConfig): string {
  return join(dirname(config.daemon.stateFile), DESIGNATION_STATE_FILE);
}

/**
 * `designation.json`, or the empty state when there is none (ENOENT only). A file that does not read, for any other
 * reason (its permissions, an I/O error) or as a document, is an I/O error: never a seq below the one issued.
 */
export function readDesignationState(path: string): DesignationState {
  const fail = (): never => {
    throw new RelayKitError("io", `${path} does not read: it holds the designation seq this deployment issued (fix it or restore it, never delete it)`);
  };
  let text: string;
  try {
    text = readFileSync(resolve(path), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { seq: 0, designation: null, signature: null };
    return fail();
  }
  let value: Json;
  try {
    value = parseStrict(text);
  } catch {
    return fail();
  }
  if (!isObject(value)) return fail();
  const seq = get(value, "seq");
  const d = get(value, "designation");
  const signature = get(value, "designation_sig");
  if (typeof seq !== "bigint" || seq < 0n || seq > BigInt(Number.MAX_SAFE_INTEGER)) return fail();
  if (d === null) return { seq: Number(seq), designation: null, signature: null };
  if (!isObject(d) || typeof signature !== "string" || !/^[0-9a-f]{128}$/.test(signature)) return fail();
  const image = get(d, "image");
  const previous = get(d, "previous");
  const relayId = get(d, "relay_id");
  const dSeq = get(d, "seq");
  const issued = get(d, "issued_ms");
  if (typeof image !== "string" || !(previous === null || typeof previous === "string") || typeof relayId !== "string" || typeof dSeq !== "bigint" || typeof issued !== "bigint") return fail();
  return { seq: Number(seq), designation: { image, previous, relayId, seq: Number(dSeq), issuedMs: Number(issued) }, signature };
}

function writeDesignationState(path: string, state: DesignationState): void {
  const d = state.designation;
  writeAtomicPrivateFile(
    path,
    `${toJsonString({
      api_version: 1n,
      seq: BigInt(state.seq),
      designation: d === null ? null : { image: d.image, issued_ms: BigInt(d.issuedMs), previous: d.previous, relay_id: d.relayId, seq: BigInt(d.seq) },
      designation_sig: state.signature,
    })}\n`,
  );
}

/** The stack VM and the instance its quote must prove: the relay's own contract's app (`chain.contract`). */
export function phase2Vm(config: LoadedRelayConfig, chain: ChainContext): { readonly origin: string; readonly instance: LaneBinding } {
  const vm = debugStackVm(config);
  const instance = vm.instance ?? config.daemon.lane.instances.get(vm.origin) ?? null;
  if (instance === null) throw new RelayKitError("usage", `lane.instances names no app for ${vm.origin}`);
  const contract = chain.chain.contract.slice(2).toLowerCase();
  if (instance.appId !== contract) {
    throw new RelayKitError("usage", `the stack VM's app is ${instance.appId}, but chain.contract is ${chain.chain.contract}: a delivery goes only to the app of your own contract`);
  }
  return { origin: vm.origin, instance };
}

/**
 * The stack VM as `phase2Vm` names it, or null while `stack.instance` is "gray" and control.json has adopted none yet,
 * or holds one of another app than `chain.contract`'s. That one is the VM of a pairing before this one: a new pairing on
 * another release has a new contract, so a new app (the contract's address covers its first release), and no delivery
 * goes to the old one. `deliver` then takes Gray's answer as for a first delivery, of this contract's app only, and
 * adopts it once its quote proves it (found 2026-11-10: a Delete, a new pairing and a Deploy left `deliver` refusing the
 * old app with nothing the relay could do about it).
 */
export function adoptedPhase2Vm(config: LoadedRelayConfig, chain: ChainContext): { readonly origin: string; readonly instance: LaneBinding } | null {
  const stack = config.daemon.stack;
  if (stack !== null && stack.instanceSource === "gray" && stack.laneOrigin === null) {
    const inspected = inspectControlFile(controlFileBeside(config.daemon.stateFile));
    if (inspected.kind === "missing") return null;
    if (inspected.kind === "ok") {
      const adopted = inspected.control.stackInstance ?? null;
      if (adopted === null || adopted.appId !== chain.chain.contract.slice(2).toLowerCase()) return null;
    }
  }
  return phase2Vm(config, chain);
}

/**
 * The first delivery's VM (`stack.instance: "gray"`, none adopted): Gray's answer, read as the agent reads it (P12
 * rule 3: three values in their forms, a live deployment, the entry's tunnel to this relay's VM), and its app must be
 * `chain.contract`'s. It is adopted only once the VM's quote proves it (`deliverCommand`). Throws a usage error otherwise.
 */
export function phase2Candidate(answer: unknown, relayId: string, chain: ChainContext): DaemonStackInstance & { readonly adoptedMs: 0 } {
  const parsed = stackInstanceAnswerSchema.safeParse(answer);
  if (!parsed.success) throw new RelayKitError("usage", "Gray's answer names no lane instance this gray-assistant reads; upgrade gray-assistant, or tell Gray");
  const named = parsed.data;
  if (named.app_id === null || named.lane_origin === null || named.kms_ca_pubkey === null || !DELIVERABLE_DEPLOYMENTS.has(named.deployment)) {
    throw new RelayKitError("usage", `Gray names no running VM for this deployment yet (deployment ${named.deployment}): add at least one model and its price, apply relay-stack.json again (the apply queues the Deploy), wait until the VM waits for your delivery, then run \`${agentCli()} deliver\` again`);
  }
  if (!isLaneBinding({ appId: named.app_id, kmsCaPubkey: named.kms_ca_pubkey })) throw new RelayKitError("usage", "Gray's answer names a lane instance that is not an app id and a KMS key");
  let laneOrigin: string;
  try {
    laneOrigin = normalizeHttpsOrigin(named.lane_origin);
  } catch {
    throw new RelayKitError("usage", "Gray's answer names a lane origin that is not an https origin");
  }
  const tunnel = tunnelOriginOf(laneOrigin);
  if (tunnel === null || tunnel.relayId !== relayId) {
    throw new RelayKitError("usage", `Gray names ${laneOrigin}, which is not the entry's tunnel to this deployment's VM (${relayId}); ask Gray to correct your lane instance`);
  }
  const contract = chain.chain.contract.slice(2).toLowerCase();
  if (named.app_id !== contract) {
    throw new RelayKitError("usage", `Gray names app ${named.app_id}, but chain.contract is ${chain.chain.contract}: a delivery goes only to the app of your own contract`);
  }
  return { appId: named.app_id, kmsCaPubkey: named.kms_ca_pubkey, laneOrigin, adoptedMs: 0 };
}

/**
 * Gray's answer to a signed agent status (S45): the relay's lane instance (`instance`, P12). The console answers it to a signed agent status only, so this posts one with nothing in it but the
 * relay, this kit's version and `sources` (a host-less relay runs no agent, so no other status is overwritten; a running
 * agent's next status replaces it; `accepted_compose` null: no release registry here). `sources` is null until the
 * command has read the source; it then posts again with what the source lists and the accounts it left out (`parked`,
 * each with its reason), as the agent does, so Gray adopts an account new to it at once and the panel names each one
 * left out. Each status carries the registry token's end (`stack.registry.expires_at`), so the panel's notice follows
 * a token changed with `registry set`, and the page's address when the config names one (`ui.origin`, as
 * `ui_mode: "public"` with `ui_origin`; docs/design/relay-operator-page.md section 3): where the page is set up, for
 * the panel's jumps, not that it is up now.
 */
async function cliAgentAnswer(
  config: LoadedRelayConfig,
  seed: Uint8Array,
  nowMs: number,
  sources: readonly DaemonSourceAccount[] | null,
  post: StackPost,
  skipped: readonly SkippedAccount[] = [],
): Promise<unknown> {
  const stack = config.daemon.stack;
  if (stack === null) throw new RelayKitError("usage", "the config has no `stack` section");
  const { status } = agentStatusDocument({
    relayId: config.daemon.relayId,
    issuedMs: nowMs,
    agentVersion: RELAY_KIT_VERSION,
    stackOrigin: "",
    replicas: [],
    // A skipped account the panel knows by an id: its closed reason only, never a value.
    parked: skipped.flatMap((s) => (s.panelId === null ? [] : [{ accountId: s.panelId, vendor: s.vendor, reason: s.reason, sourceId: s.panelId }])),
    sources,
    acceptedCompose: null,
    registryExpiresAtMs: stack.registry.expiresAtMs,
    ...(config.daemon.ui?.origin ? { ui: { mode: "public" as const, origin: config.daemon.ui.origin } } : {}),
  });
  const url = `${stack.reportOrigin}${AGENT_STATUS_PATH}`;
  let answer: { readonly status: number; readonly text: string };
  try {
    answer = await post(url, toJsonString(await signAgentStatus(status, seed)));
  } catch {
    throw new RelayKitError("io", `Gray did not answer at ${url}, so your VM is not known yet; run the command again`);
  }
  if (answer.status < 200 || answer.status > 299) throw new RelayKitError("io", `Gray refused the status that asks for your VM (HTTP ${answer.status})`);
  try {
    return parseStrict(answer.text);
  } catch {
    throw new RelayKitError("io", "Gray's answer naming your VM is not JSON");
  }
}

/** A phase-2 boot of this relay: the empty slot, or a sealed boot running a designation. */
export type Phase2Boot = { readonly ok: true; readonly running: null; readonly seq: 0; readonly previous: null } | { readonly ok: true; readonly running: string; readonly seq: number; readonly previous: string | null } | { readonly ok: false; readonly code: string; readonly message: string };

export function phase2Boot(facts: StackBootFacts | null | undefined, relayId: string, relayKeyHex: string): Phase2Boot {
  if (facts === null || facts === undefined) return { ok: false, code: "stack_boot_missing", message: "the VM measured no stack boot" };
  if (facts.identity.relayId !== relayId || facts.identity.publicKey !== relayKeyHex) {
    return { ok: false, code: "stack_identity_mismatch", message: "the VM's measured identity is not this deployment and this key (relay-key.json)" };
  }
  if (facts.phase === "empty_slot") return { ok: true, running: null, seq: 0, previous: null };
  if (facts.phase !== "sealed") return { ok: false, code: "stack_boot_not_sealed", message: "the VM's quote was taken before pre-launch sealed the boot" };
  if (!isRelayDesignationClaim(facts.image)) {
    return { ok: false, code: "stack_boot_phase1", message: "the VM is a phase-1 boot (its image comes from a token service, which gray-assistant no longer runs): delete the VM and pair again on a current release (relay-stack.md section 10), then deliver" };
  }
  return { ok: true, running: facts.image.image, seq: facts.image.seq, previous: facts.image.previous };
}

function bareKeyset(digest: string): string {
  return digest.startsWith("sha256:") ? digest.slice("sha256:".length) : digest;
}

/** The VM's error code (`{"error": {"code": …}}`), or null. Only a lower-case word is printed. */
function errorCodeOf(body: Uint8Array): string | null {
  try {
    const error = get(parseStrictBytes(body), "error");
    const code = isObject(error) ? get(error, "code") : null;
    return typeof code === "string" && /^[a-z0-9_]{1,64}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** The default attestation: the signed release list, the quote verifier and the agent's own attestation seam. */
function cliAttest(config: LoadedRelayConfig, tunnelTicket?: TunnelTicketProvider): DeliverAttest {
  return async (input) => {
    const { releaseListForCommand } = await import("./release-control.ts");
    const { loadQuoteVerifier } = await import("./attest.ts");
    const { createDaemonAttest } = await import("./run.ts");
    const verified = await releaseListForCommand(config, Number(input.nowSecs) * 1000);
    const quoteVerifier = await loadQuoteVerifier(config.daemon.pccsUrl === null ? {} : { pccs: config.daemon.pccsUrl });
    return createDaemonAttest({ config, quoteVerifier, ...(tunnelTicket === undefined ? {} : { tunnelTicket }) })({
      origin: input.origin,
      release: verified.list,
      nowSecs: input.nowSecs,
      ...(input.instance === undefined ? {} : { instance: input.instance }),
      allowEmptySlot: input.allowEmptySlot,
    });
  };
}

/** P6's default: the signed release list, and the measured compose's published text checked against the config. */
async function cliReleaseContent(config: LoadedRelayConfig, instance: LaneBinding, composeHash: string, nowMs: number): Promise<ReleaseContentResult> {
  const { releaseListForCommand } = await import("./release-control.ts");
  const { checkReleaseCompose } = await import("../chain/release-compose.ts");
  const { releaseExpectationOf } = await import("./release-content.ts");
  const verified = await releaseListForCommand(config, nowMs);
  return checkReleaseCompose(verified.list, composeHash, releaseExpectationOf(config, instance));
}

/** The delivery's refusal code for a compose that does not pass. */
const CONTENT_CODES: Readonly<Record<string, string>> = {
  release_not_listed: "compose_not_listed",
  compose_not_published: "compose_not_published",
  release_not_stack: "compose_not_stack",
  compose_refused: "compose_refused",
};

async function cliAccounts(config: LoadedRelayConfig, nowMs: number): Promise<ReadAccounts> {
  const { createSourceAdapter } = await import("./source/config.ts");
  const { accountAliasesPath, createFileAccountAliasStore } = await import("./daemon/account-aliases-file.ts");
  const { readAccountsOnce } = await import("./deliver-accounts.ts");
  const aliases = createFileAccountAliasStore(accountAliasesPath(config.daemon.stateFile));
  return readAccountsOnce(config, {
    adapter: createSourceAdapter(config.source),
    aliases,
    nowMs,
    signal: AbortSignal.timeout(config.source.requestTimeoutMs),
  });
}

/** A proxy as a command names it: its type, host and port, never its user name or password. */
export function proxyText(egress: { readonly type: string; readonly host: string; readonly port: number | bigint }): string {
  return `${egress.type}://${egress.host.includes(":") ? `[${egress.host}]` : egress.host}:${String(egress.port)}`;
}

/** A command other than `deliver` on a kit that has adopted no VM yet (a kit just paired, before its first delivery). */
export const VM_NOT_ADOPTED = "stack_vm_not_adopted";
/** `accounts push` or `registry set` to a VM that still waits for its first delivery. */
export const EMPTY_SLOT = "relay_empty_slot";

/** How a sealed account leaves the VM, in words: its proxy, or the VM's own address. */
export function leavesThrough(egress: { readonly type: string; readonly host: string; readonly port: number | bigint } | undefined): string {
  return egress === undefined ? "leaves from the VM's own address (the source names no proxy for it)" : `leaves through its proxy ${proxyText(egress)}`;
}

/** The most of a VM intake answer read; a longer body fails the post as a network error does. */
const VM_ANSWER_MAX_BYTES = 1024 * 1024;

const defaultPost: StackPost = async (url, body) => {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "user-agent": "gray-assistant" }, body, redirect: "error", signal: AbortSignal.timeout(20_000) });
  return { status: response.status, text: await readCappedText(response, VM_ANSWER_MAX_BYTES) };
};

/** The sentence for each code the VM's intake answers a delivery with. */
function vmRefusal(status: number, code: string | null, what: "boot box" | "accounts"): string {
  switch (code) {
    case "designation_seq_below":
      return `the VM has seen a newer designation than this one (designation_seq_below): ${DESIGNATION_STATE_FILE} is behind; run the command again`;
    case "designation_signature_invalid":
    case "bad_relay_signature":
      return `the VM did not accept the signature (${code}): relay-key.json is not the key the VM measured. Run the command from the kit directory of the pairing this VM was deployed for; a deployment paired again deletes its VM and Deploys again (relay-stack.md section 10)`;
    case "unknown_relay":
    case "boot_box_relay_mismatch":
      return `the VM serves another deployment (${code}): the config's relay_id is not the one the VM booted with. Run the command with this deployment's own gray-assistant.jsonc (the kit directory of its pairing)`;
    case "boot_box_replay":
      return "the VM took a later delivery in this boot (boot_box_replay): this machine's clock is behind; set it right and run the command again";
    case "relay_empty_slot":
      return `the VM waits for its boot box first (relay_empty_slot): run \`${agentCli()} deliver\``;
    case "boot_box_unavailable":
    case "boot_box_write_failed":
    case "vault_unavailable":
    case "vault_write_failed":
      return `the VM could not keep the ${what} now (${code}); run the command again in a minute`;
    case "vault_not_serving":
      return `the VM that answered is not the serving one (vault_not_serving): Gray is still finishing a Deploy or rollout (a second VM takes over, the first drains), and nothing was kept. Nothing is wrong with the ${what}: run the command again in a few minutes; \`${agentCli()} doctor\` shows the VM once it serves`;
    case "boot_box_unsupported":
      return "the VM keeps no boot box (boot_box_unsupported): its Gray release is older than this delivery. Delete the VM and Deploy again (relay-stack.md section 6); if the new VM answers the same, report this line to Gray";
    default:
      break;
  }
  if (status === 404) return "the VM does not take boot boxes (404): its Gray release is older than this delivery. Delete the VM and Deploy again (relay-stack.md section 6); if the new VM answers the same, report this line to Gray";
  return `the VM refused the ${what} (${status}${code === null ? "" : ` ${code}`}). Run the command again in a minute; if it is refused the same way, report this line to Gray`;
}

/** The VM's refusal of a delivery while Gray moves the relay to another VM (entry.ts, vault.ts: 409, nothing kept). */
const NOT_SERVING = "vault_not_serving";
/** One run's outcome: its exit code, or that the VM answered `vault_not_serving` before it kept anything of this run. */
type DeliverOutcome = number | { readonly retry: typeof NOT_SERVING; readonly what: "boot box" | "accounts" };

/**
 * Run one delivery command (see the module comment). Returns the exit code.
 *
 * A VM that answers 409 `vault_not_serving` is not the relay's serving one: right after a first `deliver` or a rollout
 * Gray is still handing over from one VM to the other (the entry may still reach the one that drains, or the new one has
 * not been named serving yet), and the refusal keeps nothing. It passes by itself, so the command says why it waits and
 * runs again from the attestation (the serving VM is another boot, with other keys) every `DELIVER_WAIT_POLL_MS`, for
 * as long as a restart is waited for (`--timeout`, by default `DELIVER_WAIT_DEFAULT_MS`). `--no-wait` runs once.
 * Found on staging, 2026-11-14: `accounts push` straight after a first `deliver` was refused with the bare code.
 */
export async function deliverCommand(options: DeliverOptions): Promise<number> {
  const { io } = options;
  const name = COMMAND_NAMES[options.action];
  const timeoutMs = options.timeoutMs ?? DELIVER_WAIT_DEFAULT_MS;
  const startedMs = io.now();
  for (let attempt = 1; ; attempt += 1) {
    const outcome = await deliverOnce(options, attempt);
    if (typeof outcome === "number") return outcome;
    const waitedMs = io.now() - startedMs;
    const say = (line: string): void => io.stderr(`gray-assistant ${name}: ${line}\n`);
    const refused = (message: string): number => {
      say(message);
      io.stdout(`${toJsonString({ command: name.replace(" ", "."), ok: false, relay_id: options.config.daemon.relayId, code: NOT_SERVING, waited_s: BigInt(Math.round(waitedMs / 1000)) })}\n`);
      return 1;
    };
    const state = `the VM that answered is not the serving one (409 ${NOT_SERVING}): Gray is still finishing a Deploy or rollout (a second VM takes over and the first drains), and the VM kept nothing of the ${outcome.what}`;
    if (!options.wait) return refused(`${state}. Nothing is wrong with the ${outcome.what}: run the command again in a few minutes (without --no-wait it waits by itself)`);
    if (waitedMs >= timeoutMs) {
      return refused(`${state}. Waited ${Math.round(waitedMs / 1000)} s (${attempt} tries) and it still does not serve: run the command again in 10 minutes; if it is refused then too, your VM page in Gray's console shows where the Deploy stands, and \`${agentCli()} messages\` what Gray says about it`);
    }
    if (attempt === 1) say(`${state}. This passes by itself, usually within a few minutes: trying again every ${DELIVER_WAIT_POLL_MS / 1000} s, for up to ${Math.round(timeoutMs / 1000)} s`);
    else say(`still not the serving VM after ${Math.round(waitedMs / 1000)} s; trying again`);
    await io.sleep(Math.min(DELIVER_WAIT_POLL_MS, Math.max(1, timeoutMs - waitedMs)));
  }
}

/** One run of a delivery command, from the attestation on. */
async function deliverOnce(options: DeliverOptions, attempt: number): Promise<DeliverOutcome> {
  const { config, io, action, seed } = options;
  const name = COMMAND_NAMES[action];
  const relayId = config.daemon.relayId;
  const stack = config.daemon.stack;
  if (stack === null) throw new RelayKitError("usage", `the config has no \`stack\` section: \`${agentCli()} ${name}\` is for a deployment's VM`);
  if (!RELAY_ID.test(relayId)) throw new RelayKitError("usage", "relay_id is not an id a designation names");
  const refuse = (code: string, message: string, extra: JsonObject = {}): number => {
    io.stderr(`gray-assistant ${name}: ${message}\n`);
    io.stdout(`${toJsonString({ command: name.replace(" ", "."), ok: false, relay_id: relayId, code, ...extra })}\n`);
    return 1;
  };
  // 0. The VM: the adopted one, or for the first delivery (`stack.instance: "gray"`) the one Gray names, of the relay's
  // own contract's app, adopted below once its quote proves it (the agent adopted it at its first token request in
  // phase 1; a phase-2 boot asks for no token).
  let vm = adoptedPhase2Vm(config, options.chain);
  const adoptedOrigin = vm !== null && stack.instanceSource === "gray" && stack.laneOrigin === null ? vm.origin : null;
  let candidate: DaemonStackInstance | null = null;
  // Gray's answer to one signed agent status: the VM it deployed. That status names no account (`sources: null`, as kit
  // 1.8.0 sent it): nothing of the source's accounts, not even their ids, vendors or proxy addresses, leaves before the
  // VM attests. Gray keeps the last list it had across a status without one (the console's
  // `recordAgentStatus`), so a refusal before step 4 clears nothing there; step 4 sends the list after the VM attested.
  let agentAnswer: Promise<unknown> | null = null;
  // Gray keeps only a status newer than the last (`issued_ms`), so the second of one run is a millisecond later at least.
  let issuedMs = 0;
  const nextIssuedMs = (): number => (issuedMs = Math.max(io.now(), issuedMs + 1));
  const postStatus = options.agentStatusPost ?? defaultPost;
  const agentAnswerOnce = (): Promise<unknown> => (agentAnswer ??= cliAgentAnswer(config, seed, nextIssuedMs(), null, postStatus));
  if (vm === null) {
    // A state, not a misuse: a refusal with a code, which `login --vendor` reads to make the first delivery itself.
    if (action !== "deliver") return refuse(VM_NOT_ADOPTED, `no stack VM adopted yet: \`${agentCli()} deliver\` adopts the VM Gray deployed once its quote proves it`);
    candidate = phase2Candidate(await (options.stackInstance ?? (async () => get((await agentAnswerOnce()) as Json, "instance")))(), relayId, options.chain);
    vm = { origin: candidate.laneOrigin, instance: { appId: candidate.appId, kmsCaPubkey: candidate.kmsCaPubkey } };
    io.stdout(`gray-assistant ${name}: Gray names app ${candidate.appId} at ${candidate.laneOrigin}; it is adopted once its quote proves it\n`);
  }
  const relayKeyHex = bytesToLowerHex(await ed25519PublicKey(seed));
  const tunnelTicket = createTunnelTicketProvider({ config, seed, purpose: "assistant", now: () => io.now(), random: io.random });
  const attest = options.attest ?? cliAttest(config, tunnelTicket);
  if (action === "restart") return phase2Restart(options, vm, relayKeyHex, attest, refuse);

  // 1. The VM.
  const tryAttest = async (targetVm: { readonly origin: string; readonly instance: LaneBinding }): Promise<DaemonAttestResult | { readonly refused: number }> => {
    const nowSecs = BigInt(Math.floor(io.now() / 1000));
    try {
      return await attest({ origin: targetVm.origin, instance: targetVm.instance, nowSecs, allowEmptySlot: true });
    } catch (error) {
      if (error instanceof RelayKitError && (error.code === "usage" || error.code === "io")) throw error;
      if (error instanceof RelayKitError && error.code === "tunnel_refused") {
        return { ok: false, stage: "transport", code: "tunnel_refused" };
      }
      if (error instanceof DaemonTransportError && REDISCOVERABLE_TRANSPORT_CODES.has(error.code)) {
        return { ok: false, stage: "transport", code: error.code };
      }
      return { refused: refuse("attest_transport_io", `the stack VM could not be attested; \`${agentCli()} doctor\` checks the path to it`) };
    }
  };
  const firstAttest = await tryAttest(vm);
  if ("refused" in firstAttest) return firstAttest.refused;
  let attested: DaemonAttestResult = firstAttest;
  if (isRediscoverableTransportFailure(attested) && adoptedOrigin !== null && action === "deliver") {
    // Entry-domain migration recovery (e.g. `lane.usefallback.com` -> `api.gray.ai`): when an adopted
    // `stack.instance: "gray"` origin is unreachable or refuses the tunnel upgrade, ask Gray for the current entry
    // origin. Never runs on attestation, quote, pinning, report, TLS-SPKI, or contract failures. The candidate must
    // still match `chain.contract` and the adopted KMS, and is persisted ONLY after full quote, compose and contract
    // checks pass below.
    let rawAnswer: unknown;
    let queried = false;
    try {
      rawAnswer = await (options.stackInstance ?? (async () => get((await agentAnswerOnce()) as Json, "instance")))();
      queried = true;
    } catch (error) {
      if (error instanceof RelayKitError && error.code === "io") {
        const upgradeHint = isRetiredProductionApiOrigin(stack.reportOrigin)
          ? `; stack.report_origin still points to retired ${stack.reportOrigin}: run \`gray-assistant upgrade --dir <kit>\` first to update your config to ${GRAY_PRODUCTION_API_ORIGIN}, then run \`${agentCli()} deliver\``
          : "";
        io.stderr(
          `gray-assistant ${name}: ${adoptedOrigin} could not be reached (${attested.code}), and Gray could not be asked for a current entry address (${error.detail ?? error.code})${upgradeHint}\n`,
        );
      } else {
        throw error;
      }
    }
    if (queried) {
      const refreshed = phase2Candidate(rawAnswer, relayId, options.chain);
      if (refreshed.kmsCaPubkey !== vm.instance.kmsCaPubkey) {
        throw new RelayKitError(
          "usage",
          `Gray names KMS ${refreshed.kmsCaPubkey}, not the adopted stack VM's KMS ${vm.instance.kmsCaPubkey}: a delivery goes only to the KMS your deployment already adopted`,
        );
      }
      if (refreshed.laneOrigin !== vm.origin) {
        io.stdout(`gray-assistant ${name}: ${vm.origin} could not be reached (${attested.code}); Gray now names app ${refreshed.appId} at ${refreshed.laneOrigin}; it is adopted once its quote proves it\n`);
        candidate = refreshed;
        vm = { origin: refreshed.laneOrigin, instance: { appId: refreshed.appId, kmsCaPubkey: refreshed.kmsCaPubkey } };
        const retryAttest = await tryAttest(vm);
        if ("refused" in retryAttest) return retryAttest.refused;
        attested = retryAttest;
      }
    }
  }
  if (!attested.ok) {
    // The code stays the word guides and agents match on; the checks the report failed follow it, as doctor says them.
    const code = `attest_${attested.stage}_${attested.code}`;
    return refuse(code, `the stack VM did not attest (${code})${failedChecksClause(attested.failedChecks)}; nothing was sent to the VM`, failedChecksJson(attested.failedChecks));
  }
  const mismatch = attestationMismatch(attested, vm.origin, relayId);
  if (mismatch !== null) return refuse(mismatch, `the attestation is not this deployment's VM at ${vm.origin} (${mismatch}); nothing was sent to the VM`);
  const boot = phase2Boot(attested.stackBoot, relayId, relayKeyHex);
  if (!boot.ok) return refuse(`attest_${boot.code}`, `${boot.message} (attest_${boot.code}); nothing was sent to the VM`);
  io.stdout(`gray-assistant ${name}: the VM attests ${boot.running === null ? "the empty slot: it waits for its first delivery" : `${boot.running} (designation seq ${boot.seq})`}\n`);

  // 1b. The compose the VM measured, by its published text (P6).
  if (attested.composeHash === null) return refuse("compose_unmeasured", "the VM's quote measured no compose hash; nothing was sent to the VM");
  let content: ReleaseContentResult;
  try {
    content = options.releaseContent !== undefined ? await options.releaseContent(attested.composeHash) : await cliReleaseContent(config, vm.instance, attested.composeHash, io.now());
  } catch (error) {
    if (error instanceof RelayKitError && error.code === "usage") throw error;
    return refuse("release_list_unavailable", "Gray's signed release list could not be read, so the VM's compose was not checked; nothing was sent to the VM");
  }
  if (!content.ok) {
    for (const check of content.checks.filter((c) => !c.ok)) io.stderr(`gray-assistant ${name}: compose ${check.name}: ${check.detail}\n`);
    const code = CONTENT_CODES[content.code] ?? "compose_refused";
    return refuse(code, `the VM's compose does not pass this deployment's checks (${code}); nothing was sent to the VM`);
  }
  io.stdout(`gray-assistant ${name}: the VM's compose passes (Gray's published text, hashed and checked here: the closed policy, the KMS, the lease, the vault)\n`);

  // 2. The relay's contract.
  const compose = `0x${attested.composeHash}` as Hex;
  const osImage = attested.osImageHash === null ? null : (`0x${attested.osImageHash}` as Hex);
  let chain: ChainCheckResult;
  try {
    chain = options.chainCheck !== undefined ? await options.chainCheck(compose, osImage) : (await (await import("./chain.ts")).chainChecksFor(options.chain, compose, osImage, { nowMs: io.now() })).result;
  } catch (error) {
    if (error instanceof RelayKitError && error.code === "usage") throw error;
    return refuse("chain_unreachable", "your contract could not be read; nothing was sent to the VM");
  }
  if (!chain.ok) {
    for (const check of chain.checks.filter((c) => !c.ok)) io.stderr(`gray-assistant ${name}: chain ${check.name}: ${check.detail}\n`);
    return refuse(`chain_${chain.reason}`, `your contract does not allow this VM (chain ${chain.reason}: ${chain.detail}); nothing was sent to the VM`);
  }
  io.stdout(`gray-assistant ${name}: the contract ${options.chain.chain.contract} allows this VM's compose and OS image (block ${chain.block}, both endpoints agree)\n`);

  // 2b. The first delivery's VM proved itself (the relay's identity, the contract's app, its KMS): adopt it before
  // anything is sent, so every later command reaches the same VM.
  const controlFile = controlFileBeside(config.daemon.stateFile);
  if (candidate !== null) {
    await setStackInstanceState(controlFile, config.daemon.stateFile, { ...candidate, adoptedMs: io.now() });
    io.stdout(`gray-assistant ${name}: adopted the stack VM ${candidate.appId} at ${candidate.laneOrigin} (its quote proves it)\n`);
  }

  // 3. What to send.
  const statePath = designationStatePath(config);
  const view = await readControlView(config.daemon.stateFile, controlFile);
  const configured = view.control.stackCurrentImage ?? stack.currentImage;
  let target: string | null = null;
  let sendAccounts = false;
  switch (action) {
    case "deliver":
      target = boot.running === configured ? null : configured;
      sendAccounts = true;
      break;
    case "accounts":
      if (boot.running === null) return refuse(EMPTY_SLOT, `the VM waits for its first delivery: run \`${agentCli()} deliver\``);
      target = null;
      sendAccounts = true;
      break;
    case "registry":
      if (boot.running === null) return refuse(EMPTY_SLOT, `the VM waits for its first delivery: run \`${agentCli()} deliver\`, which seals the login too`);
      target = boot.running;
      sendAccounts = false;
      break;
    case "rollout":
      if (options.image === null || options.image === undefined) throw new RelayKitError("usage", "stack rollout needs the image: one of stack.relay_images");
      target = options.image;
      // To a VM that waits for its first delivery, a rollout is that delivery with the image named: the accounts go
      // with it, as `deliver`'s. Without them the VM kept no vault for the image, Gray's rollout waited for one that
      // never came and failed `vault_not_uploaded` (when `deliver` had refused but `stack rollout` went on).
      sendAccounts = boot.running === null;
      break;
    case "rollback": {
      // The designation the VM attests, never this machine's record: a designation signed here may never have run.
      if (boot.previous === null) throw new RelayKitError("usage", "stack rollback: the designation the VM runs names no previous image");
      target = boot.previous;
      sendAccounts = false;
      break;
    }
  }
  // P1-214: never push accounts to a VM running a revoked image (taken out of stack.relay_images), even when
  // `deliver` also designates a different target image: /v1/aci/relay-credentials applies directly to the still-running
  // VM before any restart. Require `stack rollout <configured>` first (which re-wraps the vault without sealing new
  // accounts to the revoked boot), then `deliver`.
  if (sendAccounts && boot.running !== null && !stack.relayImages.includes(boot.running)) {
    const rolloutImage = stack.relayImages.includes(configured) ? configured : stack.currentImage;
    return refuse(
      "running_image_not_allowed",
      `the VM runs ${boot.running}, which is not one of stack.relay_images: no accounts go to a revoked image; configured allowed image is ${rolloutImage}. Recover in two steps: 1) run \`${agentCli()} stack rollout ${rolloutImage}\` first, then 2) run \`${agentCli()} deliver\`; nothing was sent to the VM`,
      { running_image: boot.running, configured_image: rolloutImage },
    );
  }
  if (target !== null && !stack.relayImages.includes(target)) {
    throw new RelayKitError("usage", `${target} is not one of stack.relay_images; add it to the config first`);
  }
  // P0-16: check explicit image digest confirmation in writable control.json (Step 1 warns; Step 2 refuses).
  // Anti-bypass: always print the configured image on its own stderr line and ONLY the placeholder in the confirm command.
  const effectiveImage = target ?? boot.running;
  if (effectiveImage !== null && !isStackImageConfirmed(view.control, effectiveImage)) {
    const guidance = unconfirmedConfiguredImageGuidance(effectiveImage, stack.registry.host);
    if (options.enforceImageConfirmation === true) {
      io.stderr(`gray-assistant ${name}: ${guidance.configuredLine}\n`);
      return refuse(
        STACK_IMAGE_NOT_CONFIRMED,
        `image digest is not confirmed in control.json; ${guidance.confirmLine}; nothing was sent to the VM`,
      );
    }
    if (attempt === 1) {
      io.stderr(`gray-assistant ${name}: ${guidance.configuredLine}\n`);
      io.stderr(
        `gray-assistant ${name}: warning: image digest is not confirmed in control.json yet (a future release will refuse unconfirmed deliveries); ${guidance.confirmLine}\n`,
      );
    }
  }

  let box: BootBox | null = null;
  if (target !== null) {
    const host = imageRegistry(target);
    if (host === null || host !== stack.registry.host) {
      throw new RelayKitError("usage", `stack.registry.host is ${stack.registry.host}, but ${target} is in ${host ?? "no registry"}: the login is for the designated image's registry`);
    }
    const password = options.registryPassword !== undefined ? options.registryPassword() : (await import("./files.ts")).readPrivateFile(stack.registry.passwordFile, "registry password", 8192).trim();
    // `registry set` keeps the designation the VM runs; everything else designates anew, above every seq seen. The
    // read, the seq, the signature and the write are one step under designation.json's lock, so two commands at once
    // never sign one seq for two images; the write comes before anything is sent.
    let designation: Designation;
    let signature: string;
    const lock = await acquireControlLock(`${statePath}.lock`, { timeoutMs: DESIGNATION_LOCK_TIMEOUT_MS });
    try {
      const state = readDesignationState(statePath);
      const last = state.designation;
      if (action === "registry" && last !== null && state.signature !== null && last.image === target && last.seq === boot.seq && last.relayId === relayId) {
        designation = last;
        signature = state.signature;
      } else {
        // `previous` is the image the VM attests it runs, or, re-designating that image, the one its attested
        // designation names: never an image this machine only signed (a rollout that never reached the VM).
        const previous = boot.running === null ? null : boot.running !== target ? boot.running : boot.previous;
        designation = { relayId, image: target, previous: previous === target ? null : previous, seq: Math.max(state.seq, boot.seq) + 1, issuedMs: io.now() };
        signature = bytesToLowerHex(await ed25519Sign(seed, designationMessage(designation)));
        // Kept before anything is sent: a seq is never issued twice, even when the delivery fails.
        writeDesignationState(statePath, { seq: designation.seq, designation, signature });
      }
    } finally {
      lock.release();
    }
    box = { registry: { host, username: stack.registry.username, password, expiresAt: stack.registry.expiresAt }, designation, designationSig: signature };
  }

  // 4. Send, sealed to the attested boot, pinned to the TLS key it attested.
  const fetch = options.fetch ?? (await import("./daemon/fetch.ts")).createPinnedDaemonFetch({ maxResponseBytes: ANSWER_MAX_BYTES, tunnelTicket });
  const tunnel = tunnelOriginOf(vm.origin) !== null;
  const post = async (path: string, body: JsonObject): Promise<{ readonly status: number; readonly body: Uint8Array } | { readonly transport: string }> => {
    try {
      const response = await fetch(`${vm.origin}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", "user-agent": "gray-assistant" },
        body: new TextEncoder().encode(toJsonString(body)),
        expectedSpkiSha256: attested.tlsSpkiSha256,
        timeoutMs: 60_000,
        ...(tunnel ? { tunnelKeyset: bareKeyset(attested.keysetDigest) } : {}),
      });
      return { status: response.status, body: response.body };
    } catch (error) {
      return { transport: error instanceof DaemonTransportError || error instanceof RelayKitError ? error.code : "io" };
    }
  };
  let accounts: ReadAccounts | null = null;
  if (sendAccounts) {
    accounts = await (options.readAccounts ?? (() => cliAccounts(config, io.now())))();
    // What the source lists, for the panel's Adopt (the agent's `sources`): a failure here sends the accounts all the same.
    if (accounts.sources !== undefined) {
      try {
        await cliAgentAnswer(config, seed, nextIssuedMs(), accounts.sources, postStatus, accounts.skipped);
      } catch {
        io.stderr(`gray-assistant ${name}: Gray did not take the list of the source's accounts, so Gray adopts no new account until the next run\n`);
      }
    }
    for (const skipped of accounts.skipped) {
      const hint =
        skipped.reason === "invalid_credential_format"
          ? ` (${credentialFormatHint(skipped.vendor, skipped.credentialType ?? "")})`
          : skipped.reason === "missing_credential"
            ? ` (${MISSING_CREDENTIAL_HINT})`
            : skipped.reason === "unknown_proxy"
              ? ` (${UNKNOWN_PROXY_HINT})`
              : "";
      io.stderr(`gray-assistant ${name}: left out a ${skipped.vendor} account${skipped.panelId === null ? "" : ` (${skipped.panelId})`}: ${skipped.reason}${hint}\n`);
    }
    for (const said of accounts.notFollowed ?? []) {
      const who = said.panelId === null ? `an account of ${said.vendor}` : `${said.panelId} (${said.vendor})`;
      if (said.status !== null) {
        io.stderr(`gray-assistant ${name}: note: the source lists ${who} as ${said.status}; Gray does not take an account's status from the source, so it is sealed and serves like the others. To keep it from serving, pause it on Gray: gray-assistant accounts pause <account>, or the panel\n`);
      }
      if (said.members.length > 0) {
        io.stderr(`gray-assistant ${name}: note: the source names ${said.members.join(" and ")} for ${who}; on Gray these are the panel account's own (every model of its vendor and weight 1 when adopted), and the source's values are not used. Set them on Gray (relay-stack.md section 9, "The panel's API")\n`);
      }
    }
    if ((accounts.concurrencyStated ?? 0) > 0) {
      io.stderr(`gray-assistant ${name}: note: the source states max_concurrency for ${accounts.concurrencyStated} account(s); Gray adopts a new account with it as its concurrency (when the source states none, 10 for an API key and 5 for an account that signs in), and an account Gray has already keeps the concurrency set on Gray. Change that on Gray: gray-assistant accounts set <account> --max-concurrency <n>, or the panel\n`);
    }
    if (accounts.accounts.length === 0 && accounts.listed > 0) {
      // Nothing is sent. A first delivery would start the relay's image with no account, which serves nothing while the
      // VM attests and every view says it runs (gray-prod-test-1, 2026-11-10: a login store that was not in the new
      // workspace); a push to a VM that serves would replace the accounts it has with none.
      return refuse(
        "no_account_sealed",
        `none of the source's ${accounts.listed} account(s) can be sealed (each is named above), so nothing was sent to the VM${boot.running === null ? "" : " and the VM keeps the accounts it has"}: put each right in the source as its line above says (\`${agentCli()} doctor\` checks the source), then run the command again`,
        { accounts_listed: BigInt(accounts.listed), left_out: accounts.skipped.map((skipped) => ({ vendor: skipped.vendor, account: skipped.panelId, reason: skipped.reason })) },
      );
    }
  }

  const report = attested.checked.report;
  const nonce = attested.checked.file.nonce;
  const sealNowSecs = BigInt(Math.floor(io.now() / 1000));
  // The delivery versions: the clock in ms, as the credential commands choose one, above what this relay last sent.
  const versionBase = BigInt(io.now());

  let receipt: JsonObject | null = null;
  if (box !== null) {
    const sealed = await sealBootBoxDelivery(report, seed, { relayId, version: versionBase, box }, { nonce, quoteVerified: true, nowSecs: sealNowSecs });
    const answer = await post(BOOT_BOX_DELIVERY_PATH, sealed);
    if ("transport" in answer) return refuse(`transport_${answer.transport}`, `the boot box did not reach the VM through Gray's entry (${answer.transport}); run the command again`);
    // Not the serving VM: nothing was kept, and the serving one is another boot. The command runs again.
    if (answer.status === 409 && errorCodeOf(answer.body) === NOT_SERVING) return { retry: NOT_SERVING, what: "boot box" };
    if (answer.status !== 200) return refuse(errorCodeOf(answer.body) ?? `http_${answer.status}`, vmRefusal(answer.status, errorCodeOf(answer.body), "boot box"));
    try {
      const value = parseStrictBytes(answer.body);
      if (!isObject(value)) throw new Error("not an object");
      receipt = value;
    } catch {
      return refuse("answer_invalid", "the VM's receipt for the boot box did not read");
    }
    io.stdout(
      `gray-assistant ${name}: the VM keeps boot box version ${String(get(receipt, "boot_version"))} designating ${box.designation.image} (seq ${box.designation.seq}); Gray's copy ${String(get(receipt, "copy"))}\n`,
    );
    if (action === "registry") {
      // The token's end as the config names it now, for the panel's notice; with what the source lists, so the status
      // Gray keeps still names the source's accounts. The VM has the login either way.
      try {
        const read = await (options.readAccounts ?? (() => cliAccounts(config, io.now())))();
        if (read.sources === undefined) throw new Error("the source's accounts were not read");
        await cliAgentAnswer(config, seed, nextIssuedMs(), read.sources, postStatus, read.skipped);
      } catch {
        io.stderr(`gray-assistant ${name}: Gray did not take the token's end date; the next deliver or accounts push reports it\n`);
      }
    }
  }

  let accountsReceipt: JsonObject | null = null;
  if (accounts !== null) {
    const issuedAt = sealNowSecs;
    const bundle: CredentialBundle = {
      relay_id: relayId,
      version: versionBase + 1n,
      issued_at: issuedAt,
      expires_at: issuedAt + BigInt(Math.min(config.daemon.leaseLifetimeSeconds, 86_400)),
      accounts: accounts.accounts,
    };
    const sealed = await sealCredentialBundle(report, seed, bundle, { nonce, quoteVerified: true, nowSecs: sealNowSecs });
    const answer = await post(LANE_ENDPOINTS.credentials, sealed);
    if ("transport" in answer) return refuse(`transport_${answer.transport}`, `the accounts did not reach the VM through Gray's entry (${answer.transport}); run the command again`);
    // Not the serving VM. Only while this run sent no boot box before it: a box the VM kept is not sent twice, and
    // that refusal then says what stands.
    if (answer.status === 409 && errorCodeOf(answer.body) === NOT_SERVING && receipt === null) return { retry: NOT_SERVING, what: "accounts" };
    if (answer.status !== 200) return refuse(errorCodeOf(answer.body) ?? `http_${answer.status}`, vmRefusal(answer.status, errorCodeOf(answer.body), "accounts"));
    try {
      const value = parseStrictBytes(answer.body);
      accountsReceipt = isObject(value) ? value : null;
    } catch {
      accountsReceipt = null;
    }
    io.stdout(`gray-assistant ${name}: the VM keeps ${accounts.accounts.length} account(s), version ${bundle.version}${get(accountsReceipt ?? {}, "staged") === true ? ", for the designated image" : ""}\n`);
    // How each account leaves the VM, as it was sealed: the one place a relay sees that a proxy set in its source came
    // along (the proxy's type, host and port; never its user name or password).
    for (const account of accounts.accounts) io.stdout(`gray-assistant ${name}: ${account.account_id} (${account.vendor}) ${leavesThrough(account.egress)}\n`);
  }

  // 5. The restart.
  const restart = receipt !== null && get(receipt, "restart") === true;
  if (receipt !== null && restart) {
    const vault = get(receipt, "vault");
    if (vault === "closed" || vault === "failed") {
      return refuse(`vault_${vault}`, `the VM keeps the boot box, but its vault could not follow the new image (${vault}); no restart was requested: run the command again`);
    }
  }
  // control.json's current image follows every designation the VM took (`stack status`), the first delivery's too.
  if (target !== null && action !== "registry") {
    await setStackImageState(controlFile, config.daemon.stateFile, target, stack.currentImage);
  }
  const done = (extra: JsonObject): number => {
    io.stdout(
      `${toJsonString({
        command: name.replace(" ", "."),
        ok: true,
        relay_id: relayId,
        image: target ?? boot.running,
        seq: box === null ? null : BigInt(box.designation.seq),
        boot_version: receipt === null ? null : (get(receipt, "boot_version") ?? null),
        accounts: accounts === null ? null : BigInt(accounts.accounts.length),
        // The source's accounts this delivery could not seal (each named on stderr): 0 when every one went.
        accounts_left_out: accounts === null ? null : BigInt(accounts.skipped.length),
        // Of the sealed accounts, how many leave through a proxy of their own (each is a line above).
        accounts_with_proxy: accounts === null ? null : BigInt(accounts.accounts.filter((account) => account.egress !== undefined).length),
        ...extra,
      })}\n`,
    );
    return 0;
  };
  if (!restart || box === null) {
    io.stdout(`gray-assistant ${name}: no restart needed; the VM serves ${boot.running ?? target}\n`);
    return done({ restart: "not_needed" });
  }
  // P7 (13.4): this kit's version (Gray gates a rollout without downtime on it: no gray-relay reports it in phase 2) and
  // the boot box version the receipt named (Gray waits for its copy before a second VM starts), both under the signature.
  const bootVersion = receipt === null ? undefined : wholeNumber(get(receipt, "boot_version"));
  const imageStandard = options.imageStandard ?? stack.imageStandard ?? undefined;
  const request = stackRestartRequest({
    relayId,
    appId: vm.instance.appId,
    reason: action === "rollback" ? "rollback" : "rollout",
    image: box.designation.image,
    issuedMs: io.now(),
    random: io.random,
    kit: RELAY_KIT_VERSION,
    ...(bootVersion === undefined ? {} : { bootVersion }),
    ...(imageStandard === undefined ? {} : { imageStandard }),
  });
  const url = `${stack.reportOrigin}${STACK_RESTART_REQUEST_PATH}`;
  // Built before it is sent: a request this tool cannot build never left, whatever the network does.
  let body: string;
  try {
    body = toJsonString(await signedStackRestartRequest(request, seed));
  } catch {
    return refuse("restart_request_invalid", "the VM keeps the boot box, but this tool could not build the restart request; update gray-assistant and run the command again (a restart of the VM by any other means takes the box too)", { request_id: request.request_id });
  }
  let answer: { readonly status: number; readonly text: string };
  try {
    answer = await (options.post ?? defaultPost)(url, body);
  } catch {
    return refuse("restart_request_unsent", `the VM keeps the boot box, but the restart request did not reach ${url}; run the command again (a restart of the VM by any other means takes the box too)`, { request_id: request.request_id });
  }
  if (answer.status !== 200 && answer.status !== 202) {
    let code: string | null = null;
    try {
      code = errorCodeOf(new TextEncoder().encode(answer.text));
    } catch {
      code = null;
    }
    return refuse(code ?? `http_${answer.status}`, `the VM keeps the boot box, but Gray refused the restart request (${answer.status}${code === null ? "" : ` ${code}`}). Run the command again in a minute (the box is kept; only the restart is asked again); if it is refused the same way, report this line to Gray`, { request_id: request.request_id });
  }
  io.stdout(`gray-assistant ${name}: restart request ${request.request_id} recorded by Gray; the VM restarts onto ${box.designation.image} (${boot.running === null ? RESTART_WORDS.first : RESTART_WORDS.image})\n`);
  if (!options.wait) return done({ restart: "requested", request_id: request.request_id, waited: false });

  // 6. Wait for the VM to attest the designated image.
  const timeoutMs = options.timeoutMs ?? DELIVER_WAIT_DEFAULT_MS;
  const deadline = io.now() + timeoutMs;
  for (;;) {
    await io.sleep(Math.min(DELIVER_WAIT_POLL_MS, Math.max(1, deadline - io.now())));
    let again: DaemonAttestResult | null = null;
    try {
      again = await attest({ origin: vm.origin, instance: vm.instance, nowSecs: BigInt(Math.floor(io.now() / 1000)), allowEmptySlot: true });
    } catch (error) {
      if (error instanceof RelayKitError && (error.code === "usage" || error.code === "io")) throw error;
      again = null;
    }
    if (again !== null && again.ok && attestationMismatch(again, vm.origin, relayId) === null) {
      const now = phase2Boot(again.stackBoot, relayId, relayKeyHex);
      if (now.ok && now.running === box.designation.image && now.seq >= box.designation.seq) {
        io.stdout(`gray-assistant ${name}: the VM attests ${now.running} (designation seq ${now.seq}) and serves\n`);
        return done({ restart: "requested", request_id: request.request_id, waited: true });
      }
    }
    if (io.now() >= deadline) {
      const last = lastReportWords(again);
      return refuse("not_attested", `timed out after ${Math.round(timeoutMs / 1000)} s: the VM does not attest ${box.designation.image} yet; \`${agentCli()} doctor\` and the panel show where it stands (the boot box is on the VM: nothing needs sending again)${last.text}`, {
        request_id: request.request_id,
        ...last.json,
      });
    }
  }
}

/** A receipt's whole number (the JSON reader's bigint or number), or undefined. */
function wholeNumber(value: unknown): number | undefined {
  if (typeof value === "bigint") return value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= 0n ? Number(value) : undefined;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

/**
 * What a wait that timed out adds when the last report it fetched did not verify: the code and the checks the report
 * failed, in the sentence and in the JSON line. Nothing for a VM that did not answer (the usual state while it restarts).
 */
function lastReportWords(last: DaemonAttestResult | null): { readonly text: string; readonly json: JsonObject } {
  if (last === null || last.ok || last.failedChecks === undefined || last.failedChecks.checks.length === 0) return { text: "", json: {} };
  return { text: `. Its last report did not verify (attest_${last.stage}_${last.code}: ${failedChecksText(last.failedChecks)})`, json: failedChecksJson(last.failedChecks) };
}

/** What tells one boot of the VM from the next: the keys it attested (a new boot makes new ones). */
function bootKeys(attested: DaemonAttestResult & { readonly ok: true }): string {
  return `${attested.keysetDigest} ${attested.tlsSpkiSha256}`;
}

/**
 * `stack restart` in phase 2: the relay-signed restart request (S53, reason `restart`, no image), then, unless
 * `--no-wait`, the new boot's own attestation: a phase-2 boot of this relay with other keys than the boot the command
 * attested first, running a designation (a VM that restarts into the empty slot lost its boot box: `deliver`; one that
 * waited in the empty slot before waits there again). A phase-2
 * boot asks for no pull token, so the token log the phase-1 restart waits on never moves. Nothing is sent to the VM. A
 * VM that does not attest first is restarted all the same, but the new boot cannot be told from it: no wait then.
 */
async function phase2Restart(
  options: DeliverOptions,
  vm: { readonly origin: string; readonly instance: LaneBinding },
  relayKeyHex: string,
  attest: DeliverAttest,
  refuse: (code: string, message: string, extra?: JsonObject) => number,
): Promise<number> {
  const { config, io, seed } = options;
  const relayId = config.daemon.relayId;
  const stack = config.daemon.stack;
  if (stack === null) throw new RelayKitError("usage", "the config has no `stack` section");
  const name = COMMAND_NAMES.restart;
  const attestNow = async (): Promise<DaemonAttestResult | null> => {
    try {
      return await attest({ origin: vm.origin, instance: vm.instance, nowSecs: BigInt(Math.floor(io.now() / 1000)), allowEmptySlot: true });
    } catch (error) {
      if (error instanceof RelayKitError && (error.code === "usage" || error.code === "io")) throw error;
      return null;
    }
  };
  let before: { readonly keys: string; readonly running: string | null; readonly seq: number } | null = null;
  const first = await attestNow();
  if (first !== null && first.ok && attestationMismatch(first, vm.origin, relayId) === null) {
    const boot = phase2Boot(first.stackBoot, relayId, relayKeyHex);
    if (!boot.ok) return refuse(`attest_${boot.code}`, `${boot.message} (attest_${boot.code}); no restart was requested`);
    before = { keys: bootKeys(first), running: boot.running, seq: boot.seq };
    io.stdout(`gray-assistant ${name}: the VM attests ${boot.running === null ? "the empty slot" : `${boot.running} (designation seq ${boot.seq})`}\n`);
  } else {
    // Not a refusal (a VM that does not attest is what a restart is for), but the reason is said where there is one.
    const why = first !== null && !first.ok && failedChecksClause(first.failedChecks) !== "" ? ` (attest_${first.stage}_${first.code})${failedChecksClause(first.failedChecks)}` : "";
    io.stderr(`gray-assistant ${name}: the VM does not attest now${why}; the restart is requested all the same\n`);
  }
  const done = (extra: JsonObject): number => {
    io.stdout(`${toJsonString({ command: "stack.restart", ok: true, relay_id: relayId, ...extra })}\n`);
    return 0;
  };
  const request = stackRestartRequest({ relayId, appId: vm.instance.appId, reason: "restart", image: null, issuedMs: io.now(), random: io.random });
  const url = `${stack.reportOrigin}${STACK_RESTART_REQUEST_PATH}`;
  let body: string;
  try {
    body = toJsonString(await signedStackRestartRequest(request, seed));
  } catch {
    return refuse("restart_request_invalid", "this tool could not build the restart request; update gray-assistant and run the command again", { request_id: request.request_id });
  }
  let answer: { readonly status: number; readonly text: string };
  try {
    answer = await (options.post ?? defaultPost)(url, body);
  } catch {
    return refuse("restart_request_unsent", `the restart request did not reach ${url}; run the command again`, { request_id: request.request_id });
  }
  if (answer.status !== 200 && answer.status !== 202) {
    const code = errorCodeOf(new TextEncoder().encode(answer.text));
    return refuse(code ?? `http_${answer.status}`, `Gray refused the restart request (${answer.status}${code === null ? "" : ` ${code}`}). Run the command again in a minute; if it is refused the same way, report this line to Gray`, { request_id: request.request_id });
  }
  io.stdout(`gray-assistant ${name}: restart request ${request.request_id} recorded by Gray; the VM restarts (${RESTART_WORDS.restart})\n`);
  if (!options.wait) return done({ restart: "requested", request_id: request.request_id, waited: false });
  if (before === null) {
    io.stdout(`gray-assistant ${name}: the boot before the restart did not attest, so the new one cannot be told from it; \`${agentCli()} doctor\` and the panel show where it stands\n`);
    return done({ restart: "requested", request_id: request.request_id, waited: false });
  }

  const timeoutMs = options.timeoutMs ?? DELIVER_WAIT_DEFAULT_MS;
  const deadline = io.now() + timeoutMs;
  for (;;) {
    await io.sleep(Math.min(DELIVER_WAIT_POLL_MS, Math.max(1, deadline - io.now())));
    const again = await attestNow();
    if (again !== null && again.ok && attestationMismatch(again, vm.origin, relayId) === null && bootKeys(again) !== before.keys) {
      const now = phase2Boot(again.stackBoot, relayId, relayKeyHex);
      if (now.ok && now.running === null && before.running !== null) {
        return refuse(EMPTY_SLOT, `the VM restarted into the empty slot (it kept no boot box): run \`${agentCli()} deliver\``, { request_id: request.request_id });
      }
      if (now.ok && now.running === null) {
        io.stdout(`gray-assistant ${name}: the new boot attests the empty slot, as the one before; it waits for its first delivery (\`${agentCli()} deliver\`)\n`);
        return done({ restart: "requested", request_id: request.request_id, waited: true, image: null, seq: null });
      }
      if (now.ok && now.seq >= before.seq) {
        io.stdout(`gray-assistant ${name}: the new boot attests ${now.running} (designation seq ${now.seq}) and serves\n`);
        return done({ restart: "requested", request_id: request.request_id, waited: true, image: now.running, seq: BigInt(now.seq) });
      }
    }
    if (io.now() >= deadline) {
      const last = lastReportWords(again);
      return refuse("not_attested", `timed out after ${Math.round(timeoutMs / 1000)} s: no new boot of the VM attests yet; \`${agentCli()} doctor\` and the panel show where it stands${last.text}`, { request_id: request.request_id, ...last.json });
    }
  }
}
