/**
 * `gray-assistant` — the relay operator's command line.
 *
 *     gray-assistant keygen --out <dir> [--key-id <id>]
 *     gray-assistant attest <lane origin> (--allow <release-list.json> --release-key <64 hex>
 *                   [--allow-freshness <file> --freshness-key <64 hex>] | --allow-unpinned)
 *                       --app-id <40 hex> --kms-ca-pubkey <182 hex> [--accept-os-image <hash> ...]
 *                       [--out <verified-report.json>]
 *     gray-assistant policy bundle --module <module.wasm> --templates <templates.json> --version <n>
 *                              --relay-id <id> --key <key> --out <bundle.json>
 *     gray-assistant credentials seal --report <verified-report.json> [--report <...>] [--reports <list>]
 *                                 [--config <gray-assistant.jsonc>] --accounts <accounts.json> [--version <n>]
 *                                 [--relay-id <id>] [--key <key>] --out <envelope.json|dir>
 *     gray-assistant credentials push-token --report <verified-report.json> [--report <...>] [--reports <list>]
 *                                        [--config <gray-assistant.jsonc>] --account <id> --token-file <file>
 *                                        --type <api_key|oauth_access_token> [--version <n>] [--relay-id <id>]
 *                                        [--key <key>] [--out <file|dir>]
 *     gray-assistant credentials revoke --report <verified-report.json> [--report <...>] [--reports <list>]
 *                                   [--config <gray-assistant.jsonc>] (--account <id> | --relay) [--version <n>]
 *                                   [--relay-id <id>] [--key <key>] --out <envelope.json|dir>
 *     gray-assistant upload <lane origin> <file> [--report <verified-report.json>]
 *     gray-assistant scheduler --config <scheduler.json>
 *     gray-assistant init --dir <dir> [--relay-id <id>] [--scheduler-url <url>] [--lane-origin <url>]
 *                    [--release-list <url>] [--release-public-key <64 hex>] [--release-freshness-public-key <64 hex>]
 *                    [--app-id <40 hex>] [--kms-ca-pubkey <182 hex>] [--force]
 *     gray-assistant init --pair <code> --gray <api origin> --dir <dir> [--key <relay-key.json>] [--force]
 *                    [--registry-user <user> [--registry-expires-at <YYYY-MM-DDTHH:MM:SSZ>]]
 *                    [--rpc <url> --rpc <url>] [--release-public-key <64 hex> [--release-freshness-public-key <64 hex>]] (a test Gray on loopback)
 *     gray-assistant accounts [--config <gray-assistant.jsonc>]
 *     gray-assistant deliver [--config <gray-assistant.jsonc>] [--no-wait] [--timeout <s>]
 *     gray-assistant accounts push [--config <gray-assistant.jsonc>]
 *     gray-assistant accounts import <accounts.json> [--config <gray-assistant.jsonc>]
 *     gray-assistant accounts add --vendor <vendor> [--proxy <id>] [--id-prefix <text>] [--config <gray-assistant.jsonc>]
 *     gray-assistant accounts proxy <account>... (--proxy <id> | --none) [--config <gray-assistant.jsonc>]
 *     gray-assistant accounts group <account>... (--group <name> | --none) [--config <gray-assistant.jsonc>]
 *     gray-assistant accounts set <account>... [--max-concurrency <n>] [--weight <n>] [--models <id,...> | --all-models]
 *                    [--config <gray-assistant.jsonc>]
 *     gray-assistant accounts pause|resume <account>... [--config <gray-assistant.jsonc>]
 *     gray-assistant accounts test <account> [--model <id>] [--no-wait] [--timeout <s>] [--config <gray-assistant.jsonc>]
 *     gray-assistant accounts test <account> --test <test id> [--config <gray-assistant.jsonc>]
 *     gray-assistant proxies [--config <gray-assistant.jsonc>]
 *     gray-assistant proxies add [<url>] [--id <id>] [--config <gray-assistant.jsonc>]
 *     gray-assistant proxies remove <id> [--config <gray-assistant.jsonc>]
 *     gray-assistant messages [--seen] [--config <gray-assistant.jsonc>]
 *     gray-assistant registry set [--config <gray-assistant.jsonc>] 
 *     gray-assistant run [--config <gray-assistant.jsonc>] [--ca <pem>] [--verifier-module <mjs>]
 *     gray-assistant doctor [--config <gray-assistant.jsonc>] [--ca <pem>] [--verifier-module <mjs>] [--now <unix>]
 *     gray-assistant status [--config <gray-assistant.jsonc>]
 *     gray-assistant pause|resume [--config <gray-assistant.jsonc>]
 *     gray-assistant releases [--config <gray-assistant.jsonc>]
 *     gray-assistant releases accept <id> [--config <gray-assistant.jsonc>] [--no-wait] [--timeout <s>]
 *     gray-assistant releases reject|unreject <hash> [--config <gray-assistant.jsonc>]
 *     gray-assistant stack rollout <image> | rollback | restart [--config <gray-assistant.jsonc>] [--no-wait] [--timeout <s>]
 *     gray-assistant stack images [list | confirm <registry>/<repository>@sha256:<64 hex>] [--config <gray-assistant.jsonc>]
 *     gray-assistant stack status [--config <gray-assistant.jsonc>]
 *     gray-assistant debug get <request id> [--out <file>] [--config <gray-assistant.jsonc>]
 *     gray-assistant login <account> [--vendor <anthropic|chatgpt_codex> [--proxy <url|id>]] [--config <gray-assistant.jsonc>]
 *     gray-assistant ui [--service] [--config <gray-assistant.jsonc>] [--port <n>] [--ca <pem>] [--verifier-module <mjs>]
 *     gray-assistant ui link [--config <gray-assistant.jsonc>] [--port <n>]
 *     gray-assistant ui enroll [--config <gray-assistant.jsonc>]
 *     gray-assistant ui passkeys [revoke <id>] [--config <gray-assistant.jsonc>]
 *     gray-assistant policy test --bundle <bundle.json> --fixtures <fixtures.jsonl>
 *                              (--key <relay-key.json> | --public-key <64 hex>)
 *     gray-assistant config set <member> <value> [--json] [--config <gray-assistant.jsonc>]
 *     gray-assistant config unset <member> [--config <gray-assistant.jsonc>]
 *     gray-assistant --version | -V
 *
 * `credentials seal|push-token|revoke` without `--version` take the clock in Unix milliseconds, the daemon ledger's
 * floor, and say so (`version <n> (chosen: now)`, `"version_chosen": true`).
 *
 * Without `--config` a command reads `$GRAY_ASSISTANT_CONFIG`, else /etc/gray-assistant/gray-assistant.jsonc when it exists, else
 * ./gray-assistant.jsonc (`defaultConfigPath`).
 *
 * Exit codes: 0 success, 1 a refusal (a failed verification, a policy the TEE would refuse, a lane
 * that answered an error), 2 usage or I/O, 3 chain broadcast unconfirmed on both RPCs, 4 chain
 * head agreed before finality, 130 interrupted before broadcast. Secret values are never printed: the key's seed, account
 * credentials and tokens stay in the process (the only binary a command prints is a ciphertext
 * envelope, which is not a secret); tests scan every stdout/stderr line for them.
 */
import { existsSync, readFileSync } from "node:fs";
import { isIP } from "node:net";
import { dirname, join, resolve } from "node:path";
import { get, isObject, parsePlain, parseStrict, toJsonString, type Json, type JsonObject } from "@gray/json";
import { bytesToLowerHex, lowerHexBytes } from "@gray/attest";
import {
  RelayConnectorError,
  assertBundleSealable,
  assertCredentialFormat,
  parseCredentialPayload,
  payloadValue,
  randomBytes,
  VENDORS,
  type Credential,
  type CredentialRevoke,
  type Vendor,
} from "@gray/relay-connector";
import { bundleFromAccounts, parseAccountsValue, updateForToken } from "../accounts.ts";
import {
  DEFAULT_MAX_REPORT_AGE_SECONDS,
  DEFAULT_VERIFIED_REPORT_FILE,
  RELAY_KEY_FILE_NAME,
  RELAY_KIT_VERSION,
} from "../endpoints.ts";
import { failedChecksJson, failedChecksOf } from "../daemon/failed-checks.ts";
import { exitCodeFor, isRelayKitError, RelayKitError } from "../errors.ts";
import { initPlaceholderNote } from "../init.ts";
import { generateRelayKey, relayKeyValue, type RelayKeyFile } from "../keys.ts";
import { APP_ID_PATTERN, KMS_CA_PUBKEY_PATTERN } from "../lane-binding.ts";
import { parseTemplatesValue, prepareAndSignPolicyBundle } from "../policy-bundle.ts";
import { sealCredentialBundleForReplicas, sealCredentialRevokeForReplicas, sealCredentialUpdateForReplicas, type SealedForReplica } from "../seal.ts";
import { classifyUpload } from "../upload.ts";
import {
  normalizeHttpsOrigin,
  verifiedReportValue,
  verifySealedReportBinding,
  type CheckedVerifiedReport,
} from "../verified-report.ts";
import { attestLane, loadQuoteVerifier, loadReleaseList } from "./attest.ts";
import { ensureDirectory, readFileBytes, readFileText, readPrivateFile, warnLoosePermissions, writePrivateFile } from "./files.ts";
import { configArgumentFor, defaultConfigPath } from "./config-file.ts";
import { loadVerifiedReports } from "./reports.ts";
import { buildKeyFromText } from "./scheduler-load.ts";
import { startReferenceScheduler } from "./scheduler-server.ts";
import { uploadToLane } from "./upload.ts";
import { agentCli } from "./agent-cli.ts";

const U64_MAX = 0xffff_ffff_ffff_ffffn;
/**
 * Gray's release traffic window in hours (the console's RELAY_RELEASE_TRAFFIC_WINDOW_HOURS default, @gray/control
 * release-traffic.ts): a VM still on an older release gets no traffic from this long after a newer normal one is proposed.
 */
const RELEASE_TRAFFIC_WINDOW_HOURS = 72;
const MAX_KEY_BYTES = 64 * 1024;
const MAX_MODULE_BYTES = 8 * 1024 * 1024;
const MAX_TEMPLATES_BYTES = 4 * 1024 * 1024;
const MAX_ACCOUNTS_BYTES = 16 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

/** The injected streams and clock, so a test can run the CLI in-process when a subprocess is slow. */
export interface CliIo {
  readonly stdout: (line: string) => void;
  readonly stderr: (line: string) => void;
  readonly now: () => number;
  readonly random: (length: number) => Uint8Array;
  /** A pause; `releases accept` waits with it for the agent's first sight. */
  readonly sleep: (ms: number) => Promise<void>;
  /** The process environment; `init --pair` reads `GRAY_ASSISTANT_IMAGE`, which the published image sets. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Where the compose container has the kit directory (`KIT_MOUNT`, the default); the tests name another. */
  readonly kitMount?: string;
  /** Gray's messages route (`./messages.ts`); the tests pass a fake, the CLI global `fetch`. */
  readonly messagesPost?: import("./messages.ts").MessagesPost;
  /** Gray's routes a command signs a request for with the relay key (`accounts group|set|pause|resume`); the tests pass a fake, the CLI global `fetch`. */
  readonly grayPost?: import("./stack.ts").StackPost;
  /** Standard input, whole (`proxies add`, `accounts add`: one a line); null when nothing is piped in. The tests pass a text. */
  readonly stdin?: () => string | null;
  /** Ends a command that runs until it is stopped (`ui`, chain finality wait); the CLI stops on SIGINT and SIGTERM, the tests resolve this. */
  readonly stopped?: Promise<void>;
  /** Optional chain confirmation/finality polling interval overrides (for tests). */
  readonly chainTimings?: {
    readonly headConfirmTimeoutMs?: number;
    readonly headPollIntervalMs?: number;
    readonly finalityPollIntervalMs?: number;
    readonly finalityProgressIntervalMs?: number;
    readonly finalityTimeoutMs?: number;
  };
}

const DEFAULT_SLEEP = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

function defaultIo(): CliIo {
  return {
    stdout: (line) => process.stdout.write(line),
    stderr: (line) => process.stderr.write(line),
    now: () => Date.now(),
    random: (length) => randomBytes(length),
    sleep: DEFAULT_SLEEP,
    env: process.env,
  };
}

interface ParsedArgs {
  readonly positionals: readonly string[];
  /** The first value of every option; a repeatable option keeps all of them in `multiFlags`. */
  readonly flags: ReadonlyMap<string, string>;
  /** Every value of a repeatable option, in the order given (`--report`). */
  readonly multiFlags: ReadonlyMap<string, readonly string[]>;
  readonly help: boolean;
  readonly kitVersion: boolean;
}

/** Options that may be given more than once. */
const REPEATABLE_FLAGS: ReadonlySet<string> = new Set(["report", "accept-os-image", "rpc"]);

/** Options that take no value. */
const BOOLEAN_FLAGS: ReadonlySet<string> = new Set([
  "unlisted",
  "json",
  "force",
  "no-wait",
  "no-wait-finality",
  "relay",
  "allow-unpinned",
  "accept-unpinned",
  "accept-os-unpinned",
  "submit",
  "print",
  "seen",
  "none",
  "service",
  "all-models",
]);

function parseArgs(argv: readonly string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags = new Map<string, string>();
  const multiFlags = new Map<string, string[]>();
  let help = false;
  let kitVersion = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] as string;
    if (arg === "--help" || arg === "-h") {
      help = true;
      continue;
    }
    // `--version` alone; with a command it is that command's option (`policy bundle --version <n>`).
    if (arg === "-V" || arg === "--kit-version" || (arg === "--version" && argv.length === 1)) {
      kitVersion = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }
    const equals = arg.indexOf("=");
    const name = equals < 0 ? arg.slice(2) : arg.slice(2, equals);
    if (name === "") throw new RelayKitError("usage", "an empty option name");
    if (BOOLEAN_FLAGS.has(name)) {
      if (equals >= 0) throw new RelayKitError("usage", `--${name} takes no value`);
      if (flags.has(name)) throw new RelayKitError("usage", `--${name} is given twice`);
      flags.set(name, "true");
      continue;
    }
    let value: string;
    if (equals >= 0) {
      value = arg.slice(equals + 1);
    } else {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith("--")) throw new RelayKitError("usage", `--${name} needs a value`);
      value = next;
      index += 1;
    }
    if (flags.has(name) && !REPEATABLE_FLAGS.has(name)) throw new RelayKitError("usage", `--${name} is given twice`);
    if (!flags.has(name)) flags.set(name, value);
    if (REPEATABLE_FLAGS.has(name)) {
      const values = multiFlags.get(name) ?? [];
      values.push(value);
      multiFlags.set(name, values);
    }
  }
  return { positionals, flags, multiFlags, help, kitVersion };
}

function usage(): string {
  return [
    "usage: gray-assistant keygen --out <dir> [--key-id <id>] [--force]",
    "       gray-assistant attest <lane origin> (--allow <release-list.json> --release-key <64 hex> [--allow-freshness <file> --freshness-key <64 hex>] | --allow-unpinned [--accept-unpinned])",
    "                                     --app-id <40 hex> --kms-ca-pubkey <182 hex>",
    "                                     [--accept-os-unpinned] [--accept-os-image <hash> ...] [--out <verified-report.json>]",
    "                                     [--nonce <64 hex>] [--now <unix>] [--ca <pem>]",
    "                                     [--pccs <url>] [--verifier-module <module.mjs>]",
    "       gray-assistant policy bundle --module <module.wasm> --templates <templates.json>",
    "                              --version <n> --relay-id <id> --key <relay-key.json> --out <bundle.json>",
    "                              [--interpreter <wasm>] [--force]",
    "       gray-assistant credentials seal --report <verified-report.json> [--report <...>] [--reports <list.json>]",
    "                                 [--config <gray-assistant.jsonc>] --accounts <accounts.json> [--version <n>]",
    "                                 [--relay-id <id>] [--key <relay-key.json>] --out <envelope.json|dir>",
    "                                 [--issued-at <unix>] [--expires-at <unix>] [--lifetime <seconds>]",
    "                                 [--now <unix>] [--max-report-age <seconds>] [--accept-unpinned] [--force]",
    "                                 (offline: verifies report contract/image bindings; with --config: also checks chain and allowed images online)",
    "       gray-assistant credentials push-token --report <verified-report.json> [--report <...>] [--reports <list.json>]",
    "                                        [--config <gray-assistant.jsonc>] --account <id> --token-file <file>",
    "                                        --type <api_key|oauth_access_token> [--version <n>] [--relay-id <id>]",
    "                                        [--key <relay-key.json>] [--vendor <vendor>] [--expires-at <unix>]",
    "                                        [--out <envelope.json|dir>] [--now <unix>] [--max-report-age <seconds>]",
    "                                        [--accept-unpinned] [--force]",
    "       gray-assistant credentials revoke --report <verified-report.json> [--report <...>] [--reports <list.json>]",
    "                                   [--config <gray-assistant.jsonc>] (--account <id> | --relay) [--version <n>]",
    "                                   [--relay-id <id>] [--key <relay-key.json>] --out <envelope.json|dir>",
    "                                   [--now <unix>] [--max-report-age <seconds>] [--accept-unpinned] [--force]",
    "                                   (always offline; never blocked by a paused contract or unreachable RPC)",
    "       gray-assistant upload <lane origin> <file> [--report <verified-report.json>] [--reports <list.json>]",
    "                                  [--accept-unpinned] [--ca <pem>] [--max-report-age <seconds>]",
    "       gray-assistant scheduler --config <scheduler.json>",
    "       gray-assistant init --pair <code> --gray <api origin> --dir <dir> [--key <relay-key.json>] [--force]   (the code from Settings › General › Pairing in the console)",
    "                        [--release-delay <hours>]   (how long a Gray release waits for your veto, 0 to 168, default 24)",
    "                        [--registry-user <user> [--registry-expires-at <YYYY-MM-DDTHH:MM:SSZ>]] [--image <image@sha256:...>]   (the pull token's user, and its expiry when it has one; the image compose.yaml runs)",
    "                        [--relay-image <registry/repo@sha256:...>]   (your relay image digest from your own registry or CI; only written to gray-assistant.jsonc when it matches Gray's pairing answer)",
    "                        [--rpc <url> --rpc <url>]   (two RPC endpoints of your own; default on Base: the public ones built in, never Gray's)",
    "                        [--release-public-key <64 hex> [--release-freshness-public-key <64 hex>]]   (a test Gray on loopback only; Gray's own release keys are built in)",
    "       gray-assistant accounts [--config <config>]   (each account's panel id beside its source id)",
    "       gray-assistant deliver [--config <config>] [--no-wait] [--timeout <seconds>]   (attest the VM, check the contract, seal the boot box and the accounts, restart when needed)",
    "       gray-assistant accounts push [--config <config>] [--no-wait] [--timeout <seconds>]   (read the source once and seal the accounts to the VM;",
    "                                    waits and tries again while Gray is still moving your deployment to its serving VM, 409 vault_not_serving)",
    "       gray-assistant accounts import <accounts.json> [--config <config>]   (the file source: check the file and put it where the source reads it, 0600;",
    "                                    piped from anywhere: docker compose run --rm --no-deps -T agent accounts import - < accounts.json;",
    "                                    or a copy in the kit directory, which the container has at /run/secrets:",
    "                                    docker compose run --rm --no-deps agent accounts import /run/secrets/accounts.json, then remove that copy)",
    "       gray-assistant accounts add --vendor <vendor> [--proxy <id>] [--id-prefix <text>] [--config <config>]   (the file source: one API-key account per key,",
    "                                    the keys on standard input, one a line, never on the command line; ids <prefix>-<n>, the prefix the vendor by default;",
    "                                    piped: docker compose run --rm --no-deps -T agent accounts add --vendor anthropic < keys.txt)",
    "       gray-assistant accounts group <account>... (--group <name> | --none) [--config <config>]   (the accounts' group on Gray's panel: a name for your people, kept on Gray)",
    "       gray-assistant accounts set <account>... [--max-concurrency <n>] [--weight <n>] [--models <id,...> | --all-models] [--config <config>]",
    "                                    (the accounts' settings on Gray, as the panel's Edit settings: requests at once, share of requests,",
    "                                    upstream models of one vendor; --all-models: every model your stack endpoints map for their vendor)",
    "       gray-assistant accounts pause|resume <account>... [--config <config>]   (stop the accounts taking requests on Gray, or start again, as the panel's Pause)",
    "       gray-assistant accounts test <account> [--model <id>] [--no-wait] [--timeout <seconds>] [--config <config>]",
    "                                    (as the panel's Test: the VM calls the vendor with the account and a few tokens; a pass ends that",
    "                                    model's hold or cool. --model: one of the account's upstream models; without it, the first that",
    "                                    rests on its own, else the first. Waits for the answer, 150 s by default; exit 1 unless it passed)",
    "       gray-assistant accounts test <account> --test <test id> [--config <config>]   (read a test queued before, with --no-wait)",
    "       gray-assistant accounts proxy <account>... (--proxy <id> | --none) [--config <config>]   (the file source: the accounts leave through that proxy",
    "                                    of accounts.json's list, or through none)",
    "       gray-assistant proxies [--config <config>]   (the file source: accounts.json's proxy list and the accounts that name each; never a password)",
    "       gray-assistant proxies add [<url>] [--id <id>] [--config <config>]   (scheme://[user:password@]host:port; one as the argument, or several on",
    "                                    standard input, one a line; a proxy given no id gets proxy-<n>)",
    "       gray-assistant proxies remove <id> [--config <config>]   (one no account names)",
    "       gray-assistant messages [--seen] [--config <config>]   (Gray's unread messages: a release to approve, the traffic window,",
    "                                    a VM or account problem; --seen marks them seen once the operator is told)",
    "       gray-assistant registry set [--config <config>] [--no-wait] [--timeout <seconds>]   (seal stack.registry's login anew, same designation)",
    "       gray-assistant source check [--config <config>]   (the http source's two routes against the standard, or the file source's",
    "                                    accounts.json: it reads, and each account's proxy is in its list; prints no key)",
    "       gray-assistant doctor [--config <config>] [--ca <pem>] [--verifier-module <module.mjs>] [--now <unix>]",
    "       gray-assistant releases list [--from-block <n>] [--config <config>]   (each release proposed on your contract)",
    "       gray-assistant releases check <hash> [--kind compose|os_image] [--config <config>]   (its state on the contract, read from both RPCs, and its compose or OS image texts from Gray's signed list, checked here)",
    "       gray-assistant releases approve|reject <hash> [--kind compose|os_image] [--deadline <unix>] [--nonce <n>]",
    "                                          [--submit --rpc <url> | --print] [--no-wait-finality] [--force] [--config <config>]   (the guardian's signed approval or veto;",
    "                                          Gray's relayer sends it by default, --submit from the guardian key, --print only signs;",
    "                                          approve only a hash Gray's signed list or this kit's upgrades name, unless --unlisted;",
    "                                          --force skips min_kit/min_standard prerequisite checks)",
    "       gray-assistant releases delay <hours> [--force] [--deadline <unix>] [--nonce <n>] [--submit --rpc <url> | --print] [--no-wait-finality] [--config <config>]",
    "                                          (your release delay, 0 to 168 h, signed by the guardian and sent as approve is; --force when",
    "                                          lengthening it would stop a release that is effective by time alone)",
    "       gray-assistant keys set-guardian <address> --yes-set-guardian <address> --key <recovery-key.json> [--deadline <unix>] [--nonce <n>]",
    "                                          [--submit --rpc <url> | --print] [--no-wait-finality] [--config <config>]   (the recovery key replaces the guardian)",
    "       gray-assistant keys set-recovery <address> --key <recovery-key.json> [--deadline <unix>] [--nonce <n>]",
    "                                          [--submit --rpc <url> | --print] [--no-wait-finality] [--config <config>]   (the recovery key replaces itself)",
    "       gray-assistant pause|unpause [--yes-unpause <contract>] [--deadline <unix>] [--nonce <n>] [--submit --rpc <url> | --print] [--no-wait-finality] [--config <config>]",
    "                                    (the contract's off switch, signed by the guardian; pause is one-step and idempotent; unpause requires --yes-unpause <contract>)",
    "       gray-assistant stack rollout <image> [--standard <major.minor>] [--conformance-report <file>] [--config <config>] [--no-wait] [--timeout <seconds>]   (one of stack.relay_images)",
    "       gray-assistant stack rollback|restart [--config <config>] [--no-wait] [--timeout <seconds>]",
    "                                    (rollout and rollback seal a new designation, then restart the VM;",
    "                                     restart waits for the new boot's own attestation)",
    "       gray-assistant stack images [list | confirm <registry>/<repository>@sha256:<64 hex>] [--config <config>]",
    "                                    (list configured stack images and confirmation state, or confirm a digest obtained from your own registry or CI in writable control.json)",
    "       gray-assistant stack status [--config <config>]",
    "       gray-assistant debug get <request id> [--out <file>] [--config <config>]   (a request's record the customer authorized; the VM holds it 24 h)",
    "       gray-assistant login <account> [--vendor <anthropic|chatgpt_codex> [--proxy <url|id>]] [--config <config>]",
    "                                        (account sign-in: signs an account in inside the VM, by your software there; with --vendor it first",
    "                                        adds the account to accounts.json, with --proxy leaving through that proxy, a URL or the id of",
    "                                        one in accounts.json's list, and seals it)",
    "       gray-assistant ui [--service] [--config <config>] [--port <n>] [--host <address>] [--ca <pem>] [--verifier-module <module.mjs>]",
    "                                    (the page: on ui.origin for your operators when the config names one, else on 127.0.0.1; in the kit's",
    "                                    container --host 0.0.0.0, published on the host's 127.0.0.1 only; --service prints no one-time link,",
    "                                    for a page that stays up and whose output is kept as a log)",
    "       gray-assistant ui link [--config <config>] [--port <n>]   (a one-time sign-in link for the local page)",
    "       gray-assistant ui enroll [--config <config>]   (a one-time link that adds a person's passkey to the operators' page, ui.origin)",
    "       gray-assistant ui passkeys [revoke <id>] [--config <config>]   (who has a passkey; take one away)",
    "       gray-assistant config set <member> <value> [--json] [--config <config>]   (one member; restart the agent after)",
    "       gray-assistant config unset <member> [--config <config>]",
    "       gray-assistant upgrade --dir <kit dir> [--image <image@sha256:...>]   (a kit of any earlier version, of the old name too, to this one;",
    "                                    run from the newest image: docker run --rm -v \"$PWD:/work\" <image> upgrade --dir /work)",
    "       gray-assistant --version   (this build: the kit version and its commit)",
    "       gray-assistant policy test --bundle <bundle.json> --fixtures <fixtures.jsonl>",
    "                                 (--key <relay-key.json> | --public-key <64 hex>) [--interpreter <wasm>]",
    "",
    "credentials seal|push-token|revoke without --version use the clock in Unix ms as the version and print it",
    "--config defaults to $GRAY_ASSISTANT_CONFIG, else /etc/gray-assistant/gray-assistant.jsonc when it exists, else ./gray-assistant.jsonc",
    "exit codes: 0 ok, 1 refused or failed, 2 usage/IO, 3 chain unconfirmed, 4 head agreed (not finalized), 130 interrupted",
    "",
  ].join("\n");
}

