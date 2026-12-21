/**
 * The Node side's file rules. They are here, not in the pure modules, because permissions and paths
 * are the operator's environment.
 *
 * A key file is read only when it is a regular file (not a symlink) with no group or other bits
 * (0600, or stricter). That is a refusal, not a warning: a seed another local account can read is a
 * seed that can sign bundles and scheduler answers. Account and token files hold secrets too, but
 * the task names key files; those two get a warning on stderr instead, so an operator with a
 * conventional umask can still work while seeing what is loose.
 *
 * Every read has a byte cap, and every error message says what failed, never what was in the file: a
 * platform JSON error can echo a snippet of a credential.
 */
import { chmodSync, closeSync, constants, lstatSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeSync, type Stats } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { utf8Text } from "@gray/relay-connector";
import { RelayKitError } from "../errors.ts";
import { writeAtomicPrivateFile } from "./daemon/atomic-file.ts";

/** What a file is, for an error message; never its contents. */
export type FileKind = string;

function statOf(path: string, what: FileKind): Stats {
  try {
    return lstatSync(path);
  } catch {
    throw new RelayKitError("io", `cannot read ${what} ${path}`);
  }
}

/** Read a regular file's bytes, refusing a symlink and a directory, with a size cap. */
export function readFileBytes(path: string, what: FileKind, maxBytes: number): Uint8Array {
  const stat = statOf(path, what);
  if (stat.isSymbolicLink()) throw new RelayKitError("io", `${what} ${path} is a symbolic link`);
  if (!stat.isFile()) throw new RelayKitError("io", `${what} ${path} is not a regular file`);
  if (stat.size > maxBytes) throw new RelayKitError("io", `${what} ${path} is larger than ${maxBytes} bytes`);
  try {
    return new Uint8Array(readFileSync(path));
  } catch {
    throw new RelayKitError("io", `cannot read ${what} ${path}`);
  }
}

/** Read strict UTF-8 text from a regular file. */
export function readFileText(path: string, what: FileKind, maxBytes: number): string {
  const bytes = readFileBytes(path, what, maxBytes);
  try {
    return utf8Text(bytes);
  } catch {
    throw new RelayKitError("io", `${what} ${path} is not valid UTF-8`);
  }
}

/** Whether a stat mode lets group or others read the file. Windows has no such bits. */
export function isGroupOrOtherReadable(mode: number): boolean {
  if (process.platform === "win32") return false;
  return (mode & 0o077) !== 0;
}

/** Read a key file only when it is private; returns its text. */
export function readPrivateFile(path: string, what: FileKind, maxBytes: number): string {
  const stat = statOf(path, what);
  if (stat.isSymbolicLink()) throw new RelayKitError("unsafe_key_file", `${what} ${path} is a symbolic link`);
  if (!stat.isFile()) throw new RelayKitError("unsafe_key_file", `${what} ${path} is not a regular file`);
  if (isGroupOrOtherReadable(stat.mode)) {
    throw new RelayKitError("unsafe_key_file", `${what} ${path} is readable by group or others; chmod 600 it`);
  }
  if (stat.size > maxBytes) throw new RelayKitError("io", `${what} ${path} is larger than ${maxBytes} bytes`);
  return readFileText(path, what, maxBytes);
}

