/**
 * The guardian's commands on the relay's contract (docs/design/relay-no-always-on-host.md 3.2, 13.3): `releases
 * list|check|approve|reject|delay`, `keys set-guardian|set-recovery`, and `pause` / `unpause`, for a kit whose config
 * has a `chain` member (`../chain/config.ts`).
 *
 * Each reads the contract from the config's two `chain.rpc` endpoints, which must agree; signs the EIP-712 message with
 * `guardian-key.json` (or the recovery key for `keys`); prints phased stderr progress immediately (signed + offline
 * EIP-712/calldata, broadcast, dual-RPC head agreement, 30 s finality progress, finalized); and verifies target state on
 * both `chain.rpc` endpoints at `head` and then `finalized` for both direct (`--submit`) and relayer submissions.
 * Nothing here prints a private key.
 */
import { closeSync, fsyncSync, lstatSync, openSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { get, isObject, parsePlain, type Json, type JsonObject } from "@gray/json";
import { bytesToLowerHex, ed25519Sign } from "@gray/attest";
import { relayerActionSchema, relayerRequestMessage } from "@gray/control/stack-provision";
import { BaseError, createWalletClient, custom, decodeErrorResult, defineChain, getAddress, isAddress, type Address, type Hex, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { APP_AUTH_ABI, APP_AUTH_DELAY_SECONDS, publishedUpgrade, releaseHash, type ReleaseKind } from "../chain/app-auth.ts";
import { checkRelayContract, chainCheckJson, kitErrorIn } from "../chain/checks.ts";
import { parseChainConfig, type ChainConfig } from "../chain/config.ts";
import { bySigCalldata, signedActionJson, signedActionSigner, signGuardianAction, type GuardianAction, type GuardianMessageContext } from "../chain/guardian.ts";
import { GUARDIAN_KEY_FILE, guardianKeyValue, parseGuardianKeyValue, type GuardianKeyFile } from "../chain/guardian-key.ts";
import { chainStartFileBeside, noteContractCode, readChainStart } from "./chain-start.ts";
import {
  actionStateReached,
  agreedChain,
  agreedFinalizedChain,
  canonicalBlockHashAgreed,
  chainFinalityEtaSeconds,
  hasCode,
  listReleases,
  readAgreedReceipt,
  releaseState,
  releaseStateJson,
  settingsState,
  signerNonce,
  switchState,
  type AgreedChain,
  type AgreedReceipt,
  type ReleaseState,
} from "../chain/releases.ts";
import { checkedRpcUrl, httpRequestFn, rpcClient, rpcLabel, type RpcOptions } from "../chain/rpc.ts";
import { RelayKitError } from "../errors.ts";
import { KIT_MOUNT } from "../init.ts";
import { loadRelayConfigFile, parseJsoncText, resolveGuardianKeyPath } from "./config-file.ts";
import { editRelayConfig } from "./config-edit.ts";
import { buildKeyFromText } from "./scheduler-load.ts";
import { defaultPost, type StackPost } from "./stack.ts";
import { readFileText, readPrivateFile, writePrivateFile } from "./files.ts";
import { agentCli } from "./agent-cli.ts";

/** The largest config and key file read. */
const MAX_FILE_BYTES = 1024 * 1024;
/** How long a signed action holds by default: a day, time enough for Gray's relayer or a later `--submit`. */
export const DEFAULT_ACTION_LIFETIME_SECONDS = 24n * 60n * 60n;
/** The longest `--deadline` accepted: 30 days from now (the pairing's approvals' lifetime). */
const MAX_ACTION_LIFETIME_SECONDS = 30n * 24n * 60n * 60n;

/** How long `--submit` waits for its transaction receipt when called without dual-RPC verification. */
export const RECEIPT_TIMEOUT_MS = 120_000;
/** How long we poll dual-RPC `head` for target state agreement after broadcast before returning `chain_unconfirmed` (exit 3). */
export const HEAD_CONFIRM_TIMEOUT_MS = 120_000;
/** Bounded probe window when broadcast returned no response (ambiguous send) before exiting `chain_unconfirmed` (exit 3). */
const AMBIGUOUS_SEND_PROBE_MS = 15_000;
/** Delay between dual-RPC `head` confirmation polls (Base produces a block every 2 s). */
export const HEAD_POLL_INTERVAL_MS = 2_000;
/** Delay between dual-RPC `finalized` confirmation polls. */
export const FINALITY_POLL_INTERVAL_MS = 10_000;
/** Interval between periodic stderr progress lines while waiting for `finalized` block. */
export const FINALITY_PROGRESS_INTERVAL_MS = 30_000;
/** Hard ceiling for finality waiting so one-shot commands always terminate (45 min, >2x Base finality). */
export const FINALITY_TIMEOUT_MS = 45 * 60_000;

/** Confirmation state of an on-chain governance action. */
export type ChainActionState = "signed" | "unconfirmed" | "head_agreed_not_finalized" | "finalized";

/** A kit's chain context: the parsed `chain` member and the guardian key file's absolute path. */
export interface ChainContext {
  readonly configPath: string;
  readonly chain: ChainConfig;
  /** Where the guardian key is read (`resolveGuardianKeyPath`): the first place of `guardianKeySearched` that holds a file. */
  readonly guardianKeyPath: string;
  /** Every place `chain.guardian_key` is looked for, in order: one for an absolute path, else beside the config and under the kit's mount. */
  readonly guardianKeySearched: readonly string[];
  /** `chain-start.json` beside the config's state file (`./chain-start.ts`: where `releases list` starts); null without a `state_file`. */
  readonly startFile: string | null;
}

/**
 * The config's `chain` member, or null when the config has none (a phase-1 kit). The rest of the config is not judged
 * here. `kitMount` is where the compose container has the kit directory (the tests name another).
 */
export function readChainContext(configPath: string, kitMount: string = KIT_MOUNT): ChainContext | null {
  const raw = parseJsoncText(readFileText(configPath, "config", MAX_FILE_BYTES), "config");
  if (!isObject(raw as Json)) throw new RelayKitError("usage", "invalid config: not an object");
  const member = get(raw as Json, "chain");
  if (member === undefined) return null;
  const chain = parseChainConfig(member);
  const guardianKey = resolveGuardianKeyPath(chain.guardianKey, dirname(resolve(configPath)), kitMount);
  // The state file as the config loader resolves it: a relative path is the config's directory's.
  const stateFile = get(raw as Json, "state_file");
  const startFile = typeof stateFile === "string" && stateFile !== "" ? chainStartFileBeside(resolve(dirname(resolve(configPath)), stateFile)) : null;
  return { configPath, chain, guardianKeyPath: guardianKey.path, guardianKeySearched: guardianKey.searched, startFile };
}

/** Whether there is code at the context's contract, noted for `releases list`'s start (`./chain-start.ts`). */
async function contractHasCode(context: ChainContext, chain: AgreedChain): Promise<boolean> {
  const has = await hasCode(chain, context.chain.contract);
  noteContractCode(context.startFile, context.chain.contract, context.chain.chainId, chain.block, has);
  return has;
}

/** Where the relay puts a guardian key file so every command finds it: `chain.guardian_key` in the kit directory. */
export function guardianKeyPlace(context: ChainContext): string {
  if (isAbsolute(context.chain.guardianKey)) return context.chain.guardianKey;
  return `${context.chain.guardianKey} in the kit directory, beside gray-assistant.jsonc`;
}

/**
 * The config's guardian key, for the commands that sign with it (approve, reject, delay, pause, unpause): the file at
 * `guardianKeyPath`, which must be `chain.guardian`'s. When no place holds a file the refusal names every place looked at.
 */
export function readContextGuardianKey(context: ChainContext): GuardianKeyFile {
  const found = context.guardianKeySearched.some((path) => {
    try {
      lstatSync(path);
      return true;
    } catch {
      return false;
    }
  });
  if (!found) {
    const [beside, mounted] = context.guardianKeySearched;
    const where = mounted === undefined ? `no file at ${beside}` : `no file at ${beside} (beside the config) or at ${mounted} (the kit directory as compose.yaml mounts it)`;
    throw new RelayKitError("io", `cannot read the guardian key (chain.guardian_key is ${JSON.stringify(context.chain.guardianKey)}): ${where}; put it at ${guardianKeyPlace(context)}`);
  }
  const key = readGuardianKeyFile(context.guardianKeyPath);
  if (key.address !== context.chain.guardian) {
    const localCmd = configSetCommandFor(context, "chain.guardian", key.address);
    const dockerCmd = dockerConfigSetCommandFor("chain.guardian", key.address);
    throw new RelayKitError(
      "invalid_key_file",
      `guardian key ${context.guardianKeyPath} is ${key.address}, not chain.guardian ${context.chain.guardian}; if the guardian was rotated on chain, update chain.guardian with \`${localCmd}\` (or from the kit directory: \`${dockerCmd}\`), or put ${context.chain.guardian}'s key at ${guardianKeyPlace(context)}`,
    );
  }
  return key;
}

/** Read `guardian-key.json` (0600, a regular file) and check it is the configured guardian. */
export function readGuardianKeyFile(path: string, guardian: Address | null = null): GuardianKeyFile {
  let value: unknown;
  try {
    value = parsePlain(readPrivateFile(path, "guardian key", 64 * 1024));
  } catch (error) {
    if (error instanceof RelayKitError) throw error;
    throw new RelayKitError("invalid_key_file", `guardian key ${path} is not JSON`);
  }
  const key = parseGuardianKeyValue(value);
  if (guardian !== null && key.address !== guardian) throw new RelayKitError("invalid_key_file", `guardian key ${path} is ${key.address}, not chain.guardian ${guardian}`);
  return key;
}

/** Write a guardian key file (0600, never over an existing file unless `force`). */
export function writeGuardianKeyFile(path: string, key: GuardianKeyFile, force = false): void {
  writePrivateFile(path, `${JSON.stringify(guardianKeyValue(key), null, 2)}\n`, { force });
  // On disk before anything signed with it leaves this machine (`init --pair`): the file, then its directory entry.
  try {
    const fd = openSync(path, "r");
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    const directory = openSync(dirname(resolve(path)), "r");
    try {
      fsyncSync(directory);
    } finally {
      closeSync(directory);
    }
  } catch {
    throw new RelayKitError("io", `cannot sync ${path} to disk`);
  }
}

export { GUARDIAN_KEY_FILE };

/** Unix seconds now, from the CLI's clock. */
function nowSeconds(nowMs: number): bigint {
  return BigInt(Math.floor(nowMs / 1000));
}

/** `--deadline <unix seconds>` (in the future, at most 30 days ahead), else now + a day. */
export function actionDeadline(value: string | undefined, nowMs: number): bigint {
  const now = nowSeconds(nowMs);
  if (value === undefined) return now + DEFAULT_ACTION_LIFETIME_SECONDS;
  if (!/^[1-9][0-9]{0,11}$/.test(value)) throw new RelayKitError("usage", "--deadline is a Unix time in seconds");
  const deadline = BigInt(value);
  if (deadline <= now) throw new RelayKitError("usage", "--deadline is in the past");
  if (deadline > now + MAX_ACTION_LIFETIME_SECONDS) throw new RelayKitError("usage", "--deadline is more than 30 days ahead");
  return deadline;
}

/** `--nonce <n>`: a nonce of the guardian's own choosing (another signature of it is still unsubmitted). */
function nonceFlag(value: string | undefined): bigint | null {
  if (value === undefined) return null;
  if (!/^(0|[1-9][0-9]{0,18})$/.test(value)) throw new RelayKitError("usage", "--nonce is a whole number");
  return BigInt(value);
}

/** `--kind compose|os_image`. */
function kindFlag(value: string | undefined): ReleaseKind | null {
  if (value === undefined) return null;
  if (value === "compose" || value === "os_image" || value === "implementation") return value;
  throw new RelayKitError("usage", "--kind is compose, os_image or implementation");
}

export interface ChainCommandOptions extends RpcOptions {
  readonly nowMs: number;
  /** Live clock function; falls back to `nowMs`. */
  readonly now?: () => number;
  /** Sleep function for confirmation and finality polling loops. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** Abort signal (SIGINT / SIGTERM) for clean exit 4 after head agreement or exit 3 before head agreement. */
  readonly signal?: AbortSignal;
  /** Real-time phased stderr progress sink (receives newline-terminated lines). */
  readonly onProgress?: (line: string) => void;
  /** Polling timing overrides (for tests). */
  readonly headConfirmTimeoutMs?: number;
  readonly headPollIntervalMs?: number;
  readonly finalityPollIntervalMs?: number;
  readonly finalityProgressIntervalMs?: number;
  readonly finalityTimeoutMs?: number;
  /** Config writer override (for tests simulating EROFS). */
  readonly editConfig?: typeof editRelayConfig;
}

function currentNowMs(options: ChainCommandOptions): number {
  return options.now?.() ?? options.nowMs;
}

function throwIfAborted(signal: AbortSignal | undefined, what: string): void {
  if (signal?.aborted) throw new RelayKitError("interrupted", `interrupted before ${what}; nothing was sent`);
}

function guardianMismatchError(context: ChainContext, onChainGuardian: Address): RelayKitError {
  const localCmd = configSetCommandFor(context, "chain.guardian", onChainGuardian);
  const dockerCmd = dockerConfigSetCommandFor("chain.guardian", onChainGuardian);
  return new RelayKitError(
    "chain_refused",
    `the contract's guardian is ${onChainGuardian}, not chain.guardian ${context.chain.guardian}: update chain.guardian with \`${localCmd}\` (or from the kit directory: \`${dockerCmd}\`) and put ${onChainGuardian}'s key at ${guardianKeyPlace(context)}`,
  );
}

function formatEta(seconds: number | null): string {
  if (seconds === null) return "unknown";
  if (seconds >= 60) return `~${Math.round(seconds / 60)} min (${seconds}s)`;
  return `${seconds}s`;
}

/** Interruptible sleep: returns immediately when `signal` aborts and leaves no dangling timer handle. */
async function sleepInterruptible(ms: number, sleepFn: ((ms: number) => Promise<void>) | undefined, signal: AbortSignal | undefined): Promise<void> {
  if (signal?.aborted || ms <= 0) return;
  if (sleepFn === undefined) {
    await new Promise<void>((done) => {
      const onAbort = (): void => {
        clearTimeout(timer);
        done();
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        done();
      }, ms);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
    return;
  }
  if (signal === undefined) {
    await sleepFn(ms);
    return;
  }
  let onAbort: (() => void) | null = null;
  const aborted = new Promise<void>((done) => {
    onAbort = () => done();
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    await Promise.race([sleepFn(ms), aborted]);
  } finally {
    if (onAbort !== null) signal.removeEventListener("abort", onAbort);
  }
}

/**
 * Elapsed-time tracker that works cleanly with real wall clocks, advancing fake clocks (`now` + `sleep`), and frozen
 * test clocks (`now: () => CONSTANT`) so polling ceilings always terminate.
 */
function createElapsedTracker(options: ChainCommandOptions) {
  const startClock = currentNowMs(options);
  const startPerf = performance.now();
  let simulatedMs = 0;
  return {
    elapsedMs(): number {
      return Math.max(currentNowMs(options) - startClock, performance.now() - startPerf, simulatedMs);
    },
    async wait(stepMs: number): Promise<void> {
      const before = this.elapsedMs();
      await sleepInterruptible(stepMs, options.sleep, options.signal);
      if (!options.signal?.aborted) {
        const after = this.elapsedMs();
        if (after - before < stepMs && options.sleep !== undefined) simulatedMs = before + stepMs;
      }
    },
  };
}

async function openChain(context: ChainContext, options: ChainCommandOptions): Promise<AgreedChain> {
  try {
    return await agreedChain(context.chain.rpc, context.chain.chainId, { ...options, nowMs: currentNowMs(options) });
  } catch (error) {
    throw kitErrorIn(error) ?? new RelayKitError("chain_unreachable", "an RPC endpoint could not be read");
  }
}

/** The kind of a hash on the contract: the given one, else the one kind it was proposed as. */
async function kindOnChain(chain: AgreedChain, contract: Address, hash: Hex, given: ReleaseKind | null): Promise<ReleaseState> {
  if (given !== null) return releaseState(chain, contract, given, hash);
  const states = await Promise.all((["compose", "os_image", "implementation"] as const).map((kind) => releaseState(chain, contract, kind, hash)));
  const proposed = states.filter((state) => state.proposedAt !== 0n);
  if (proposed.length > 1) throw new RelayKitError("usage", `${hash} is proposed as more than one kind; say which with --kind compose|os_image|implementation`);
  if (proposed[0] !== undefined) return proposed[0];
  throw new RelayKitError("chain_refused", `${hash} has not been proposed on ${contract}`);
}

/**
 * An upgrade of the contract (kind `implementation`): Gray's when this kit's published list names it, from an
 * implementation to a published one, with its call; anything else is not Gray's and the relay vetoes it.
 */
export function upgradeVerdict(hash: Hex): { readonly ok: boolean; readonly detail: string } {
  const upgrade = publishedUpgrade(hash);
  if (upgrade === null || upgrade.version === null) {
    return { ok: false, detail: `${hash} is not an upgrade Gray publishes (this kit's abi/implementations.json): veto it with \`${agentCli()} releases reject ${hash} --kind implementation\`` };
  }
  return { ok: true, detail: `an upgrade Gray publishes: from ${upgrade.from} to implementation ${upgrade.version} at ${upgrade.to} (code ${upgrade.codeHash}), ${upgrade.data === "0x" ? "no call" : `call ${upgrade.data}`}` };
}

/**
 * `releases list`: every proposal since `--from-block`, else `chain.from_block`, else the start the kit noted itself
 * (`./chain-start.ts`: the last block it read the contract without code, before it first read it with code), with its
 * state. With none of the three it is refused with what works without one: `init --pair` writes none (the contract is
 * deployed later, at Deploy, and does not record its block), and reading back from the head without one is 100 log
 * requests, which the public Base endpoints refuse (HTTP 429 after about ten; measured 2026-11-14).
 */
export async function chainReleasesList(context: ChainContext, options: ChainCommandOptions & { readonly fromBlock?: bigint }): Promise<{ readonly block: bigint; readonly fromBlock: bigint; readonly releases: readonly ReleaseState[] }> {
  const chain = await openChain(context, options);
  if (!(await contractHasCode(context, chain))) throw new RelayKitError("chain_refused", `no contract at ${context.chain.contract} yet (Gray deploys it at Deploy)`);
  // `--from-block`, else the config's, else the start this kit noted itself (the last block it read the contract without code).
  const noted = context.startFile === null ? null : readChainStart(context.startFile, context.chain.contract, context.chain.chainId).fromBlock;
  const fromBlock = options.fromBlock ?? context.chain.fromBlock ?? noted;
  if (fromBlock === null) throw new RelayKitError("usage", "releases list reads the contract's events from a start block, and none is known: the config names no chain.from_block, and this kit first read the contract when it was already deployed, so it noted no block before the deployment: give --from-block <n> or set chain.from_block (a block shortly before your first Deploy; the Deploy's transaction on a Base explorer names it). To see what waits for your approval without it, run gray-assistant doctor (its releases_pending line), or gray-assistant releases check <hash> for one release");
  return { block: chain.block, fromBlock, releases: await listReleases(chain, context.chain.contract, fromBlock) };
}

/** `releases check <hash>`: the hash's state on the contract, agreed by both endpoints, and what it means for the relay. */
export async function chainReleaseCheck(context: ChainContext, hashText: string, kind: string | undefined, options: ChainCommandOptions): Promise<{ readonly block: bigint; readonly state: ReleaseState; readonly verdict: string }> {
  const hash = releaseHash(hashText);
  const chain = await openChain(context, options);
  if (!(await contractHasCode(context, chain))) throw new RelayKitError("chain_refused", `no contract at ${context.chain.contract} yet (Gray deploys it at Deploy)`);
  const state = await kindOnChain(chain, context.chain.contract, hash, kindFlag(kind));
  return { block: chain.block, state, verdict: releaseVerdict(state, nowSeconds(currentNowMs(options))) };
}

/** One sentence on a release's state, for the person deciding. */
export function releaseVerdict(state: ReleaseState, now: bigint): string {
  const what = state.kind === "compose" ? "compose" : state.kind === "os_image" ? "OS image" : "upgrade";
  if (state.proposedAt === 0n) return `${what} ${state.hash} was never proposed`;
  if (state.removed) return `${what} ${state.hash} was removed; it is never effective again`;
  if (state.vetoed) return `${what} ${state.hash} is vetoed by you; it is not effective until the guardian approves it`;
  if (state.approved) return `${what} ${state.hash} is approved by you and effective`;
  if (state.effective) return `${what} ${state.hash} became effective after its delay; a veto still stops it`;
  const left = state.effectiveAt - now;
  const days = Number(left) / 86_400;
  return `${what} ${state.hash} becomes effective at ${new Date(Number(state.effectiveAt) * 1000).toISOString()} (in ${days.toFixed(1)} days) unless the guardian vetoes it`;
}

/** Dual-RPC confirmation & finality verification outcome for a broadcast or resumed governance action. */
export interface ChainVerificationResult {
  readonly state: Exclude<ChainActionState, "signed">;
  /** Agreed head block where target state was observed; null when `state === "unconfirmed"`. */
  readonly block: bigint | null;
  /** Latest agreed finalized block observed (even when target state is not yet present there), or null if unread. */
  readonly finalizedBlock: bigint | null;
  /** Remaining finality ETA in seconds (0 when `state === "finalized"`, null for unknown chains). */
  readonly finalityEtaSeconds: number | null;
  /** Machine error code for non-zero exits (`chain_unconfirmed` -> 3, `chain_head_agreed_not_finalized` -> 4); null when finalized. */
  readonly errorCode: "chain_unconfirmed" | "chain_head_agreed_not_finalized" | null;
  /** Human-readable detail for non-zero exits (null when finalized). */
  readonly detail: string | null;
}

export interface VerifyActionConfirmationInput {
  readonly rpcUrls: readonly [string, string];
  readonly chainId: number;
  readonly contract: Address;
  readonly action: GuardianAction;
  /** Transaction hash if broadcast occurred (null for idempotent resume or ambiguous send). */
  readonly txHash: Hex | null;
  /** Head block already confirmed by both RPCs (used by idempotent `pause` when already paused at head). */
  readonly initialHeadBlock?: bigint | null;
  /** Optional single-RPC client from `--submit --rpc` used ONLY for early revert detection; never trusted for confirmation. */
  readonly revertCheckClient?: PublicClient | null;
  /** Whether to wait for finalized block after head agreement (default true; false for `--no-wait-finality`). */
  readonly waitFinality?: boolean;
  /** Called once dual-RPC head agreement is confirmed (used for head-agreed config write-back). */
  readonly onHeadAgreed?: (headBlock: bigint) => void;
}

/**
 * Uniform dual-RPC confirmation and finality verifier for both direct (`--submit`) and relayer (`bySig`) submissions,
 * and for idempotent `pause` resumption.
 *
 * For a sent transaction (`txHash !== null`), verifies both the dual-RPC receipt (status, canonical block hash, and
 * target contract state at the receipt block — detecting both reverted transactions and no-op forwarders) and that
 * finality covers THIS transaction (`receipt.blockNumber <= finalizedBlock` with matching canonical block hash on both
 * RPCs). State-only verification is used strictly for the idempotent already-in-target-state path (and ambiguous sends
 * with no transaction hash).
 */
export async function verifyActionConfirmation(input: VerifyActionConfirmationInput, options: ChainCommandOptions): Promise<ChainVerificationResult> {
  const emit = (line: string): void => options.onProgress?.(`${line}\n`);
  const nominalEta = chainFinalityEtaSeconds(input.chainId);
  const clients = input.rpcUrls.map((url) => rpcClient(url, options));
  let trackedReceipt: AgreedReceipt | null = null;
  let headBlock: bigint | null = input.initialHeadBlock ?? null;

  type FinalizedCheck =
    | { readonly kind: "finalized"; readonly finalizedBlock: bigint }
    | { readonly kind: "pending"; readonly finalizedBlock: bigint }
    | { readonly kind: "reverted"; readonly blockNumber: bigint }
    | { readonly kind: "reorg_dropped"; readonly finalizedBlock: bigint; readonly detail: string }
    | { readonly kind: "state_undone"; readonly finalizedBlock: bigint; readonly detail: string }
    | { readonly kind: "error"; readonly problem: string };

  const readFinalizedBlockOnly = async (): Promise<bigint | null> => {
    try {
      const finChain = await agreedFinalizedChain(input.rpcUrls, input.chainId, { ...options, clients });
      return finChain.block;
    } catch {
      return null;
    }
  };

  const checkFinalized = async (): Promise<FinalizedCheck> => {
    try {
      const finChain = await agreedFinalizedChain(input.rpcUrls, input.chainId, { ...options, clients });
      if (trackedReceipt !== null && input.txHash !== null) {
        const canonicalHash = await canonicalBlockHashAgreed(input.rpcUrls, clients, trackedReceipt.blockNumber);
        if (canonicalHash !== trackedReceipt.blockHash) {
          // The block our transaction was mined in was reorged; re-check whether our tx was re-included canonically.
          const reReceipt = await readAgreedReceipt(input.rpcUrls, clients, input.txHash);
          if (reReceipt !== null) {
            if (reReceipt.status !== "success") return { kind: "reverted", blockNumber: reReceipt.blockNumber };
            const reachedAtReReceipt = await actionStateReached({ urls: input.rpcUrls, clients, block: reReceipt.blockNumber }, input.contract, input.action);
            if (!reachedAtReReceipt) {
              return {
                kind: "reorg_dropped",
                finalizedBlock: finChain.block,
                detail: `transaction ${input.txHash} was re-mined in block ${reReceipt.blockNumber} without achieving ${input.action.action}`,
              };
            }
            trackedReceipt = reReceipt;
            if (headBlock === null || reReceipt.blockNumber > headBlock) headBlock = reReceipt.blockNumber;
          } else {
            return {
              kind: "reorg_dropped",
              finalizedBlock: finChain.block,
              detail: `block ${trackedReceipt.blockNumber} (${trackedReceipt.blockHash}) was reorged and transaction ${input.txHash} is no longer mined on both RPCs`,
            };
          }
        }
        if (trackedReceipt.blockNumber > finChain.block) {
          return { kind: "pending", finalizedBlock: finChain.block };
        }
        const reachedAtFin = await actionStateReached(finChain, input.contract, input.action);
        if (reachedAtFin) return { kind: "finalized", finalizedBlock: finChain.block };
        return {
          kind: "state_undone",
          finalizedBlock: finChain.block,
          detail: `transaction ${input.txHash} finalized at block ${trackedReceipt.blockNumber}, but target state (${input.action.action}) is no longer active at finalized block ${finChain.block}`,
        };
      }
      // State-only check: strictly for idempotent already-in-target-state path (or ambiguous send without txHash).
      const reached = await actionStateReached(finChain, input.contract, input.action);
      return reached ? { kind: "finalized", finalizedBlock: finChain.block } : { kind: "pending", finalizedBlock: finChain.block };
    } catch (error) {
      const kit = kitErrorIn(error);
      return { kind: "error", problem: kit?.detail ?? (error instanceof Error ? error.message : "finalized RPC read failed") };
    }
  };

  // Phase 3: Dual-RPC latest-block (`head`) agreement on target state (and receipt for sent transactions).
  if (headBlock === null) {
    const headTimeoutMs = options.headConfirmTimeoutMs ?? HEAD_CONFIRM_TIMEOUT_MS;
    const headPollMs = options.headPollIntervalMs ?? HEAD_POLL_INTERVAL_MS;
    const headTimer = createElapsedTracker(options);
    let lastProblem = `target state (${input.action.action}) not yet observed on both RPC endpoints`;

    for (;;) {
      if (options.signal?.aborted) {
        const finalizedBlock = await readFinalizedBlockOnly();
        const detail = "interrupted before dual-RPC head agreement";
        emit(`[3/4] head not confirmed on both RPCs (chain_unconfirmed, exit 3): ${detail}; txHash=${input.txHash ?? "unknown"}`);
        return {
          state: "unconfirmed",
          block: null,
          finalizedBlock,
          finalityEtaSeconds: nominalEta,
          errorCode: "chain_unconfirmed",
          detail,
        };
      }
      let refusedError: RelayKitError | null = null;
      try {
        const headChain = await agreedChain(input.rpcUrls, input.chainId, { ...options, clients, nowMs: currentNowMs(options) });
        if (input.txHash !== null) {
          const receipt = await readAgreedReceipt(input.rpcUrls, clients, input.txHash);
          if (receipt !== null) {
            if (receipt.status !== "success") {
              if (input.action.action === "pause" && (await actionStateReached(headChain, input.contract, input.action))) {
                trackedReceipt = null;
                headBlock = headChain.block;
                break;
              }
              refusedError = new RelayKitError("chain_refused", `transaction ${input.txHash} was mined in block ${receipt.blockNumber} and reverted`);
            } else if (headChain.block >= receipt.blockNumber) {
              const reachedAtReceipt = await actionStateReached({ urls: input.rpcUrls, clients, block: receipt.blockNumber }, input.contract, input.action);
              if (!reachedAtReceipt) {
                refusedError = new RelayKitError(
                  "chain_refused",
                  `transaction ${input.txHash} was mined in block ${receipt.blockNumber} without achieving ${input.action.action} on ${input.contract}`,
                );
              } else if (await actionStateReached(headChain, input.contract, input.action)) {
                trackedReceipt = receipt;
                headBlock = headChain.block;
                break;
              } else {
                lastProblem = `target state (${input.action.action}) was active at block ${receipt.blockNumber} but changed by head block ${headChain.block}`;
              }
            } else {
              lastProblem = `transaction ${input.txHash} mined at block ${receipt.blockNumber}, waiting for both RPCs to reach block ${receipt.blockNumber} (currently ${headChain.block})`;
            }
          } else {
            lastProblem = `transaction ${input.txHash} not yet mined on both RPC endpoints (agreed head block ${headChain.block})`;
            // Optional fast-fail on definite on-chain revert from `--submit --rpc`; NEVER used to accept success.
            if (input.revertCheckClient != null) {
              let submitReceipt: { readonly status: string; readonly blockNumber: bigint } | null = null;
              try {
                submitReceipt = await input.revertCheckClient.getTransactionReceipt({ hash: input.txHash });
              } catch {
                // Not mined yet or RPC error: continue dual-RPC polling.
              }
              if (submitReceipt !== null && submitReceipt.status !== "success") {
                if (input.action.action === "pause" && (await actionStateReached(headChain, input.contract, input.action))) {
                  trackedReceipt = null;
                  headBlock = headChain.block;
                  break;
                }
                refusedError = new RelayKitError("chain_refused", `transaction ${input.txHash} was mined in block ${submitReceipt.blockNumber} and reverted`);
              }
            }
          }
        } else {
          if (await actionStateReached(headChain, input.contract, input.action)) {
            headBlock = headChain.block;
            break;
          }
          lastProblem = `target state (${input.action.action}) not active yet at agreed head block ${headChain.block}`;
        }
      } catch (error) {
        const kit = kitErrorIn(error);
        lastProblem = kit?.detail ?? (error instanceof Error ? error.message : "RPC endpoints could not confirm target state");
      }
      if (refusedError !== null) throw refusedError;
      const elapsed = headTimer.elapsedMs();
      if (elapsed >= headTimeoutMs) {
        const finalizedBlock = await readFinalizedBlockOnly();
        emit(`[3/4] head not confirmed on both RPCs (chain_unconfirmed, exit 3): ${lastProblem}; txHash=${input.txHash ?? "unknown"}`);
        return {
          state: "unconfirmed",
          block: null,
          finalizedBlock,
          finalityEtaSeconds: nominalEta,
          errorCode: "chain_unconfirmed",
          detail: lastProblem,
        };
      }
      await headTimer.wait(Math.min(headPollMs, Math.max(1, headTimeoutMs - elapsed)));
    }
  }

  // Notify caller as soon as both RPCs agree at head (used to write chain.guardian / release_delay_seconds before finality).
  input.onHeadAgreed?.(headBlock);

  // Dual-RPC head agreed! Check finalized once right away to report current finalized block (and handle already-finalized idempotence).
  const initialFin = await checkFinalized();
  if (initialFin.kind === "reverted") {
    throw new RelayKitError("chain_refused", `transaction ${input.txHash ?? "unknown"} was mined in block ${initialFin.blockNumber} and reverted`);
  }
  if (initialFin.kind === "reorg_dropped" || initialFin.kind === "state_undone") {
    emit(`[4/4] state changed before finality (chain_unconfirmed, exit 3): ${initialFin.detail}`);
    return {
      state: "unconfirmed",
      block: null,
      finalizedBlock: initialFin.finalizedBlock,
      finalityEtaSeconds: nominalEta,
      errorCode: "chain_unconfirmed",
      detail: initialFin.detail,
    };
  }
  if (input.initialHeadBlock != null && initialFin.kind === "finalized") {
    emit(`[4/4] finalized on both RPCs at block ${initialFin.finalizedBlock} (${input.action.action} already finalized; head block ${headBlock})`);
    return {
      state: "finalized",
      block: headBlock,
      finalizedBlock: initialFin.finalizedBlock,
      finalityEtaSeconds: 0,
      errorCode: null,
      detail: null,
    };
  }

  const finLabel = initialFin.kind === "finalized" || initialFin.kind === "pending" ? `block ${initialFin.finalizedBlock}` : "unavailable";
  const alreadyWord = input.initialHeadBlock != null ? " already" : "";
  emit(`[3/4] head agreed on both RPCs at block ${headBlock} (${input.action.action}${alreadyWord} active; finalized ${finLabel}, finality ETA ${formatEta(nominalEta)})`);
  if (input.action.action === "pause") {
    emit(`note: Ctrl-C does not undo the pause; re-run \`${agentCli()} pause\` later to resume finality verification (exit 4 until finalized)`);
    const timingDesc =
      nominalEta === null
        ? `chain finality (ETA unknown for chain ${input.chainId}) plus at most one 10-minute KMS re-check (up to 1 h if KMS is unreachable)`
        : `finality (${formatEta(nominalEta)}) plus at most one 10-minute KMS re-check (~21-31 min on Base; up to 1 h if KMS is unreachable)`;
    emit(
      `note: on-chain pause takes effect after ${timingDesc}; run \`${agentCli()} credentials revoke --relay ...\` and upload it now to cut in-flight credentials immediately`,
    );
  } else {
    emit(`note: Ctrl-C does not undo the on-chain ${input.action.action}; re-run or verify once finality completes (exit 4 until finalized)`);
  }

  if (initialFin.kind === "finalized") {
    emit(`[4/4] finalized on both RPCs at block ${initialFin.finalizedBlock} (${input.action.action} confirmed)`);
    return {
      state: "finalized",
      block: headBlock,
      finalizedBlock: initialFin.finalizedBlock,
      finalityEtaSeconds: 0,
      errorCode: null,
      detail: null,
    };
  }

  let latestFinalizedBlock: bigint | null = initialFin.kind === "pending" ? initialFin.finalizedBlock : null;
  if (input.waitFinality === false) {
    const detail = "--no-wait-finality set before finalized confirmation";
    emit(`[4/4] exiting before finality (chain_head_agreed_not_finalized, exit 4): ${detail}; head block ${headBlock}, finalized block ${latestFinalizedBlock ?? "unknown"}, finality ETA ${formatEta(nominalEta)}`);
    return {
      state: "head_agreed_not_finalized",
      block: headBlock,
      finalizedBlock: latestFinalizedBlock,
      finalityEtaSeconds: nominalEta,
      errorCode: "chain_head_agreed_not_finalized",
      detail,
    };
  }
  if (options.signal?.aborted) {
    const detail = "interrupted before finalized confirmation";
    emit(`[4/4] exiting before finality (chain_head_agreed_not_finalized, exit 4): ${detail}; head block ${headBlock}, finalized block ${latestFinalizedBlock ?? "unknown"}, finality ETA ${formatEta(nominalEta)}`);
    return {
      state: "head_agreed_not_finalized",
      block: headBlock,
      finalizedBlock: latestFinalizedBlock,
      finalityEtaSeconds: nominalEta,
      errorCode: "chain_head_agreed_not_finalized",
      detail,
    };
  }

  // Phase 4: Wait for both RPC endpoints to confirm finality covering THIS transaction (or target state on idempotent resume).
  const finalityPollMs = options.finalityPollIntervalMs ?? FINALITY_POLL_INTERVAL_MS;
  const progressEveryMs = options.finalityProgressIntervalMs ?? FINALITY_PROGRESS_INTERVAL_MS;
  const finalityTimeoutMs = options.finalityTimeoutMs ?? FINALITY_TIMEOUT_MS;
  const finTimer = createElapsedTracker(options);
  let nextProgressMs = progressEveryMs;
  let lastFinProblem: string | null = initialFin.kind === "error" ? initialFin.problem : null;

  for (;;) {
    const beforeWait = finTimer.elapsedMs();
    await finTimer.wait(Math.min(finalityPollMs, Math.max(1, finalityTimeoutMs - beforeWait)));
    const elapsedMs = finTimer.elapsedMs();
    const elapsedSec = Math.floor(elapsedMs / 1000);
    const remainingEta = nominalEta === null ? null : Math.max(1, nominalEta - elapsedSec);

    if (options.signal?.aborted) {
      const detail = `interrupted before finalized confirmation after ${elapsedSec}s`;
      emit(`[4/4] exiting before finality (chain_head_agreed_not_finalized, exit 4): ${detail}; head block ${headBlock}, finalized block ${latestFinalizedBlock ?? "unknown"}`);
      return {
        state: "head_agreed_not_finalized",
        block: headBlock,
        finalizedBlock: latestFinalizedBlock,
        finalityEtaSeconds: remainingEta,
        errorCode: "chain_head_agreed_not_finalized",
        detail,
      };
    }

    const fin = await checkFinalized();
    if (fin.kind === "reverted") {
      throw new RelayKitError("chain_refused", `transaction ${input.txHash ?? "unknown"} was mined in block ${fin.blockNumber} and reverted`);
    }
    if (fin.kind === "reorg_dropped" || fin.kind === "state_undone") {
      emit(`[4/4] state changed before finality (chain_unconfirmed, exit 3): ${fin.detail}`);
      return {
        state: "unconfirmed",
        block: null,
        finalizedBlock: fin.finalizedBlock,
        finalityEtaSeconds: nominalEta,
        errorCode: "chain_unconfirmed",
        detail: fin.detail,
      };
    }
    if (fin.kind === "finalized") {
      emit(`[4/4] finalized on both RPCs at block ${fin.finalizedBlock} (${input.action.action} confirmed after ${elapsedSec}s)`);
      return {
        state: "finalized",
        block: headBlock,
        finalizedBlock: fin.finalizedBlock,
        finalityEtaSeconds: 0,
        errorCode: null,
        detail: null,
      };
    }
    if (fin.kind === "pending") {
      latestFinalizedBlock = fin.finalizedBlock;
      lastFinProblem = null;
    } else {
      lastFinProblem = fin.problem;
    }

    // Best-effort check: if both RPCs agree on a fresh head >= headBlock that the state was undone concurrently, stop waiting.
    try {
      const currentHead = await agreedChain(input.rpcUrls, input.chainId, { ...options, clients, nowMs: currentNowMs(options) });
      if (currentHead.block >= headBlock && !(await actionStateReached(currentHead, input.contract, input.action))) {
        const detail = `target state (${input.action.action}) is no longer active at agreed head block ${currentHead.block} (changed concurrently before finality)`;
        emit(`[4/4] state changed before finality (chain_unconfirmed, exit 3): ${detail}`);
        return {
          state: "unconfirmed",
          block: null,
          finalizedBlock: latestFinalizedBlock,
          finalityEtaSeconds: nominalEta,
          errorCode: "chain_unconfirmed",
          detail,
        };
      }
    } catch {
      // Transient head-check failure does not abort finality polling.
    }

    if (elapsedMs >= nextProgressMs) {
      const suffix = lastFinProblem === null ? "" : ` (RPC check: ${lastFinProblem})`;
      const etaLabel = remainingEta === null ? "unknown" : `~${remainingEta}s`;
      emit(`[4/4] waiting for finality: elapsed ${elapsedSec}s, head block ${headBlock}, finalized block ${latestFinalizedBlock ?? "unknown"}, remaining ETA ${etaLabel}${suffix}`);
      while (nextProgressMs <= elapsedMs) nextProgressMs += progressEveryMs;
    }

    if (elapsedMs >= finalityTimeoutMs) {
      const detail = `timed out after ${elapsedSec}s waiting for finalized block`;
      emit(`[4/4] exiting before finality (chain_head_agreed_not_finalized, exit 4): ${detail}; head block ${headBlock}, finalized block ${latestFinalizedBlock ?? "unknown"}`);
      return {
        state: "head_agreed_not_finalized",
        block: headBlock,
        finalizedBlock: latestFinalizedBlock,
        finalityEtaSeconds: remainingEta,
        errorCode: "chain_head_agreed_not_finalized",
        detail,
      };
    }
  }
}

/** What a guardian action command produced. */
export interface GuardianActionOutcome {
  /** Signed EIP-712 payload, or null when idempotent `pause` found the contract already paused and did not sign. */
  readonly json: Record<string, string | number | null> | null;
  /** Whether a new EIP-712 signature was produced during this run. */
  readonly signed: boolean;
  /** The transaction sent and its confirmed head block; null with `--print`, ambiguous send, or idempotent resume. */
  readonly transaction: { readonly hash: Hex; readonly block: bigint | null } | null;
  /** Who sent it: Gray's relayer (the default), the guardian key (`--submit`), or null (`--print` / idempotent resume). */
  readonly via: "relayer" | "guardian" | null;
  /** Dual-RPC confirmation & finality state. */
  readonly state: ChainActionState;
  /** Agreed head block where target state holds (null for `--print` or `unconfirmed`). */
  readonly block: bigint | null;
  /** Agreed finalized block observed (null if unread or `--print`). */
  readonly finalizedBlock: bigint | null;
  /** Remaining finality ETA in seconds (0 when `state === "finalized"`, null for unknown chains). */
  readonly finalityEtaSeconds: number | null;
  /** Error code for non-zero exits (3 or 4); null when exit 0. */
  readonly errorCode: "chain_unconfirmed" | "chain_head_agreed_not_finalized" | null;
  /** Ready-to-run `config set ...` command when config write-back was deferred or failed; null otherwise. */
  readonly configSetCommand: string | null;
  /** Whether local config was written (`set-delay` / `set-guardian`). */
  readonly configWritten: boolean;
  /** Path to the 0600 file holding the signed authorization after an unconfirmed broadcast; null otherwise. */
  readonly signedAuthorizationFile: string | null;
  readonly note: string | null;
}

function outcomeFromVerification(
  json: Record<string, string | number | null> | null,
  signed: boolean,
  txHash: Hex | null,
  via: "relayer" | "guardian" | null,
  verification: ChainVerificationResult,
  note: string | null,
  signedAuthorizationFile: string | null = null,
): GuardianActionOutcome {
  return {
    json,
    signed,
    transaction: txHash === null ? null : { hash: txHash, block: verification.block },
    via,
    state: verification.state,
    block: verification.block,
    finalizedBlock: verification.finalizedBlock,
    finalityEtaSeconds: verification.finalityEtaSeconds,
    errorCode: verification.errorCode,
    configSetCommand: null,
    configWritten: false,
    signedAuthorizationFile,
    note,
  };
}

/** Approve, veto, pause or unpause: read what the contract needs, sign with the guardian key, maybe submit. */
export async function chainGuardianAction(
  context: ChainContext,
  request: {
    readonly action: "approve" | "veto" | "pause" | "unpause";
    readonly hash?: string;
    readonly kind?: string;
    readonly deadline?: string;
    readonly nonce?: string;
    readonly submit?: { readonly rpc: string } | null;
    readonly print?: boolean;
    readonly waitFinality?: boolean;
  },
  options: ChainCommandOptions & { readonly post?: StackPost },
): Promise<GuardianActionOutcome> {
  const contract = context.chain.contract;
  const guardian = context.chain.guardian;
  const deadline = actionDeadline(request.deadline, currentNowMs(options));
  const givenNonce = nonceFlag(request.nonce);
  const key = readContextGuardianKey(context);
  const submitUrl = request.submit ? checkedRpcUrl(request.submit.rpc, "--rpc") : null;
  const waitFinality = request.waitFinality !== false;
  throwIfAborted(options.signal, "reading chain");

  const chain = await openChain(context, options);
  throwIfAborted(options.signal, "signing");
  if (!(await hasCode(chain, contract))) throw new RelayKitError("chain_refused", `no contract at ${contract} yet (Gray deploys it at Deploy; the pairing's approvals cover the first release)`);
  const switches = await switchState(chain, contract);
  if (switches.guardian !== guardian) throw guardianMismatchError(context, switches.guardian);
  let action: GuardianAction;
  let note: string | null = null;
  // The version of the state the signature decides, as both endpoints read it at the agreed block.
  let version: bigint;
  if (request.action === "pause" || request.action === "unpause") {
    if (request.action === "pause" && switches.paused) {
      if (request.print === true) throw new RelayKitError("chain_refused", "the contract is paused already");
      // Idempotent `pause`: already paused at agreed head -> resume finality verification (or exit 0 if already finalized).
      const verification = await verifyActionConfirmation(
        {
          rpcUrls: context.chain.rpc,
          chainId: context.chain.chainId,
          contract,
          action: { action: "pause" },
          txHash: null,
          initialHeadBlock: chain.block,
          waitFinality,
        },
        options,
      );
      return outcomeFromVerification(null, false, null, null, verification, null);
    }
    if (request.action === "unpause" && !switches.paused) throw new RelayKitError("chain_refused", "the contract is not paused");
    action = { action: request.action };
    version = switches.pauseVersion;
  } else {
    const state = await kindOnChain(chain, contract, releaseHash(request.hash ?? ""), kindFlag(request.kind));
    if (state.removed) throw new RelayKitError("chain_refused", `${state.hash} was removed; there is nothing to ${request.action === "approve" ? "approve" : "reject"}`);
    if (request.action === "approve" && state.approved) throw new RelayKitError("chain_refused", `${state.hash} is approved already`);
    if (request.action === "veto" && state.vetoed) throw new RelayKitError("chain_refused", `${state.hash} is vetoed already`);
    if (request.action === "veto" && state.effective) note = "it is effective now: once the KMS's Base block tag sees the veto (Phala's Base KMS reads finalized blocks, finality_eta_seconds 1235, about 21 minutes), every VM on it loses its accounts at its next 10-minute KMS re-check";
    action = { action: request.action, kind: state.kind, hash: state.hash };
    version = state.version;
  }
  const nonce = givenNonce ?? (await signerNonce(chain, contract, guardian));
  try {
    return await signAndSend(context, key, action, { version, nonce, deadline }, { submitUrl, print: request.print === true, waitFinality, note }, options);
  } catch (error) {
    // Concurrent idempotent race for `pause`: if another pause landed before ours (AlreadyPaused / SupersededSignature / relayer reverted), resume finality verification.
    if (request.action === "pause" && request.print !== true && error instanceof RelayKitError && error.code === "chain_refused" && /AlreadyPaused|SupersededSignature|superseded|reverted|nonce/i.test(error.detail ?? "")) {
      let refreshed: AgreedChain | null = null;
      let latestPaused = false;
      try {
        refreshed = await openChain(context, options);
        latestPaused = (await switchState(refreshed, contract)).paused;
      } catch {
        // Keep the original refusal if dual-RPC recheck fails.
      }
      if (refreshed !== null && latestPaused) {
        const verification = await verifyActionConfirmation(
          {
            rpcUrls: context.chain.rpc,
            chainId: context.chain.chainId,
            contract,
            action: { action: "pause" },
            txHash: null,
            initialHeadBlock: refreshed.block,
            waitFinality,
          },
          options,
        );
        return outcomeFromVerification(null, false, null, null, verification, null);
      }
    }
    throw error;
  }
}

/**
 * Save a signed EIP-712 authorization + calldata to a 0600 file after a failed or unconfirmed broadcast, never to
 * stderr/stdout, and emit a plain stderr note naming the file and its deadline.
 */
function saveSignedAuthorizationFile(
  context: ChainContext,
  action: GuardianAction,
  at: { readonly nonce: bigint; readonly deadline: bigint },
  json: Record<string, string | number | null>,
  onProgress?: (line: string) => void,
): string | null {
  const deadlineIso = new Date(Number(at.deadline) * 1000).toISOString();
  const filename = `signed-${action.action}-n${at.nonce}-d${at.deadline}-${process.pid}.json`;
  const candidates: string[] = [];
  if (context.startFile !== null) candidates.push(join(dirname(context.startFile), filename));
  candidates.push(join(dirname(resolve(context.configPath)), filename));
  candidates.push(join(tmpdir(), `gray-assistant-${filename}`));
  const payload = `${JSON.stringify(json, null, 2)}\n`;
  for (const candidate of candidates) {
    try {
      writePrivateFile(candidate, payload, { force: true });
      onProgress?.(`saved signed ${action.action} authorization (0600) to ${candidate}; it stays valid until ${deadlineIso} (unix ${at.deadline}) unless superseded\n`);
      return candidate;
    } catch {
      // Try next writable location.
    }
  }
  onProgress?.(`note: the signed ${action.action} authorization stays valid until ${deadlineIso} (unix ${at.deadline}) unless superseded; re-run with --print to view it\n`);
  return null;
}

/**
 * Sign `action` with `key` (the guardian's or the recovery key's) at the version, nonce and deadline read for it, check
 * the signature recovers to the key, then send it: `--submit` from the key itself, `--print` not at all, else through
 * Gray's relayer (the default: Gray pays, the relay holds no Base ETH).
 *
 * Both direct (`--submit`) and relayer paths verify the target state and transaction receipt uniformly through
 * dual-endpoint `agreedChain` / `agreedFinalizedChain` (`verifyActionConfirmation`). Never prints the signed EIP-712
 * authorization or raw calldata to stderr by default; saves it to a 0600 file if broadcast fails or stays unconfirmed.
 */
async function signAndSend(
  context: ChainContext,
  key: GuardianKeyFile,
  action: GuardianAction,
  at: { readonly version: bigint; readonly nonce: bigint; readonly deadline: bigint },
  how: {
    readonly submitUrl: string | null;
    readonly print: boolean;
    readonly waitFinality: boolean;
    readonly note: string | null;
    readonly onHeadAgreed?: (headBlock: bigint) => void;
  },
  options: ChainCommandOptions & { readonly post?: StackPost },
): Promise<GuardianActionOutcome> {
  const emit = (line: string): void => options.onProgress?.(`${line}\n`);
  const contract = context.chain.contract;
  const note = how.note;
  const deadlineIso = new Date(Number(at.deadline) * 1000).toISOString();

  throwIfAborted(options.signal, "signing");
  const messageContext: GuardianMessageContext = { chainId: context.chain.chainId, contract, version: at.version, signer: key.address, nonce: at.nonce, deadline: at.deadline };
  const signed = await signGuardianAction(key.privateKey, action, messageContext);
  if ((await signedActionSigner(signed)) !== key.address) throw new RelayKitError("invalid_key_file", "the signature does not recover to the key");
  const json = signedActionJson(signed);
  const calldata = bySigCalldata(signed);

  if (how.print) {
    return {
      json,
      signed: true,
      transaction: null,
      via: null,
      state: "signed",
      block: null,
      finalizedBlock: null,
      finalityEtaSeconds: chainFinalityEtaSeconds(context.chain.chainId),
      errorCode: null,
      configSetCommand: null,
      configWritten: false,
      signedAuthorizationFile: null,
      note,
    };
  }

  throwIfAborted(options.signal, "broadcast");
  // Phase 1: Signed (never print bearer EIP-712 signature or raw bySig calldata to stderr).
  emit(`[1/4] signed ${action.action} on ${contract} (chain ${context.chain.chainId}, version ${at.version}, nonce ${at.nonce}, valid until ${deadlineIso})`);

  const saveOnBroadcastFailure = (error: unknown): void => {
    if (error instanceof RelayKitError && error.code === "interrupted") return;
    const detail = error instanceof RelayKitError ? (error.detail ?? "") : "";
    if (/SignatureExpired|SupersededSignature|superseded|AlreadyPaused|NotPaused/i.test(detail)) return;
    saveSignedAuthorizationFile(context, action, at, json, options.onProgress);
  };

  if (how.submitUrl !== null) {
    throwIfAborted(options.signal, "broadcast");
    let submitted: Awaited<ReturnType<typeof submitBySig>>;
    try {
      submitted = await submitBySig(how.submitUrl, context.chain.chainId, key, contract, calldata, {
        ...options,
        signal: options.signal,
        onBroadcast: (hash) => emit(`[2/4] broadcast via guardian: txHash=${hash}`),
        onBroadcastUncertain: (detail) => emit(`[2/4] broadcast attempted via guardian (${detail}); checking dual-RPC head in case it landed`),
        verify: {
          rpcUrls: context.chain.rpc,
          action,
          waitFinality: how.waitFinality,
          onHeadAgreed: how.onHeadAgreed,
          ...options,
        },
      });
    } catch (error) {
      saveOnBroadcastFailure(error);
      throw error;
    }
    const verification = submitted.verification!;
    const savedFile = verification.state === "unconfirmed" ? saveSignedAuthorizationFile(context, action, at, json, options.onProgress) : null;
    return outcomeFromVerification(json, true, submitted.hash, "guardian", verification, note, savedFile);
  }

  // Default: Gray's relayer pays, the request signed with the relay key as a restart request is.
  throwIfAborted(options.signal, "relayer post");
  const config = loadRelayConfigFile(context.configPath);
  if (config.daemon.stack === null) {
    saveSignedAuthorizationFile(context, action, at, json, options.onProgress);
    throw new RelayKitError("usage", "the config has no stack section (stack.report_origin, where Gray's relayer is): send it yourself with --submit --rpc <url>, or --print it");
  }
  const relayKey = await buildKeyFromText(readPrivateFile(config.daemon.keyPath, "deployment key", 64 * 1024));
  throwIfAborted(options.signal, "relayer post");
  let hash: Hex | null;
  try {
    hash = await postToRelayer({
      origin: config.daemon.stack.reportOrigin,
      relayId: config.daemon.relayId,
      seed: relayKey.seed,
      decision: json,
      signal: options.signal,
      ...(options.post === undefined ? {} : { post: options.post }),
    });
  } catch (error) {
    if (error instanceof RelayKitError && error.code === "chain_unreachable") {
      emit(`[2/4] broadcast attempted via relayer (${error.detail ?? "no answer"}); checking dual-RPC head in case it landed`);
      const verification = await verifyActionConfirmation(
        {
          rpcUrls: context.chain.rpc,
          chainId: context.chain.chainId,
          contract,
          action,
          txHash: null,
          waitFinality: how.waitFinality,
          onHeadAgreed: how.onHeadAgreed,
        },
        {
          ...options,
          headConfirmTimeoutMs: Math.min(options.headConfirmTimeoutMs ?? HEAD_CONFIRM_TIMEOUT_MS, AMBIGUOUS_SEND_PROBE_MS),
        },
      );
      const savedFile = verification.state === "unconfirmed" ? saveSignedAuthorizationFile(context, action, at, json, options.onProgress) : null;
      return outcomeFromVerification(json, true, null, "relayer", verification, note, savedFile);
    }
    saveOnBroadcastFailure(error);
    throw error;
  }
  emit(`[2/4] broadcast via relayer: txHash=${hash}`);
  const verification = await verifyActionConfirmation(
    {
      rpcUrls: context.chain.rpc,
      chainId: context.chain.chainId,
      contract,
      action,
      txHash: hash,
      waitFinality: how.waitFinality,
      onHeadAgreed: how.onHeadAgreed,
    },
    options,
  );
  const savedFile = verification.state === "unconfirmed" ? saveSignedAuthorizationFile(context, action, at, json, options.onProgress) : null;
  return outcomeFromVerification(json, true, hash, "relayer", verification, note, savedFile);
}

/**
 * `releases delay <hours>` (13.13): the relay's release delay, signed by the guardian at the contract's `delayVersion`
 * and sent as approve is. Lengthening it makes a compose or OS image that is effective by time alone (not approved)
 * wait again: a VM running it loses its accounts at its next KMS re-check. The outcome names each such release (read
 * from the contract's events since `chain.from_block`), or says they could not be listed, before anything is sent;
 * `confirmed` false stops there. The config keeps the new delay as soon as both `chain.rpc` endpoints agree at head.
 */
export async function chainSetDelay(
  context: ChainContext,
  request: {
    readonly seconds: bigint;
    readonly deadline?: string;
    readonly nonce?: string;
    readonly submit?: { readonly rpc: string } | null;
    readonly print?: boolean;
    readonly waitFinality?: boolean;
    readonly confirmed: boolean;
  },
  options: ChainCommandOptions & { readonly post?: StackPost },
): Promise<{ readonly previous: bigint; readonly stopped: readonly ReleaseState[] | null; readonly outcome: GuardianActionOutcome | null }> {
  const contract = context.chain.contract;
  const guardian = context.chain.guardian;
  const deadline = actionDeadline(request.deadline, currentNowMs(options));
  const givenNonce = nonceFlag(request.nonce);
  const key = readContextGuardianKey(context);
  const submitUrl = request.submit ? checkedRpcUrl(request.submit.rpc, "--rpc") : null;
  throwIfAborted(options.signal, "reading chain");
  const chain = await openChain(context, options);
  throwIfAborted(options.signal, "signing");
  if (!(await hasCode(chain, contract))) throw new RelayKitError("chain_refused", `no contract at ${contract} yet (Gray deploys it at Deploy)`);
  const switches = await switchState(chain, contract);
  if (switches.guardian !== guardian) throw guardianMismatchError(context, switches.guardian);
  const settings = await settingsState(chain, contract);
  if (settings.delay === request.seconds) throw new RelayKitError("chain_refused", `the contract's delay is ${request.seconds} s already`);
  let stopped: ReleaseState[] | null = [];
  if (request.seconds > settings.delay) {
    const now = nowSeconds(currentNowMs(options));
    const fromBlock = context.chain.fromBlock ?? (context.startFile === null ? null : readChainStart(context.startFile, context.chain.contract, context.chain.chainId).fromBlock);
    stopped =
      fromBlock === null
        ? null
        : (await listReleases(chain, contract, fromBlock)).filter((s) => s.kind !== "implementation" && s.effective && !s.approved && s.proposedAt + request.seconds > now);
  }
  if (!request.confirmed && (stopped === null || stopped.length > 0)) return { previous: settings.delay, stopped, outcome: null };
  const nonce = givenNonce ?? (await signerNonce(chain, contract, guardian));
  const writeBack = createHeadWriteBack(context, "chain.release_delay_seconds", Number(request.seconds), Number(settings.delay), options.onProgress, options.editConfig);
  const sent = await signAndSend(
    context,
    key,
    { action: "set_delay", delay: request.seconds },
    { version: settings.delayVersion, nonce, deadline },
    { submitUrl, print: request.print === true, waitFinality: request.waitFinality !== false, note: null, onHeadAgreed: writeBack.onHeadAgreed },
    options,
  );
  const outcome = writeBack.finalizeOutcome(sent);
  return { previous: settings.delay, stopped, outcome };
}

/**
 * `keys set-guardian|set-recovery <address>` (13.13): a new guardian or recovery address, signed by the recovery key
 * (`--key`, the file the relay keeps offline) at the contract's `keysVersion`, and sent as approve is. A new guardian
 * is written to the config's `chain.guardian` as soon as both `chain.rpc` endpoints agree at head (so a subsequent
 * emergency `pause` works even if the command exits early at code 4); its key file is the relay's to put in place.
 */
export async function chainSetKey(
  context: ChainContext,
  request: {
    readonly which: "guardian" | "recovery";
    readonly address: string;
    readonly keyPath: string;
    readonly deadline?: string;
    readonly nonce?: string;
    readonly submit?: { readonly rpc: string } | null;
    readonly print?: boolean;
    readonly waitFinality?: boolean;
  },
  options: ChainCommandOptions & { readonly post?: StackPost },
): Promise<GuardianActionOutcome> {
  const contract = context.chain.contract;
  if (!isAddress(request.address, { strict: false }) || /^0x0{40}$/i.test(request.address)) throw new RelayKitError("usage", "the new key is an Ethereum address (0x and 40 hex digits), not zero");
  const address = getAddress(request.address);
  const deadline = actionDeadline(request.deadline, currentNowMs(options));
  const givenNonce = nonceFlag(request.nonce);
  const key = readGuardianKeyFile(request.keyPath);
  const submitUrl = request.submit ? checkedRpcUrl(request.submit.rpc, "--rpc") : null;
  throwIfAborted(options.signal, "reading chain");
  const chain = await openChain(context, options);
  throwIfAborted(options.signal, "signing");
  if (!(await hasCode(chain, contract))) throw new RelayKitError("chain_refused", `no contract at ${contract} yet (Gray deploys it at Deploy)`);
  const settings = await settingsState(chain, contract);
  if (key.address !== settings.recovery) throw new RelayKitError("invalid_key_file", `${request.keyPath} is ${key.address}, not the contract's recovery address ${settings.recovery}: only the recovery key changes keys`);
  const switches = await switchState(chain, contract);
  const current = request.which === "guardian" ? switches.guardian : settings.recovery;
  if (address === current) throw new RelayKitError("chain_refused", `${address} is the contract's ${request.which} already`);
  const nonce = givenNonce ?? (await signerNonce(chain, contract, key.address));
  const action: GuardianAction = { action: request.which === "guardian" ? "set_guardian" : "set_recovery", address };
  const writeBack =
    request.which === "guardian" ? createHeadWriteBack(context, "chain.guardian", address, switches.guardian, options.onProgress, options.editConfig) : null;
  const sent = await signAndSend(
    context,
    key,
    action,
    { version: settings.keysVersion, nonce, deadline },
    { submitUrl, print: request.print === true, waitFinality: request.waitFinality !== false, note: null, ...(writeBack === null ? {} : { onHeadAgreed: writeBack.onHeadAgreed }) },
    options,
  );
  if (writeBack === null) return sent;
  return writeBack.finalizeOutcome(sent);
}

/** Fail-closed typed address confirmation (`--yes-unpause <contract>`, `--yes-set-guardian <address>`). */
export function requireTypedAddressConfirmation(
  given: string | undefined,
  expectedText: string,
  flagName: string,
  commandName: string,
  what: string,
): Address {
  if (!isAddress(expectedText, { strict: false }) || /^0x0{40}$/i.test(expectedText)) {
    throw new RelayKitError("usage", `the ${what} is an Ethereum address (0x and 40 hex digits), not zero`);
  }
  const expected = getAddress(expectedText);
  if (given === undefined) {
    throw new RelayKitError("usage", `${commandName} requires typed confirmation: pass ${flagName} ${expected}`);
  }
  if (!isAddress(given, { strict: false }) || getAddress(given) !== expected) {
    throw new RelayKitError("usage", `${flagName} must match ${what} ${expected}`);
  }
  return expected;
}

/** Ready-to-run `gray-assistant config set ...` command for updating one config member manually. */
export function configSetCommandFor(context: ChainContext, member: string, value: string | number): string {
  const arg = typeof value === "number" ? `${value} --json` : value;
  return `gray-assistant config set ${member} ${arg} --config ${context.configPath}`;
}

function dockerConfigSetCommandFor(member: string, value: string | number): string {
  const arg = typeof value === "number" ? `${value} --json` : value;
  return `docker compose run --rm --no-deps -v "$PWD:/work" agent config set --config /work/gray-assistant.jsonc ${member} ${arg}`;
}

function appendNote(existing: string | null, addition: string): string {
  return existing === null ? addition : `${existing}; ${addition}`;
}

/**
 * Write a governance setting (`chain.guardian`, `chain.release_delay_seconds`) to local config as soon as both
 * `chain.rpc` endpoints agree at head (`latest`), so an early exit (code 4) never leaves local config stale ahead of
 * a subsequent emergency `pause`. Leaves config untouched on `--print`, unconfirmed broadcasts (code 3), or read-only
 * mounts (`EROFS`/`EACCES`/`EPERM`), printing a ready-to-run `config set ...` command whenever the file was not updated.
 */
function createHeadWriteBack(
  context: ChainContext,
  member: string,
  value: string | number,
  previousValue: string | number,
  onProgress?: (line: string) => void,
  editConfig: typeof editRelayConfig = editRelayConfig,
) {
  const localCmd = configSetCommandFor(context, member, value);
  const dockerCmd = dockerConfigSetCommandFor(member, value);
  let attempted = false;
  let written = false;
  let failureNote: string | null = null;

  return {
    onHeadAgreed(): void {
      if (attempted) return;
      attempted = true;
      try {
        editConfig(context.configPath, member, value);
        written = true;
      } catch (error) {
        const errnoMatch = error instanceof RelayKitError ? /\((EROFS|EACCES|EPERM)\)/.exec(error.detail ?? "") : null;
        const reason = errnoMatch === null ? "" : ` (${errnoMatch[1]})`;
        failureNote = `the contract change is confirmed on both RPCs, but ${context.configPath} could not be written${reason}: run \`${localCmd}\` (or from the kit directory: \`${dockerCmd}\`)`;
        onProgress?.(`note: ${failureNote}\n`);
      }
    },
    finalizeOutcome(outcome: GuardianActionOutcome): GuardianActionOutcome {
      if (outcome.state === "signed") return outcome;
      if (outcome.state === "unconfirmed") {
        if (written) {
          const restoreCmd = configSetCommandFor(context, member, previousValue);
          const msg = `${context.configPath} was updated at head before the change was undone/reorged; verify on-chain state or restore with \`${restoreCmd}\``;
          onProgress?.(`note: ${msg}\n`);
          return { ...outcome, configWritten: true, configSetCommand: restoreCmd, note: appendNote(outcome.note, msg) };
        }
        const msg = `${context.configPath} was not updated because dual-RPC head agreement has not been confirmed yet: once confirmed, run \`${localCmd}\` (or from the kit directory: \`${dockerCmd}\`)`;
        onProgress?.(`note: ${msg}\n`);
        return { ...outcome, configWritten: false, configSetCommand: localCmd, note: appendNote(outcome.note, msg) };
      }
      // `head_agreed_not_finalized` or `finalized`: write was attempted at head agreement.
      if (!attempted) this.onHeadAgreed();
      if (written) return { ...outcome, configWritten: true, configSetCommand: null };
      return {
        ...outcome,
        configWritten: false,
        configSetCommand: localCmd,
        note: failureNote === null ? outcome.note : appendNote(outcome.note, failureNote),
      };
    },
  };
}

/** Gray's relayer for a decision the guardian signed, as gray-assistant sends it (the console's report.ts). */
export const RELAYER_REQUEST_PATH = "/v1/lane-stack/relayer";
/** Gray's relayer refusals that mean Gray does not pay for this one: the relay sends it with `--submit`. */
const NOT_PAID = new Set(["relay_relayer_over_limit", "relay_relayer_not_sponsored"]);

/** Sign the guardian's decision again with the relay key and have Gray's relayer submit it; the transaction's hash. */
export async function postToRelayer(input: {
  readonly origin: string;
  readonly relayId: string;
  readonly seed: Uint8Array;
  readonly decision: Record<string, unknown>;
  readonly post?: StackPost;
  readonly signal?: AbortSignal;
}): Promise<Hex> {
  throwIfAborted(input.signal, "relayer post");
  const { function: _call, calldata: _data, ...signed } = input.decision;
  const decision = relayerActionSchema.parse(signed);
  const signature = bytesToLowerHex(await ed25519Sign(input.seed, relayerRequestMessage(input.relayId, decision)));
  throwIfAborted(input.signal, "relayer post");
  let answer: { readonly status: number; readonly text: string };
  try {
    answer = await (input.post ?? defaultPost)(`${input.origin}${RELAYER_REQUEST_PATH}`, JSON.stringify({ relay_id: input.relayId, decision, signature }));
  } catch {
    throw new RelayKitError("chain_unreachable", `Gray's relayer at ${input.origin} did not answer: run the command again, or send it yourself with --submit --rpc <url>`);
  }
  let body: Json = null;
  try {
    body = parsePlain(answer.text) as Json;
  } catch {
    // Not JSON: refused below with the status alone.
  }
  const hash = isObject(body) ? get(body, "transaction_hash") : undefined;
  if (answer.status === 200 && typeof hash === "string" && /^0x[0-9a-f]{64}$/.test(hash)) return hash as Hex;
  const error = isObject(body) ? get(body, "error") : undefined;
  const code = isObject(error) && typeof get(error, "code") === "string" ? (get(error, "code") as string) : `HTTP ${answer.status}`;
  const message = isObject(error) && typeof get(error, "message") === "string" ? (get(error, "message") as string).slice(0, 300) : "";
  if (NOT_PAID.has(code)) throw new RelayKitError("chain_refused", `Gray's relayer does not pay for this one (${code}): send it yourself with --submit --rpc <url> (the guardian key pays a few cents of Base ETH)`);
  if (answer.status >= 500 && !isObject(error)) {
    throw new RelayKitError("chain_unreachable", `Gray's relayer at ${input.origin} answered ${code} without a refusal body: check chain state or run the command again`);
  }
  throw new RelayKitError("chain_refused", `Gray's relayer refused it (${code}${message === "" ? "" : `: ${message}`}); nothing was sent`);
}

/** The block a sent transaction was mined in, or null when it was not within the wait; a reverted one is refused. */
async function minedBlock(reader: PublicClient, hash: Hex, timeoutMs: number): Promise<bigint | null> {
  try {
    const receipt = await reader.waitForTransactionReceipt({ hash, timeout: timeoutMs, pollingInterval: 1000 });
    if (receipt.status !== "success") throw new RelayKitError("chain_refused", `transaction ${hash} was mined in block ${receipt.blockNumber} and reverted`);
    return receipt.blockNumber;
  } catch (error) {
    if (error instanceof RelayKitError) throw error;
    return null;
  }
}

export interface SubmitBySigVerifyOptions extends ChainCommandOptions {
  readonly rpcUrls: readonly [string, string];
  readonly action: GuardianAction;
  readonly waitFinality?: boolean;
  readonly onHeadAgreed?: (headBlock: bigint) => void;
}

export interface SubmitBySigOptions extends RpcOptions {
  readonly receiptTimeoutMs?: number;
  /** Abort signal checked before eth_chainId and before eth_sendRawTransaction so pre-broadcast Ctrl-C sends nothing. */
  readonly signal?: AbortSignal;
  /** Called immediately after the broadcast RPC returns a transaction hash. */
  readonly onBroadcast?: (hash: Hex) => void;
  /** Called when sendTransaction failed with an ambiguous transport/timeout error after eth_chainId succeeded. */
  readonly onBroadcastUncertain?: (detail: string) => void;
  /** When provided, verifies the target state via dual-endpoint `agreedChain` and `agreedFinalizedChain`. */
  readonly verify?: SubmitBySigVerifyOptions;
}

/**
 * Send the `...BySig` transaction from the guardian key through `--rpc`. The endpoint must be on the config's chain;
 * viem estimates the gas (a call the contract would refuse fails here, before anything is sent) and signs locally.
 * When `options.verify` is supplied, target state is confirmed via dual-endpoint `agreedChain` / `agreedFinalizedChain`
 * rather than trusting the submit RPC's single receipt alone.
 */
export async function submitBySig(
  url: string,
  chainId: number,
  key: GuardianKeyFile,
  contract: Address,
  data: Hex,
  options: SubmitBySigOptions = {},
): Promise<{ readonly hash: Hex | null; readonly block: bigint | null; readonly verification?: ChainVerificationResult }> {
  const signal = options.signal ?? options.verify?.signal;
  throwIfAborted(signal, "broadcast");
  const reader = rpcClient(url, options);
  let endpointChain: number;
  try {
    endpointChain = await reader.getChainId();
  } catch (error) {
    throwIfAborted(signal, "broadcast");
    throw kitErrorIn(error) ?? new RelayKitError("chain_unreachable", `${rpcLabel(url)} did not answer eth_chainId`);
  }
  if (endpointChain !== chainId) throw new RelayKitError("chain_refused", `--rpc ${rpcLabel(url)} is chain ${endpointChain}, not chain.chain_id ${chainId}; nothing was sent`);
  throwIfAborted(signal, "broadcast");
  const chain = defineChain({ id: chainId, name: `chain ${chainId}`, nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [url] } } });
  const baseRequest = httpRequestFn(url, options);
  let broadcastAttempted = false;
  const wallet = createWalletClient({
    account: privateKeyToAccount(key.privateKey),
    chain,
    transport: custom(
      {
        request: async (args) => {
          if (args.method === "eth_sendRawTransaction" || args.method === "eth_sendTransaction") {
            throwIfAborted(signal, "broadcast");
            broadcastAttempted = true;
          }
          return baseRequest(args);
        },
      },
      { retryCount: 0 },
    ),
  });
  let hash: Hex;
  try {
    hash = await wallet.sendTransaction({ to: contract, data, chain });
  } catch (error) {
    const kit = kitErrorIn(error);
    if (kit !== null) {
      if (kit.code === "interrupted") throw kit;
      if (broadcastAttempted && kit.code === "chain_unreachable" && options.verify !== undefined) {
        options.onBroadcastUncertain?.(kit.detail ?? `${rpcLabel(url)} did not answer sendTransaction`);
        const verification = await verifyActionConfirmation(
          {
            rpcUrls: options.verify.rpcUrls,
            chainId,
            contract,
            action: options.verify.action,
            txHash: null,
            waitFinality: options.verify.waitFinality,
            onHeadAgreed: options.verify.onHeadAgreed,
          },
          {
            ...options.verify,
            headConfirmTimeoutMs: Math.min(options.verify.headConfirmTimeoutMs ?? HEAD_CONFIRM_TIMEOUT_MS, AMBIGUOUS_SEND_PROBE_MS),
          },
        );
        return { hash: null, block: verification.block, verification };
      }
      throw kit;
    }
    if (!broadcastAttempted) throwIfAborted(signal, "broadcast");
    const named = contractErrorName(error);
    if (named?.startsWith("SupersededSignature(")) {
      const [signed, current] = named.slice("SupersededSignature(".length, -1).split(", ");
      throw new RelayKitError(
        "chain_refused",
        `the signature is superseded: it decides version ${signed}, and the contract is at version ${current} because a later decision was made since it was signed; nothing was sent: read the state again (releases check) and sign again`,
      );
    }
    if (named !== null) throw new RelayKitError("chain_refused", `the contract refuses the call: ${named}; nothing was sent`);
    const short = error instanceof BaseError ? error.shortMessage.slice(0, 300) : "the transaction was not accepted";
    throw new RelayKitError("chain_refused", `${rpcLabel(url)}: ${short}`);
  }
  options.onBroadcast?.(hash);
  if (options.verify !== undefined) {
    const verification = await verifyActionConfirmation(
      {
        rpcUrls: options.verify.rpcUrls,
        chainId,
        contract,
        action: options.verify.action,
        txHash: hash,
        revertCheckClient: reader,
        waitFinality: options.verify.waitFinality,
        onHeadAgreed: options.verify.onHeadAgreed,
      },
      options.verify,
    );
    return { hash, block: verification.block, verification };
  }
  // Low-level direct caller without dual-RPC verify options: wait for receipt as before.
  return { hash, block: await minedBlock(reader, hash, options.receiptTimeoutMs ?? RECEIPT_TIMEOUT_MS) };
}

/** The contract's custom error a refused call carries (`SignatureExpired(…)`, `NotProposed(…)`, …), by the ABI. */
function contractErrorName(error: unknown): string | null {
  if (!(error instanceof BaseError)) return null;
  let data: Hex | null = null;
  error.walk((cause) => {
    const value = (cause as { data?: unknown }).data;
    if (data === null && typeof value === "string" && /^0x[0-9a-f]{8}/i.test(value)) data = value as Hex;
    return false;
  });
  if (data === null) return null;
  try {
    const decoded = decodeErrorResult({ abi: APP_AUTH_ABI, data });
    return `${decoded.errorName}(${(decoded.args ?? []).map(String).join(", ")})`;
  } catch {
    return null;
  }
}

/** For `deliver` (P4b): the chain checks of the config's contract for a compose and OS image hash. */
export async function chainChecksFor(context: ChainContext, composeHash: Hex | null, osImageHash: Hex | null, options: RpcOptions & { readonly nowMs?: number } = {}) {
  const result = await checkRelayContract(
    context.chain.rpc,
    { chainId: context.chain.chainId, contract: context.chain.contract, proposer: context.chain.proposer, guardian: context.chain.guardian, dstackKms: context.chain.dstackKms, releaseDelaySeconds: context.chain.releaseDelaySeconds, composeHash, osImageHash },
    options,
  );
  // What both endpoints read of the code at the agreed block, noted for `releases list`'s start.
  if (result.block !== null && result.reading !== null) noteContractCode(context.startFile, context.chain.contract, context.chain.chainId, result.block, result.reading.codeHash !== null);
  return { result, json: chainCheckJson(result) as JsonObject };
}

/**
 * For `doctor`: which of the given releases (Gray's signed list's compose and OS image hashes) wait for the guardian on
 * the config's contract: proposed, not yet effective, and neither vetoed nor removed. Read as every command here reads
 * it, from the two endpoints, which must agree; no contract yet means nothing waits (the pairing's approvals cover the
 * first release).
 */
export async function pendingReleasesFor(
  context: ChainContext,
  candidates: { readonly compose: readonly Hex[]; readonly osImage: readonly Hex[] },
  options: RpcOptions & { readonly nowMs?: number } = {},
): Promise<{ readonly block: bigint; readonly pending: readonly ReleaseState[] }> {
  const chain = await openChain(context, { ...options, nowMs: options.nowMs ?? Date.now() });
  const contract = context.chain.contract;
  if (!(await contractHasCode(context, chain))) return { block: chain.block, pending: [] };
  const pending: ReleaseState[] = [];
  const named: (readonly [ReleaseKind, Hex])[] = [...candidates.compose.map((hash) => ["compose", hash] as const), ...candidates.osImage.map((hash) => ["os_image", hash] as const)];
  for (const [kind, hash] of named) {
    const state = await releaseState(chain, contract, kind, hash);
    if (state.proposedAt !== 0n && !state.effective && !state.vetoed && !state.removed) pending.push(state);
  }
  return { block: chain.block, pending };
}

export { APP_AUTH_DELAY_SECONDS, releaseStateJson };
