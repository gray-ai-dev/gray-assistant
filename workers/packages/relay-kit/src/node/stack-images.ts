/**
 * `gray-assistant stack images [list | confirm <registry/repo@sha256:...>]` (P0-16): non-interactive explicit digest
 * confirmation stored in the writable state volume (`control.json` beside `state_file`, e.g.
 * `/var/lib/gray-assistant/control.json`). Never writes back to `:ro` `gray-assistant.jsonc`.
 *
 * Anti-bypass contract:
 * - No interactive y/N prompt, no `--yes` flag, and no `deliver --confirm-image` shortcut.
 * - Whenever guidance mentions an unconfirmed configured image, the configured image is printed on its own line for
 *   human visual comparison, while the copyable confirmation command prints ONLY the placeholder
 *   `IMAGE_CONFIRM_PLACEHOLDER` with a note to obtain the digest from the operator's own registry or CI.
 *   Never pre-fill an unconfirmed config digest into a runnable `stack images confirm` command.
 */
import { toJsonString } from "@gray/json";
import { isStackRelayImage } from "@gray/lane-verify";
import type { DaemonControl } from "../daemon/types.ts";
import { RelayKitError } from "../errors.ts";
import { isRelayImagePlaceholder } from "../init.ts";
import type { LoadedRelayConfig } from "./config-file.ts";
import { confirmStackImageState, readControlView } from "./control.ts";
import { controlFileBeside } from "./daemon/control-file.ts";
import { agentCli } from "./agent-cli.ts";

/** Refusal code when a configured image digest has not been confirmed in writable `control.json`. */
export const STACK_IMAGE_NOT_CONFIRMED = "stack_image_not_confirmed";
/** Refusal code when `stack images confirm <digest>` names an image not listed in `stack.relay_images`. */
export const STACK_IMAGE_NOT_CONFIGURED = "stack_image_not_configured";
/** Placeholder shown in every runnable `stack images confirm` hint (never pre-filled with an unconfirmed digest). */
export const IMAGE_CONFIRM_PLACEHOLDER = "<registry>/<repository>@sha256:<64 hex>";
/**
 * Runnable confirmation command template with placeholder only, in the form the operator runs it (`agentCli`). The
 * placeholder is the image's shape (kit 1.14.0 printed `IMAGE_CONFIRM_PLACEHOLDER`, and people passed a bare
 * `sha256:` digest, which `confirm` refuses).
 */
export function imageConfirmCommand(): string {
  return `${agentCli()} stack images confirm ${IMAGE_CONFIRM_PLACEHOLDER}`;
}

export interface StackImagesIo {
  readonly stdout: (line: string) => void;
  readonly stderr: (line: string) => void;
  readonly now: () => number;
}

/** Whether `image` has been explicitly confirmed by the operator in `control.json`. */
export function isStackImageConfirmed(control: DaemonControl, image: string): boolean {
  return (control.confirmedStackImages ?? []).includes(image);
}

/**
 * Anti-bypass guidance for an unconfirmed configured image:
 * - `configuredLine` carries the configured image + registry on its own separate line for human visual comparison.
 * - `confirmLine` carries ONLY the placeholder `IMAGE_CONFIRM_PLACEHOLDER` and instructs the operator to
 *   obtain the digest from their own registry or CI (never pre-filling the unconfirmed config digest).
 */
export function unconfirmedConfiguredImageGuidance(
  configuredImage: string,
  registryHost: string,
): {
  readonly configuredLine: string;
  readonly confirmLine: string;
  readonly placeholderCommand: string;
} {
  return {
    configuredLine: `configured image: ${configuredImage} (registry ${registryHost})`,
    confirmLine: `obtain the expected digest from your own registry or CI, compare it with the configured image line above, and run \`${imageConfirmCommand()}\``,
    placeholderCommand: imageConfirmCommand(),
  };
}

function stackOf(config: LoadedRelayConfig): NonNullable<LoadedRelayConfig["daemon"]["stack"]> {
  const stack = config.daemon.stack;
  if (stack === null) throw new RelayKitError("usage", `the config has no \`stack\` section: \`${agentCli()} stack images\` is for a deployment's lane`);
  return stack;
}

