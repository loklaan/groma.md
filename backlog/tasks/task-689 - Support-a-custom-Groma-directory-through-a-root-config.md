---
id: TASK-689
title: Support a custom Groma directory through a root config
status: Done
assignee: []
created_date: '2026-11-28T03:15:28Z'
updated_date: '2026-12-01T05:27:19Z'
labels: []
dependencies: []
references:
  - https://github.com/MrLesk/groma.md/issues/227
  - https://github.com/MrLesk/Backlog.md/pull/563
modified_files:
  - README.md
  - docs/agent-instructions/index.md
  - docs/agent-instructions/relationships.md
  - docs/component-markdown.md
  - docs/config.md
  - docs/index.md
  - docs/product-model.md
  - docs/scanners/index.md
  - features/custom-architecture-directory.feature
  - groma/systems/groma-md/containers/cli/components/src-cli.md
  - groma/systems/groma-md/containers/export/components/island.md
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
  - src/history/revisions.ts
  - src/init-command-ui.ts
  - src/init-command.ts
  - src/initialize.ts
  - src/instructions.ts
  - src/lint-command.ts
  - src/markdown-emitter.ts
  - src/plain-world.ts
  - src/plugins/cli.ts
  - src/project-root.ts
  - src/relation.ts
  - src/relationship-inference.ts
  - src/relationship-markdown.ts
  - src/relationship-storage.ts
  - src/remove.ts
  - src/scan-reconciler.ts
  - src/scanner/cli.ts
  - src/scanner/modules/discovery.ts
  - src/scanner/modules/selection.ts
  - src/scanner/registry.ts
  - src/scanner/source-watch.ts
  - src/types.ts
  - src/viewers/source/structure.ts
  - src/viewers/web/server.ts
  - src/viewers/web/startup/page.ts
  - src/write-commands.ts
  - test-bun/scanner-session.test.ts
  - test-bun/web-startup.test.ts
  - test/core.test.ts
  - test/groma-directory.test.ts
  - test/history-revisions.test.ts
  - test/project-root.test.ts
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
- [x] #1 A root groma.config.json with groma_directory selects a project-relative architecture directory; groma/ and .groma/ remain the defaults.
- [x] #2 groma init --directory accepts groma, .groma, or a custom path and records a custom path in groma.config.json.
- [x] #3 A configured directory is authoritative; a missing configured directory is uninitialized, never a default fallback.
- [x] #4 The selected root threads through records, model, relationships, flows, groups, drafts, scans, and source evidence.
- [x] #5 Init never overwrites an existing non-bundle index.md or project.md; unrelated files are preserved.
- [x] #6 Commands resolve the nearest Groma or Git root, including scanner and plugin commands.
- [x] #7 groma web selects a custom directory and recreates a configured-but-missing one.
- [x] #8 Configured and default paths are real directories inside the repository; file and symlink escapes are rejected.
- [x] #9 A stale groma/ or .groma/ beside a configured custom directory warns once.
- [x] #10 Scanner includes and evidence exclude groma.config.json and the selected directory.
- [x] #11 Export and comparison resolve each revision's own groma_directory.
- [x] #12 Docs and Gherkin describe the flow; typecheck, Node and targeted viewer tests, and Biome pass; full check is environment-blocked.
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
## Final approach
- Six readable commits: core config and threading; init safety/recovery; root discovery; web; scanner exclusions; revision snapshots.
- The folder allow-list for Markdown was dropped; unknown OKF concepts remain tolerated and `bundle-index` passes.
- A configured directory is authoritative; a missing configured directory is uninitialized, never replaced by a default.
- Init refuses only an existing non-bundle `index.md`/`project.md`; unrelated files such as `.DS_Store` and `scanners.json` are preserved.
- Revision compatibility snapshots only the revision config and candidate directories, not the whole tree.
- Docs and agent guides updated; `src/project-root.ts` folded into `src-cli` in the Groma self-map.

## Verification
- `bun run typecheck`: pass.
- Node tests: 65 pass, 0 fail.
- Targeted viewer tests (`bundle-index`, `web-startup`, `scanner-session`): 18 pass.
- `bunx biome lint`: pass.
- Full `bun run check` still hits pre-existing scanner/npm-CA failures reproduced on clean HEAD.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Rebuilt TASK-689 as six readable commits: authoritative root config and threading, safe init/recovery, root discovery, web custom/recovery, scanner exclusions, and cheap per-revision snapshots. The Markdown allow-list is removed, init preserves unrelated files, and the self-map/docs are updated. Typecheck, 65 Node tests, 18 targeted viewer tests, and Biome pass; full check remains environment-blocked.
<!-- SECTION:FINAL_SUMMARY:END -->