const USAGE_ENTRY = /^(?:usage: | {7})gray-assistant (\S+)(?: (\S+))?/;

/**
 * `gray-assistant <command> [<sub>] --help`: only that command's entries of `usage()` (each with its continuation lines),
 * narrowed to the subcommand when one matches, and the footer lines they need. Null for a command the list does not name.
 */
export function commandUsage(command: string, sub: string | undefined): string | null {
  const lines = usage().split("\n");
  const entries: { words: [string[], string[]]; lines: string[] }[] = [];
  for (const line of lines) {
    const start = USAGE_ENTRY.exec(line);
    if (start) entries.push({ words: [start[1]!.split("|"), /^[a-z]/.test(start[2] ?? "") ? start[2]!.split("|") : []], lines: [line] });
    else if (line.startsWith(" ") && entries.length > 0) entries[entries.length - 1]!.lines.push(line);
    else if (line === "") break;
  }
  const ofCommand = entries.filter((e) => e.words[0].includes(command));
  if (ofCommand.length === 0) return null;
  const ofSub = sub === undefined ? [] : ofCommand.filter((e) => e.words[1].includes(sub));
  const chosen = (ofSub.length > 0 ? ofSub : ofCommand).flatMap((e) => e.lines);
  chosen[0] = `usage: ${chosen[0]!.slice(7)}`;
  const footer = lines.filter((l) => l.startsWith("exit codes:") || (l.startsWith("--config defaults") && chosen.some((c) => c.includes("--config"))));
  return [...chosen, "", ...footer, ""].join("\n");
}

/** Run one command line; returns the process exit code. */
export async function runCli(argv: readonly string[], io: Partial<CliIo> = {}): Promise<number> {
  const out = { ...defaultIo(), ...io };
  let args: ParsedArgs;
  try {
    args = parseArgs(argv);
  } catch (error) {
    if (isRelayKitError(error)) {
      out.stderr(`gray-assistant: ${error.message}\n${usage()}`);
      return exitCodeFor(error);
    }
    out.stderr("gray-assistant: internal error\n");
    return 1;
  }
  if (args.help) {
    const [command, sub] = args.positionals;
    out.stdout((command === undefined ? null : commandUsage(command, sub)) ?? usage());
    return 0;
  }
  if (args.kitVersion) {
    out.stdout(`${RELAY_KIT_VERSION}\n`);
    return 0;
  }
  if (args.positionals.length === 0) {
    out.stdout(usage());
    return 2;
  }
  try {
    return await dispatch(args, out);
  } catch (error) {
    if (isRelayKitError(error)) {
      out.stderr(`gray-assistant: ${error.message}\n`);
      return exitCodeFor(error);
    }
    if (error instanceof RelayConnectorError) {
      out.stderr(`gray-assistant: relay-connector/${error.code}${error.path === null ? "" : `: ${error.path}`}\n`);
      return 1;
    }
    out.stderr("gray-assistant: internal error\n");
    return 1;
  }
}

async function dispatch(args: ParsedArgs, io: CliIo): Promise<number> {
  const command = args.positionals[0];
  if (command === "keygen") return keygen(args, io);
  if (command === "attest") return attest(args, io);
  if (command === "policy") return policy(args, io);
  if (command === "credentials") return credentials(args, io);
  if (command === "upload") return upload(args, io);
  if (command === "scheduler") return scheduler(args, io);
  if (command === "init") return initCommand(args, io);
  if (command === "accounts") {
    if (args.positionals[1] === "push") return withMessagesNote(args, io, () => deliverCli(args, io, "accounts", null));
    if (args.positionals[1] === "import") return accountsImportCommand(args, io);
    if (args.positionals[1] === "add") return accountsAddCommand(args, io);
    if (args.positionals[1] === "proxy") return accountsProxyCommand(args, io);
    if (args.positionals[1] === "group") return accountsGroupCommand(args, io);
    if (args.positionals[1] === "set" || args.positionals[1] === "pause" || args.positionals[1] === "resume") return accountsSettingsCommand(args, io, args.positionals[1]);
    if (args.positionals[1] === "test") return accountsTestCommand(args, io);
    return accountsCommand(args, io);
  }
  if (command === "proxies") return proxiesCommand(args, io);
  if (command === "deliver") return withMessagesNote(args, io, () => deliverCli(args, io, "deliver", null));
  if (command === "messages") return messagesCliCommand(args, io);
  if (command === "registry") {
    if (args.positionals[1] !== "set") throw new RelayKitError("usage", "registry needs the `set` subcommand: gray-assistant registry set [--config <config>]");
    return withMessagesNote(args, io, () => deliverCli(args, io, "registry", null));
  }
  if (command === "source") return sourceCommand(args, io);
  if (command === "doctor") return doctorCommand(args, io);
  if (command === "upgrade") return upgradeCommand(args, io);
  if (command === "pause") return chainSwitchCommand(args, io, "pause", await requireChainContext(args, "pause", io));
  if (command === "unpause") return chainSwitchCommand(args, io, "unpause", await requireChainContext(args, "unpause", io));
  if (command === "releases") return releasesCommand(args, io);
  if (command === "keys") return keysCommand(args, io);
  if (command === "stack") return withMessagesNote(args, io, () => stackCommand(args, io));
  if (command === "debug") return debugCommand(args, io);
  if (command === "login") return loginCommand(args, io);
  if (command === "ui") return uiCommand(args, io);
  if (command === "config") return configCommand(args, io);
  io.stderr(`gray-assistant: unknown command ${JSON.stringify(command)}\n${usage()}`);
  return 2;
}

// ---------------------------------------------------------------------------------------------
// upgrade
// ---------------------------------------------------------------------------------------------

/** `upgrade --dir <kit>` (./upgrade.ts): the kit directory of any earlier kit moved to this one's names and image. */
async function upgradeCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["dir", "image"]);
  assertPositionals(args, 1);
  const { upgradeWorkspace } = await import("./upgrade.ts");
  const image = (args.flags.get("image") ?? io.env["GRAY_ASSISTANT_IMAGE"] ?? "").trim();
  const result = upgradeWorkspace({ directory: requiredFlag(args, "dir"), image: image === "" ? null : image, version: RELAY_KIT_VERSION.split("+")[0] as string });
  io.stdout(`gray-assistant upgrade: deployment ${result.relayId}, ${result.found} in ${result.directory}, to kit ${RELAY_KIT_VERSION}\n`);
  for (const file of result.written) io.stdout(`wrote ${file}\n`);
  for (const file of result.backups) io.stdout(`kept the previous file as ${file}\n`);
  for (const member of result.members) io.stdout(`updated ${member}\n`);
  for (const note of result.notes) io.stdout(`note: ${note}\n`);
  if (result.written.length === 0) io.stdout("nothing to change: the kit is already this version's\n");
  // Nothing runs on the host, so the next step is a check; the next `deliver` or `accounts push` reports the new version to Gray.
  const { ALWAYS_ON_NOTE } = await import("./upgrade.ts");
  // An agent the old kit ran all the time goes first: this kit's image cannot run it, so it would restart for ever.
  const stopOld = result.notes.includes(ALWAYS_ON_NOTE) ? ["docker compose rm -sf agent"] : [];
  const next = result.project === null ? [] : [...stopOld, "docker compose run --rm --no-deps agent --version", "docker compose run --rm --no-deps agent doctor"];
  for (const line of next) io.stdout(`next, in the kit directory: ${line}\n`);
  printJson(io, {
    command: "upgrade",
    relay_id: result.relayId,
    kit: RELAY_KIT_VERSION,
    found: result.found,
    changed: result.written.length > 0,
    written: [...result.written],
    backups: [...result.backups],
    members: [...result.members],
    project: result.project,
    notes: [...result.notes],
    next,
  });
  return 0;
}

// ---------------------------------------------------------------------------------------------
// config
// ---------------------------------------------------------------------------------------------

/** `config set <member> <value> [--json]` and `config unset <member>`: one member, written by `./config-edit.ts`. */
async function configCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  const sub = args.positionals[1];
  if (sub !== "set" && sub !== "unset") throw new RelayKitError("usage", "config takes set <member> <value> or unset <member>");
  assertFlags(args, sub === "set" ? ["config", "json"] : ["config"]);
  assertPositionals(args, sub === "set" ? 4 : 3);
  const member = args.positionals[2] as string;
  let value: unknown;
  if (sub === "set") {
    const text = args.positionals[3] as string;
    if (args.flags.has("json")) {
      try {
        value = parsePlain(text);
      } catch {
        throw new RelayKitError("usage", "with --json the value must be JSON (a string in double quotes, a number, true, false, an array or an object)");
      }
    } else {
      value = text;
    }
  }
  const { editRelayConfig } = await import("./config-edit.ts");
  const result = editRelayConfig(configPathOf(args), member, value);
  if (!result.changed) {
    io.stdout(`gray-assistant config: ${member} is not in ${result.path}; nothing changed\n`);
  } else {
    io.stdout(`gray-assistant config: ${sub === "set" ? "set" : "removed"} ${member} in ${result.path}\n`);
    // Every command reads the config when it starts. The config is mounted read-only in the agent's compose, so
    // the write itself runs with the kit mounted writable (writeRefusal names the same form).
    io.stdout(
      "Each gray-assistant command reads the config when it starts: the next one uses the change. From the kit's directory, " +
        'config set runs as: docker compose run --rm --no-deps -v "$PWD:/work" agent config set --config /work/gray-assistant.jsonc <member> <value>.\n',
    );
  }
  printJson(io, { command: "config", action: sub, member, config: result.path, changed: result.changed, restart_needed: result.changed });
  return 0;
}

// ---------------------------------------------------------------------------------------------
// keygen
// ---------------------------------------------------------------------------------------------

async function keygen(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["out", "key-id", "force"]);
  assertPositionals(args, 1);
  const out = requiredFlag(args, "out");
  ensureDirectory(out);
  const path = join(out, RELAY_KEY_FILE_NAME);
  const key = await generateRelayKey(args.flags.get("key-id"));
  writePrivateFile(path, `${toJsonString(relayKeyValue(key))}\n`, { force: args.flags.has("force") });
  io.stdout(`gray-assistant keygen: wrote ${path} (mode 0600)\n`);
  io.stdout(`key_id ${key.keyId}\n`);
  io.stdout(`public_key ${toHex(key.publicKey)}\n`);
  printJson(io, { command: "keygen", key_id: key.keyId, public_key: toHex(key.publicKey), key_file: path });
  return 0;
}

// ---------------------------------------------------------------------------------------------
// attest
// ---------------------------------------------------------------------------------------------

async function attest(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, [
    "allow",
    "allow-unpinned",
    "accept-unpinned",
    "accept-os-unpinned",
    "accept-os-image",
    "release-key",
    "allow-freshness",
    "freshness-key",
    "app-id",
    "kms-ca-pubkey",
    "out",
    "nonce",
    "now",
    "ca",
    "pccs",
    "verifier-module",
  ]);
  assertPositionals(args, 2);
  const allowPath = args.flags.get("allow") ?? null;
  const allowUnpinned = args.flags.has("allow-unpinned");
  const acceptUnpinned = args.flags.has("accept-unpinned");
  const acceptOsUnpinned = args.flags.has("accept-os-unpinned");
  const releaseKeyText = args.flags.get("release-key");
  const releaseKey = releaseKeyText === undefined ? null : lowerHexBytes(releaseKeyText);
  if (releaseKeyText !== undefined && (releaseKey === null || releaseKey.length !== 32)) {
    throw new RelayKitError("usage", "--release-key must be 32 bytes as 64 lower-case hex digits");
  }
  if (allowPath !== null && allowUnpinned) throw new RelayKitError("usage", "pass --allow or --allow-unpinned, not both");
  if (acceptUnpinned && !allowUnpinned) throw new RelayKitError("usage", "--accept-unpinned is only meaningful with --allow-unpinned");
  if (acceptOsUnpinned && allowPath === null) throw new RelayKitError("usage", "--accept-os-unpinned is only meaningful with --allow");
  if (releaseKey !== null && allowPath === null) throw new RelayKitError("usage", "--release-key is only meaningful with --allow");
  // D138: the list's freshness document and Gray's freshness key, both or neither, as gray-lane-verify takes them.
  const freshnessPath = args.flags.get("allow-freshness") ?? null;
  const freshnessKeyText = args.flags.get("freshness-key");
  const freshnessKey = freshnessKeyText === undefined ? null : lowerHexBytes(freshnessKeyText);
  if (freshnessKeyText !== undefined && (freshnessKey === null || freshnessKey.length !== 32)) {
    throw new RelayKitError("usage", "--freshness-key must be 32 bytes as 64 lower-case hex digits");
  }
  if ((freshnessPath === null) !== (freshnessKey === null)) {
    throw new RelayKitError("usage", "--allow-freshness and --freshness-key go together: the document Gray publishes beside the list and its freshness public key");
  }
  if (freshnessPath !== null && allowPath === null) throw new RelayKitError("usage", "--allow-freshness is only meaningful with --allow");
  // S11b: an OS image whose entry does not prove it production is taken only when named here.
  const acceptedOsImages = [...(args.multiFlags.get("accept-os-image") ?? [])];
  if (acceptedOsImages.some((hash) => !/^[0-9a-f]{64}$/.test(hash))) throw new RelayKitError("usage", "--accept-os-image takes an OS image hash: 64 lower-case hex digits");
  if (acceptedOsImages.length > 0 && allowPath === null) throw new RelayKitError("usage", "--accept-os-image is only meaningful with --allow");
  const origin = normalizeHttpsOrigin(args.positionals[1] as string);
  const nonce = args.flags.get("nonce") ?? toHex(io.random(32));
  if (!/^[0-9a-f]{64}$/.test(nonce)) throw new RelayKitError("usage", "--nonce must be 32 bytes as 64 lower-case hex digits");
  const nowSecs = args.flags.has("now") ? parseU64(args.flags.get("now") as string, "--now") : BigInt(Math.floor(io.now() / 1000));
  if (allowPath !== null && releaseKey === null) {
    throw new RelayKitError("usage", "attest --allow needs --release-key <64 hex>: the release-signing key Gray publishes");
  }
  // S12: the instance is always pinned, also with --allow-unpinned; there is no flag to skip it.
  const expectedInstance = { appId: requiredFlag(args, "app-id"), kmsCaPubkey: requiredFlag(args, "kms-ca-pubkey") };
  if (!APP_ID_PATTERN.test(expectedInstance.appId)) {
    throw new RelayKitError("usage", "--app-id must be the lane's dstack app id: 20 bytes as 40 lower-case hex digits");
  }
  if (!KMS_CA_PUBKEY_PATTERN.test(expectedInstance.kmsCaPubkey)) {
    throw new RelayKitError("usage", "--kms-ca-pubkey must be the node KMS's ca_pubkey: a P-256 SPKI, 182 lower-case hex digits");
  }
  const release = allowPath === null
    ? null
    : await loadReleaseList(allowPath, releaseKey as Uint8Array, nowSecs, freshnessPath === null || freshnessKey === null ? null : { path: freshnessPath, publicKey: freshnessKey });
  const ca = args.flags.has("ca") ? readFileText(args.flags.get("ca") as string, "CA certificate", 1024 * 1024) : undefined;
  const quoteVerifier = await loadQuoteVerifier({
    ...(args.flags.has("verifier-module") ? { verifierModule: args.flags.get("verifier-module") as string } : {}),
    ...(args.flags.has("pccs") ? { pccs: args.flags.get("pccs") as string } : {}),
  });
  const result = await attestLane({
    origin,
    release,
    allowUnpinned,
    acceptUnpinned,
    acceptOsUnpinned,
    nonce,
    nowSecs,
    ...(ca === undefined ? {} : { ca }),
    quoteVerifier,
    expectedInstance,
    osImageAcceptance: { acceptedOsImages },
  });
  io.stdout(`gray-assistant attest ${origin}\n`);
  io.stdout(`nonce ${nonce}\n`);
  if (result.stage === "report") {
    io.stderr(`gray-assistant: attestation_failed: the lane did not serve an ACI report\n`);
    printJson(io, { command: "attest", ok: false, origin, nonce });
    return 1;
  }
  for (const check of result.verification.checks) io.stdout(`${check.status.toUpperCase().padEnd(4)} ${check.id}: ${check.detail}\n`);
  if (result.stage === "verification") {
    io.stdout(`VERDICT: FAIL\n`);
    // The JSON line names the failed checks as the other commands' refusals do (with `--pccs`, the quote's by its id).
    printJson(io, { command: "attest", ok: false, origin, nonce, ...failedChecksJson(failedChecksOf(result.verification.checks, { quoteDetail: !args.flags.has("pccs") })) });
    return 1;
  }
  if (result.stage === "pinning") {
    io.stdout(`VERDICT: ${result.verdict}\n`);
    printJson(io, { command: "attest", ok: false, origin, nonce, verdict: result.verdict });
    return 1;
  }
  const out = args.flags.get("out") ?? DEFAULT_VERIFIED_REPORT_FILE;
  writePrivateFile(out, `${toJsonString(verifiedReportValue(result.file))}\n`, { force: true });
  io.stdout(`VERDICT: ${result.verdict}\n`);
  io.stdout(`wrote ${out}\n`);
  printJson(io, {
    command: "attest",
    ok: true,
    origin,
    nonce,
    pinned: result.verification.pinned,
    keyset_digest: result.file.verification.keysetDigest,
    report_data: result.file.verification.reportData,
    compose_hash: result.file.verification.composeHash,
    os_image_hash: result.file.verification.osImageHash,
    tls_spki_sha256: result.file.verification.tlsSpkiSha256,
    file: out,
  });
  return 0;
}

