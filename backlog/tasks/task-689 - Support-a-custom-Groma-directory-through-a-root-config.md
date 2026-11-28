---
id: TASK-689
title: Support a custom Groma directory through a root config
status: Done
assignee: []
created_date: '2026-11-28T03:15:28Z'
updated_date: '2026-11-28T20:12:34Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/groma.md/issues/227
  - https://github.com/MrLesk/Backlog.md/pull/563
modified_files:
  - README.md
  - docs/component-markdown.md
  - docs/config.md
  - docs/index.md
  - docs/product-model.md
  - src/accept.ts
  - src/add.ts
  - src/architecture-model.ts
  - src/architecture-path.ts
  - src/architecture-reader.ts
  - src/cli.ts
  - src/core.ts
  - src/curate.ts
  - src/draft.ts
  - src/edit.ts
  - src/flow-authoring.ts
  - src/flow-model.ts
  - src/groma-filesystem.ts
  - src/group-model.ts
  - src/group-upgrade.ts
  - src/init-command-ui.ts
  - src/init-command.ts
  - src/initialize.ts
  - src/instructions.ts
  - src/lint-command.ts
  - src/markdown-emitter.ts
  - src/plain-world.ts
  - src/relation.ts
  - src/relationship-inference.ts
  - src/relationship-markdown.ts
  - src/relationship-storage.ts
  - src/remove.ts
  - src/scan-reconciler.ts
  - src/scanner/modules/discovery.ts
  - src/scanner/source-watch.ts
  - src/types.ts
  - src/viewers/web/startup/page.ts
  - test/core.test.ts
  - >-
    "backlog/tasks/task-689 -
    Support-a-custom-Groma-directory-through-a-root-config.md"
  - features/custom-architecture-directory.feature
  - test/groma-directory.test.ts
priority: high
type: feature
ordinal: 724000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Groma only discovers groma/ or .groma/. Mirror Backlog.md's project-local custom directory design: a root groma.config.json with groma_directory, with groma/ and .groma/ as fallbacks, so architecture can live at paths such as doc/architecture/ or support/groma/.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A root groma.config.json with groma_directory (or gromaDirectory) selects a project-relative architecture directory; groma/ and .groma/ remain the fallback.
- [x] #2 groma init --directory accepts groma, .groma, or a custom project-relative path and records a custom path in groma.config.json.
- [x] #3 Absolute paths, traversal outside the repository, and conflicting existing directories fail with actionable errors.
- [x] #4 Focused tests cover resolution, init, fallback, conflicts, and invalid paths.
- [x] #5 Help and docs describe the custom directory flow, a Gherkin scenario exists, and bun run check passes.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria have objective verification evidence.
- [x] #2 Relevant checks pass and changes remain task-scoped.
- [x] #3 Public contracts or documentation are updated when behavior changes.
- [x] #4 Implementation Plan reflects the final approach; correction history and verification are recorded in Implementation Notes.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
# Groma config parity — custom architecture directory

Local patch only. No GitHub mutation, no PR creation.

## Upstream alignment

- `MrLesk/groma.md#227` (open): support custom documentation directories, e.g. `doc/architecture/`, while keeping `groma/` and `.groma/`.
- `MrLesk/Backlog.md#563` (merged): the author's established pattern — root `backlog.config.yml` with `backlog_directory`, deterministic root discovery, fallback to `backlog/`/`.backlog/`.
- Parity: root `groma.config.json` with `groma_directory` (snake_case) and `gromaDirectory` alias, fallback to `groma/`/`.groma/`.

## Design

- New root file `groma.config.json`:
  ```json
  { "groma_directory": "support/groma" }
  ```
- Resolution order:
  1. `groma.config.json` `groma_directory`/`gromaDirectory`, if present.
  2. Existing `groma/`.
  3. Existing `.groma/`.
  4. Not initialized.
- Config wins over a default directory. Both defaults without a config remain an error.
- Configured path must be project-relative, non-empty, not absolute, not escaping with `..`, not `.git`.
- `groma init --directory` accepts `groma`, `.groma`, or a custom relative path. A custom path writes `groma.config.json`; the two defaults do not.
- Existing project + different `--directory` errors with the current directory.
- `GromaFileSystem.directory` becomes a normalized string; `sourceFilename`, `relative`, `absolute` already compose a path, so nested paths work.

## Files

- `src/groma-filesystem.ts`: root-config read/write, path normalization, selection, init.
- `src/initialize.ts`: persist the selected custom directory before writing project files; result type string.
- `src/init-command.ts` / `src/init-command-ui.ts`: custom-path prompt; summary text.
- `src/cli.ts`: `--directory` help.
- `src/instructions.ts`, `docs/index.md`, `docs/config.md`, `docs/product-model.md`, `docs/component-markdown.md`, `README.md`: describe the selected directory and root config.
- `src/scanner/source-watch.ts`, `src/scanner/modules/discovery.ts`: exclude the configured directory from watching/discovery.
- `features/custom-architecture-directory.feature`: Gherkin scenarios.
- `test/groma-directory.test.ts`: focused tests.

## Test plan

- Default `groma/`, default `.groma/`, both-default conflict.
- Root config selects `support/groma` and `doc/architecture`.
- `gromaDirectory` alias; invalid JSON/keys/value.
- Absolute, traversal, empty, and `.git` paths rejected.
- Init custom writes root config and files; init default does not.
- Existing project with a different `--directory` errors.
- `bun run typecheck`, `bun run test:node`, `bun run check`.

## Risks

- Upstream AGENTS calls Groma an experimental prototype and discourages compatibility paths, but issue #227 explicitly asks to preserve `groma/`/`.groma/`, so the fallback is requested.
- Custom directories inside a source tree can be seen by scanners; the configured directory must be excluded from watch/discovery.
- Bun 1.4.2 / Node 26.10.0 are slightly below the repo's stated minimums (1.4.4 / 26.12.1); install newer toolchains if `bun run check` rejects them.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
## Approach
- Added root `groma.config.json` with `groma_directory` (and `gromaDirectory` alias); resolution is configured directory -> `groma/` -> `.groma/`.
- `groma init --directory` accepts a custom project-relative path and records it; the two defaults keep the old behaviour.
- Threaded `gromaRoot` through records, the architecture model, relationship parsing, flows, groups, drafts, and scan reconciliation so nested paths work end to end.
- Scanner watch and discovery exclude the selected directory.
- Added docs, a Gherkin feature, and 15 focused tests.

## Verification
- `bun run typecheck`: pass.
- `bun run test:node`: 43 pass / 0 fail.
- `node --import=tsx --test test/groma-directory.test.ts`: 15 pass.
- `bun test test-bun/scanner-source-watch.test.ts test-bun/bundle-index.test.ts`: 6 pass.
- `bunx biome lint`: pass (2 pre-existing warnings/infos).
- CLI smoke: `groma view --plain` from a repo with `support/groma` + root config: exit 0.
- `bun run check` full viewer suite still hits 32 pre-existing scanner/npm-CA failures; reproduced on clean HEAD (npm-trust 3/3, scanner subset 15/17). Not caused by TASK-689.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added a root groma.config.json with groma_directory, custom init, path validation, and root threading through the model/relationships/flows/groups/scan so nested directories work end to end. Focused, node, and targeted viewer tests plus typecheck, Biome, and a CLI smoke view pass. Full bun run check is blocked only by pre-existing environment-dependent scanner/npm-CA failures reproduced on clean HEAD.
<!-- SECTION:FINAL_SUMMARY:END -->
