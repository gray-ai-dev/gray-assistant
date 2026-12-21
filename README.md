# gray-assistant v1.14.0 (v1.14.0-d8266cfaa439)

The source of `gray-assistant` 1.14.0, built from Gray's commit `d8266cfaa4396d9f448af4335484f324bc4406d9`. gray-assistant is the agent a relay runs
on its own server, and it holds the relay's account credentials. It checks a lane CVM's attestation and Gray's signed
release list. It seals each credential to a boot it has verified. It accepts Gray's releases. It also serves the
relay's page, where the relay enters its keys.

This tree holds exactly the 531 files that the published image `ghcr.io/gray-ai-dev/gray-assistant:d8266cfaa439` and the
relay's page are built from, at the paths they have in Gray's repository. Tests, documentation and Gray's other
services are not included. Each release is one commit in this repository, and its parent is the release published
before it, so `git diff <previous tag> v1.14.0-d8266cfaa439` shows the code that changed between the two.

| Part | Where its source is |
|-|-|
| the CLI and the agent, bundled into one module | `workers/packages/relay-kit/src/`, and the `workers/packages/` it imports; entry `workers/packages/relay-kit/src/node/cli.ts` |
| attestation and release checks | `workers/packages/relay-kit/src/verified-report.ts`, `workers/packages/relay-kit/src/node/attest.ts`, `workers/packages/relay-kit/src/daemon/releases.ts`, `workers/packages/lane-verify/` |
| sealing credentials to a verified boot | `workers/packages/relay-kit/src/seal.ts`, `workers/packages/relay-connector/` |
| the relay's page: its source, and the server that serves it | `frontend/src/relay-ui/`, the console's design system under `frontend/src/`, built by `frontend/relay-ui/vite.config.ts` in the Dockerfile's `relay-ui` stage; served by `workers/packages/relay-kit/src/node/ui/` |
| the image | `deploy/relay/image/Dockerfile`, `deploy/relay/image/bundle.mjs`, built and signed by `deploy/relay/image/release.sh` |

## From a version to this tag

The image's tag is the first 12 hex digits of the commit (`ghcr.io/gray-ai-dev/gray-assistant:d8266cfaa439`), and its version
label is `1.14.0+d8266cfaa439`. This repository's tag is `v<kit version>-<the same 12 hex digits>`.
`deploy/relay/kit/cosign.sh verify-image <image>` checks Gray's signature on an image with the key in
`deploy/relay/kit/keys/gray-assistant-cosign.pub`. The signed payload names the commit.

## What to review

> Review this tree (and `git diff <the tag you run now> v1.14.0-d8266cfaa439`) for any way gray-assistant could retain or transmit
> the relay's account keys other than sealed to a CVM boot it has verified. Trace: (1) where credentials enter: the
> relay's page (`frontend/src/relay-ui/`) and the server behind it (`workers/packages/relay-kit/src/node/ui/`), the
> configuration and its sources (`workers/packages/relay-kit/src/node/source/`), and the sign-in command that relays a
> person's sign-in to the VM (`workers/packages/relay-kit/src/node/login-vm.ts`); (2) every network path out: each `fetch`, socket and the host it can
> reach, in the agent and in the page, and the tunnel (`workers/packages/relay-kit/src/node/tunnel/`); (3) the checks
> that must pass before anything is sealed: attestation, the release list and its signature, and acceptance;
> (4) storage: what the state volume and the browser keep, and in what form. Report each place a credential, or a
> value derived from it, is logged, stored unsealed, or sent anywhere other than its vendor or sealed to a verified
> boot.

## Rebuild

`./rebuild.sh` builds the image for one platform (linux/amd64 by default, `PLATFORM=linux/arm64` for the other)
with the build command of `deploy/relay/image/release.sh`. It prints `rebuild.sh: manifest sha256:…`. Compare that
digest with the published image's manifest for the same platform: `docker buildx imagetools inspect --raw ghcr.io/gray-ai-dev/gray-assistant:d8266cfaa439`
lists one manifest per platform.

The page is built during `docker build` (`deploy/relay/image/Dockerfile`'s `relay-ui` stage) into
`/opt/gray-assistant/relay-kit/assets/ui`. To build it standalone, run `npm ci` and
`RELAY_UI_OUT=<an empty directory> npx vite build --config relay-ui/vite.config.ts` in `frontend/`. Gray builds it
from this tree before publishing a tag and refuses to publish if the output differs from the commit's build.

## What is not reproducible yet

- Nothing in the image itself: each platform's manifest digest is reproducible (`./rebuild.sh`).
- frpc and Caddy are copied unchanged from their projects' images, which `deploy/relay/image/Dockerfile` pins by
  digest.
- The image index's digest: Gray attaches a provenance attestation with the build's own times. Compare the
  manifest of each platform, not the index.

## License

No license is granted. The source is published so that it can be reviewed and rebuilt. All rights are reserved by
Gray. Third-party code bundled into the image keeps its own license, and the image carries those licenses under
`/opt/gray-assistant/licenses/`.
