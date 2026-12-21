/**
 * What `gray-assistant init` writes, as pure text: the config skeleton (JSONC, every key documented and
 * every default shown), one registration document per official vendor endpoint, and the nginx and
 * Caddy snippets that terminate TLS in front of the plain-HTTP scheduler (design v2 §A.10, K4).
 *
 * The Node side (`src/node/init.ts`) adds the relay key and the signed default allow-all policy
 * bundle; everything a golden test compares is here so it runs in workerd too.
 *
 * The placeholders are deliberate: Gray assigns the relay id and publishes the lane origin, its
 * release-signing key and the scheduler hostname. `doctor` refuses a config that still carries them,
 * so a relay cannot mistake the skeleton for a registration.
 *
 * `init --pair` (S57) writes `pairedConfigText` instead: Gray's answer fills every value it has, the flags the registry
 * user and its token's expiry (`--registry-user`, `--registry-expires-at`, which the apply's pairing command carries),
 * and only what the relay alone has and did not give (those two, the image when the panel had none) stays a placeholder.
 * It also records the releases Gray's signed list names at that moment as `releases.accepted_at_pairing`: joining is
 * the relay's choice to trust them, so its first boot does not wait `delay_days` (every later release still does).
 * It writes no `ui` section (relay standard v1.7): the relay's own page stays off on the public origin until the relay
 * turns it on (`"ui": {"public": true}`, GUIDE §12). `--registry-expires-at` is optional: without it the config has no
 * `stack.registry.expires_at` and the token has no known expiry (a pull the registry refuses is then the signal).
 */
import type { JsonObject } from "@gray/json";
import { RELAY_KIT_VERSION } from "./endpoints.ts";

/** The placeholder `init` writes when `--relay-id` is not given; `doctor` refuses it. */
export const RELAY_ID_PLACEHOLDER = "REPLACE-WITH-GRAY-RELAY-ID";
/** The placeholder scheduler URL; the operator replaces it with the TLS-terminated name. */
export const SCHEDULER_URL_PLACEHOLDER = "https://scheduler.example";
/** The lane origin placeholder (Gray gives the real one in the registration document). */
export const LANE_ORIGIN_PLACEHOLDER = "https://lane.example";
/** The release-list URL placeholder (same host as the lane by default). */
export const RELEASE_LIST_PLACEHOLDER = "https://lane.example/releases.json";
/** The pinned release key placeholder; 64 zeros cannot verify anything and `run`/`doctor` refuse it. */
export const RELEASE_PUBLIC_KEY_PLACEHOLDER = "0".repeat(64);
/** The lane instance's dstack app id placeholder (40 zeros); `run`/`doctor` refuse it. */
export const APP_ID_PLACEHOLDER = "0".repeat(40);
/** The KMS CA public key placeholder: the P-256 SPKI prefix and a zero point; `run`/`doctor` refuse it. */
export const KMS_CA_PUBKEY_PLACEHOLDER = `3059301306072a8648ce3d020106082a8648ce3d03010703420004${"0".repeat(128)}`;

/**
 * What `init` prints about the values Gray must publish. `init` keeps writing the placeholders (the
 * workspace is still reviewable and offline), but `run` and `doctor` refuse them, so the note is the
 * operator's next step rather than a surprise at startup. `members` are the dotted config keys that
 * still hold a placeholder (empty when the operator supplied real values on the command line).
 */
export function initPlaceholderNote(members: readonly string[]): string | null {
  if (members.length === 0) return null;
  return `placeholder written: ${members.join(", ")}; run and doctor refuse the init value until Gray's registration values replace it`;
}

/** The files `init` writes, relative to the workspace directory. */
export const INIT_FILES = {
  config: "gray-assistant.jsonc",
  key: "relay-key.json",
  policyBundle: "policy.bundle.json",
  accounts: "accounts.json",
  nginx: "proxy/nginx.conf",
  caddy: "proxy/Caddyfile",
  registrationDir: "registration",
} as const;

/** One official vendor endpoint and the protocols Gray's lane serves on it. */
export interface VendorEndpoint {
  readonly name: string;
  readonly vendor: "anthropic" | "openai" | "chatgpt";
  readonly baseUrl: string;
  readonly protocols: readonly string[];
  readonly nativePaths: readonly string[];
}