// ---------------------------------------------------------------------------------------------
// policy bundle
// ---------------------------------------------------------------------------------------------

async function policy(args: ParsedArgs, io: CliIo): Promise<number> {
  if (args.positionals[1] === "test") return policyTestCommand(args, io);
  if (args.positionals[1] !== "bundle") throw new RelayKitError("usage", "policy needs the `bundle` or `test` subcommand");
  assertFlags(args, ["module", "templates", "version", "relay-id", "key", "out", "interpreter", "force", "issued-at", "expires-at"]);
  assertPositionals(args, 2);
  const relayId = requiredFlag(args, "relay-id");
  const version = parseU64(requiredFlag(args, "version"), "--version");
  const issuedAtFlag = args.flags.get("issued-at");
  const expiresAtFlag = args.flags.get("expires-at");
  const issuedAt = issuedAtFlag === undefined ? undefined : parseU64(issuedAtFlag, "--issued-at");
  const expiresAt = expiresAtFlag === undefined ? undefined : parseU64(expiresAtFlag, "--expires-at");
  const key = await loadKey(requiredFlag(args, "key"));
  const moduleBytes = readFileBytes(requiredFlag(args, "module"), "policy module", MAX_MODULE_BYTES);
  const templates = loadTemplates(requiredFlag(args, "templates"));
  const { initWorkspaceInterpreter } = await import("./interpreter.ts");
  initWorkspaceInterpreter(args.flags.get("interpreter"));
  // The library runs the TEE's own upload check, signs the claim and self-checks the signature, so
  // a bundle the TEE would refuse never gets a signature here either. Freshness timestamps are
  // opt-in (--issued-at / --expires-at) so static bundles stay compatible with strict gateways
  // and do not self-expire unexpectedly.
  const prepared = await prepareAndSignPolicyBundle({
    relayId,
    version,
    moduleBytes,
    templates,
    ...(issuedAt === undefined ? {} : { issuedAt }),
    ...(expiresAt === undefined ? {} : { expiresAt }),
    signingKey: key.seed,
  });
  if (!prepared.ok) {
    io.stderr(`gray-assistant: policy_refused ${prepared.code}: ${prepared.detail}\n`);
    return 1;
  }
  const out = requiredFlag(args, "out");
  writePrivateFile(out, `${toJsonString(prepared.document)}\n`, { force: args.flags.has("force") });
  io.stdout(`gray-assistant policy bundle: ${relayId} version ${version}\n`);
  io.stdout(`module_sha256 ${prepared.claim.module_sha256}\n`);
  io.stdout(`templates_sha256 ${prepared.claim.templates_sha256}\n`);
  io.stdout(`wrote ${out}\n`);
  printJson(io, {
    command: "policy.bundle",
    relay_id: relayId,
    version,
    module_sha256: prepared.claim.module_sha256,
    templates_sha256: prepared.claim.templates_sha256,
    signature: toHex(prepared.bundle.signature),
    file: out,
  });
  return 0;
}

// ---------------------------------------------------------------------------------------------
// credentials
// ---------------------------------------------------------------------------------------------

async function credentials(args: ParsedArgs, io: CliIo): Promise<number> {
  const sub = args.positionals[1];
  if (sub === "seal") return sealCredentials(args, io);
  if (sub === "push-token") return pushToken(args, io);
  if (sub === "revoke") return revokeCredentials(args, io);
  throw new RelayKitError("usage", "credentials needs the `seal`, `push-token` or `revoke` subcommand");
}

const SEAL_REPORT_USAGE =
  "missing --report: pass --report <verified-report.json> (or --reports <list>) to seal offline from the report's verified contract and image bindings, or add --config <gray-assistant.jsonc> to also verify the contract and release state online";

interface CredentialConfigHints {
  readonly relayId: string | null;
  readonly keyPath: string | null;
  readonly hasLaneSection: boolean;
}

/**
 * Read only the local identity/key hints from `--config` (without loading `chain` or making any RPC calls).
 * `credentials revoke` uses only this so revocations remain available offline and while the contract is paused.
 */
async function readCredentialConfigHints(configPath: string): Promise<CredentialConfigHints> {
  if (!existsSync(configPath)) {
    throw new RelayKitError("io", `no config at ${configPath}: pass --config <file>`);
  }
  const { parseJsoncText } = await import("./config-file.ts");
  const raw = parseJsoncText(readFileText(configPath, "config", 1024 * 1024), "config") as Json;
  if (!isObject(raw)) throw new RelayKitError("usage", "invalid config: not an object");
  const relayMember = get(raw, "relay_id");
  const relayId = typeof relayMember === "string" && relayMember.length > 0 ? relayMember : null;
  const keyMember = get(raw, "key");
  const keyPath = typeof keyMember === "string" && keyMember.length > 0 ? resolve(dirname(resolve(configPath)), keyMember) : null;
  return { relayId, keyPath, hasLaneSection: get(raw, "lane") !== undefined };
}

interface SealAuthorizationInput {
  readonly sub: "seal" | "push-token";
  readonly args: ParsedArgs;
  readonly io: CliIo;
  readonly nowSecs: bigint;
  readonly maxAge: bigint;
  readonly accountsRelayId?: string;
}

interface AuthorizedSealContext {
  readonly key: RelayKeyFile;
  readonly relayId: string;
  readonly reports: readonly CheckedVerifiedReport[];
}

/**
 * Resolve and verify the reports, contract binding and image binding for `credentials seal` and
 * `credentials push-token`:
 * - Offline (no `--config`): makes zero network calls; strictly verifies the contract (`app-id`,
 *   `key-provider`), OS image, tunnel origin and (for relay-stack VMs) Ed25519-signed relay image
 *   binding already recorded in each verified report.
 * - Online (`--config <gray-assistant.jsonc>`): additionally verifies config trust, binds each
 *   report's measured `app-id` to `chain.contract`, enforces KMS CA and `stack.relay_images` +
 *   phase-2 designation when configured, and queries both RPC endpoints to confirm the contract is
 *   not paused and every report's compose + OS image hash is effective at both latest and finalized
 *   blocks.
 */
async function authorizeCredentialsSealReports(input: SealAuthorizationInput): Promise<AuthorizedSealContext> {
  const { args, io, nowSecs, maxAge, sub, accountsRelayId } = input;
  const hasReport = args.flags.has("report") || args.flags.has("reports");
  if (!hasReport) throw new RelayKitError("usage", SEAL_REPORT_USAGE);

  const configPath = args.flags.get("config");
  const acceptUnpinned = args.flags.has("accept-unpinned");
  if (configPath !== undefined && acceptUnpinned) {
    throw new RelayKitError("usage", "--accept-unpinned cannot be used with --config: online contract checks require pinned compose and OS image hashes");
  }

  let configRelayId: string | null = null;
  let configKeyPath: string | null = null;
  let loadedConfig: import("./config-file.ts").LoadedRelayConfig | null = null;
  let chainContext: import("./chain.ts").ChainContext | null = null;

  if (configPath !== undefined) {
    const hints = await readCredentialConfigHints(configPath);
    const { readChainContext } = await import("./chain.ts");
    chainContext = readChainContext(configPath, io.kitMount);
    if (chainContext === null) {
      throw new RelayKitError(
        "usage",
        "this config has no chain member (chain_id, rpc, proposer, guardian, contract): pass a phase-2 config with --config <gray-assistant.jsonc> to check the contract online, or omit --config to seal offline from --report <verified-report.json>",
      );
    }
    const { contextTrust } = await import("./release-content.ts");
    const trust = contextTrust(chainContext);
    for (const warning of trust.warnings) io.stderr(`warning: ${warning}\n`);
    if (trust.errors.length > 0) {
      throw new RelayKitError("chain_refused", trust.errors.join("; "));
    }
    if (hints.hasLaneSection) {
      const { loadRelayConfigFile } = await import("./config-file.ts");
      loadedConfig = loadRelayConfigFile(configPath);
      configRelayId = loadedConfig.daemon.relayId;
      configKeyPath = loadedConfig.daemon.keyPath;
    } else {
      configRelayId = hints.relayId;
      configKeyPath = hints.keyPath;
    }
  }

  const keyPath = args.flags.get("key") ?? configKeyPath;
  if (keyPath === null) throw new RelayKitError("usage", "missing --key");
  const flagRelayId = args.flags.get("relay-id");
  const relayId = flagRelayId ?? accountsRelayId ?? configRelayId;
  if (relayId === null) throw new RelayKitError("usage", "missing --relay-id");
  if (accountsRelayId !== undefined && relayId !== accountsRelayId) {
    throw new RelayKitError("invalid_accounts", "the accounts file names another relay_id");
  }
  if (configRelayId !== null && relayId !== configRelayId) {
    throw new RelayKitError("usage", `relay_id ${relayId} does not match config relay_id ${configRelayId}`);
  }

  const key = await loadKey(keyPath);
  const relayPublicKeyHex = bytesToLowerHex(key.publicKey);
  const reports = loadReportFiles(args, nowSecs, maxAge, { acceptUnpinned });

  if (chainContext === null) {
    for (const report of reports) {
      await verifySealedReportBinding(report, { relayId, relayPublicKeyHex });
    }
    return { key, relayId, reports };
  }

  const { builtInKmsCaPubkey } = await import("../chain/trust.ts");
  const builtInKms = builtInKmsCaPubkey(chainContext.chain.chainId, chainContext.chain.dstackKms);
  const stack = loadedConfig?.daemon.stack ?? null;
  const pairs = new Map<string, readonly [string, string]>();

  for (const report of reports) {
    const expectedKmsCaPubkey = builtInKms ?? loadedConfig?.daemon.lane.instances.get(report.file.origin)?.kmsCaPubkey;
    const binding = await verifySealedReportBinding(report, {
      relayId,
      relayPublicKeyHex,
      expectedContract: chainContext.chain.contract,
      ...(expectedKmsCaPubkey === undefined ? {} : { expectedKmsCaPubkey }),
      requireStackBoot: stack !== null,
      requirePhase2Designation: stack !== null,
      ...(stack === null ? {} : { allowedImages: stack.relayImages }),
    });
    if (binding.composeHash === null || binding.osImageHash === null) {
      throw new RelayKitError("report_unpinned", "online contract verification requires pinned compose_hash and os_image_hash in the verified report");
    }
    pairs.set(`${binding.composeHash}:${binding.osImageHash}`, [binding.composeHash, binding.osImageHash]);
  }

  const { chainChecksFor } = await import("./chain.ts");
  for (const [composeHash, osImageHash] of pairs.values()) {
    let check;
    try {
      check = (await chainChecksFor(chainContext, `0x${composeHash}`, `0x${osImageHash}`, { nowMs: io.now() })).result;
    } catch (error) {
      if (error instanceof RelayKitError) throw error;
      throw new RelayKitError("chain_unreachable", "your contract could not be read");
    }
    if (!check.ok) {
      for (const item of check.checks.filter((entry) => !entry.ok)) {
        io.stderr(`gray-assistant credentials ${sub}: chain ${item.name}: ${item.detail}\n`);
      }
      const code =
        check.reason === "disagree"
          ? "chain_disagreement"
          : check.reason === "stale"
            ? "chain_stale"
            : check.reason === "unreachable"
              ? "chain_unreachable"
              : "chain_refused";
      throw new RelayKitError(code, `your contract does not allow this VM (${check.detail})`);
    }
  }

  return { key, relayId, reports };
}

async function sealCredentials(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["report", "reports", "config", "accounts", "version", "relay-id", "key", "out", "issued-at", "expires-at", "lifetime", "now", "max-report-age", "accept-unpinned", "force"]);
  assertPositionals(args, 2);
  if (!args.flags.has("report") && !args.flags.has("reports")) {
    throw new RelayKitError("usage", SEAL_REPORT_USAGE);
  }
  const nowSecs = nowSecsFrom(args, io);
  const maxAge = maxReportAgeFrom(args);
  const accountsPath = requiredFlag(args, "accounts");
  // The accounts file holds the pool's credentials, so it follows the private-file rule (K4-3), the
  // same one the daemon's `file` source applies: a symlink or a group/other-readable file is refused.
  const accountsText = readPrivateFile(accountsPath, "accounts file", MAX_ACCOUNTS_BYTES);
  const accounts = parseJsonOr(accountsText, "invalid_accounts", () => parseAccountsValue(parseStrict(accountsText)));
  const { key, relayId, reports } = await authorizeCredentialsSealReports({
    sub: "seal",
    args,
    io,
    nowSecs,
    maxAge,
    accountsRelayId: accounts.relayId,
  });
  const { version, chosen } = credentialVersionFrom(args, io, "a credential bundle's version starts at 1");
  const issuedAt = args.flags.has("issued-at") ? parseU64(args.flags.get("issued-at") as string, "--issued-at") : (accounts.issuedAt ?? nowSecs);
  const lifetime = args.flags.has("lifetime") ? parsePositiveInt(args.flags.get("lifetime") as string, "--lifetime") : 3600n;
  const expiresAt = args.flags.has("expires-at") ? parseU64(args.flags.get("expires-at") as string, "--expires-at") : (accounts.expiresAt ?? issuedAt + lifetime);
  if (expiresAt <= issuedAt) throw new RelayKitError("invalid_accounts", "expires_at must be after issued_at");
  const bundle = bundleFromAccounts(accounts, { version, issuedAt, expiresAt });
  assertBundleSealable(bundle, nowSecs);
  const sealed = await sealCredentialBundleForReplicas({ reports, signingKey: key.seed, bundle, nowSecs });
  io.stdout(`gray-assistant credentials seal: ${relayId} ${versionText(version, chosen)}, ${bundle.accounts.length} account(s), ${sealed.length} replica(s)\n`);
  io.stdout(`issued_at ${issuedAt} expires_at ${expiresAt}\n`);
  writeSealed(args, io, {
    command: "credentials.seal",
    relayId,
    version,
    versionChosen: chosen,
    accounts: BigInt(bundle.accounts.length),
    relayKeyId: key.keyId,
    sealed,
    requireOut: true,
    extra: { issued_at: issuedAt, expires_at: expiresAt },
  });
  return 0;
}

async function pushToken(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["report", "reports", "config", "account", "token-file", "type", "vendor", "version", "relay-id", "key", "expires-at", "out", "now", "max-report-age", "accept-unpinned", "force"]);
  assertPositionals(args, 2);
  const nowSecs = nowSecsFrom(args, io);
  const maxAge = maxReportAgeFrom(args);
  const { key, relayId, reports } = await authorizeCredentialsSealReports({
    sub: "push-token",
    args,
    io,
    nowSecs,
    maxAge,
  });
  const accountId = requiredFlag(args, "account");
  const tokenPath = requiredFlag(args, "token-file");
  const type = requiredFlag(args, "type");
  if (type !== "api_key" && type !== "oauth_access_token") throw new RelayKitError("usage", "--type is api_key or oauth_access_token");
  warnLoosePermissions(tokenPath, "token file", io.stderr);
  const token = readToken(tokenPath);
  const expiresAt = args.flags.has("expires-at") ? parseU64(args.flags.get("expires-at") as string, "--expires-at") : undefined;
  const credential: Credential & { readonly type: "api_key" | "oauth_access_token" } = { type, value: token, ...(expiresAt === undefined ? {} : { expires_at: expiresAt }) };
  if (args.flags.has("vendor")) {
    const vendor = args.flags.get("vendor") as string;
    if (!(VENDORS as readonly string[]).includes(vendor)) throw new RelayKitError("usage", `--vendor is one of ${VENDORS.join(", ")}`);
    try {
      assertCredentialFormat(vendor as Vendor, credential);
    } catch {
      throw new RelayKitError("invalid_token", "the token does not match the vendor's format class");
    }
  }
  const { version, chosen } = credentialVersionFrom(args, io, "a credential update's version starts at 1");
  const update = updateForToken({ relayId, version, accountId, credential });
  const sealed = await sealCredentialUpdateForReplicas({ reports, signingKey: key.seed, update, nowSecs });
  const summary = `gray-assistant credentials push-token: ${accountId} ${versionText(version, chosen)}, ${sealed.length} replica(s)\n`;
  // Without --out stdout carries only the envelopes; a version the command chose is still said, on stderr.
  if (args.flags.has("out")) io.stdout(summary);
  else if (chosen) io.stderr(summary);
  writeSealed(args, io, {
    command: "credentials.push-token",
    relayId,
    version,
    versionChosen: chosen,
    relayKeyId: key.keyId,
    sealed,
    requireOut: false,
  });
  return 0;
}

async function revokeCredentials(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["report", "reports", "config", "account", "relay", "version", "relay-id", "key", "out", "now", "max-report-age", "accept-unpinned", "force"]);
  assertPositionals(args, 2);
  if (args.flags.has("relay") === args.flags.has("account")) {
    throw new RelayKitError("usage", "credentials revoke needs exactly one of --account <id> or --relay");
  }
  if (!args.flags.has("report") && !args.flags.has("reports")) {
    throw new RelayKitError("usage", "missing --report: pass --report <verified-report.json> (or --reports <list>); credentials revoke runs offline and does not query the chain");
  }
  const nowSecs = nowSecsFrom(args, io);
  const configPath = args.flags.get("config");
  const hints = configPath === undefined ? null : await readCredentialConfigHints(configPath);
  const keyPath = args.flags.get("key") ?? hints?.keyPath ?? null;
  if (keyPath === null) throw new RelayKitError("usage", "missing --key");
  const flagRelayId = args.flags.get("relay-id");
  const relayId = flagRelayId ?? hints?.relayId ?? null;
  if (relayId === null) throw new RelayKitError("usage", "missing --relay-id");
  if (flagRelayId !== undefined && hints?.relayId !== undefined && hints.relayId !== null && flagRelayId !== hints.relayId) {
    throw new RelayKitError("usage", `relay_id ${flagRelayId} does not match config relay_id ${hints.relayId}`);
  }
  const key = await loadKey(keyPath);
  // Revocation is always offline and never gated by contract pause, RPC availability, or image allowlists.
  const reports = loadReportFiles(args, nowSecs, maxReportAgeFrom(args), { acceptUnpinned: args.flags.has("accept-unpinned") });
  const { version, chosen } = credentialVersionFrom(args, io, "a revocation's version starts at 1");
  const revocation: CredentialRevoke = args.flags.has("relay")
    ? { relay_id: relayId, version, revoke: "relay" }
    : { relay_id: relayId, version, revoke: "account", account_id: requiredFlag(args, "account") };
  // The same wire rules the TEE applies, checked before the message is signed.
  parseCredentialPayload(payloadValue(revocation));
  const sealed = await sealCredentialRevokeForReplicas({ reports, signingKey: key.seed, revoke: revocation, nowSecs });
  io.stdout(`gray-assistant credentials revoke: ${relayId} ${versionText(version, chosen)}, ${revocation.revoke === "relay" ? "every account" : revocation.account_id}, ${sealed.length} replica(s)\n`);
  writeSealed(args, io, {
    command: "credentials.revoke",
    relayId,
    version,
    versionChosen: chosen,
    relayKeyId: key.keyId,
    sealed,
    requireOut: true,
  });
  return 0;
}

