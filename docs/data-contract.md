# `community-data.json` Contract (Schema v1)

TaskDock separates **governance & data aggregation** (`engine/generate.py`) from the **frontend UI** (`portal/`). Projects with their own custom websites (such as [OH-MY-HITA](https://kajimi16.github.io/OH-MY-HITA/)) can run TaskDock in **Headless Mode** (`mode: headless`) with `.github/workflows/reusable-snapshot.yml`, consume `community-data.json` directly, and render their own custom UI without overwriting their existing site.

- **Machine-Readable Schema (JSON Schema Draft 2020-12)**: [`docs/schema/community-data.v1.schema.json`](./schema/community-data.v1.schema.json)
- **Zero-Dependency CLI Validator**:
  ```sh
  python3 -B engine/schema_check.py portal/public/data/community-data.json
  ```

## Top-Level Fields

| Field | Type | Description |
|---|---|---|
| `schema` | `1` | Contract version (`const: 1`) |
| `generatedAt` | `string` | UTC ISO-8601 generation timestamp |
| `project` | `object` | `{ name, tagline, locale, accentColor, basePath, logo, repos, primaryRepo, links }` |
| `governance` | `object` | `{ claimCommands, unclaimCommands, remindAfterDays, releaseAfterDays, labels, bugTriage, prGuard, taskLint }` |
| `agent` | `object` | `{ guideFiles, prTemplate, defaultVerifyCmd }` |
| `metrics` | `object` | `{ totalTasks, available, claimed, blocked, done, contributors }` |
| `tracks` | `array` | Per-track summary counts (`key`, `label`, `description`, `total`, `available`, `claimed`, `done`) |
| `stages` | `array` | Roadmap stage progress (`id`, `tag`, `title`, `description`, `status`, `tracks`, `done`, `total`) |
| `tasks` | `array` | Normalized task/bug cards (`number`, `repo`, `repoShort`, `kind`, `title`, `rawTitle`, `url`, `commentUrl`, `state`, `status`, `track`, `difficulty`, `milestone`, `summary`, `goal`, `entries`, `checklist`, `verifyCmd`, `labels`, `assignees`, `comments`, `createdAt`, `updatedAt`) |
| `contributors` | `array` | `{ login, avatarUrl, url, commits, mergedPrs, tracks, badges }` |

## Contributor Badges
- `first-merge`: `mergedPrs >= 1`
- `multi-track`: merged PRs explicitly closing tasks across `>= 2` tracks
- `cross-repo`: merged PRs across `>= 2` repositories in `project.repos`
- `core-builder`: `mergedPrs >= 5`

## Schema v1 Evolution & Extension Guarantees
1. **Additive-only evolution**: Within `schema: 1`, new optional fields may be added, while required field names, types, and status/difficulty enums remain backwards-compatible.
2. **Custom domain extensions (`additionalProperties: true`)**: Downstream sites that enrich `community-data.json` with project-specific metadata (such as `latestRelease`, `desktopDownloads`, or `pluginCatalog`) remain 100% conformant with `community-data.v1.schema.json`.