/** The official endpoints the lane serves (the early scope the owner fixed). */
export const VENDOR_ENDPOINTS: readonly VendorEndpoint[] = [
  {
    name: "anthropic",
    vendor: "anthropic",
    baseUrl: "https://api.anthropic.com/v1/",
    protocols: ["anthropic_messages"],
    nativePaths: ["/v1/messages"],
  },
  {
    name: "openai",
    vendor: "openai",
    baseUrl: "https://api.openai.com/v1/",
    protocols: ["open_ai_chat", "open_ai_responses"],
    nativePaths: ["/v1/chat/completions", "/v1/responses"],
  },
  {
    name: "chatgpt-codex",
    vendor: "chatgpt",
    baseUrl: "https://chatgpt.com/backend-api/codex/",
    protocols: ["open_ai_responses"],
    nativePaths: ["/backend-api/codex/responses"],
  },
];

/** What the config skeleton and registration documents are generated from. */
export interface InitDocumentOptions {
  readonly relayId: string;
  readonly schedulerUrl: string;
  readonly laneOrigin: string;
  readonly releaseListUrl: string;
  readonly releasePublicKey: string;
  /** D137: Gray's freshness public key; the line is written only when given. */
  readonly releaseFreshnessPublicKey?: string;
  /** The lane instance's dstack app id; the zero placeholder when absent. */
  readonly appId?: string;
  /** The node KMS's `ca_pubkey`; the zero-point placeholder when absent. */
  readonly kmsCaPubkey?: string;
  /** 64 lower-case hex; the relay key's public key (also the scheduler key in v1). */
  readonly relayPublicKey: string;
}

/** The config skeleton, with comments: every key the daemon reads, and each default it applies. */
export function initConfigText(options: InitDocumentOptions): string {
  return `{
  // ---- identity ----------------------------------------------------------------------------
  // Gray assigns this id at registration; it is also the key id every scheduler answer is signed
  // under (the key file's own key_id is local metadata and never reaches the wire).
  "relay_id": ${JSON.stringify(options.relayId)},

  // The Ed25519 key file init wrote: 0600, no symlink, no group/other bits. Back it up: losing it
  // means registering again with a new relay_id (key rotation is a new relay_id in v1).
  "key": "./relay-key.json",

  // The signed policy bundle uploaded before any credential on every boot. init writes the
  // default allow-all module here; replace it with a bundle signed by this key to add rules.
  // A stack app (stack.lane_origin) runs no policy module and is sent no bundle: a config whose
  // only lane origin is its stack app may delete this key and the file.
  "policy_bundle": "./policy.bundle.json",

  // ---- the lane ----------------------------------------------------------------------------
  "lane": {
    // The lane replica origin(s) Gray publishes (https, no path). v1 assumes one boot per origin.
    "origins": [${JSON.stringify(options.laneOrigin)}],
    // Gray publishes the release list; it is signed, never read from an unsigned endpoint.
    "release_list": ${JSON.stringify(options.releaseListUrl)},
    // Gray's release-signing key, pinned here. Init writes zeros: replace it before starting
    // (run and doctor refuse the placeholder).
    "release_public_key": ${JSON.stringify(options.releasePublicKey)},
${options.releaseFreshnessPublicKey === undefined ? "" : `    // Gray's freshness key (D137): a list that carries expires_at stays current past a day while the
    // freshness document Gray publishes beside it (.freshness.json) counts.
    "release_freshness_public_key": ${JSON.stringify(options.releaseFreshnessPublicKey)},
`}    // The dstack instance each origin must be: credentials are sealed only to a lane whose
    // quote-bound event log reports this app id and a key provider "kms" with this CA public key.
    // Gray publishes both with the origin. Init writes zeros: run and doctor refuse them.
    "instances": {
      ${JSON.stringify(options.laneOrigin)}: {
        "app_id": ${JSON.stringify(options.appId ?? APP_ID_PLACEHOLDER)},
        "kms_ca_pubkey": ${JSON.stringify(options.kmsCaPubkey ?? KMS_CA_PUBKEY_PLACEHOLDER)}
      }
    },
    // Refuse a list older than this (seconds), so a withheld withdrawal is noticed. Default 86400.
    "release_list_max_age": 86400
  },

  // A release is accepted automatically after this many days counted from this agent's own first
  // sight (never from a time Gray publishes). Not used with a release contract (\`chain\` below, every
  // pairing now): the contract's release delay decides (gray-assistant releases delay <hours>).
  "releases": { "accept": "auto-after-delay", "delay_days": 7 },

  // ---- scheduler ---------------------------------------------------------------------------
  "scheduler": {
    // Plain HTTP on the compose network; TLS is terminated by your proxy (see proxy/).
    "listen": { "host": "0.0.0.0", "port": 8080 },
    // The TLS-terminated origin registered with Gray; the TEE calls this. No path, query or fragment.
    "public_url": ${JSON.stringify(options.schedulerUrl)}
    // Optional: a 0600 file holding the bearer token for POST /v1/admin/reset.
    // "admin_token_file": "./admin-token"
  },

  // ---- accounts ----------------------------------------------------------------------------
  // file | http. file reads accounts.json beside this file (0600: it holds tokens).
  "source": {
    "kind": "file",
    "path": "./accounts.json"
  },

  // ---- tunables (defaults shown; every bound is in the package's IMPLEMENTATION_NOTES.md) ----
  "lease_lifetime": 3600,        // seconds a sealed bundle stays valid
  "renew_fraction": 0.5,         // renew after this fraction of the lease
  "healthz_poll": 5,             // seconds between /healthz boot checks
  "source_poll": 30,             // seconds between source polls
  "inflight_ttl": 600,           // seconds a pick lease lives without a report
  "affinity_ttl": 3600,          // seconds an idle conversation stays on one account (1-720 minutes)
  "report_max_age": 3600,        // seconds a saved attestation may be used to seal
  "release_poll": 300,           // seconds between release-list fetches
  "tick_ms": 1000,               // supervisor round interval, milliseconds
  "cooldowns": { "rate_limited_seconds": 60, "overloaded_seconds": 30 },
  "pccs_url": null,              // an Intel PCCS URL, or null for Intel PCS
  "replay_cap": 100000,          // signed scheduler nonces remembered per window
  // "affinity_cap": 64,          // conversation bindings kept in memory; default 4 x the pool size
  "state_file": "./state.json",  // atomic-rename state; only the agent writes it
  "status_file": "./status.json" // status snapshot of an agent process (no kit runs one now; doctor reads an old one as stale); control.json sits beside state_file
}
`;
}

