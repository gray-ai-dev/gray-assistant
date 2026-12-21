/**
 * The one atomic writer the daemon's state file, the CLI's control file and the kit's `--force` replacements share: a
 * fresh 0600 temporary file beside the target (exclusive create, never through a link), write every byte, fsync the
 * file, rename over the target, then fsync the directory. A crash, a full disk or a signal leaves either the old or the
 * new complete document, never a torn one or none; the temporary name is random and removed on failure.
 *
 * The two documents are separate files on purpose (K5-3): the daemon writes `state.json`, the CLI
 * writes `control.json`, so neither writer's rename can replace the other's edit.
 */
import { closeSync, constants, fchmodSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, resolve } from "node:path";

/** Read a text file, or null when it is missing or unreadable. Never throws. */
export function readAtomicDocument(path: string): string | null {
  try {
    return readFileSync(resolve(path), "utf8");
  } catch {
    return null;
  }
}

/**
 * Errors of the directory fsync after the rename that mean "this file system does not sync directories" (FUSE, overlay,
 * NFS and some container mounts; Windows cannot open a directory for it). The file is already in place by then, so
 * the write succeeded.
 */
const UNSYNCABLE_DIRECTORY = new Set(["EINVAL", "EBADF", "EPERM", "EISDIR", "ENOTSUP"]);

export function isUnsyncableDirectoryError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return typeof code === "string" && UNSYNCABLE_DIRECTORY.has(code);
}

/** Write every byte of `bytes` to `fileDescriptor`: one write call may write fewer bytes than asked. */
function writeAll(fileDescriptor: number, bytes: Uint8Array): void {
  for (let at = 0; at < bytes.length; ) at += writeSync(fileDescriptor, bytes, at, bytes.length - at);
}

function syncDirectory(directory: string): void {
  let directoryDescriptor: number;
  try {
    directoryDescriptor = openSync(directory, "r");
  } catch (error) {
    if (isUnsyncableDirectoryError(error)) return;
    throw error;
  }
  try {
    fsyncSync(directoryDescriptor);
  } catch (error) {
    if (!isUnsyncableDirectoryError(error)) throw error;
  } finally {
    closeSync(directoryDescriptor);
  }
}

/** Write `text` as a 0600 file by atomic rename + fsync; throw only after cleaning the temporary. */
export function writeAtomicPrivateFile(path: string, text: string | Uint8Array): void {
  const target = resolve(path);
  const directory = dirname(target);
  mkdirSync(directory, { recursive: true });
  const temporary = `${target}.tmp-${process.pid}-${randomBytes(8).toString("hex")}`;
  const bytes = typeof text === "string" ? Buffer.from(text, "utf8") : text;
  let fileDescriptor: number | null = null;
  let renamed = false;
  try {
    fileDescriptor = openSync(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    // The mode open asked for, whatever the umask took away.
    fchmodSync(fileDescriptor, 0o600);
    writeAll(fileDescriptor, bytes);
    fsyncSync(fileDescriptor);
    closeSync(fileDescriptor);
    fileDescriptor = null;
    renameSync(temporary, target);
    renamed = true;
    syncDirectory(directory);
  } catch (error) {
    if (fileDescriptor !== null) {
      try {
        closeSync(fileDescriptor);
      } catch {
        // The write already failed; the temporary file is removed below when it exists.
      }
    }
    if (!renamed) {
      try {
        unlinkSync(temporary);
      } catch {
        // There may be no temporary file (the open itself failed).
      }
    }
    throw error;
  }
}