// ---------------------------------------------------------------------------------------------
// upload
// ---------------------------------------------------------------------------------------------

async function upload(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["report", "reports", "accept-unpinned", "ca", "max-report-age"]);
  assertPositionals(args, 3);
  const origin = normalizeHttpsOrigin(args.positionals[1] as string);
  const path = args.positionals[2] as string;
  const bytes = readFileBytes(path, "upload file", MAX_UPLOAD_BYTES);
  const document = parseJsonOr(toText(bytes), "unsupported_document", () => classifyUpload(parseStrict(toText(bytes))));
  const hasReport = args.flags.has("report") || args.flags.has("reports");
  if (document.kind === "policy_bundle" && !hasReport) {
    throw new RelayKitError("usage", "a policy bundle upload needs --report: it is your closed module");
  }
  let reports: readonly CheckedVerifiedReport[] = [];
  if (hasReport) {
    const nowSecs = BigInt(Math.floor(io.now() / 1000));
    reports = loadReportFiles(args, nowSecs, maxReportAgeFrom(args), { origin, acceptUnpinned: args.flags.has("accept-unpinned") });
  } else {
    io.stderr("warning: uploading without --report; the lane origin was not checked against an attestation\n");
  }
  // Pin the TLS peer to the report's verified SPKI: the check runs inside TLS validation, before a
  // byte of the body is sent, so a substituted or transparent endpoint with a merely WebPKI-valid
  // certificate never receives the closed module. With multiple reports their origins must match,
  // but an SPKI change between attest and upload is a hard refusal, not a pick-any.
  const pinnedSpki = reports.length === 1 ? reports[0]?.file.verification.tlsSpkiSha256 ?? null : null;
  if (reports.length === 1 && pinnedSpki === null) {
    throw new RelayKitError("report_unverified", "the verified report recorded no TLS SPKI");
  }
  const ca = args.flags.has("ca") ? readFileText(args.flags.get("ca") as string, "CA certificate", 1024 * 1024) : undefined;
  const response = await uploadToLane({
    origin,
    path: document.path,
    body: bytes,
    ...(pinnedSpki === null ? {} : { pinnedSpkiSha256: pinnedSpki }),
    ...(ca === undefined ? {} : { ca }),
  });
  const ok = response.ok;
  io.stdout(`gray-assistant upload ${document.kind} -> ${origin}${document.path}\n`);
  io.stdout(`status ${response.status}\n`);
  if (response.body.length > 0 && response.body.length <= 2048) {
    try {
      io.stdout(`${new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(response.body)}\n`);
    } catch {
      // A non-text answer is not printed.
    }
  }
  printJson(io, { command: "upload", ok, status: BigInt(response.status), kind: document.kind, endpoint: document.path, relay_id: document.relayId });
  return ok ? 0 : 1;
}

// ---------------------------------------------------------------------------------------------
// scheduler
// ---------------------------------------------------------------------------------------------

async function scheduler(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["config"]);
  assertPositionals(args, 1);
  // The signal handlers exist before the address is printed: a supervisor that stops the process as
  // soon as it reads the line must find a handler, not the default terminate action.
  const stopped = new Promise<void>((resolve) => {
    const stop = (): void => resolve();
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
  const started = await startReferenceScheduler({ configPath: requiredFlag(args, "config"), now: io.now, warn: io.stderr });
  io.stdout(`gray-assistant scheduler: listening on ${started.url}\n`);
  io.stdout(`relay_id ${started.config.relayId}\n`);
  io.stdout(`keyset_digest ${started.keysetDigest}\n`);
  io.stdout(`relay_public_key ${started.relayPublicKeyHex}\n`);
  io.stdout(`accounts ${started.config.accounts.length}\n`);
  await stopped;
  await started.close();
  return 0;
}


// ---------------------------------------------------------------------------------------------
// init
// ---------------------------------------------------------------------------------------------

async function initCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  if (!args.flags.has("pair")) throw new RelayKitError("usage", "init needs --pair <code> --gray <api origin> --dir <dir> (the code from Settings › General › Pairing in the console)");
  return initPairCommand(args, io);
}

/** `GRAY_ASSISTANT_HOST_DIR`: the kit directory's path on the host, when it is an absolute path of printable characters. */
function hostKitDir(value: string | undefined): string | null {
  if (value === undefined) return null;
  const path = value.replace(/\/+$/, "");
  return path.startsWith("/") && /^[\x20-\x7e]{2,4096}$/.test(path) ? path : null;
}

/** `init --pair` (S57): pair a key with the relay's code on Gray's page and write the kit from Gray's answer. */
async function initPairCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["pair", "gray", "dir", "key", "force", "registry-user", "registry-expires-at", "image", "relay-image", "release-delay", "release-public-key", "release-freshness-public-key", "rpc"]);
  assertPositionals(args, 1);
  if (args.flags.has("release-freshness-public-key") && !args.flags.has("release-public-key")) {
    throw new RelayKitError("usage", "--release-freshness-public-key goes with --release-public-key (a test Gray's release keys)");
  }
  const { pairSummary, pairWorkspace } = await import("./init.ts");
  const result = await pairWorkspace({
    // The operator's two RPC endpoints (--rpc twice); without them the kit's own on Base, never the ones Gray names.
    ...(args.multiFlags.has("rpc") ? { rpc: args.multiFlags.get("rpc") as readonly string[] } : {}),
    // A test Gray's release keys (loopback only; pairWorkspace refuses them for any other Gray, whose keys are built in).
    ...(args.flags.has("release-public-key")
      ? { releaseKeys: { publicKey: args.flags.get("release-public-key") as string, freshnessPublicKey: args.flags.get("release-freshness-public-key") ?? null } }
      : {}),
    code: requiredFlag(args, "pair"),
    gray: requiredFlag(args, "gray"),
    directory: requiredFlag(args, "dir"),
    ...(args.flags.has("key") ? { keyPath: args.flags.get("key") as string } : {}),
    ...(args.flags.has("force") ? { force: true } : {}),
    ...(args.flags.has("registry-user") ? { registryUser: args.flags.get("registry-user") as string } : {}),
    ...(args.flags.has("registry-expires-at") ? { registryExpiresAt: args.flags.get("registry-expires-at") as string } : {}),
    ...(args.flags.has("release-delay") ? { releaseDelayHours: args.flags.get("release-delay") as string } : {}),
    // `--image` pins compose.yaml to a digest (the published image knows only its own tag), as `upgrade --image` does.
    ...(composeImageOf(args, io) === null ? {} : { composeImage: composeImageOf(args, io) as string }),
    // P0-16: `--relay-image` is the operator's own relay image digest; init --pair only writes image/registry when matched.
    ...(args.flags.has("relay-image") ? { relayImage: args.flags.get("relay-image") as string } : {}),
  });
  if (!result.ok) {
    io.stderr(`gray-assistant init: ${result.text}\n`);
    return 1;
  }
  // The pairing command runs init in a container that sees the kit at --dir (/work); GRAY_ASSISTANT_HOST_DIR, which the
  // command sets, is the same directory on the host, so every path printed here is one the operator can use.
  const hostDir = hostKitDir(io.env["GRAY_ASSISTANT_HOST_DIR"]);
  const shown = (path: string): string => (hostDir === null ? path : path === result.directory ? hostDir : path.startsWith(`${result.directory}/`) ? join(hostDir, path.slice(result.directory.length + 1)) : path);
  io.stdout(`gray-assistant init: paired deployment ${result.relayId} with Gray; wrote the kit in ${shown(result.directory)}\n`);
  io.stdout(`relay_id ${result.relayId}\n`);
  io.stdout(`fingerprint ${result.fingerprint} (compare it with the one under Settings › General › Pairing in the console)\n`);
  for (const file of result.files) io.stdout(`wrote ${shown(file)} (mode ${file === result.composePath ? "0644" : "0600"})\n`);
  io.stdout(
    `guardian ${result.guardian.address} (${result.guardian.generated ? "new key" : "the kit's key"} in ${shown(result.guardian.keyPath)}: back it up with relay-key.json; it approves, vetoes and pauses your contract)\n`,
  );
  const phase2 = result.guardian.phase2;
  if (phase2 !== null) {
    io.stdout(`contract ${phase2.contract} on chain ${phase2.chainId} (your app id; Gray deploys it at Deploy)\n`);
    io.stdout(
      `checked before approving: the release is in Gray's signed list ${result.releaseList.url} (verified with ${result.releaseList.keySource}) and its compose passes your checks (the image, the key provider, the KMS lease)\n`,
    );
    io.stdout(`approved for it: compose hash ${phase2.composeHash}, OS image hash ${phase2.osImageHash} (signed by the guardian, submitted by Gray after Deploy)\n`);
    const delayHours = Number(phase2.releaseDelaySeconds) / 3600;
    io.stdout(
      `release delay ${delayHours} h: each later Gray release takes effect that long after it is proposed unless you veto it (approve one to let it in sooner); an upgrade of the contract always waits 7 days. Change it with gray-assistant releases delay <hours>\n`,
    );
    // Gray's release traffic window: a VM still on an older release gets no traffic from that long after a newer normal
    // release is proposed, so a longer delay leaves a time without traffic at each one.
    if (delayHours > RELEASE_TRAFFIC_WINDOW_HOURS) {
      io.stdout(
        `note: the delay is longer than Gray's ${RELEASE_TRAFFIC_WINDOW_HOURS} h traffic window: each normal release stops your deployment's traffic ${RELEASE_TRAFFIC_WINDOW_HOURS} h after it is proposed until it takes effect, ${delayHours - RELEASE_TRAFFIC_WINDOW_HOURS} h later, unless you approve it sooner (gray-assistant releases approve)\n`,
      );
    }
  }
  const recovery = result.guardian.recovery;
  if (recovery !== null) {
    io.stdout(
      `recovery ${recovery.address} (${recovery.generated ? "new key" : "the kit's key"} in ${shown(recovery.keyPath)}): the only key that can replace your guardian if it is lost or stolen. ` +
        "Back this file up offline now (a USB stick or paper, not this machine) and remove it from here; Gray never receives it, and nobody can replace a lost one\n",
    );
  }
  // Only what is still left: a token file already in the kit (the pairing command puts it there first) is not asked for.
  const left: string[] = [];
  if (!existsSync(join(result.directory, "registry-password"))) {
    left.push(`put the registry's read-only pull token in ${shown(join(result.directory, "registry-password"))} (0600, owned by 10001)`);
  }
  if (result.placeholders.includes("stack.registry.username")) left.push("set stack.registry.username to its user and stack.registry.expires_at to its expiry (YYYY-MM-DDTHH:MM:SSZ), if it has one");
  if (result.placeholders.includes("stack.registry.host")) left.push("set stack.registry.host to your image registry host");
  if (!result.image) {
    left.push(
      `set stack.relay_images to your image, pinned by digest (<registry>/<repository>@sha256:<64 hex>), then confirm it with \`docker compose run --rm --no-deps agent stack images confirm <registry>/<repository>@sha256:<64 hex>\` (obtain the digest from your own registry or CI)`,
    );
  } else {
    left.push(`confirm your image digest in writable control.json: docker compose run --rm --no-deps agent stack images confirm <registry>/<repository>@sha256:<64 hex> (obtain the digest from your own registry or CI)`);
  }
  left.forEach((line, index) => io.stdout(`${index === 0 ? "next: " : "      "}${line}\n`));
  // What the kit took from Gray with no value of its own to hold it to (a test chain, RPC endpoints it does not know).
  for (const warning of result.warnings) io.stdout(`warning: ${warning}\n`);
  const release = result.placeholders.filter((member) => member.startsWith("lane."));
  const placeholderNote = initPlaceholderNote(release);
  if (placeholderNote !== null) io.stdout(`${placeholderNote}\n`);
  // The config names the paths the host install mounts the kit at, so the install's own check reads it there.
  const then = left.length > 0 || placeholderNote !== null ? "then" : "next:";
  // Nothing runs on the host: an apply queues Deploy (relay-stack.md §6), then one delivery from the kit directory.
  io.stdout(`${then} apply relay-stack.json again: it adds the models and, once Gray approved the VM, queues Deploy (relay-stack.md §6)\n`);
  io.stdout(`      once the VM waits for its delivery (the setup checklist's deliver step), from ${shown(result.directory)}: docker compose run --rm --no-deps agent deliver\n`);
  printJson(io, { ...pairSummary(result), ...(hostDir === null ? {} : { host_directory: hostDir }) } as JsonObject);
  return 0;
}

// ---------------------------------------------------------------------------------------------
// accounts
// ---------------------------------------------------------------------------------------------

/**
 * `gray-assistant accounts` (S59): the source's accounts with the id Gray's panel knows each by, on this machine only:
 * the source's own id, or the plain alias the agent gave an id that cannot be one (an e-mail address), and the proxy
 * the source names for each (its type, host and port; `none`: the VM's own address), which is what a push would seal.
 * The source is read as `doctor` reads it; the aliases from the state directory.
 */
async function accountsCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["config"]);
  assertPositionals(args, 1);
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const { createSourceAdapter } = await import("./source/config.ts");
  const { accountAliasesPath, readAccountAliasesFile } = await import("./daemon/account-aliases-file.ts");
  const { panelIdLookup } = await import("../daemon/account-aliases.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  const aliasesPath = accountAliasesPath(config.daemon.stateFile);
  const aliases = readAccountAliasesFile(aliasesPath);
  if (aliases === null) io.stderr(`gray-assistant accounts: ${aliasesPath} does not read; aliased accounts show no panel id\n`);
  const panelId = panelIdLookup(aliases ?? []);
  const snapshot = await createSourceAdapter(config.source).list(AbortSignal.timeout(config.source.requestTimeoutMs));
  const { proxyText } = await import("./deliver.ts");
  const rows = snapshot.accounts
    .map((account) => ({ panelId: panelId(account.vendor, account.sourceId), sourceId: account.sourceId, vendor: account.vendor, proxy: account.egress === undefined ? null : proxyText(account.egress) }))
    .sort((left, right) => (left.sourceId < right.sourceId ? -1 : left.sourceId > right.sourceId ? 1 : 0));
  const width = Math.max("panel id".length, ...rows.map((row) => (row.panelId ?? "-").length));
  const proxyWidth = Math.max("proxy".length, ...rows.map((row) => (row.proxy ?? "none").length));
  io.stdout(`gray-assistant accounts: ${rows.length} account(s) in the ${config.source.kind} source\n`);
  io.stdout(`${"panel id".padEnd(width)}  ${"proxy".padEnd(proxyWidth)}  source id\n`);
  for (const row of rows) {
    io.stdout(`${(row.panelId ?? "-").padEnd(width)}  ${(row.proxy ?? "none").padEnd(proxyWidth)}  ${row.sourceId}${row.panelId === null ? "  (gets a panel id when the agent next reads the source)" : ""}\n`);
  }
  printJson(io, { command: "accounts", accounts: rows.map((row) => ({ panel_id: row.panelId, source_id: row.sourceId, vendor: row.vendor, proxy: row.proxy })) });
  return 0;
}

/**
 * `accounts import <file>` (`./accounts-import.ts`): the `file` source's accounts.json, checked and written where the
 * source reads it (the state volume, 0600), so no host path of a docker volume and no sudo is needed.
 */
async function accountsImportCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["config"]);
  if (args.positionals.length !== 3) throw new RelayKitError("usage", `accounts import takes the file: gray-assistant accounts import ${io.kitMount ?? "/run/secrets"}/accounts.json (the kit directory is mounted there; put the file in it first)`);
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const { importAccountsFile } = await import("./accounts-import.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  const result = importAccountsFile(config, args.positionals[2] as string);
  io.stdout(`gray-assistant accounts import: ${result.accounts} account(s) of deployment ${result.relayId} written to ${result.path} (0600), where the file source reads them${result.replaced ? "; the file there before is replaced" : ""}\n`);
  if (result.removed.length > 0) {
    io.stdout(`gray-assistant accounts import: the file there before also listed ${result.removed.join(", ")}: no longer in the source. An account added with \`login --vendor\` is in that file only: add it to yours and import again to keep it.\n`);
  }
  // A file in the kit directory is a second copy of the credentials; a piped one (`-`) left none.
  if ((args.positionals[2] as string) !== "-") io.stdout(`the copy at ${args.positionals[2] as string} is no longer needed: remove it from the kit directory (it holds the accounts' credentials)\n`);
  io.stdout("next: gray-assistant doctor (each account's state), then gray-assistant deliver (the first time) or gray-assistant accounts push\n");
  printJson(io, { command: "accounts import", ok: true, relay_id: result.relayId, path: result.path, accounts: BigInt(result.accounts), replaced: result.replaced });
  return 0;
}

// ---------------------------------------------------------------------------------------------
// proxies | accounts proxy | accounts add (docs/design/relay-operator-page.md section 6)
// ---------------------------------------------------------------------------------------------

/** Which of several inputs a refusal names (`proxies.1` is the second), in words; never the input itself. */
function nthOf(detail: string | null, what: string): string {
  const place = detail === null ? null : /^[a-z_]+\.(\d+)$/.exec(detail);
  return place === null ? `a ${what}` : `${what} ${Number(place[1]) + 1} of those given`;
}

/** Why an edit of accounts.json was refused, in words; a refusal names a field, a closed code and a place, never a value. */
function accountsFileRefusal(code: string, field: string | null, detail: string | null): string {
  if (code === "source_not_file") return "your accounts come from your own software (source.kind \"http\"): the proxy list and these commands are for accounts.json (source.kind \"file\"); there, each account's proxy is the one your software lists for it";
  if (code === "source_read_only") return "accounts.json cannot be written where the source reads it (its folder is not writable by gray-assistant)";
  if (code === "source_unreadable") return `accounts.json does not read as the source reads it; put it right first (\`${agentCli()} doctor\` names the member)`;
  if (code === "proxy_not_found") return `accounts.json's list has no proxy of that id (\`${agentCli()} proxies\` lists them)`;
  if (code === "proxy_in_use") return `accounts still name that proxy (${detail ?? "some"}): give them another first (gray-assistant accounts proxy <account>... --proxy <id> | --none)`;
  if (code === "account_not_found") return `accounts.json lists no account of the id given as ${nthOf(detail, "account")} (\`${agentCli()} accounts\` lists them)`;
  if (field === "account_ids") return "name at least one account";
  if (field === "proxy" && code === "empty") return "no proxy was given: a URL as the argument, or several on standard input, one a line";
  if (field === "proxy") return `${nthOf(detail, "proxy")} is not a proxy URL: scheme://[user:password@]host:port with socks5, socks5h, http or https (a SOCKS URL names its port, and a password comes with a user name)`;
  if (field === "proxy_id" && code === "taken") return "accounts.json's list already has another proxy of that id";
  if (field === "proxy_id") return "a proxy id is 1 to 64 letters, digits, `.`, `_`, `:` or `-`";
  if (field === "keys" && code === "empty") return "no key was given: the API keys go on standard input, one a line";
  if (field === "keys" && code === "format") return `${nthOf(detail, "key")} does not have the form of that vendor's API key (the integration standard, section 8)`;
  if (field === "keys" && code === "duplicate") return `${nthOf(detail, "key")} is given twice`;
  if (field === "keys" && code === "taken") return `${nthOf(detail, "key")} is already the key of an account in accounts.json`;
  if (field === "vendor" && code === "no_api_key") return "that vendor's accounts sign in inside the VM: gray-assistant login <account> --vendor <vendor>";
  if (field === "vendor") return `--vendor is one of ${VENDORS.join(", ")}`;
  if (field === "id_prefix") return "--id-prefix is 1 to 100 letters, digits, `.`, `_`, `:` or `-`";
  if (code === "refused_by_source") return `accounts.json would not read as the source reads it after the change${detail === null ? "" : ` (${detail})`}, so it was not changed`;
  return `accounts.json was not changed (${code}${detail === null ? "" : `: ${detail}`})`;
}

/**
 * One command that reads or edits accounts.json through the page's own functions (`./ui/accounts-file.ts`): its result
 * is one JSON line; a refusal is a sentence on stderr and one JSON line with its closed code, exit 1.
 */