/** The lane record repeated in every registration document (the console's endpoint shape). */
export function laneEndpointRecord(options: InitDocumentOptions): JsonObject {
  return {
    relay_id: options.relayId,
    signing_public_key: options.relayPublicKey,
    scheduler_url: options.schedulerUrl,
    scheduler_public_key: options.relayPublicKey,
  };
}

/**
 * One registration document per vendor endpoint. They all carry the same lane record, because Gray
 * stores the relay once per endpoint; editing one and not the others is a registration mistake the
 * notes warn about. The endpoint's `key_id` rule and the egress note are stated on every document
 * so a reader of one file needs no other file.
 */
export function registrationDocuments(options: InitDocumentOptions): ReadonlyArray<{ readonly name: string; readonly fileName: string; readonly value: JsonObject }> {
  return VENDOR_ENDPOINTS.map((endpoint) => ({
    name: endpoint.name,
    fileName: `${INIT_FILES.registrationDir}/${endpoint.name}.json`,
    value: {
      schema: "gray-relay-registration/1",
      vendor: endpoint.vendor,
      base_url: endpoint.baseUrl,
      protocols: [...endpoint.protocols],
      native_paths: [...endpoint.nativePaths],
      endpoint: laneEndpointRecord(options),
      key_id_rule:
        "key_id = relay_id: the scheduler signs every answer under the relay_id below, and the TEE pins that id. The relay-key.json file's key_id is local metadata only and is never sent.",
      keys_note:
        "signing_public_key and scheduler_public_key are the same Ed25519 key in v1; splitting them is not supported. Register the relay_id once; changing the key means a new relay_id.",
      egress_note:
        "An account whose source declares a proxy has every vendor call made through that proxy: egress in the CVM sends each call of the account through it. An account without one leaves from the CVM's own address. Gray and you never see customer content.",
      registration_steps: [
        "Paste this endpoint record into the Gray console's provider registration for this vendor.",
        "Register the same relay_id and lane record for every vendor endpoint at the same time; a partial edit leaves the lane inconsistent.",
        "Keep relay-key.json 0600 and backed up; the key file is your identity.",
      ],
    },
  }));
}