/** Warn (never refuse) when a secret-bearing input other than a key file is group/other readable. */
export function warnLoosePermissions(path: string, what: FileKind, warn: (line: string) => void): void {
  try {
    const stat = statSync(path);
    if (isGroupOrOtherReadable(stat.mode)) warn(`warning: ${what} ${path} is readable by group or others; chmod 600 it`);
  } catch {
    // The read that follows reports the real error.
  }
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Write text or bytes as 0600, refusing to replace an existing file unless `force`.
 *
 * Without `force`: exclusive create with O_NOFOLLOW, so a symlink at the target (a dangling one too, which
 * `existsSync` cannot see) is refused and `keygen`'s "no overwrite" rule cannot be raced through a pre-planted link.
 * A write that fails part way removes the file it created.
 *
 * With `force`: an existing regular file (never a link) is replaced atomically (`writeAtomicPrivateFile`): the new
 * bytes go to a fresh temporary file that is renamed over the old one, so a full disk, a signal or a crash leaves the
 * old file (a live relay-key.json, gray-assistant.jsonc or compose.yaml) whole, never deleted or torn.
 */
export function writePrivateFile(path: string, text: string | Uint8Array, options: { readonly force?: boolean } = {}): void {
  if (options.force) {
    let existing: Stats | null = null;
    try {
      existing = lstatSync(path);
    } catch {
      // ENOENT is fine: there is nothing to replace.
    }
    // Never replace a symbolic link or a directory: the link could point anywhere the operator did not mean.
    if (existing !== null && (existing.isSymbolicLink() || !existing.isFile())) throw new RelayKitError("io", `${path} is not a regular file`);
    // As without `force`: the directory must be there already (the atomic writer would create it).
    if (existing === null && !isDirectory(dirname(resolve(path)))) throw new RelayKitError("io", `cannot write ${path}`);
    try {
      writeAtomicPrivateFile(path, text);
    } catch {
      throw new RelayKitError("io", `cannot write ${path}`);
    }
    return;
  }
  let fd: number;
  try {
    fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code === "EEXIST" || code === "ELOOP") {
      // EEXIST: something is already there. ELOOP (Linux): the path itself is a symlink, possibly
      // dangling. Either way we refuse rather than follow it.
      try {
        if (lstatSync(path).isSymbolicLink()) throw new RelayKitError("io", `${path} is a symbolic link`);
      } catch (statError) {
        if (statError instanceof RelayKitError) throw statError;
      }
      throw new RelayKitError("io", `${path} already exists (pass --force)`);
    }
    throw new RelayKitError("io", `cannot write ${path}`);
  }
  try {
    const bytes = typeof text === "string" ? Buffer.from(text, "utf8") : text;
    try {
      for (let at = 0; at < bytes.length; ) at += writeSync(fd, bytes, at, bytes.length - at);
    } finally {
      closeSync(fd);
    }
    chmodSync(path, 0o600);
  } catch {
    // The file is the one this call created: a torn copy is worse than none.
    try {
      unlinkSync(path);
    } catch {
      // Already gone.
    }
    throw new RelayKitError("io", `cannot write ${path}`);
  }
}

/** Create a directory (and its parents) for the key file, private when this process creates it. */
export function ensureDirectory(path: string): void {
  try {
    mkdirSync(path, { recursive: true, mode: 0o700 });
  } catch {
    throw new RelayKitError("io", `cannot create ${path}`);
  }
  const stat = statSync(path);
  if (!stat.isDirectory()) throw new RelayKitError("io", `${path} is not a directory`);
}

/**
 * Refuse, before a one-time code is spent, a directory this process cannot write the kit's files into: create and
 * remove a 0600 file in it (exclusive, never through a link). A directory that is not there yet is judged by its
 * nearest existing parent, where it would be created; nothing is left behind either way. `hint` names the fix
 * (in the published image the agent runs as uid 10001).
 */
export function assertDirectoryWritable(directory: string, hint: string): void {
  let probeIn = resolve(directory);
  for (;;) {
    let stat: Stats | null = null;
    try {
      stat = statSync(probeIn);
    } catch {
      // Not there: its parent is where it would be created.
    }
    if (stat !== null) {
      if (!stat.isDirectory()) throw new RelayKitError("io", `${probeIn} is not a directory`);
      break;
    }
    const parent = dirname(probeIn);
    if (parent === probeIn) throw new RelayKitError("io", `cannot create ${directory}`);
    probeIn = parent;
  }
  const probe = join(probeIn, `.gray-assistant-write-check-${randomBytes(6).toString("hex")}`);
  try {
    closeSync(openSync(probe, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code === "EACCES" || code === "EPERM" || code === "EROFS") {
      throw new RelayKitError("io", `${probeIn} is not writable by this user (${code}): ${hint}`);
    }
    throw new RelayKitError("io", `cannot write in ${probeIn}`);
  }
  try {
    unlinkSync(probe);
  } catch {
    throw new RelayKitError("io", `cannot remove ${probe}`);
  }
}