async function accountsFileCommand(
  args: ParsedArgs,
  io: CliIo,
  command: string,
  run: (file: typeof import("./ui/accounts-file.ts"), source: import("./source/config-types.ts").ResolvedSourceConfig, relayId: string) => Promise<JsonObject>,
): Promise<number> {
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const { UiRefusal } = await import("./ui/refusal.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  try {
    printJson(io, { command, ok: true, ...(await run(await import("./ui/accounts-file.ts"), config.source, config.daemon.relayId)) });
    return 0;
  } catch (error) {
    if (!(error instanceof UiRefusal)) throw error;
    io.stderr(`gray-assistant ${command}: ${accountsFileRefusal(error.code, error.field, error.detail)}\n`);
    printJson(io, { command, ok: false, code: error.code, field: error.field, detail: error.detail });
    return 1;
  }
}

/** Standard input's lines, trimmed, without the blank ones; a usage refusal when nothing is piped in. */
function stdinLines(io: CliIo, hint: string): string[] {
  // A terminal is not read: the command would wait for input it was never given.
  const read = io.stdin ?? ((): string | null => (process.stdin.isTTY === true ? null : readFileSync(0, "utf8")));
  let text: string | null;
  try {
    text = read();
  } catch {
    text = null;
  }
  if (text === null) throw new RelayKitError("usage", hint);
  return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
}

/** How the change reaches the VM: these commands write the file only. */
const PUSH_NEXT = "next: gray-assistant accounts push (seals the accounts, each with its proxy, to the VM)\n";

/** `proxies`, `proxies add [<url>] [--id <id>]`, `proxies remove <id>`: accounts.json's proxy list. Never a password. */
async function proxiesCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  const verb = args.positionals[1];
  if (verb === undefined) {
    assertFlags(args, ["config"]);
    return accountsFileCommand(args, io, "proxies", async (file, source) => {
      const proxies = file.listProxies(source);
      const { proxyText } = await import("./deliver.ts");
      io.stdout(`gray-assistant proxies: ${proxies.length} in accounts.json's list\n`);
      for (const proxy of proxies) {
        const login = proxy.username === null ? "no user" : `user ${proxy.username}, ${proxy.hasPassword ? "a password" : "no password"}`;
        io.stdout(`${proxy.id}  ${proxyText(proxy)}  (${login})  ${proxy.usedBy.length === 0 ? "no account names it" : `used by ${proxy.usedBy.join(", ")}`}\n`);
      }
      return {
        proxies: proxies.map((proxy) => ({ id: proxy.id, type: proxy.type, host: proxy.host, port: BigInt(proxy.port), username: proxy.username, has_password: proxy.hasPassword, used_by: [...proxy.usedBy] })),
      };
    });
  }
  if (verb === "add") {
    assertFlags(args, ["config", "id"]);
    if (args.positionals.length > 3) throw new RelayKitError("usage", "proxies add takes one URL as its argument; several go on standard input, one a line");
    const id = args.flags.get("id");
    const urls = args.positionals[2] !== undefined ? [args.positionals[2]] : stdinLines(io, "proxies add needs a proxy: gray-assistant proxies add <scheme://[user:password@]host:port>, or several on standard input, one a line");
    if (id !== undefined && urls.length !== 1) throw new RelayKitError("usage", "--id names one proxy: give it with one URL");
    return accountsFileCommand(args, io, "proxies add", async (file, source, relayId) => {
      const added = await file.addProxies(source, relayId, id === undefined ? urls : [{ url: urls[0] as string, id }]);
      for (const proxy of added) io.stdout(`gray-assistant proxies add: ${proxy.added ? `added ${proxy.id}` : `${proxy.id} is already in the list`}\n`);
      io.stdout("next: gray-assistant accounts proxy <account>... --proxy <id> (which accounts leave through it)\n");
      return { proxies: added.map((proxy) => ({ id: proxy.id, added: proxy.added })) };
    });
  }
  if (verb === "remove") {
    assertFlags(args, ["config"]);
    if (args.positionals.length !== 3) throw new RelayKitError("usage", "proxies remove takes the proxy's id: gray-assistant proxies remove <id>");
    const id = args.positionals[2] as string;
    return accountsFileCommand(args, io, "proxies remove", async (file, source, relayId) => {
      await file.removeProxy(source, relayId, id);
      io.stdout(`gray-assistant proxies remove: ${id} is no longer in accounts.json's list\n`);
      return { id };
    });
  }
  throw new RelayKitError("usage", "proxies takes no subcommand (the list), `add [<url>] [--id <id>]` or `remove <id>`");
}

/** `accounts proxy <account>... (--proxy <id> | --none)`: which entry of the list the accounts leave through. */
async function accountsProxyCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["config", "proxy", "none"]);
  const accounts = args.positionals.slice(2);
  const proxy = args.flags.get("proxy");
  if (accounts.length === 0 || (proxy === undefined) === !args.flags.has("none")) {
    throw new RelayKitError("usage", "gray-assistant accounts proxy <account>... (--proxy <id> | --none): the accounts, and the id of a proxy in accounts.json's list or --none");
  }
  return accountsFileCommand(args, io, "accounts proxy", async (file, source, relayId) => {
    const changed = await file.setAccountsProxy(source, relayId, accounts, proxy ?? null);
    const through = proxy === undefined ? "the VM's own address (no proxy)" : `proxy ${proxy}`;
    io.stdout(`gray-assistant accounts proxy: ${changed.length === 0 ? `nothing to change: the account(s) already leave through ${through}` : `${changed.join(", ")} now leave(s) through ${through}`}\n`);
    if (changed.length > 0) io.stdout(PUSH_NEXT);
    return { proxy: proxy ?? null, accounts, changed: [...changed] };
  });
}

/** What Gray's refusal of a signed change of accounts on Gray means, in a sentence; `own` has one command's own codes. */
function grayChangeRefusal(code: string, own: Readonly<Record<string, string>>): string {
  const mine = own[code];
  if (mine !== undefined) return mine;
  switch (code) {
    case "no_stack":
      return "this config has no stack section: an account's settings on Gray are for a deployment with a stack VM";
    case "unreachable":
      return "Gray did not answer; run the command again";
    case "lane_stack_relay_unknown":
    case "lane_stack_signature_invalid":
      return "Gray does not know this deployment by this key (pair it first: init --pair)";
    case "lane_stack_panel_view_future":
    case "lane_stack_panel_view_stale":
      return "this machine's clock is more than 5 minutes from Gray's; turn NTP on";
    default:
      return `Gray refused the change (${code})`;
  }
}

/** What Gray's refusal of a group change means, in a sentence. */
function groupRefusal(code: string): string {
  return grayChangeRefusal(code, {
    request_invalid: "an account id is not one Gray's panel knows, or the group's name is over 256 characters or has a line break",
    invalid_request: "Gray refused the group's name: 1 to 64 characters, no control characters",
  });
}

/**
 * `accounts group <account>... (--group <name> | --none)`: puts accounts in a group on Gray's panel, or in none
 * (`./account-group.ts`). A group is a name for the relay's people: it is kept on Gray, the VM never sees it, and
 * changing it restarts nothing. What the panel's Move to group does, signed with the relay key.
 */
async function accountsGroupCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["config", "group", "none"]);
  const accounts = args.positionals.slice(2);
  const group = args.flags.get("group");
  if (accounts.length === 0 || (group === undefined) === !args.flags.has("none")) {
    throw new RelayKitError("usage", "gray-assistant accounts group <account>... (--group <name> | --none): the accounts, and the group's name on Gray's panel or --none");
  }
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  const key = await buildKeyFromText(readPrivateFile(config.daemon.keyPath, "deployment key", MAX_KEY_BYTES));
  const { writeAccountGroup } = await import("./account-group.ts");
  const result = await writeAccountGroup({ config, seed: key.seed, nowMs: io.now(), random: io.random, accountIds: accounts, group: group ?? null, ...(io.grayPost === undefined ? {} : { post: io.grayPost }) });
  if (!result.ok) {
    io.stderr(`gray-assistant accounts group: ${groupRefusal(result.code)}\n`);
    printJson(io, { command: "accounts group", ok: false, relay_id: config.daemon.relayId, code: result.code });
    return 1;
  }
  const where = group === undefined ? "in no group" : `in the group ${group.trim()}`;
  if (result.grouped.length > 0) io.stdout(`gray-assistant accounts group: ${result.grouped.join(", ")} ${result.grouped.length === 1 ? "is" : "are"} ${where} on Gray\n`);
  // An account Gray has not adopted (not pushed yet, or its vendor has no model in relay-stack.json) has no group to be in.
  if (result.unknown.length > 0) io.stderr(`gray-assistant accounts group: Gray does not have ${result.unknown.join(", ")} yet (an account reaches Gray with accounts push): run accounts push, then this command again for ${result.unknown.length === 1 ? "it" : "them"}\n`);
  printJson(io, { command: "accounts group", ok: result.unknown.length === 0, relay_id: config.daemon.relayId, group: group === undefined ? null : group.trim(), accounts: [...result.grouped], unknown: [...result.unknown] });
  return result.unknown.length === 0 ? 0 : 1;
}

const SET_USAGE =
  "gray-assistant accounts set <account>... [--max-concurrency <n>] [--weight <n>] [--models <id,...> | --all-models]: the accounts, and at least one setting";

/** A setting's whole number from 1 to 4294967295 (the panel's range), or undefined when the option is not given. */
function settingNumber(args: ParsedArgs, name: string): number | undefined {
  const text = args.flags.get(name);
  if (text === undefined) return undefined;
  const value = parsePositiveInt(text, `--${name}`);
  if (value > 4_294_967_295n) throw new RelayKitError("usage", `--${name} is a whole number from 1 to 4294967295`);
  return Number(value);
}

/**
 * `accounts set <account>... [--max-concurrency <n>] [--weight <n>] [--models <id,...> | --all-models]` and
 * `accounts pause|resume <account>...` (`./account-settings.ts`): what the panel's Edit settings and Pause/Resume do,
 * signed with the relay key. These settings live on Gray only (the account file and the VM never carry them), so no
 * push follows; Gray gives the lane one new configuration for the change. `--all-models` is what a new account starts
 * with: every model the deployment's stack endpoints map for the accounts' vendor.
 */
async function accountsSettingsCommand(args: ParsedArgs, io: CliIo, sub: "set" | "pause" | "resume"): Promise<number> {
  const command = `accounts ${sub}`;
  assertFlags(args, sub === "set" ? ["config", "max-concurrency", "weight", "models", "all-models"] : ["config"]);
  const accounts = args.positionals.slice(2);
  let change: import("./account-settings.ts").AccountSettingsChange = { paused: sub === "pause" };
  if (sub === "set") {
    const listed = args.flags.get("models")?.split(",").map((model) => model.trim()).filter((model) => model !== "");
    if (listed !== undefined && args.flags.has("all-models")) throw new RelayKitError("usage", "--models and --all-models are two ways to say the models: give one");
    if (listed !== undefined && listed.length === 0) throw new RelayKitError("usage", "--models names at least one model ID, separated by commas (--all-models: every model of the accounts' vendor)");
    const weight = settingNumber(args, "weight");
    const concurrency = settingNumber(args, "max-concurrency");
    change = {
      ...(listed !== undefined ? { models: listed } : args.flags.has("all-models") ? { models: "*" as const } : {}),
      ...(weight === undefined ? {} : { weight }),
      ...(concurrency === undefined ? {} : { max_concurrency: concurrency }),
    };
    if (Object.keys(change).length === 0) throw new RelayKitError("usage", SET_USAGE);
  }
  if (accounts.length === 0) throw new RelayKitError("usage", sub === "set" ? SET_USAGE : `gray-assistant ${command} <account>...: the accounts' ids on Gray's panel`);
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  const key = await buildKeyFromText(readPrivateFile(config.daemon.keyPath, "deployment key", MAX_KEY_BYTES));
  const { writeAccountSettings } = await import("./account-settings.ts");
  const result = await writeAccountSettings({ config, seed: key.seed, nowMs: io.now(), random: io.random, accountIds: accounts, change, ...(io.grayPost === undefined ? {} : { post: io.grayPost }) });
  if (!result.ok) {
    const refusal = grayChangeRefusal(result.code, {
      request_invalid: "an account id is not one Gray's panel knows, or a model ID is not one (a letter or digit, then letters, digits and . _ : @ + / -)",
      invalid_request: "Gray refused the change: a model ID twice or outside its rule, or --all-models for a vendor none of your stack endpoints maps a model of yet",
      lane_stack_accounts_vendor_mixed: "the accounts are of more than one vendor, and a model ID is one vendor's: set the models of one vendor's accounts at a time",
    });
    io.stderr(`gray-assistant ${command}: ${refusal}\n`);
    printJson(io, { command, ok: false, relay_id: config.daemon.relayId, code: result.code });
    return 1;
  }
  for (const a of result.accounts) {
    const models = a.models.length === 0 ? "no models" : `models ${a.models.join(", ")}`;
    io.stdout(`gray-assistant ${command}: ${a.account_id} on Gray: ${a.status}, ${a.max_concurrency} at once, weight ${a.weight}, ${models}\n`);
  }
  // An account Gray has not adopted (not pushed yet, or its vendor has no model in relay-stack.json) has no settings on Gray yet.
  if (result.unknown.length > 0) io.stderr(`gray-assistant ${command}: Gray does not have ${result.unknown.join(", ")} yet (an account reaches Gray with accounts push): run accounts push, then this command again for ${result.unknown.length === 1 ? "it" : "them"}\n`);
  printJson(io, {
    command,
    ok: result.unknown.length === 0,
    relay_id: config.daemon.relayId,
    accounts: result.accounts.map((a) => ({ account_id: a.account_id, status: a.status, max_concurrency: BigInt(a.max_concurrency), weight: BigInt(a.weight), models: [...a.models] })),
    unknown: [...result.unknown],
  });
  return result.unknown.length === 0 ? 0 : 1;
}

/** What a test's failure says: the vendor's answer, or why the VM made no call. */
function testFailureText(t: import("./account-test.ts").AccountTest): string {
  const answer = t.status === null ? null : `the vendor answered ${t.status}${t.class !== null && t.class !== "ok" ? ` (${t.class.replaceAll("_", " ")}${t.vendor_code !== null ? `, ${t.vendor_code}` : ""})` : ""}`;
  return [t.code === null ? null : t.code.replaceAll("_", " "), answer].filter((part) => part !== null).join(": ") || "failed";
}

/**
 * `accounts test <account> [--model <id>] [--no-wait] [--timeout <s>]` and `accounts test <account> --test <id>`
 * (`./account-test.ts`): what the panel's Test does, signed with the relay key. Gray queues the test and its VM makes the
 * call; the command waits for the answer (or with --no-wait prints the test's id, which --test reads later). A pass ends
 * the tested model's rests, so an account held on one model is lifted by a test of that model.
 */
async function accountsTestCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  const command = "accounts test";
  assertFlags(args, ["config", "model", "test", "no-wait", "timeout"]);
  const usage = "gray-assistant accounts test <account> [--model <id>] [--no-wait] [--timeout <s>], or --test <test id>: one account's id on Gray's panel";
  if (args.positionals.length !== 3) throw new RelayKitError("usage", usage);
  const account = args.positionals[2] as string;
  const model = args.flags.get("model")?.trim();
  const testId = args.flags.get("test")?.trim();
  if (model === "") throw new RelayKitError("usage", "--model names one of the account's upstream model IDs");
  if (testId !== undefined && (model !== undefined || args.flags.has("timeout"))) throw new RelayKitError("usage", "--test reads a test queued before: it takes no --model or --timeout");
  if (testId !== undefined && !/^[0-9a-f]{32}$/.test(testId)) throw new RelayKitError("usage", "--test is the test's id: 32 hex digits, as a test with --no-wait printed it");
  const timeout = args.flags.get("timeout");
  if (timeout !== undefined && !/^[1-9][0-9]{0,5}$/.test(timeout)) throw new RelayKitError("usage", "--timeout is whole seconds");
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  const key = await buildKeyFromText(readPrivateFile(config.daemon.keyPath, "deployment key", MAX_KEY_BYTES));
  const { runAccountTest } = await import("./account-test.ts");
  const wait = testId === undefined && !args.flags.has("no-wait");
  const result = await runAccountTest({
    config,
    seed: key.seed,
    now: io.now,
    random: io.random,
    sleep: io.sleep,
    accountId: account,
    model,
    testId,
    wait,
    ...(timeout === undefined ? {} : { timeoutMs: Number(timeout) * 1000 }),
    ...(io.grayPost === undefined ? {} : { post: io.grayPost }),
    onQueued: (t) => {
      if (testId === undefined) io.stdout(`gray-assistant ${command}: testing ${t.account_id} on ${t.model} from the VM (test ${t.test_id})${wait ? "; waiting for its answer" : ""}\n`);
    },
  });
  if (!result.ok) {
    const refusal = grayChangeRefusal(result.code, {
      request_invalid: "the account id or the model ID is not one Gray's panel takes (a model ID: a letter or digit, then letters, digits and . _ : @ + / -)",
      invalid_request: `${model ?? "the model"} is not one of ${account}'s models on Gray: name one of them with --model (the panel's account details list them), or give the account the model first (accounts set ${account} --models <id,...>)`,
      lane_stack_account_unknown: `Gray does not have ${account} yet (an account reaches Gray with accounts push): run accounts push, then test it`,
      lane_stack_account_no_model: `${account} has no model on Gray, so there is nothing to test: give it one (accounts set ${account} --models <id,...>)`,
      lane_stack_test_too_soon: `${account} was tested less than a minute ago: wait for that test's answer (on the panel, or --test <id>), then test again`,
      lane_stack_tests_full: "64 tests wait for your VM: wait for their answers, then test again",
      lane_stack_test_unknown: `Gray has no test ${testId ?? ""} of ${account}`,
    });
    io.stderr(`gray-assistant ${command}: ${refusal}\n`);
    printJson(io, { command, ok: false, relay_id: config.daemon.relayId, account_id: account, code: result.code });
    return 1;
  }
  const t = result.test;
  const passed = t.state === "answered" && t.outcome === "ok";
  if (t.state === "pending") {
    if (wait) io.stderr(`gray-assistant ${command}: the VM has not answered test ${t.test_id} yet; read it later: gray-assistant accounts test ${t.account_id} --test ${t.test_id}\n`);
    else if (testId !== undefined) io.stdout(`gray-assistant ${command}: test ${t.test_id} of ${t.account_id} on ${t.model} waits for the VM\n`);
  } else if (t.state === "expired") {
    io.stderr(`gray-assistant ${command}: the VM did not answer test ${t.test_id} in time, so it ran no call: check that the VM serves (gray-assistant doctor), then test again\n`);
  } else if (passed) {
    const timing = [t.first_token_ms === null ? null : `first token ${t.first_token_ms} ms`, t.total_ms === null ? null : `${t.total_ms} ms in all`].filter((part) => part !== null).join(", ");
    const ended = (t.cleared ?? 0) > 0 ? `; it ended ${t.cleared} ${t.cleared === 1 ? "rest" : "rests"} of ${t.account_id} on ${t.model} or across the account` : "";
    io.stdout(`gray-assistant ${command}: ${t.account_id} on ${t.model} passed${timing === "" ? "" : ` (${timing})`}${ended}\n`);
  } else {
    io.stderr(`gray-assistant ${command}: ${t.account_id} on ${t.model} failed: ${testFailureText(t)}\n`);
  }
  printJson(io, {
    command,
    ok: passed || (t.state === "pending" && !wait),
    relay_id: config.daemon.relayId,
    account_id: t.account_id,
    model: t.model,
    test_id: t.test_id,
    state: t.state,
    outcome: t.outcome,
    code: t.code,
    status: t.status === null ? null : BigInt(t.status),
    class: t.class,
    cleared: t.cleared === null ? null : BigInt(t.cleared),
  });
  return passed || (t.state === "pending" && !wait) ? 0 : 1;
}

/** `accounts add --vendor <vendor> [--proxy <id>] [--id-prefix <text>]`: one API-key account per key on standard input. */
async function accountsAddCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["config", "vendor", "proxy", "id-prefix"]);
  // A key is never an argument: it would stay in the shell's history and show in the process list.
  if (args.positionals.length !== 2) throw new RelayKitError("usage", "accounts add takes no argument: the API keys go on standard input, one a line, never on the command line");
  const vendor = requiredFlag(args, "vendor");
  const keys = stdinLines(io, "accounts add reads the API keys from standard input, one a line: gray-assistant accounts add --vendor <vendor> < keys.txt (in the kit's container: docker compose run --rm --no-deps -T agent accounts add --vendor <vendor> < keys.txt)");
  const proxy = args.flags.get("proxy") ?? null;
  return accountsFileCommand(args, io, "accounts add", async (file, source, relayId) => {
    const ids = await file.addKeyAccounts(source, relayId, { vendor: vendor as Vendor, keys, proxyId: proxy, idPrefix: args.flags.get("id-prefix") ?? null });
    io.stdout(`gray-assistant accounts add: added ${ids.length} ${vendor} account(s) to accounts.json${proxy === null ? "" : `, leaving through proxy ${proxy}`}: ${ids.join(", ")}\n`);
    io.stdout(PUSH_NEXT);
    return { vendor, proxy, accounts: [...ids] };
  });
}