// ---- init --pair (docs/confidential-lane-supply-implementation.md S57) -------------------------

/** What only the relay has, which `init --pair` cannot know: `run` refuses these and `doctor` names them. */
export const REGISTRY_USERNAME_PLACEHOLDER = "REPLACE-WITH-REGISTRY-USER";
/** The Unix epoch: a token expiry no real registry token has. `init --pair` before v1.7 wrote it; `run` refuses it. */
export const REGISTRY_EXPIRES_AT_PLACEHOLDER = "1970-01-01T00:00:00Z";
/** `stack.registry.username`'s rule (daemon/config.ts), which `init --pair --registry-user` checks before pairing. */
export const REGISTRY_USERNAME_PATTERN = /^[\x21-\x7e]{1,128}$/;

/** An instant at second precision in UTC (`YYYY-MM-DDTHH:MM:SSZ`), the form the config's instants take; null otherwise. */
export function utcSecondsMs(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === `${value.slice(0, -1)}.000Z` ? ms : null;
}
/** The registry host when Gray's answer names neither a registry nor an image. */
export const REGISTRY_HOST_PLACEHOLDER = "registry.example";
/** The token service's origin when Gray's answer names neither a token URL nor a tunnel. */
export const TOKEN_URL_PLACEHOLDER = "https://token.example";
/** A relay image under `registry` with a digest of zeros, which no image has. */
export function relayImagePlaceholder(registry: string): string {
  return `${registry}/replace-with-your-image@sha256:${"0".repeat(64)}`;
}
/** Whether `image` is `relayImagePlaceholder`'s (any registry). */
export function isRelayImagePlaceholder(image: string): boolean {
  return image.endsWith(`/replace-with-your-image@sha256:${"0".repeat(64)}`);
}

/** Where the kit's compose mounts the config for every command (`GRAY_ASSISTANT_CONFIG` there). */
export const KIT_CONTAINER_CONFIG = "/etc/gray-assistant/gray-assistant.jsonc";
/**
 * Set to "1" only by the compose file `init --pair` and `upgrade` write, in the agent and page services: the one sign
 * that a command runs as `docker compose run … agent` (`agentCli`). The config path cannot say it: the image sets
 * GRAY_ASSISTANT_CONFIG to the same path, which is also a host install's default (ruled 2026-12-21).
 */
export const KIT_COMPOSE_MARKER = "GRAY_ASSISTANT_KIT_COMPOSE";
/** The container paths the kit's compose mounts: the kit and the state volume. */
export const KIT_MOUNT = "/run/secrets";
/** The page's port the kit's compose.yaml publishes on the host's 127.0.0.1 (the ui's DEFAULT_UI_PORT). */
export const KIT_UI_PORT = 7470;
export const STATE_MOUNT = "/var/lib/gray-assistant";
/** The agent's scheduler listener in the kit's config. */
export const PAIRED_LISTEN = Object.freeze({ host: "127.0.0.1", port: 18080 });

/** One hash `init --pair` accepts: a compose release or an OS image of Gray's list, and the name the comment gives it. */
export interface PairingAcceptedHash {
  readonly hash: string;
  readonly kind: "release" | "os_image";
  /** The release's tag (or commit) or the OS image's version, for the config's comment and the CLI's lines. */
  readonly name: string;
}

