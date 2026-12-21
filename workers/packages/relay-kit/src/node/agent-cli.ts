import { KIT_COMPOSE_MARKER } from "../init.ts";

/**
 * How a command the CLI tells the operator to run is written. In the kit's compose service (its marker set to "1",
 * KIT_COMPOSE_MARKER) gray-assistant is no command on the host, so the line is the compose form the kit's commands run
 * as; elsewhere, and in a compose.yaml written before the marker (as kit 1.14.0 printed), it is the command itself.
 * `init` and `upgrade` run through `docker run <image>` and `config set` through its writable mount, so their lines keep
 * their own forms.
 */
export function agentCli(env: Readonly<Record<string, string | undefined>> = process.env): string {
  return env[KIT_COMPOSE_MARKER] === "1" ? "docker compose run --rm --no-deps agent" : "gray-assistant";
}