// ---------------------------------------------------------------------------------------------
// messages
// ---------------------------------------------------------------------------------------------

/** `messages [--seen]` (`./messages.ts`): Gray's unread messages for the relay, read with the relay key. */
async function messagesCliCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["config", "seen"]);
  assertPositionals(args, 1);
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const { messagesCommand } = await import("./messages.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  if (config.daemon.stack === null) throw new RelayKitError("usage", `the config has no \`stack\` section: \`${agentCli()} messages\` reads Gray's messages for a deployment (stack.report_origin)`);
  const key = await buildKeyFromText(readPrivateFile(config.daemon.keyPath, "deployment key", MAX_KEY_BYTES));
  return messagesCommand({ config, seed: key.seed, nowMs: io.now(), io, seen: args.flags.has("seen"), ...(io.messagesPost === undefined ? {} : { post: io.messagesPost }) });
}

/**
 * Run a command, then say on stderr when Gray has unread messages for the relay (`unreadMessagesNote`): whoever runs
 * any everyday command learns Gray has something to say. One short request after the command's own output; nothing is
 * printed when it fails or nothing is unread, and the command's exit code is its own.
 */
async function withMessagesNote(args: ParsedArgs, io: CliIo, run: () => Promise<number>): Promise<number> {
  const code = await run();
  try {
    const { loadRelayConfigFile } = await import("./config-file.ts");
    const { unreadMessagesNote } = await import("./messages.ts");
    const config = loadRelayConfigFile(configPathOf(args));
    if (config.daemon.stack !== null) {
      const key = await buildKeyFromText(readPrivateFile(config.daemon.keyPath, "deployment key", MAX_KEY_BYTES));
      const note = await unreadMessagesNote({ config, seed: key.seed, nowMs: io.now(), ...(io.messagesPost === undefined ? {} : { post: io.messagesPost }) });
      if (note !== null) io.stderr(`gray-assistant: ${note}\n`);
    }
  } catch {
    // The note is a courtesy: a config or key that does not read is the command's own to report.
  }
  return code;
}

// ---------------------------------------------------------------------------------------------
// source check
// ---------------------------------------------------------------------------------------------

async function sourceCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  if (args.positionals[1] !== "check") throw new RelayKitError("usage", "gray-assistant source check [--config <config>]");
  assertFlags(args, ["config"]);
  assertPositionals(args, 2);
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const { checkSourceContract } = await import("./source/config.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  const report = await checkSourceContract(config.source);
  for (const line of report.lines) io.stdout(`${line.status.toUpperCase().padEnd(4)} ${line.id}: ${line.message}\n`);
  printJson(io, { command: "source check", ok: report.ok, lines: report.lines.map((line) => ({ id: line.id, status: line.status, message: line.message })) });
  return report.ok ? 0 : 1;
}

// ---------------------------------------------------------------------------------------------
// doctor
// ---------------------------------------------------------------------------------------------

async function doctorCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["config", "ca", "verifier-module", "now"]);
  assertPositionals(args, 1);
  const nowMs = args.flags.has("now") ? Number(parseU64(args.flags.get("now") as string, "--now") * 1000n) : io.now();
  const { doctorReportValue, runDoctor } = await import("./doctor.ts");
  const report = await runDoctor({
    configPath: configPathOf(args),
    nowMs,
    ...(io.kitMount === undefined ? {} : { kitMount: io.kitMount }),
    ...(args.flags.has("ca") ? { ca: readFileText(args.flags.get("ca") as string, "CA certificate", 1024 * 1024) } : {}),
    ...(args.flags.has("verifier-module") ? { verifierModule: args.flags.get("verifier-module") as string } : {}),
  });
  for (const line of report.lines) io.stdout(`${line.status.toUpperCase().padEnd(4)} ${line.id}: ${line.message}\n`);
  printJson(io, doctorReportValue(report) as JsonObject);
  return report.ok ? 0 : 1;
}

// ---------------------------------------------------------------------------------------------
// reading JSON values
// ---------------------------------------------------------------------------------------------

function objectOf(value: unknown): JsonObject | null {
  return isObject(value as never) ? (value as JsonObject) : null;
}

function arrayOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function numeric(value: unknown): number | null {
  return typeof value === "number" ? value : typeof value === "bigint" ? Number(value) : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

// ---------------------------------------------------------------------------------------------
// login
// ---------------------------------------------------------------------------------------------

/**
 * `login <account>` (docs/design/relay-sign-in-in-vm.md): the sign-in inside the VM. With `--vendor` the account is
 * first written to the file source as a `sign_in` account (with `--proxy`, leaving through that proxy) and sealed, as
 * `accounts push` seals it, so one command adds a subscription and signs it in.
 */
async function loginCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  if (args.positionals[1] === undefined) throw new RelayKitError("usage", "login needs an account id (gray-assistant login <account>)");
  assertFlags(args, ["config", "vendor", "proxy"]);
  assertPositionals(args, 2);
  const vendor = args.flags.get("vendor");
  if (vendor === undefined) {
    if (args.flags.has("proxy")) throw new RelayKitError("usage", "--proxy goes with --vendor: gray-assistant login <account> --vendor <anthropic|chatgpt_codex> --proxy <url> adds the account with its proxy, seals it and signs it in");
    return loginVmCommand(args, io);
  }
  const sealed = await loginAddAccount(args, io, vendor);
  return sealed !== 0 ? sealed : loginVmCommand(args, io);
}

/** Why `login --vendor` did not write the account, in words; a refusal names a field and a closed code, never a value. */
function signInAccountRefusal(code: string, field: string | null, detail: string | null, accountId: string): string {
  if (field === "vendor") return "--vendor is anthropic or chatgpt_codex: the vendors an account signs in for";
  if (field === "proxy" && code === "unknown") return `--proxy is a URL: socks5://<user>:<password>@<host>:<port>, or the id of a proxy in accounts.json's list; the text given is not a URL, and the list has no proxy of that id (\`${agentCli()} proxies\` lists them)`;
  if (field === "proxy") return "--proxy is a URL: socks5://<user>:<password>@<host>:<port> (socks5, socks5h, http or https; a SOCKS URL names its port, and a password comes with a user name), or the id of a proxy in accounts.json's list";
  if (field === "account_id" && code === "taken") return `accounts.json already lists ${accountId} as another account (another vendor, or one with a key or a token): pick another id for this account`;
  if (field === "account_id") return "the account id is 1 to 128 letters, digits, `.`, `_`, `:` or `-`";
  if (code === "source_read_only") return "accounts.json cannot be written where the source reads it (its folder is not writable by gray-assistant)";
  if (code === "source_unreadable") return `accounts.json does not read as the source reads it; put it right first (\`${agentCli()} doctor\` names the member)`;
  return `accounts.json was not changed (${code}${detail === null ? "" : `: ${detail}`})`;
}

/** `login <account> --vendor <vendor> [--proxy <url>]`, before the sign-in: the account in the file source, then sealed. */
async function loginAddAccount(args: ParsedArgs, io: CliIo, vendor: string): Promise<number> {
  const accountId = args.positionals[1] as string;
  const { checkLoginAccountId } = await import("./login-vm.ts");
  checkLoginAccountId(accountId);
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  if (config.source.kind !== "file") {
    throw new RelayKitError(
      "usage",
      `--vendor adds the account to accounts.json, and your accounts come from your own software (source.kind "${config.source.kind}"): list ${accountId} there with "credential_type": "sign_in", run gray-assistant accounts push, then gray-assistant login ${accountId}`,
    );
  }
  const { ensureSignInAccount } = await import("./ui/accounts-file.ts");
  const { UiRefusal } = await import("./ui/refusal.ts");
  const { addAndSeal, refusalOf } = await import("./login-add.ts");
  const configFlag = args.flags.get("config");
  const flags = new Map(configFlag === undefined ? [] : [["config", configFlag] as const]);
  // One of the two delivery commands, as its own command line would run it; its output goes on, and its last line is read.
  const command = async (action: "accounts" | "deliver"): Promise<{ code: number; refusal: string | null }> => {
    const lines: string[] = [];
    const tee: CliIo = { ...io, stdout: (line) => (lines.push(line), io.stdout(line)) };
    const code = await deliverCli({ ...args, positionals: action === "accounts" ? ["accounts", "push"] : ["deliver"], flags, multiFlags: new Map() }, tee, action, null);
    return { code, refusal: code === 0 ? null : refusalOf(lines) };
  };
  return addAndSeal(
    accountId,
    vendor,
    {
      ensure: async () => {
        try {
          return await ensureSignInAccount(config.source, config.daemon.relayId, { accountId, vendor: vendor as Vendor, proxy: args.flags.get("proxy") ?? null });
        } catch (error) {
          if (error instanceof UiRefusal) throw new RelayKitError("usage", signInAccountRefusal(error.code, error.field, error.detail, accountId));
          throw error;
        }
      },
      push: () => command("accounts"),
      deliver: () => command("deliver"),
    },
    io,
  );
}

/** `login <account>`: the sign-in inside the relay's stack VM (`./login-vm.ts`). */
async function loginVmCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  const accountId = args.positionals[1] as string;
  const { checkLoginAccountId, loginVm } = await import("./login-vm.ts");
  checkLoginAccountId(accountId);
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  const key = await buildKeyFromText(readPrivateFile(config.daemon.keyPath, "deployment key", MAX_KEY_BYTES));
  const { createInterface } = await import("node:readline");
  return loginVm({
    config,
    seed: key.seed,
    accountId,
    io: {
      stdout: io.stdout,
      stderr: io.stderr,
      now: io.now,
      sleep: io.sleep,
      random: io.random,
      readLines: (onLine) => {
        const lines = createInterface({ input: process.stdin, terminal: false });
        lines.on("line", onLine);
        return () => lines.close();
      },
      onCancel: (onCancel) => {
        // SIGTERM too: in the kit's container the command is PID 1, which ignores a signal it has no handler for, so a
        // `docker stop` (or a compose client that went away) left the sign-in open until its session expired.
        process.on("SIGINT", onCancel);
        process.on("SIGHUP", onCancel);
        process.on("SIGTERM", onCancel);
        return () => {
          process.off("SIGINT", onCancel);
          process.off("SIGHUP", onCancel);
          process.off("SIGTERM", onCancel);
        };
      },
    },
  });
}

// ---------------------------------------------------------------------------------------------
// ui | ui link
// ---------------------------------------------------------------------------------------------

/** `--port`, when given; the page otherwise takes the config's `ui.listen.port`, else its default. */
function uiPortFlag(args: ParsedArgs): number | undefined {
  if (!args.flags.has("port")) return undefined;
  const text = args.flags.get("port") as string;
  if (!/^\d{1,5}$/.test(text) || Number(text) > 65_535) throw new RelayKitError("usage", "--port must be a TCP port (0-65535)");
  return Number(text);
}

/** How to open the page: the link, the code alone, the tunnel. The code is printed to this terminal only. */
function printUiLink(io: CliIo, link: { readonly url: string; readonly code: string }, port: number): void {
  io.stdout("Open this link in your browser to sign in (it works once, within 10 minutes):\n");
  io.stdout(`  ${link.url}\n`);
  io.stdout(`Or paste this code into the page's sign-in box: ${link.code}\n`);
  io.stdout(`From another machine, forward the port first: ssh -L ${port}:127.0.0.1:${port} <this host>\n`);
}

async function uiCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  if (args.positionals[1] === "link") {
    const { DEFAULT_UI_PORT } = await import("./ui/server.ts");
    assertFlags(args, ["config", "port"]);
    assertPositionals(args, 2);
    const { loadRelayConfigFile } = await import("./config-file.ts");
    const { mintUiLink, uiLinksDirectory } = await import("./ui/session.ts");
    const config = loadRelayConfigFile(configPathOf(args));
    if ((config.daemon.ui?.origin ?? null) !== null) {
      throw new RelayKitError("usage", `this deployment's page is the operators' page on ui.origin, signed in to with a passkey: \`${agentCli()} ui enroll\` makes the link that adds one`);
    }
    const port = uiPortFlag(args) ?? config.daemon.ui?.port ?? DEFAULT_UI_PORT;
    const link = mintUiLink(uiLinksDirectory(config.daemon.stateFile), io.now(), io.random);
    io.stdout(`gray-assistant ui link: for ${config.daemon.relayId}'s page on http://127.0.0.1:${port}\n`);
    printUiLink(io, { url: `http://127.0.0.1:${port}/ui/session/${link.code}`, code: link.code }, port);
    printJson(io, { command: "ui link", relay_id: config.daemon.relayId, port: BigInt(port), expires_at_ms: BigInt(link.expiresAtMs) });
    return 0;
  }
  if (args.positionals[1] === "enroll") return uiEnrollCommand(args, io);
  if (args.positionals[1] === "passkeys") return uiPasskeysCommand(args, io);
  assertFlags(args, ["config", "port", "host", "ca", "verifier-module", "service"]);
  assertPositionals(args, 1);
  // A page that stays up (the kit's `page` service): what it prints is kept as the container's log, so it prints no
  // one-time link. `ui link` and `ui enroll` make one in the terminal of the person who asks.
  const service = args.flags.has("service");
  const host = args.flags.get("host");
  // An address literal only (node:net isIP); a name would resolve to who knows what.
  if (host !== undefined && isIP(host) === 0) throw new RelayKitError("usage", "--host must be an IP address, such as 0.0.0.0 in the kit's container");
  const { startRelayUi } = await import("./ui/server.ts");
  const configPath = configPathOf(args);
  const port = uiPortFlag(args);
  let resolveStop: () => void = () => undefined;
  const stopped = new Promise<void>((resolve) => {
    resolveStop = resolve;
  });
  const onSignal = (): void => resolveStop();
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  void io.stopped?.then(resolveStop);
  let running;
  try {
    running = await startRelayUi({
      configPath,
      ...(port === undefined ? {} : { port }),
      ...(host === undefined ? {} : { host }),
      ...(args.flags.has("ca") ? { ca: readFileText(args.flags.get("ca") as string, "CA certificate", 1024 * 1024) } : {}),
      ...(args.flags.has("verifier-module") ? { verifierModule: args.flags.get("verifier-module") as string } : {}),
      io: { stdout: io.stdout, stderr: io.stderr, now: io.now },
      random: io.random,
      sleep: io.sleep,
      ...uiOperations(args, io),
    });
  } catch (error) {
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
    throw error;
  }
  if (running.mode === "public") {
    // The operators' page: the relay's own address in front of this listener, passkeys only.
    io.stdout(`gray-assistant ui: ${running.config.daemon.relayId}'s page for your operators on ${running.url} (your TLS proxy forwards that address to port ${running.port} here)\n`);
    const { passkeysPath, readPasskeys } = await import("./ui/passkeys.ts");
    const enrolled = readPasskeys(passkeysPath(running.config.daemon.stateFile), io.random).passkeys.length;
    if (enrolled === 0 && !service) {
      const link = running.mintEnrollLink();
      io.stdout("No one has a passkey for it yet. Open this link to add yours (it works once, within 15 minutes):\n");
      io.stdout(`  ${link.url}\n`);
    }
    io.stdout(`${enrolled === 0 && service ? "No one has a passkey for it yet. The link that adds one" : "A passkey for another person"}: gray-assistant ui enroll${configArgumentFor(running.config.path)}\n`);
    // Gray learns the page's address from a delivery's status, never from this start: a status also says what the
    // source lists now, and Gray follows that (an account's proxy), which only a delivery then seals to the VM.
    printJson(io, { command: "ui", relay_id: running.config.daemon.relayId, mode: "public", url: running.url, port: BigInt(running.port), passkeys: BigInt(enrolled) });
  } else {
    io.stdout(`gray-assistant ui: ${running.config.daemon.relayId}'s page on ${running.url} (this machine only)\n`);
    const linkCommand = `gray-assistant ui link${configArgumentFor(running.config.path)}${port === undefined ? "" : ` --port ${running.port}`}`;
    if (service) {
      io.stdout(`A one-time link to sign in: ${linkCommand}\n`);
    } else {
      printUiLink(io, running.mintLink(), running.port);
      io.stdout(`Another link later: ${linkCommand}\n`);
    }
    printJson(io, { command: "ui", relay_id: running.config.daemon.relayId, url: running.url, port: BigInt(running.port) });
  }
  await stopped;
  await running.stop();
  io.stdout("gray-assistant ui: stopped\n");
  return 0;
}

/**
 * What the page does for an operator beyond editing the account file (docs/design/relay-operator-page.md section 7),
 * each the command's own function with this config and the relay key: the sign-in is `login <account>`'s, the push is
 * `accounts push`'s, and Gray's view of the accounts is the signed panel-view read. The config and the key are read
 * at each use, so a `config set` between two of them holds.
 */
function uiOperations(args: ParsedArgs, io: CliIo): Pick<import("./ui/server.ts").RelayUiOptions, "signIn" | "push" | "panelView" | "accountEarnings" | "setGroup"> {
  const loaded = async () => {
    const { loadRelayConfigFile } = await import("./config-file.ts");
    const config = loadRelayConfigFile(configPathOf(args));
    const key = await buildKeyFromText(readPrivateFile(config.daemon.keyPath, "deployment key", MAX_KEY_BYTES));
    return { config, seed: key.seed };
  };
  return {
    signIn: async (accountId, terminal, onEvent) => {
      const { config, seed } = await loaded();
      const { loginVm } = await import("./login-vm.ts");
      // No local listener: the operator's browser is on their own machine, so its return is pasted into the page.
      return loginVm({ config, seed, accountId, io: terminal, onEvent, listen: async () => null });
    },
    push: async () => {
      const { config, seed } = await loaded();
      const chain = await requireChainContext(args, "accounts push", io);
      const { deliverCommand } = await import("./deliver.ts");
      let stdout = "";
      let stderr = "";
      const exit = await deliverCommand({
        config,
        chain,
        seed,
        io: { stdout: (line) => (stdout += line), stderr: (line) => (stderr += line), now: io.now, random: io.random, sleep: io.sleep },
        action: "accounts",
        image: null,
        wait: true,
      });
      return { exit, stdout, stderr };
    },
    panelView: async () => {
      const { config, seed } = await loaded();
      const { readPanelView } = await import("./panel-view.ts");
      const read = await readPanelView({ config, seed, nowMs: io.now(), random: io.random, ...(io.grayPost === undefined ? {} : { post: io.grayPost }) });
      return read.ok ? ({ accounts: read.view.accounts, health: read.view.health } as unknown as import("@gray/json").SerdeValue) : null;
    },
    accountEarnings: async (range) => {
      const { config, seed } = await loaded();
      const { readAccountEarnings } = await import("./account-earnings.ts");
      const read = await readAccountEarnings({ config, seed, nowMs: io.now(), random: io.random, range, ...(io.grayPost === undefined ? {} : { post: io.grayPost }) });
      return read.ok ? (read.report as unknown as import("@gray/json").SerdeValue) : null;
    },
    setGroup: async (accountIds, group) => {
      const { config, seed } = await loaded();
      const { writeAccountGroup } = await import("./account-group.ts");
      const written = await writeAccountGroup({ config, seed, nowMs: io.now(), random: io.random, accountIds, group, ...(io.grayPost === undefined ? {} : { post: io.grayPost }) });
      return written.ok ? { grouped: written.grouped, unknown: written.unknown } : null;
    },
  };
}

/**
 * `gray-assistant ui enroll`: a one-time link (15 minutes) that adds one person's passkey to the operators' page, the
 * one the config names with `ui.origin`. Printed to this terminal only: give it to that person, and to no one else.
 */
async function uiEnrollCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["config"]);
  assertPositionals(args, 2);
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  const origin = config.daemon.ui?.origin ?? null;
  if (origin === null) {
    throw new RelayKitError("usage", "a passkey is for the operators' page, and this config names no address for it: set ui.origin (an https address of yours that your TLS proxy forwards to this host's port 7470), then `docker compose up -d page`");
  }
  const { mintUiEnrollLink } = await import("./ui/server.ts");
  const link = mintUiEnrollLink(config.daemon.stateFile, origin, io.now(), io.random);
  io.stdout(`gray-assistant ui enroll: a passkey for ${config.daemon.relayId}'s page on ${origin}\n`);
  io.stdout("Give this link to the one person it is for; they open it and their browser makes the passkey (it works once, within 15 minutes):\n");
  io.stdout(`  ${link.url}\n`);
  printJson(io, { command: "ui enroll", relay_id: config.daemon.relayId, origin, expires_at_ms: BigInt(link.expiresAtMs) });
  return 0;
}