/** The values `pairedConfigText` writes: Gray's answer, resolved, and the pairing's facts. */
export interface PairedConfigOptions {
  readonly relayId: string;
  /** Gray's release list and keys, or null when Gray publishes none (init's placeholders then). */
  readonly release: { readonly list: string; readonly publicKey: string; readonly freshnessPublicKey: string | null } | null;
  readonly reportOrigin: string;
  /** Written only when it is not the tunnel's origin (the config's default). */
  readonly tokenUrl: string | null;
  readonly tunnel: { readonly server: string; readonly zone: string } | null;
  readonly relayImage: string;
  readonly registryHost: string;
  /**
   * The pull token's user and expiry (`--registry-user`, `--registry-expires-at`); null: the user's placeholder. A null
   * `expiresAt` (no `--registry-expires-at`) writes no `expires_at`: a token with no known expiry.
   */
  readonly registryLogin: { readonly username: string; readonly expiresAt: string | null } | null;
  readonly pairing: { readonly gray: string; readonly fingerprint: string; readonly pairedAt: string };
  /** The releases of Gray's verified list at pairing (`releases.accepted_at_pairing`); none when it was not read. */
  readonly acceptedAtPairing: readonly PairingAcceptedHash[];
  /**
   * Phase 2: the relay's contract and how the kit reads it (the `chain` member, src/chain/config.ts), from Gray's chain
   * terms and the guardian; absent or null for a phase-1 pairing.
   */
  readonly chain?: {
    readonly chainId: number;
    readonly rpc: readonly [string, string];
    readonly proposer: string;
    readonly guardian: string;
    /** Relative: a file of the kit directory (beside the config, or under KIT_MOUNT in the compose container). */
    readonly guardianKey: string;
    readonly contract: string;
    readonly dstackKms: string;
    /** The relay's release delay in seconds, which the contract is initialised with. */
    readonly releaseDelaySeconds: bigint;
  } | null;
}

/**
 * A tag or version from Gray's list as the config's comment and the CLI print it: printable ASCII only and at most 64
 * characters, so no name can end the comment line and add config text.
 */
export function printableReleaseName(name: string): string {
  return name.replace(/[^\x20-\x7e]/gu, "?").slice(0, 64);
}

/** The `releases` member: with the pairing's acceptances, one hash a line with its name. */
function pairedReleasesText(accepted: readonly PairingAcceptedHash[]): string {
  if (accepted.length === 0) {
    return `  // A release is accepted this many days after this agent first saw it; "manual" to accept each one yourself.
  "releases": { "accept": "auto-after-delay", "delay_days": 7 },`;
  }
  const lines = accepted.map((entry, index) => `      ${JSON.stringify(entry.hash)}${index === accepted.length - 1 ? "" : ","} // ${entry.kind === "release" ? "release" : "OS image"} ${printableReleaseName(entry.name)}`);
  return `  // A release is accepted this many days after this agent first saw it; "manual" to accept each one yourself.
  // accepted_at_pairing: what Gray's signed list named when you paired, which joining trusts. The agent accepts
  // each once, when it first sees it in the list, and records it in control.json; later releases wait delay_days.
  "releases": {
    "accept": "auto-after-delay",
    "delay_days": 7,
    "accepted_at_pairing": [
${lines.join("\n")}
    ]
  },`;
}

/**
 * The config `init --pair` writes: every value Gray answered in place, the container paths, and what only the relay
 * has as placeholders. No `policy_bundle` (a stack-only relay runs none, S23) and no `lane.origins`: the lane's origin
 * and instance come from Gray after Deploy (`stack.instance`, docs/relay-stack-provisioner.md P12).
 *
 * A phase-2 config (with `chain`) has none of the members only the host agent of phase 1 read, which no kit runs any
 * more (provider review 2026-11-17, item 3): `releases` (the agent's own acceptance after `delay_days`; the contract and
 * its release delay decide now), `scheduler` (the agent's listener) and `tunnel` (the rendezvous that gave that
 * listener a public name). Its `stack.token_url` is then written out, since the tunnel's origin was its default. A
 * config that still has them reads as before: the members stay in the schema, and nothing of phase 2 reads them.
 */
