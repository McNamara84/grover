# GROVER

[![Rust](https://img.shields.io/badge/Rust-1.101.0-382e2a?logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![Axum](https://img.shields.io/badge/Axum-0.8-445469)](https://docs.rs/axum/)
[![Tokio](https://img.shields.io/badge/Tokio-1-364552)](https://tokio.rs/)
[![Leptos](https://img.shields.io/badge/Leptos-0.8-a44228)](https://leptos.dev/)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-1769a5?logo=docker&logoColor=white)](https://docs.docker.com/compose/)

[![Rust tests](https://github.com/McNamara84/grover/actions/workflows/rust-tests.yml/badge.svg?branch=main)](https://github.com/McNamara84/grover/actions/workflows/rust-tests.yml)
[![Playwright browser tests](https://github.com/McNamara84/grover/actions/workflows/browser-tests.yml/badge.svg?branch=main)](https://github.com/McNamara84/grover/actions/workflows/browser-tests.yml)
[![Native Rust line coverage](coverage/rust-lines.svg)](#coverage)
[![Native Rust function coverage](coverage/rust-functions.svg)](#coverage)

**Generator of Researcher-friendly, Ontology-aligned, Validated Excel templates for Research samples**

GROVER is being developed for researchers preparing physical samples for IGSN registration. An International Generic Sample Number (IGSN) gives a sample a persistent identifier. [DataCite’s guide to IGSN IDs](https://support.datacite.org/docs/igsn-ids)

Researchers will enter shared project metadata once in the browser and download a prefilled Excel workbook (`.xlsx`). They will then enter individual samples row by row. The planned templates follow the IGSN Core Schema 2.0. Discipline-specific profiles, starting with the Geo profile, will extend the core fields and validation rules.

The first development milestone is a working home page. The Rust workspace currently contains `crates/igsn-web`. Its Axum server runs on Tokio, renders the page with Leptos and serves the WebAssembly bundle that hydrates it in the browser. The application is stateless.

The shared header links to the GROVER home page, GFZ and GFZ Data Services. During the closed alpha, Feedback opens a new GitHub issue. External links in the header and footer open in a new tab. Help is currently disabled. [Header design in Figma](https://www.figma.com/design/uFt8cKD5bh29vxCkhX3JD8/GROVER?node-id=83-1054)

The home page shows the layout of the first assistant step. Dashed placeholders mark where the content components will go, and a label at the bottom of the window names the active layout stage. The layout switches at 44, 75, 90 and 160 rem, which is 704, 1200, 1440 and 2560 px at the default text size. Phones and tablets show a stepper above a single column, laptops a sidebar, and ultrawide screens a third context column. Each of these thresholds appears once in the Step 1 section of [main.css](crates/igsn-web/style/main.css). [Step 1 design in Figma](https://www.figma.com/design/uFt8cKD5bh29vxCkhX3JD8/GROVER?node-id=70-31)

The version button in the shared footer opens the release notes in a dialog. The `/changelog` page also serves the release notes directly. To document a new version, prepend a release to the list in [changelog.rs](crates/igsn-web/src/changelog.rs). Its version becomes the footer label. Leave the publication date unset while the release is in development.

## Local development

Use Docker Desktop with Linux containers, or Docker Engine, with Docker Compose 2.22 or later. The development image includes the Rust toolchain and `cargo-leptos`.

From the repository root, run

```sh
docker compose -f docker-compose.dev.yml up --build --watch
```

The first start downloads the toolchain and compiles both the server and browser bundle. Once the logs show `Serving GROVER`, open [the local home page](http://localhost:3000/).

Keep the command running while editing. Compose syncs the `src`, `style` and `public` directories under `crates/igsn-web`. Leptos rebuilds the affected code and reloads the browser using port 3001. Both ports are bound to the loopback interface. Changes to the Cargo manifests, lockfile, development Dockerfile or `cargo-leptos` installer rebuild the image. A Docker volume caches compiled artifacts between starts.

To follow the server logs from another terminal, run

```sh
docker compose -f docker-compose.dev.yml logs -f web
```

Press Ctrl+C to leave watch mode, then stop and remove the development container with

```sh
docker compose -f docker-compose.dev.yml down
```

## Stage deployment

Each push to `dev` runs the Rust checks and the full Playwright suite. GitHub Actions publishes a Linux/amd64 image to `ghcr.io/mcnamara84/grover` with the tag `sha-<full-commit-sha>`. It starts the published image by digest and tests server rendering, CSS, WebAssembly and client-side navigation in Chromium. If that commit is still the tip of `dev`, Actions records the tested digest in `docker-compose.stage.yml` on the machine-managed `deploy/stage` branch. Portainer on RZ-VM182 polls this branch. [Stage workflow](.github/workflows/deploy-stage.yml)

### First rollout

1. Confirm that the Stage VM supports `linux/amd64`, has the external Docker network `traefik`, and can pull from GitHub and GHCR over HTTPS. Point `grover.rz-vm182.gfz.de` at the existing Stage ingress and verify that its certificate covers the hostname.
2. Apply ERNIE's GFZ network and VPN access policy to the hostname before enabling the stack. If the network boundary or the shared `https` entrypoint enforces the policy, verify that it covers GROVER. If ERNIE applies it per router, set the Portainer stack variable `GROVER_STAGE_MIDDLEWARES` to the existing middleware name including its provider suffix. Traefik forwards requests to the container on port 3000 over the shared network.
3. Allow the workflow token to publish the package and update `deploy/stage`. After the first successful image publication, open the `grover` **package settings** on GitHub and set its visibility to **Public**. From the VM, use a Docker client with anonymous GHCR access to pull the exact `ghcr.io/mcnamara84/grover@sha256:…` reference shown in the workflow summary. [GHCR package visibility](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)
4. Once `deploy/stage` exists, add a Git stack called `grover-stage` in Portainer. Use repository `https://github.com/McNamara84/grover.git`, reference `refs/heads/deploy/stage` and Compose path `docker-compose.stage.yml`. Enable Git polling at the interval used by ERNIE. The Compose file on `dev` is the publishing template. [Portainer Git stacks](https://docs.portainer.io/user/docker/stacks/add)

After polling, check that the container is healthy and its image reference matches the workflow digest. Open the home page and use the footer version button to open the release notes from both the GFZ network and the VPN. Verify that the configured access rule denies access from an external connection with the VPN disconnected. [GROVER Stage](https://grover.rz-vm182.gfz.de/)

For a rollback, pause polling on the GROVER stack. Create a temporary Git branch at the last deployment commit verified healthy on the VM, select its reference in Portainer and redeploy. After a fix passes on `dev`, switch the stack back to `refs/heads/deploy/stage`, restore polling and verify the running digest.

## Testing

The Rust tests send HTTP requests through the Axum router. They check the initial HTML, the response to a missing browser asset and the status of an unsupported request method. CI runs Clippy for both the native server (`ssr`) and the WebAssembly client (`hydrate`). To run the same checks and tests in the development container, use

```sh
docker compose -f docker-compose.dev.yml exec web cargo fmt --all -- --check
docker compose -f docker-compose.dev.yml exec web cargo clippy --locked --workspace --features ssr --all-targets -- -D warnings
docker compose -f docker-compose.dev.yml exec web cargo clippy --locked -p igsn-web --lib --target wasm32-unknown-unknown --no-default-features --features hydrate -- -D warnings
docker compose -f docker-compose.dev.yml exec web cargo test --locked --workspace --features ssr
```

For Clippy diagnostics on save, editors using rust-analyzer can set `rust-analyzer.check.command` to `clippy`. [rust-analyzer configuration](https://rust-analyzer.github.io/book/configuration.html#rust-analyzer.check.command)

Before launching browsers, CI checks the Playwright configuration and test files with TypeScript in strict mode and with type-aware Oxlint. For example, an unawaited Playwright assertion fails the `typescript/no-floating-promises` rule. To run both checks locally, use

```sh
docker compose -f docker-compose.dev.yml run --rm --no-deps --build --entrypoint npm e2e run check
```

Playwright checks the Step 1 placeholders, header and footer links, and keyboard navigation with JavaScript disabled. Layout checks for the header and the Step 1 page cover ultrawide desktops through 320 px phones, including enlarged text and the locally served logos and font. The Step 1 checks measure every layout stage at the first and last pixel of its range. After hydration, the suite checks that the changelog dialog preserves page inputs. It also follows the home links and exercises Back, Forward and reload. The following command builds the test image, starts the web service if needed and waits for it to serve HTTP before opening a browser.

```sh
docker compose -f docker-compose.dev.yml run --rm --build e2e --project=chromium
```

Omit `--project=chromium` to run Chromium, Firefox and WebKit. Pull requests run Chromium. Pushes to `dev` and `main`, version tags (`v*`) and manual workflow runs exercise all three engines. Playwright saves failure traces in `target/playwright/`. CI makes them available as the `playwright-traces` artifact.

### Coverage

To run the native Rust tests with LLVM instrumentation and refresh the two coverage badges, use

```sh
docker compose -f docker-compose.dev.yml run --rm --build coverage
```

The percentages measure application lines and functions compiled with the `ssr` feature. The coverage report excludes test source files. The Playwright E2E badge reports the browser results. Open `coverage/report/html/index.html` to inspect individual lines or use `coverage/report/summary.json` for the totals. Commit the refreshed SVGs with changes that affect the measurements. The Rust workflow checks them against its own run and uploads the `rust-coverage` report.

### Tests for the next milestones

| Milestone | Acceptance checks |
| --- | --- |
| Profile registry | Use `proptest` to generate combinations of optional fields and sample hierarchy levels. Check field identity and rejection of conflicting paths. Adopt `cargo-nextest` when multiple Rust crates have test suites. |
| First XLSX export | Read generated workbooks with `calamine`. Use `insta` to review snapshots of sheet names, column order and sample values. Check dropdown ranges, defined names and sheet protection in the workbook XML. |
| First project form and release | Add Playwright cases for correcting an invalid input and downloading a configured workbook. Before release, open a reference workbook in Excel and LibreOffice, choose a dropdown value, enter a sample, save and reopen it. |

## License

GROVER is licensed under the [GNU General Public License, version 3](LICENSE).