/** `gray-assistant ui passkeys [revoke <id>]`: who has a passkey for the operators' page, and taking one away. */
async function uiPasskeysCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["config"]);
  const verb = args.positionals[2];
  if (verb !== undefined && verb !== "list" && verb !== "revoke") throw new RelayKitError("usage", "ui passkeys lists them; `ui passkeys revoke <id>` takes one away");
  assertPositionals(args, verb === "revoke" ? 4 : verb === undefined ? 2 : 3);
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  const { passkeyByPrefix, passkeysPath, readPasskeys, updatePasskeys } = await import("./ui/passkeys.ts");
  const path = passkeysPath(config.daemon.stateFile);
  if (verb === "revoke") {
    // A session signed in with it ends at its next request: the page checks every request's passkey against this file.
    const removed = await updatePasskeys(path, io.random, (store) => {
      const passkey = passkeyByPrefix(store, args.positionals[3] as string);
      return { store: { userId: store.userId, passkeys: store.passkeys.filter((other) => other.id !== passkey.id) }, result: passkey };
    });
    io.stdout(`gray-assistant ui passkeys: revoked ${removed.label} (${removed.id.slice(0, 12)})\n`);
    printJson(io, { command: "ui passkeys revoke", relay_id: config.daemon.relayId, id: removed.id, label: removed.label });
    return 0;
  }
  const passkeys = readPasskeys(path, io.random).passkeys;
  if (passkeys.length === 0) io.stdout(`gray-assistant ui passkeys: no one has a passkey yet; \`${agentCli()} ui enroll\` makes the link that adds one\n`);
  for (const passkey of passkeys) {
    const used = passkey.last_used_at_ms === null ? "never used" : `last used ${new Date(passkey.last_used_at_ms).toISOString()}`;
    io.stdout(`${passkey.id.slice(0, 12)}  ${passkey.label}  (${passkey.rp_id}; added ${new Date(passkey.created_at_ms).toISOString()}; ${used})\n`);
  }
  printJson(io, {
    command: "ui passkeys",
    relay_id: config.daemon.relayId,
    passkeys: passkeys.map((passkey) => ({ id: passkey.id, label: passkey.label, host: passkey.rp_id, created_at_ms: BigInt(passkey.created_at_ms), last_used_at_ms: passkey.last_used_at_ms === null ? null : BigInt(passkey.last_used_at_ms) })),
  });
  return 0;
}

// ---------------------------------------------------------------------------------------------
// stack
// ---------------------------------------------------------------------------------------------

/** S53 / P0-16: the relay's own image rollout, rollback, restart, explicit image confirmation, and where its stack app stands. */
async function stackCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  const verb = args.positionals[1];
  if (verb === "images") return stackImagesCommand(args, io);
  if (verb !== "rollout" && verb !== "rollback" && verb !== "restart" && verb !== "status") {
    throw new RelayKitError("usage", "stack needs the `rollout <image>`, `rollback`, `restart`, `images [list | confirm <image>]` or `status` subcommand");
  }
  assertFlags(
    args,
    verb === "status"
      ? ["config"]
      : verb === "rollout"
        ? ["config", "no-wait", "timeout", "standard", "conformance-report"]
        : ["config", "no-wait", "timeout", "standard"],
  );
  assertPositionals(args, verb === "rollout" ? 3 : 2);
  // A rollout or rollback is a new designation in a boot box, then the restart (P4b); a restart is accepted on the new
  // boot's own attestation.
  if (verb !== "status") return deliverCli(args, io, verb, verb === "rollout" ? (args.positionals[2] as string) : null);
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const { stackStatus } = await import("./stack.ts");
  return stackStatus({ config: loadRelayConfigFile(configPathOf(args)), seed: new Uint8Array(32), io, wait: false });
}

/**
 * P0-16: `gray-assistant stack images [list | confirm <registry/repo@sha256:...>]`.
 * Non-interactive, no `--yes`, writes only to writable `control.json` beside `state_file`.
 */
async function stackImagesCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["config"]);
  const action = args.positionals[2];
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const { imageConfirmCommand, stackImagesConfirm, stackImagesList } = await import("./stack-images.ts");
  if (action === undefined || action === "list") {
    assertPositionals(args, action === undefined ? 2 : 3);
    return stackImagesList({ config: loadRelayConfigFile(configPathOf(args)), io });
  }
  if (action === "confirm") {
    if (args.positionals.length !== 4) {
      throw new RelayKitError(
        "usage",
        `stack images confirm takes one pinned image digest obtained from your own registry or CI: ${imageConfirmCommand()}`,
      );
    }
    return stackImagesConfirm({ config: loadRelayConfigFile(configPathOf(args)), image: args.positionals[3] as string, io });
  }
  throw new RelayKitError("usage", `stack images takes \`list\` or \`confirm <registry>/<repository>@sha256:<64 hex>\`: ${imageConfirmCommand()}`);
}

/**
 * The deliveries (P4b, `./deliver.ts`): `deliver`, `accounts push`, `registry set`, and `stack rollout|rollback|restart`. Each attests the VM, checks the relay's contract from two RPCs, seals what it
 * sends to the attested boot, and asks Gray for the restart when the VM's receipt says one is needed.
 */
async function deliverCli(args: ParsedArgs, io: CliIo, action: "deliver" | "accounts" | "registry" | "rollout" | "rollback" | "restart", image: string | null): Promise<number> {
  // Every delivery waits now: for the restart, and for a VM that is not the serving one yet (`vault_not_serving`).
  const allowed =
    action === "rollout"
      ? ["config", "no-wait", "timeout", "standard", "conformance-report"]
      : action === "deliver" || action === "rollback" || action === "restart"
        ? ["config", "no-wait", "timeout", "standard"]
        : ["config", "no-wait", "timeout"];
  assertFlags(args, allowed);
  assertPositionals(args, action === "deliver" ? 1 : action === "rollout" ? 3 : 2);
  const command = action === "deliver" ? "deliver" : action === "accounts" ? "accounts push" : action === "registry" ? "registry set" : `stack ${action}`;
  const chain = await requireChainContext(args, command, io);
  const timeout = args.flags.get("timeout");
  if (timeout !== undefined && !/^[1-9][0-9]{0,5}$/.test(timeout)) throw new RelayKitError("usage", "--timeout is whole seconds");
  const standardFlag = args.flags.get("standard");
  if (standardFlag !== undefined && !/^[0-9]{1,4}\.[0-9]{1,4}$/.test(standardFlag)) {
    throw new RelayKitError("usage", "--standard is a major.minor integration standard version (for example 4.3)");
  }
  const reportFlag = args.flags.get("conformance-report");
  let imageStandard: string | undefined = standardFlag;
  if (reportFlag !== undefined) {
    if (image === null) throw new RelayKitError("usage", "--conformance-report applies to stack rollout <image>");
    const { readConformanceStandard } = await import("./stack.ts");
    const reported = readConformanceStandard(reportFlag, image);
    if (standardFlag !== undefined && standardFlag !== reported) {
      throw new RelayKitError("usage", `--standard ${standardFlag} disagrees with conformance report standard ${reported}`);
    }
    imageStandard = reported;
  }
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  const key = await buildKeyFromText(readPrivateFile(config.daemon.keyPath, "deployment key", MAX_KEY_BYTES));
  const { deliverCommand } = await import("./deliver.ts");
  return deliverCommand({
    config,
    chain,
    seed: key.seed,
    io,
    action,
    image,
    ...(imageStandard === undefined ? {} : { imageStandard }),
    wait: !args.flags.has("no-wait"),
    ...(timeout === undefined ? {} : { timeoutMs: Number(timeout) * 1000 }),
  });
}

/**
 * `debug get <request id> [--out <file>]` (docs/design/relay-debug-sharing.md §6): the record of one request the
 * customer authorized for debugging, from the relay's stack VM, opened here (`./debug.ts`). The record goes to `--out`
 * or to stdout when that is not a terminal; stderr gets its metadata as one JSON line.
 */
async function debugCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  if (args.positionals[1] !== "get") throw new RelayKitError("usage", "debug needs the `get <request id>` subcommand");
  assertFlags(args, ["config", "out"]);
  if (args.positionals.length !== 3) throw new RelayKitError("usage", "debug get takes one request id: the customer's x-request-id or the container's X-Gray-Request");
  const requestId = args.positionals[2] as string;
  const out = args.flags.get("out") ?? null;
  const { checkDebugRequestId, debugGet } = await import("./debug.ts");
  checkDebugRequestId(requestId);
  const { loadRelayConfigFile } = await import("./config-file.ts");
  const config = loadRelayConfigFile(configPathOf(args));
  const key = await buildKeyFromText(readPrivateFile(config.daemon.keyPath, "deployment key", MAX_KEY_BYTES));
  return debugGet({
    config,
    seed: key.seed,
    requestId,
    out,
    io: {
      stderr: io.stderr,
      now: io.now,
      stdoutIsTTY: process.stdout.isTTY === true,
      stdoutBytes: (bytes) =>
        new Promise<void>((done, fail) => {
          process.stdout.write(bytes, (error) => (error === null || error === undefined ? done() : fail(new RelayKitError("io", "cannot write the record to stdout"))));
        }),
    },
  });
}

async function releasesCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  const verb = args.positionals[1];
  // The releases on the relay's contract, all signed by the guardian or read from both RPCs.
  if (verb === "list" || verb === "check" || verb === "approve" || verb === "reject") return chainReleasesCommand(args, io, verb, await requireChainContext(args, `releases ${verb}`, io));
  if (verb === "delay") return releasesDelayCommand(args, io, await requireChainContext(args, "releases delay", io));
  throw new RelayKitError("usage", "releases takes `list`, `check <hash>`, `approve <hash>`, `reject <hash>` or `delay <hours>`");
}

// ---------------------------------------------------------------------------------------------
// policy test
// ---------------------------------------------------------------------------------------------

async function policyTestCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  assertFlags(args, ["bundle", "fixtures", "key", "public-key", "interpreter"]);
  assertPositionals(args, 2);
  let publicKey: Uint8Array | null = null;
  if (args.flags.has("key") && args.flags.has("public-key")) throw new RelayKitError("usage", "pass --key or --public-key, not both");
  if (args.flags.has("key")) publicKey = (await loadKey(args.flags.get("key") as string)).publicKey;
  if (args.flags.has("public-key")) {
    const bytes = lowerHexBytes(args.flags.get("public-key") as string);
    if (bytes === null || bytes.length !== 32) throw new RelayKitError("usage", "--public-key must be 32 bytes as 64 lower-case hex");
    publicKey = bytes;
  }
  const { loadPolicyBundle, parsePolicyFixtures, testPolicy, verifyPolicyBundleFile } = await import("./policy-test.ts");
  const { initWorkspaceInterpreter } = await import("./interpreter.ts");
  initWorkspaceInterpreter(args.flags.get("interpreter"));
  const bundle = loadPolicyBundle(requiredFlag(args, "bundle"));
  if (publicKey !== null) await verifyPolicyBundleFile(bundle, publicKey);
  else io.stderr("warning: no --key/--public-key; the bundle signature was not checked (the TEE always checks it)\n");
  const fixtures = parsePolicyFixtures(readFileText(requiredFlag(args, "fixtures"), "fixtures file", 64 * 1024 * 1024));
  const result = testPolicy(bundle, fixtures);
  io.stdout(`gray-assistant policy test: ${result.relayId} version ${result.version}, module_sha256 ${result.moduleSha256}\n`);
  let failures = 0;
  for (const fixture of result.fixtures) {
    if (fixture.cause !== null) failures += 1;
    const reason = fixture.reasonCode === null ? "" : ` ${fixture.reasonCode}`;
    const cause = fixture.cause === null ? "" : ` cause=${fixture.cause}`;
    io.stdout(
      `fixture ${fixture.fixture.name} ${fixture.fixture.protocol}: ${fixture.outcome}${reason}, fuel ${fixture.fuelUsed}/${fixture.fuelCap}, appends ${fixture.appends}${cause}\n`,
    );
    io.stdout(`${toJsonString(fixture.event)}\n`);
  }
  io.stdout(`fixtures ${result.fixtures.length}, failures ${failures}\n`);
  printJson(io, {
    command: "policy.test",
    ok: failures === 0,
    relay_id: result.relayId,
    version: result.version,
    module_sha256: result.moduleSha256,
    fixtures: BigInt(result.fixtures.length),
    failures: BigInt(failures),
  });
  return failures === 0 ? 0 : 1;
}

// ---------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------

async function loadKey(path: string): Promise<RelayKeyFile> {
  const text = readPrivateFile(path, "deployment key", MAX_KEY_BYTES);
  return buildKeyFromText(text);
}

function loadTemplates(path: string): ReturnType<typeof parseTemplatesValue> {
  const text = readFileText(path, "templates file", MAX_TEMPLATES_BYTES);
  return parseJsonOr(text, "invalid_templates", () => parseTemplatesValue(parseStrict(text)));
}

/** The CLI's `--report`/`--reports` form of the shared report loader. */
function loadReportFiles(
  args: ParsedArgs,
  nowSecs: bigint,
  maxAgeSeconds: bigint,
  options: { readonly origin?: string; readonly acceptUnpinned?: boolean } = {},
): readonly CheckedVerifiedReport[] {
  return loadVerifiedReports(
    { paths: [...(args.multiFlags.get("report") ?? [])], listPath: args.flags.get("reports") ?? null },
    {
      nowSecs,
      maxAgeSeconds,
      ...(options.origin === undefined ? {} : { origin: options.origin }),
      ...(options.acceptUnpinned === undefined ? {} : { acceptUnpinned: options.acceptUnpinned }),
      // S11b: every command that seals or uploads to a lane re-judges the OS image from the record.
      requireProductionOsImage: true,
    },
  );
}

interface WriteSealedOptions {
  readonly command: string;
  readonly relayId: string;
  readonly version: bigint;
  /** The command chose the version (no `--version`); the record says so as `version_chosen`. */
  readonly versionChosen: boolean;
  readonly accounts?: bigint;
  readonly relayKeyId: string;
  readonly sealed: readonly SealedForReplica[];
  /** `seal` and `revoke` require an output path; `push-token` may print the ciphertext. */
  readonly requireOut: boolean;
  /** Extra machine-readable members for this command's document. */
  readonly extra?: JsonObject;
}

/** Write one envelope per replica; for more than one, `--out` is a directory. */
function writeSealed(args: ParsedArgs, io: CliIo, options: WriteSealedOptions): void {
  const out = args.flags.get("out");
  const force = args.flags.has("force");
  const files: (string | null)[] = [];
  if (out === undefined) {
    if (options.requireOut) throw new RelayKitError("usage", "missing --out");
    for (const sealed of options.sealed) io.stdout(`${toJsonString(sealed.envelope)}\n`);
    return;
  }
  if (options.sealed.length === 1) {
    const sealed = options.sealed[0] as SealedForReplica;
    writePrivateFile(out, `${toJsonString(sealed.envelope)}\n`, { force });
    io.stdout(`wrote ${out}\n`);
    files.push(out);
  } else {
    ensureDirectory(out);
    for (let index = 0; index < options.sealed.length; index += 1) {
      const sealed = options.sealed[index] as SealedForReplica;
      const path = join(out, `${String(index + 1).padStart(2, "0")}-${safeFilePart(sealed.intakeKeyId)}.json`);
      writePrivateFile(path, `${toJsonString(sealed.envelope)}\n`, { force });
      io.stdout(`wrote ${path} (${sealed.report.file.origin}, ${sealed.intakeKeyId})\n`);
      files.push(path);
    }
  }
  const common = {
    command: options.command,
    relay_id: options.relayId,
    version: options.version,
    version_chosen: options.versionChosen,
    ...(options.accounts === undefined ? {} : { accounts: options.accounts }),
    ...options.extra,
    relay_key_id: options.relayKeyId,
  };
  if (options.sealed.length === 1) {
    const sealed = options.sealed[0] as SealedForReplica;
    printJson(io, {
      ...common,
      intake_key_id: sealed.intakeKeyId,
      keyset_digest: sealed.keysetDigest,
      origin: sealed.report.file.origin,
      file: files[0] ?? null,
    });
  } else {
    printJson(io, {
      ...common,
      replicas: options.sealed.map((sealed, index) => ({
        intake_key_id: sealed.intakeKeyId,
        keyset_digest: sealed.keysetDigest,
        origin: sealed.report.file.origin,
        file: files[index] ?? null,
      })),
    });
  }
}

/** A filename component for an intake key id (its alphabet includes `:`). */
function safeFilePart(text: string): string {
  return text.replace(/[^A-Za-z0-9_.-]/g, "_");
}

function readToken(path: string): string {
  const text = readFileText(path, "token file", MAX_KEY_BYTES);
  const token = text.replace(/\r?\n$/, "");
  if (token.length === 0) throw new RelayKitError("invalid_token", "the token file is empty");
  if (/[\r\n]/.test(token)) throw new RelayKitError("invalid_token", "the token file holds more than one line");
  return token;
}

/**
 * A credential message's version (`seal`, `push-token`, `revoke`): `--version <n>` as given, else the wall clock in
 * Unix milliseconds, the daemon ledger's floor (`../daemon/versions.ts`): a manual message after the daemon's is not
 * a rollback, and a later run picks a higher one. `--now` does not move it (it is the report-age clock), so a
 * backdated `--now` cannot pick a version below the ones already sent. `refusal` is the message for a given 0.
 */
function credentialVersionFrom(args: ParsedArgs, io: CliIo, refusal: string): { readonly version: bigint; readonly chosen: boolean } {
  if (args.flags.has("version")) {
    const version = parseU64(args.flags.get("version") as string, "--version");
    if (version < 1n) throw new RelayKitError("invalid_version", refusal);
    return { version, chosen: false };
  }
  const version = BigInt(Math.floor(io.now()));
  if (version < 1n) throw new RelayKitError("invalid_version", "the clock is before 1970; pass --version");
  return { version, chosen: true };
}

/** `version <n>`, and `(chosen: now)` when the command chose it. */
function versionText(version: bigint, chosen: boolean): string {
  return `version ${version}${chosen ? " (chosen: now)" : ""}`;
}

function nowSecsFrom(args: ParsedArgs, io: CliIo): bigint {
  return args.flags.has("now") ? parseU64(args.flags.get("now") as string, "--now") : BigInt(Math.floor(io.now() / 1000));
}

function maxReportAgeFrom(args: ParsedArgs): bigint {
  if (!args.flags.has("max-report-age")) return BigInt(DEFAULT_MAX_REPORT_AGE_SECONDS);
  const value = parsePositiveInt(args.flags.get("max-report-age") as string, "--max-report-age");
  if (value > 31_536_000n) throw new RelayKitError("usage", "--max-report-age is at most one year");
  return value;
}

function parseU64(text: string, what: string): bigint {
  if (!/^[0-9]{1,20}$/.test(text)) throw new RelayKitError("usage", `${what} must be a non-negative integer`);
  const value = BigInt(text);
  if (value > U64_MAX) throw new RelayKitError("usage", `${what} is out of the u64 range`);
  return value;
}

function parsePositiveInt(text: string, what: string): bigint {
  const value = parseU64(text, what);
  if (value === 0n) throw new RelayKitError("usage", `${what} must be positive`);
  return value;
}

function assertFlags(args: ParsedArgs, allowed: readonly string[]): void {
  for (const name of args.flags.keys()) {
    if (!allowed.includes(name)) throw new RelayKitError("usage", `unknown option --${name}`);
  }
}

function assertPositionals(args: ParsedArgs, count: number): void {
  if (args.positionals.length !== count) {
    throw new RelayKitError("usage", `${args.positionals[0] ?? "the command"} takes ${count === 1 ? "no arguments" : "a fixed number of arguments"}`);
  }
}

/** The relay config a command reads: `--config`, else the default location (`defaultConfigPath`). */
function configPathOf(args: ParsedArgs): string {
  return args.flags.get("config") ?? defaultConfigPath();
}

function requiredFlag(args: ParsedArgs, name: string): string {
  const value = args.flags.get(name);
  if (value === undefined) throw new RelayKitError("usage", `missing --${name}`);
  return value;
}

function parseJsonOr<T>(text: string, code: "invalid_accounts" | "invalid_templates" | "unsupported_document" | "invalid_verified_report", parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    if (isRelayKitError(error)) throw error;
    // The platform's parse error can echo the input; say only that it is not JSON.
    throw new RelayKitError(code, "the file is not valid JSON");
  }
}

function toText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new RelayKitError("io", "the file is not UTF-8");
  }
}

// ---------------------------------------------------------------------------------------------
// the relay's contract: releases list|check|approve|reject|delay, pause, unpause

/** The image `init --pair` writes into compose.yaml: `--image`, else the published image's own `$GRAY_ASSISTANT_IMAGE`. */
function composeImageOf(args: ParsedArgs, io: CliIo): string | null {
  const image = (args.flags.get("image") ?? io.env["GRAY_ASSISTANT_IMAGE"] ?? "").trim();
  return image === "" ? null : image;
}

async function chainContextOf(args: ParsedArgs, io: CliIo) {
  const { readChainContext } = await import("./chain.ts");
  const path = configPathOf(args);
  if (!existsSync(path)) {
    throw new RelayKitError("io", `no config at ${path}: pass --config <file> or set GRAY_ASSISTANT_CONFIG`);
  }
  return readChainContext(path, io.kitMount);
}