export function pairedConfigText(options: PairedConfigOptions): string {
  const j = (value: unknown): string => JSON.stringify(value);
  const release = options.release ?? { list: RELEASE_LIST_PLACEHOLDER, publicKey: RELEASE_PUBLIC_KEY_PLACEHOLDER, freshnessPublicKey: null };
  const phase2 = options.chain !== undefined && options.chain !== null;
  const phase1Only = phase2
    ? ""
    : `
${pairedReleasesText(options.acceptedAtPairing)}

  // The agent's listener; the tunnel delivers your public name to it.
  "scheduler": { "listen": { "host": ${j(PAIRED_LISTEN.host)}, "port": ${PAIRED_LISTEN.port} } },
`;
  const tunnel = phase2 || options.tunnel === null ? "" : `
  // Gray's rendezvous: your public name without a public address.
  "tunnel": { "server": ${j(options.tunnel.server)}, "zone": ${j(options.tunnel.zone)} },
`;
  return `{
  // Written by gray-assistant init --pair from Gray's answer at ${options.pairing.pairedAt}; doctor names the source.
  "relay_id": ${j(options.relayId)},
  // Your deployment key (0600). Gray holds only its public half; back the file up.
  "key": ${j(`${KIT_MOUNT}/relay-key.json`)},

  // Gray's signed release list and its keys. The lane's origin and instance come from Gray after Deploy.
  "lane": {
    "release_list": ${j(release.list)},
    "release_public_key": ${j(release.publicKey)},
${release.freshnessPublicKey === null ? "" : `    "release_freshness_public_key": ${j(release.freshnessPublicKey)},\n`}    "release_list_max_age": 86400
  },
${phase1Only}
  // Your accounts; gray-assistant's page (gray-assistant ui) adds them here.
  "source": { "kind": "file", "path": ${j(`${STATE_MOUNT}/accounts.json`)} },

  "state_file": ${j(`${STATE_MOUNT}/state.json`)},
  "status_file": ${j(`${STATE_MOUNT}/status.json`)},

  "stack": {
    // The lane's values come from Gray once the VM is deployed.
    "instance": "gray",
    ${isRelayImagePlaceholder(options.relayImage)
      ? `// TODO: init --pair never copies your image or registry from Gray's pairing answer without --relay-image.
    // Set stack.relay_images and stack.registry.host to the digest from your own registry or CI, then confirm it:
    //   docker compose run --rm --no-deps agent stack images confirm <registry>/<repository>@sha256:<64 hex>`
      : "// Your image, pinned by digest: the only one the VM is told to run."}
    "relay_images": [${j(options.relayImage)}],
    // The read-only pull token the VM gets once its quote checks out: ${
      options.registryLogin === null
        ? `put the token in password_file and fill the
    // user; add "expires_at" (YYYY-MM-DDTHH:MM:SSZ) when the token has an expiry.`
        : `the token is password_file; change the user
    // (and "expires_at", YYYY-MM-DDTHH:MM:SSZ, when the token has an expiry) with the token.`
    }
    "registry": {
      "host": ${j(options.registryHost)},
      "username": ${j(options.registryLogin?.username ?? REGISTRY_USERNAME_PLACEHOLDER)},
      "password_file": ${j(`${KIT_MOUNT}/registry-password`)}${options.registryLogin?.expiresAt ? `,
      "expires_at": ${j(options.registryLogin.expiresAt)}` : ""}
    },
    "issue_log": ${j(`${STATE_MOUNT}/pull-tokens.jsonl`)},
${options.tokenUrl === null ? "" : `    "token_url": ${j(options.tokenUrl)},\n`}    "report_origin": ${j(options.reportOrigin)}
  },
${tunnel}
  // gray-assistant's page stays off on the public origin; ui.public set to true turns it on (passkeys only, GUIDE §12).
${pairedChainText(options.chain ?? null)}
  "pairing": { "gray": ${j(options.pairing.gray)}, "fingerprint": ${j(options.pairing.fingerprint)}, "paired_at": ${j(options.pairing.pairedAt)} }
}
`;
}

/** The `chain` member of a phase-2 pairing (an empty line for phase 1). */
function pairedChainText(chain: PairedConfigOptions["chain"] | null): string {
  if (chain === null || chain === undefined) return "";
  const j = (value: unknown): string => JSON.stringify(value);
  return `
  // Phase 2: your contract on Base, its app id. Gray deploys it at Deploy with the guardian's approvals this
  // pairing signed; guardian-key.json is your release veto: back it up, never share it. Two endpoints of different
  // providers, which must agree; you may name others.
  "chain": {
    "chain_id": ${chain.chainId},
    "rpc": [${j(chain.rpc[0])}, ${j(chain.rpc[1])}],
    "proposer": ${j(chain.proposer)},
    "guardian": ${j(chain.guardian)},
    "guardian_key": ${j(chain.guardianKey)},
    "contract": ${j(chain.contract)},
    "dstack_kms": ${j(chain.dstackKms)},
    // Your release delay: how long a Gray release waits for your veto before it takes effect without your approval
    // (an upgrade of the contract always waits 7 days). Change it with gray-assistant releases delay <hours>.
    "release_delay_seconds": ${chain.releaseDelaySeconds.toString()}
  },