/** `stack images` / `stack images list`: show configured images and whether each is confirmed in `control.json`. */
export async function stackImagesList(options: { readonly config: LoadedRelayConfig; readonly io: StackImagesIo }): Promise<number> {
  const { config, io } = options;
  const stack = stackOf(config);
  const controlFile = controlFileBeside(config.daemon.stateFile);
  const view = await readControlView(config.daemon.stateFile, controlFile);
  const current = view.control.stackCurrentImage ?? stack.currentImage;
  const confirmedSet = new Set(view.control.confirmedStackImages ?? []);
  const stamps = view.control.confirmedStackImagesAtMs ?? {};
  const unconfirmed = stack.relayImages.filter((image) => !confirmedSet.has(image));
  const currentConfirmed = confirmedSet.has(current);

  io.stdout(`relay_id      ${config.daemon.relayId}\n`);
  io.stdout(`control_file  ${controlFile}${view.source === "malformed" ? " (malformed)" : ""}\n`);
  io.stdout(`current_image ${current} (${currentConfirmed ? "confirmed" : "unconfirmed"})\n`);
  for (const image of stack.relayImages) {
    const confirmed = confirmedSet.has(image);
    const stamped = stamps[image];
    const detail = confirmed ? (stamped === undefined ? "confirmed" : `confirmed ${new Date(stamped).toISOString()}`) : "unconfirmed";
    io.stdout(`configured image: ${image} (registry ${stack.registry.host}) [${detail}]\n`);
  }
  if (unconfirmed.length > 0 || !currentConfirmed) {
    io.stderr(
      `gray-assistant stack images: unconfirmed image(s) present; obtain the expected digest from your own registry or CI, compare it with the configured image line(s) above, and run \`${imageConfirmCommand()}\`\n`,
    );
  }
  io.stdout(
    `${toJsonString({
      command: "stack.images",
      ok: view.source !== "malformed",
      relay_id: config.daemon.relayId,
      control_file: controlFile,
      control_source: view.source,
      current_image: current,
      current_confirmed: currentConfirmed,
      configured_images: [...stack.relayImages],
      confirmed_images: [...confirmedSet].sort(),
      unconfirmed_images: unconfirmed,
    })}\n`,
  );
  return view.source === "malformed" ? 1 : 0;
}

/**
 * `stack images confirm <registry/repo@sha256:...>`: explicitly confirm a pinned stack image digest in writable
 * `control.json`. Refuses an image not listed in `stack.relay_images` so a tampered config cannot pass unnoticed.
 */
export async function stackImagesConfirm(options: { readonly config: LoadedRelayConfig; readonly image: string; readonly io: StackImagesIo }): Promise<number> {
  const { config, io } = options;
  const stack = stackOf(config);
  const image = options.image.trim();
  if (!isStackRelayImage(image) || isRelayImagePlaceholder(image)) {
    throw new RelayKitError(
      "usage",
      `stack images confirm takes a pinned image reference (<registry>/<repository>@sha256:<64 lower-case hex>) obtained from your own registry or CI: ${imageConfirmCommand()}`,
    );
  }
  const controlFile = controlFileBeside(config.daemon.stateFile);
  if (!stack.relayImages.includes(image)) {
    for (const configured of stack.relayImages) {
      io.stderr(`gray-assistant stack images confirm: configured image: ${configured} (registry ${stack.registry.host})\n`);
    }
    io.stderr(
      `gray-assistant stack images confirm: the image you passed is not listed in stack.relay_images; check for tampering or add it to stack.relay_images with \`gray-assistant config set\` first; nothing was confirmed\n`,
    );
    io.stdout(
      `${toJsonString({
        command: "stack.images.confirm",
        ok: false,
        relay_id: config.daemon.relayId,
        code: STACK_IMAGE_NOT_CONFIGURED,
        image,
        configured_images: [...stack.relayImages],
        control_file: controlFile,
      })}\n`,
    );
    return 1;
  }
  const before = await readControlView(config.daemon.stateFile, controlFile);
  const alreadyConfirmed = isStackImageConfirmed(before.control, image);
  const nowMs = io.now();
  const after = await confirmStackImageState(controlFile, config.daemon.stateFile, image, { nowMs });
  io.stdout(
    `gray-assistant stack images confirm: ${alreadyConfirmed ? "already confirmed" : "confirmed"} ${image} in ${controlFile} (writable state volume; gray-assistant.jsonc untouched)\n`,
  );
  io.stdout(
    `${toJsonString({
      command: "stack.images.confirm",
      ok: true,
      relay_id: config.daemon.relayId,
      image,
      already_confirmed: alreadyConfirmed,
      confirmed_at_ms: BigInt(nowMs),
      control_file: controlFile,
      confirmed_images: [...(after.control.confirmedStackImages ?? [])],
    })}\n`,
  );
  return 0;
}