async function requireChainContext(args: ParsedArgs, command: string, io: CliIo) {
  const context = await chainContextOf(args, io);
  if (context === null) {
    throw new RelayKitError("usage", `${command} acts on your contract, and this config has no chain member (chain_id, rpc, proposer, guardian, contract): pair again with init --pair`);
  }
  return context;
}

type ChainContextValue = NonNullable<Awaited<ReturnType<typeof chainContextOf>>>;

function submitOf(args: ParsedArgs): { readonly rpc: string } | null {
  if (!args.flags.has("submit")) {
    if (args.flags.has("rpc")) throw new RelayKitError("usage", "--rpc goes with --submit (the endpoint the transaction is sent through)");
    return null;
  }
  const rpc = args.flags.get("rpc");
  if (rpc === undefined) throw new RelayKitError("usage", "--submit needs --rpc <url>: the endpoint the guardian's transaction is sent through");
  if ((args.multiFlags.get("rpc") ?? []).length > 1) throw new RelayKitError("usage", "--rpc is given twice: --submit sends through one endpoint");
  return { rpc };
}

/** `--print`: sign only, send nothing (neither Gray's relayer nor `--submit`). */
function printOf(args: ParsedArgs): boolean {
  if (args.flags.has("print") && args.flags.has("submit")) throw new RelayKitError("usage", "--print signs only; --submit sends it: give one");
  if (args.flags.has("print") && args.flags.has("no-wait-finality")) throw new RelayKitError("usage", "--print signs only; --no-wait-finality applies only when sending");
  return args.flags.has("print");
}

function waitFinalityOf(args: ParsedArgs): boolean {
  return !args.flags.has("no-wait-finality");
}

async function withInterruptSignal<T>(io: CliIo, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const stop = (): void => {
    if (!controller.signal.aborted) controller.abort();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  if (io.stopped !== undefined) {
    void io.stopped.then(stop);
    // Drain one microtask so an already-resolved `io.stopped` aborts before any RPC or signing runs.
    await Promise.resolve();
  }
  try {
    return await fn(controller.signal);
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
}

function chainCommandOptions(io: CliIo, signal: AbortSignal) {
  return {
    nowMs: io.now(),
    now: io.now,
    ...(io.sleep === DEFAULT_SLEEP ? {} : { sleep: io.sleep }),
    ...(io.grayPost === undefined ? {} : { post: io.grayPost }),
    signal,
    onProgress: io.stderr,
    ...io.chainTimings,
  };
}

async function chainReleasesCommand(args: ParsedArgs, io: CliIo, verb: "list" | "check" | "approve" | "reject", context: ChainContextValue): Promise<number> {
  const chain = await import("./chain.ts");
  if (verb === "list") {
    assertFlags(args, ["config", "from-block"]);
    assertPositionals(args, 2);
    const fromText = args.flags.get("from-block");
    if (fromText !== undefined && !/^(0|[1-9][0-9]{0,15})$/.test(fromText)) throw new RelayKitError("usage", "--from-block is a block number");
    const listed = await chain.chainReleasesList(context, { nowMs: io.now(), ...(fromText === undefined ? {} : { fromBlock: BigInt(fromText) }) });
    io.stdout(`gray-assistant releases list: ${listed.releases.length} release(s) on ${context.chain.contract} from block ${listed.fromBlock} to ${listed.block} (both RPCs agree)\n`);
    const now = BigInt(Math.floor(io.now() / 1000));
    for (const state of listed.releases) {
      io.stdout(`${chain.releaseVerdict(state, now)}\n`);
      if (state.kind === "implementation") io.stdout(`  ${chain.upgradeVerdict(state.hash).detail}\n`);
    }
    printPlainJson(io, { command: "releases list", contract: context.chain.contract, chain_id: context.chain.chainId, from_block: listed.fromBlock.toString(), block: listed.block.toString(), releases: listed.releases.map((state) => chain.releaseStateJson(state)) });
    return 0;
  }
  // What an older kit copied from Gray's answer, against what this kit knows: an error stops a check or an approval (a
  // list read with a key Gray chose, or a contract on another DstackKms, would make either meaningless); a veto never.
  if (verb === "check" || verb === "approve") {
    const { contextTrust } = await import("./release-content.ts");
    const trust = contextTrust(context);
    for (const warning of trust.warnings) io.stdout(`warning: ${warning}\n`);
    if (trust.errors.length > 0) {
      for (const error of trust.errors) io.stderr(`gray-assistant releases ${verb}: ${error}\n`);
      return 1;
    }
  }
  if (verb === "check") {
    assertFlags(args, ["config", "kind"]);
    assertPositionals(args, 3);
    const checked = await chain.chainReleaseCheck(context, args.positionals[2] as string, args.flags.get("kind"), { nowMs: io.now() });
    io.stdout(`gray-assistant releases check: ${checked.verdict} (block ${checked.block}, both RPCs agree)\n`);
    if (checked.state.kind === "implementation") {
      // An upgrade of the contract: Gray's only when this kit's published list names it.
      const upgrade = chain.upgradeVerdict(checked.state.hash);
      if (upgrade.ok) io.stdout(`gray-assistant releases check: ${upgrade.detail}\n`);
      else io.stderr(`gray-assistant releases check: ${upgrade.detail}\n`);
      printPlainJson(io, { command: "releases check", contract: context.chain.contract, block: checked.block.toString(), release: chain.releaseStateJson(checked.state), verdict: checked.verdict, upgrade });
      return upgrade.ok ? 0 : 1;
    }
    // P6: the release's own content, from Gray's signed list, checked here (the compose's text and policy, or the OS image's texts).
    const { NO_STACK_VM, releaseContentForCheck, releaseContentJson } = await import("./release-content.ts");
    const content = await releaseContentForCheck(context, checked.state.kind, checked.state.hash, io.now());
    if (content === NO_STACK_VM) {
      // Not a failure: on a chain whose DstackKms publishes no KMS key (a test chain), before the first Deploy and deliver
      // there is no KMS the compose's rules could name. On Base the kit knows it, so this is not said there.
      io.stdout(
        `gray-assistant releases check: there is no stack VM yet and your chain's DstackKms names no KMS key, so only the release's state on the contract (above) can be compared; its content is checked once \`${agentCli()} deliver\` has adopted the VM Gray deploys\n`,
      );
      printPlainJson(io, { command: "releases check", contract: context.chain.contract, block: checked.block.toString(), release: chain.releaseStateJson(checked.state), verdict: checked.verdict, content: null, content_unchecked: NO_STACK_VM });
      return 0;
    }
    if (content === null) {
      io.stdout("the release's content is not checked: the config has no lane section (lane.release_list and lane.release_public_key, the signed list to read it from)\n");
    } else {
      for (const line of content.checks) io.stdout(`  ${line.ok ? "ok  " : "FAIL"} ${line.name}: ${line.detail}\n`);
      if (content.ok) io.stdout(`gray-assistant releases check: the ${checked.state.kind === "compose" ? "compose" : "OS image"} passes your checks (Gray's signed list, hashed and checked on this machine)\n`);
      else io.stderr(`gray-assistant releases check: the ${checked.state.kind === "compose" ? "compose" : "OS image"} does not pass (${content.code}); veto it with \`${agentCli()} releases reject ${checked.state.hash}\` before it becomes effective\n`);
    }
    printPlainJson(io, {
      command: "releases check",
      contract: context.chain.contract,
      block: checked.block.toString(),
      release: chain.releaseStateJson(checked.state),
      verdict: checked.verdict,
      content: content === null ? null : releaseContentJson(content),
    });
    return content === null || content.ok ? 0 : 1;
  }
  assertFlags(args, ["config", "kind", "deadline", "nonce", "submit", "rpc", "print", "no-wait-finality", "unlisted", "force"]);
  assertPositionals(args, 3);
  if (verb === "reject" && args.flags.has("unlisted")) throw new RelayKitError("usage", "--unlisted goes with approve: a veto needs no list");
  if (verb === "reject" && args.flags.has("force")) throw new RelayKitError("usage", "--force goes with approve: a veto checks no prerequisite");
  // An approval lets a release in before its delay: only one Gray published (and whose local prerequisites are met), unless overridden.
  if (verb === "approve" && !args.flags.has("unlisted")) {
    // The guardian key first, as every guardian command: a key that is not there is said before any network.
    chain.readContextGuardianKey(context);
    const { approvalRefusal } = await import("./release-content.ts");
    const refusal = await approvalRefusal(context, args.positionals[2] as string, args.flags.get("kind"), io.now(), undefined, { force: args.flags.has("force") });
    if (refusal !== null) {
      const hint = refusal.includes("this release requires ")
        ? "Complete the prerequisite above first, or pass --force only to approve before upgrading"
        : "Check it (gray-assistant releases check <hash>), and pass --unlisted only to approve it all the same";
      io.stderr(`gray-assistant releases approve: ${refusal}; nothing was signed. ${hint}\n`);
      return 1;
    }
  }
  const outcome = await withInterruptSignal(io, (signal) =>
    chain.chainGuardianAction(
      context,
      {
        action: verb === "approve" ? "approve" : "veto",
        hash: args.positionals[2] as string,
        ...(args.flags.has("kind") ? { kind: args.flags.get("kind") as string } : {}),
        ...(args.flags.has("deadline") ? { deadline: args.flags.get("deadline") as string } : {}),
        ...(args.flags.has("nonce") ? { nonce: args.flags.get("nonce") as string } : {}),
        submit: submitOf(args),
        print: printOf(args),
        waitFinality: waitFinalityOf(args),
      },
      chainCommandOptions(io, signal),
    ),
  );
  return guardianActionOutput(io, verb === "approve" ? "approve" : "veto", context, outcome);
}

/** `releases delay <hours>` (phase 2, 13.13): the relay's release delay on its contract, signed by the guardian. */
async function releasesDelayCommand(args: ParsedArgs, io: CliIo, context: ChainContextValue): Promise<number> {
  assertFlags(args, ["config", "deadline", "nonce", "submit", "rpc", "print", "no-wait-finality", "force"]);
  assertPositionals(args, 3);
  const { releaseDelayFlag } = await import("./init.ts");
  const seconds = releaseDelayFlag(args.positionals[2] as string, "releases delay");
  const chain = await import("./chain.ts");
  const result = await withInterruptSignal(io, (signal) =>
    chain.chainSetDelay(
      context,
      {
        seconds,
        ...(args.flags.has("deadline") ? { deadline: args.flags.get("deadline") as string } : {}),
        ...(args.flags.has("nonce") ? { nonce: args.flags.get("nonce") as string } : {}),
        submit: submitOf(args),
        print: printOf(args),
        waitFinality: waitFinalityOf(args),
        confirmed: args.flags.has("force"),
      },
      chainCommandOptions(io, signal),
    ),
  );
  const hours = (s: bigint): string => `${Number(s) / 3600} h`;
  if (result.stopped === null) io.stdout(`note: the releases effective by time alone could not be listed (no chain.from_block: set it to the contract's deployment block with gray-assistant config set chain.from_block <n> --json); lengthening the delay makes any of them wait again\n`);
  for (const state of result.stopped ?? []) {
    io.stdout(`stops: ${state.kind === "compose" ? "compose" : "OS image"} ${state.hash} is effective by time alone; at ${hours(seconds)} it waits until ${new Date(Number(state.proposedAt + seconds) * 1000).toISOString()}, and once the KMS's Base block tag sees the delay change (Phala's Base KMS reads finalized blocks, finality_eta_seconds 1235, about 21 minutes), a VM running it loses its accounts at its next 10-minute KMS re-check. Approve it first to keep it: gray-assistant releases approve ${state.hash}\n`);
  }
  if (result.outcome === null) {
    io.stderr("gray-assistant releases delay: nothing signed; run it again with --force to lengthen the delay anyway\n");
    return 1;
  }
  io.stdout(`gray-assistant releases delay: from ${hours(result.previous)} to ${hours(seconds)} for compose and OS image releases (an upgrade of the contract always waits 7 days)\n`);
  return guardianActionOutput(io, "set_delay", context, result.outcome);
}

/** `keys set-guardian <address> --yes-set-guardian <address> | set-recovery <address>` (phase 2): the recovery key replaces a key. */
async function keysCommand(args: ParsedArgs, io: CliIo): Promise<number> {
  const verb = args.positionals[1];
  if (verb !== "set-guardian" && verb !== "set-recovery") {
    throw new RelayKitError("usage", "keys takes set-guardian <address> --yes-set-guardian <address> or set-recovery <address>, with --key <recovery-key.json>");
  }
  assertFlags(
    args,
    verb === "set-guardian"
      ? ["config", "key", "deadline", "nonce", "submit", "rpc", "print", "no-wait-finality", "yes-set-guardian"]
      : ["config", "key", "deadline", "nonce", "submit", "rpc", "print", "no-wait-finality"],
  );
  assertPositionals(args, 3);
  const context = await requireChainContext(args, `keys ${verb}`, io);
  const chain = await import("./chain.ts");
  const which = verb === "set-guardian" ? "guardian" : "recovery";
  const targetAddress = args.positionals[2] as string;
  if (which === "guardian") {
    chain.requireTypedAddressConfirmation(args.flags.get("yes-set-guardian"), targetAddress, "--yes-set-guardian", "keys set-guardian", "new guardian address");
  }
  const outcome = await withInterruptSignal(io, (signal) =>
    chain.chainSetKey(
      context,
      {
        which,
        address: targetAddress,
        keyPath: requiredFlag(args, "key"),
        ...(args.flags.has("deadline") ? { deadline: args.flags.get("deadline") as string } : {}),
        ...(args.flags.has("nonce") ? { nonce: args.flags.get("nonce") as string } : {}),
        submit: submitOf(args),
        print: printOf(args),
        waitFinality: waitFinalityOf(args),
      },
      chainCommandOptions(io, signal),
    ),
  );
  const extraLines: string[] = [];
  if (which === "guardian") {
    if (outcome.configWritten && outcome.json !== null && (outcome.state === "head_agreed_not_finalized" || outcome.state === "finalized")) {
      extraLines.push(`chain.guardian is now ${outcome.json["new_address"]}: put its key file at chain.guardian_key (${chain.guardianKeyPlace(context)}) before the next approve, veto, pause or deliver\n`);
    }
  } else if (outcome.state === "finalized") {
    extraLines.push("keep the new recovery key's file offline, as the old one; the old key changes nothing any more\n");
  }
  return guardianActionOutput(io, which === "guardian" ? "set_guardian" : "set_recovery", context, outcome, extraLines);
}

async function chainSwitchCommand(args: ParsedArgs, io: CliIo, action: "pause" | "unpause", context: ChainContextValue): Promise<number> {
  assertFlags(
    args,
    action === "unpause"
      ? ["config", "deadline", "nonce", "submit", "rpc", "print", "no-wait-finality", "yes-unpause"]
      : ["config", "deadline", "nonce", "submit", "rpc", "print", "no-wait-finality"],
  );
  assertPositionals(args, 1);
  const chain = await import("./chain.ts");
  if (action === "unpause") {
    chain.requireTypedAddressConfirmation(args.flags.get("yes-unpause"), context.chain.contract, "--yes-unpause", "unpause", "chain.contract");
  }
  const outcome = await withInterruptSignal(io, (signal) =>
    chain.chainGuardianAction(
      context,
      {
        action,
        ...(args.flags.has("deadline") ? { deadline: args.flags.get("deadline") as string } : {}),
        ...(args.flags.has("nonce") ? { nonce: args.flags.get("nonce") as string } : {}),
        submit: submitOf(args),
        print: printOf(args),
        waitFinality: waitFinalityOf(args),
      },
      chainCommandOptions(io, signal),
    ),
  );
  return guardianActionOutput(io, action, context, outcome);
}

const ACTION_COMMAND = { approve: "releases approve", veto: "releases reject", pause: "pause", unpause: "unpause", set_delay: "releases delay", set_guardian: "keys set-guardian", set_recovery: "keys set-recovery" } as const;
const ACTION_WORDS = { approve: "the guardian's approval", veto: "the guardian's veto", pause: "the guardian's pause", unpause: "the guardian's unpause", set_delay: "the guardian's new release delay", set_guardian: "the recovery key's new guardian", set_recovery: "the recovery key's new recovery address" } as const;
const ACTION_STATE = { approve: "the release", veto: "the release", pause: "the off switch", unpause: "the off switch", set_delay: "the delay", set_guardian: "the keys", set_recovery: "the keys" } as const;

function guardianActionOutput(
  io: CliIo,
  action: keyof typeof ACTION_COMMAND,
  context: ChainContextValue,
  outcome: Awaited<ReturnType<(typeof import("./chain.ts"))["chainGuardianAction"]>>,
  extraLines: readonly string[] = [],
): number {
  const name = `gray-assistant ${ACTION_COMMAND[action]}`;
  const etaText = outcome.finalityEtaSeconds === null ? "unknown" : `${outcome.finalityEtaSeconds}s`;
  if (outcome.signed && outcome.json !== null) {
    io.stdout(
      `${name}: signed ${ACTION_WORDS[action]} for ${context.chain.contract} (version ${outcome.json["version"]}, nonce ${outcome.json["nonce"]}, valid until ${new Date(Number(outcome.json["deadline"]) * 1000).toISOString()})\n`,
    );
  } else if (outcome.state === "finalized") {
    io.stdout(`${name}: ${context.chain.contract} is paused and finalized (finalized block ${outcome.finalizedBlock}, head block ${outcome.block})\n`);
  } else if (outcome.state === "head_agreed_not_finalized") {
    io.stdout(`${name}: ${context.chain.contract} is paused at head block ${outcome.block}, awaiting finality (finalized block ${outcome.finalizedBlock ?? "unknown"}, finality ETA ${etaText})\n`);
  } else {
    io.stdout(`${name}: ${context.chain.contract} pause state unconfirmed at head (chain_unconfirmed)\n`);
  }
  if (outcome.note !== null) io.stdout(`note: ${outcome.note}\n`);
  const by = outcome.via === "relayer" ? " through Gray's relayer" : "";
  if (outcome.state === "signed") {
    io.stdout("not sent (--print): send it without --print (Gray's relayer), or yourself with --submit --rpc <url> from the signing key (it pays the gas)\n");
    if (outcome.json !== null) {
      const deadlineIso = new Date(Number(outcome.json["deadline"]) * 1000).toISOString();
      io.stdout(
        `      the signed authorization stays valid until ${deadlineIso} (unix ${outcome.json["deadline"]}); it decides version ${outcome.json["version"]} of ${ACTION_STATE[action]}: any later decision on it, by you or your recovery key, makes this signature void (the contract answers SupersededSignature)\n`,
      );
    }
  } else if (outcome.transaction !== null) {
    if (outcome.state === "finalized") {
      io.stdout(`sent${by}: transaction ${outcome.transaction.hash}, confirmed on both RPCs at head block ${outcome.block} and finalized block ${outcome.finalizedBlock}\n`);
    } else if (outcome.state === "head_agreed_not_finalized") {
      io.stdout(`sent${by}: transaction ${outcome.transaction.hash}, head agreed on both RPCs at block ${outcome.block}, not yet finalized (finalized block ${outcome.finalizedBlock ?? "unknown"}, finality ETA ${etaText})\n`);
    } else {
      io.stdout(`sent${by}: transaction ${outcome.transaction.hash}, not yet confirmed on both RPC endpoints (chain_unconfirmed)\n`);
    }
  } else if (outcome.signed && outcome.state === "unconfirmed") {
    io.stdout(`broadcast attempted${by}, not confirmed on both RPC endpoints (chain_unconfirmed)\n`);
  }
  for (const line of extraLines) io.stdout(line);
  printPlainJson(io, {
    command: name.slice("gray-assistant ".length),
    signed: outcome.signed,
    via: outcome.via,
    // Only include the signed EIP-712 payload / raw calldata in stdout JSON when `--print` was explicitly passed.
    message: outcome.state === "signed" ? outcome.json : null,
    transaction: outcome.transaction === null ? null : outcome.transaction.hash,
    state: outcome.state,
    block: outcome.block === null ? null : outcome.block.toString(),
    finalized_block: outcome.finalizedBlock === null ? null : outcome.finalizedBlock.toString(),
    finality_eta_seconds: outcome.finalityEtaSeconds,
    ...(outcome.errorCode === null ? {} : { code: outcome.errorCode }),
    ...(outcome.configSetCommand === null ? {} : { config_set_command: outcome.configSetCommand }),
    ...(outcome.signedAuthorizationFile === null ? {} : { signed_authorization_file: outcome.signedAuthorizationFile }),
  });
  if (outcome.errorCode === "chain_unconfirmed") return 3;
  if (outcome.errorCode === "chain_head_agreed_not_finalized") return 4;
  return 0;
}

/** A chain command's JSON line: plain JSON numbers (a chain id is 8453, not 8453.0), integers above 2^53 as strings. */
function printPlainJson(io: CliIo, value: Record<string, unknown>): void {
  io.stdout(`${JSON.stringify(value)}\n`);
}

function printJson(io: CliIo, value: JsonObject): void {
  io.stdout(`${toJsonString(value)}\n`);
}

function toHex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}