`;
}

/** The compose file `init --pair` writes beside the config when it runs from the published image (`$GRAY_ASSISTANT_IMAGE`). */
export const PAIRED_COMPOSE_FILE = "compose.yaml";

/** This kit's version without its build (`1.9.1` of `1.9.1+0123456789ab`): what compose.yaml's `# kit` line names. */
export const KIT_VERSION: string = RELAY_KIT_VERSION.split("+")[0] as string;
/**
 * compose.yaml's line naming the kit that wrote it (`# kit 1.9.1`), from kit 1.9.1 on: `upgrade` names its backups of
 * the files it replaces after that kit. A directory an earlier kit wrote has no such line.
 */
export const COMPOSE_KIT_LINE = /^# kit ([0-9A-Za-z][0-9A-Za-z.-]{0,40})$/mu;

/** The compose project and network of a paired relay's kit: one per relay, so several relays share a host. */
export function pairedComposeName(relayId: string): string {
  return `gray-assistant-${relayId}`;
}

/**
 * The kit's own compose file, so each command runs from the kit directory as it is with
 * `docker compose run --rm --no-deps agent <command>`. `image` is the
 * image `init` ran from, as its build named it; JSON quoting keeps it one YAML scalar. The project, its volume and its
 * network are named after the relay (`pairedComposeName`; a Gray relay ID is lower-case letters, digits and hyphens,
 * a valid compose project name): the network takes the project's name (`COMPOSE_PROJECT_NAME`, which compose sets
 * for interpolation from `name:`, `-p` or the environment), so a project started under another name keeps its network
 * beside it, and the relay's own software joins it by that name.
 *
 * `keep` is what `upgrade` carries over from an older kit's file: its project name (the one kits up to 1.1.1 wrote, under the old name)
 * and its state volume's key, so the project keeps its volume and network. `kitVersion` is the kit the file names in
 * its `# kit` line (COMPOSE_KIT_LINE): this one.
 */
export function pairedComposeText(image: string, relayId: string, keep: { readonly name?: string; readonly stateVolume?: string } = {}, kitVersion: string = KIT_VERSION): string {
  const name = keep.name ?? pairedComposeName(relayId);
  const volume = keep.stateVolume ?? "relay-state";
  // What every container of the kit is held to, whichever command it runs.
  const hardened = `    read_only: true
    user: "10001:10001"
    # Core dumps can contain a credential; no swap keeps your secrets out of a swap file.
    ulimits:
      core: 0
    mem_limit: 512m
    memswap_limit: 512m
    pids_limit: 256
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    tmpfs:
      - /tmp:size=64m,mode=1777,noexec,nosuid,nodev
    environment:
      GRAY_ASSISTANT_CONFIG: ${KIT_CONTAINER_CONFIG}
      ${KIT_COMPOSE_MARKER}: "1"
    logging:
      driver: local
    volumes:
      - ./${INIT_FILES.config}:${KIT_CONTAINER_CONFIG}:ro
      - .:${KIT_MOUNT}:ro
      - ${volume}:${STATE_MOUNT}
    networks:
      - relay`;
  return `# gray-assistant's agent, written by \`gray-assistant init --pair\`. Run each command from this
# directory, one at a time: docker compose run --rm --no-deps agent <command> (deliver, accounts push, login <id>, ...).
# Nothing of it runs all the time, unless you start the operators' page below.
#
# The directory is the kit: mounted read-only at ${KIT_MOUNT} (the paths gray-assistant.jsonc names), its config where the
# image's command reads it. Every kit file is owned by 10001:10001 (the agent's uid) with mode 0600 or 0400, as
# \`init\` wrote it; add registry-password the same way. The agent's state is the ${volume} volume.
#
# Change a config member with the agent's own writer, not an editor (the config is mounted read-only below, so the
# writer gets the kit mounted writable); the next command reads it:
#   docker compose run --rm --no-deps -v "$PWD:/work" agent config set --config /work/gray-assistant.jsonc stack.registry.expires_at <YYYY-MM-DDTHH:MM:SSZ>
# The gray-assistant page for one person on this host, only while they add an account by hand (stop it with Ctrl-C),
# on http://127.0.0.1:${KIT_UI_PORT}:
#   docker compose run --rm --no-deps --service-ports agent ui --host 0.0.0.0
# Add to this file (another network, TZ, ...) in compose.override.yaml beside it, which docker compose merges; this
# file is rewritten by the next init --pair --force, the override is not.
#
# The project is named after your deployment id, so several deployments on one host do not share a container, volume or network.
# The kit that wrote this file; gray-assistant upgrade names its backups of the files it replaces after it:
# kit ${kitVersion}
name: ${JSON.stringify(name)}

services:
  agent:
    image: ${JSON.stringify(image)}
    # No restart policy and a profile: \`docker compose run\` starts the service for one command (naming it enables its
    # profile), and a \`docker compose up -d\` starts nothing, so no agent keeps restarting on a host.
    profiles:
      - cli
${hardened}
    # The page's port, on the host's 127.0.0.1 only, and only for a run with --service-ports (gray-assistant ui --host
    # 0.0.0.0); no other command publishes it, and no other network reaches it.
    ports:
      - "127.0.0.1:${KIT_UI_PORT}:${KIT_UI_PORT}"

  # The operators' page: where your operators add accounts, sign accounts in and set proxies, with a passkey and no
  # terminal. Name its address in the config first (ui.origin, an https origin of your own that your TLS proxy forwards
  # to 127.0.0.1:${KIT_UI_PORT} of this host), then:
  #   docker compose up -d page          start it (naming the service enables its profile)
  #   docker compose run --rm --no-deps agent ui enroll      a one-time link that adds an operator's passkey
  #   docker compose stop page           stop it; nothing the VM serves depends on it
  page:
    image: ${JSON.stringify(image)}
    profiles:
      - page
    # --service: it prints no one-time link, since what it prints is kept as this container's log.
    command: ["ui", "--service", "--host", "0.0.0.0"]
    restart: unless-stopped
${hardened}
    ports:
      - "127.0.0.1:${KIT_UI_PORT}:${KIT_UI_PORT}"

networks:
  relay:
    # Named after the compose project (the name above, or the one docker compose -p or COMPOSE_PROJECT_NAME gives),
    # so your own software (the service an http source reads) joins it by that name with
    # \`external: true\` and the config's source.url names that service.
    name: "\${COMPOSE_PROJECT_NAME}"

volumes:
  ${volume}:
`;
}

/** nginx: TLS termination and a byte-transparent reverse proxy to the agent's plain HTTP port. */
export function initNginxSnippet(options: InitDocumentOptions): string {
  const host = new URL(options.schedulerUrl).hostname;
  return `# gray-assistant: nginx TLS termination in front of the agent's plain-HTTP scheduler.
# Put the certificate and key where the paths below point, then include this file from nginx.conf's
# http block. The agent listens on the compose network; nothing on the host exposes port 8080.
upstream gray_assistant {
    server agent:8080;
    keepalive 16;
}

server {
    listen 443 ssl;
    http2 on;
    server_name ${host};

    ssl_certificate     /etc/nginx/tls/fullchain.pem;
    ssl_certificate_key /etc/nginx/tls/key.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;

    # The scheduler request path is small, but a report batch can be a few MiB. Never buffer the
    # body: the signature covers the exact bytes, and buffering must not rewrite them.
    client_max_body_size 8m;
    proxy_request_buffering off;
    proxy_buffering off;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header Connection "";

    location / {
        proxy_pass http://gray_assistant;
        proxy_read_timeout 30s;
    }
}
`;
}

/** Caddy: the same termination, for operators who already run Caddy or want its ACME client. */
export function initCaddySnippet(options: InitDocumentOptions): string {
  const host = new URL(options.schedulerUrl).hostname;
  return `# gray-assistant: Caddy terminates TLS and proxies every byte unchanged to the agent.
# Replace the tls line with \`tls <account-email>\` to let Caddy's ACME client issue the certificate
# (DNS-01 or HTTP-01 as your zone allows); the agent itself contains no TLS code.
${host} {
    tls /etc/caddy/tls/fullchain.pem /etc/caddy/tls/key.pem

    reverse_proxy agent:8080 {
        # Flush as the agent writes: a signed answer must not wait for a buffer.
        flush_interval -1
        # Keep the request body byte for byte; the signature is over those bytes.
        transport http {
            read_buffer 0
        }
    }
}
`;
}
