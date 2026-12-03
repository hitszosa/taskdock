# `community-data.json` Contract (Schema v1)

TaskDock separates **governance & data aggregation** (`engine/generate.py`) from the **frontend UI** (`portal/`). Projects with their own custom websites (such as [OH-MY-HITA](https://kajimi16.github.io/OH-MY-HITA/)) can reuse `taskdock.yml`, TaskDock's reusable workflows, and `community-data.json` directly while rendering their own custom UI.

## Top-Level Fields

| Field | Type | Description |
|---|---|---|
| `schema` | `1` | Contract version |
| `generatedAt` | `string` | UTC ISO-8601 generation timestamp |
| `project` | `object` | `{ name, tagline, locale, accentColor, basePath, logo, repos, primaryRepo, links }` |
| `governance` | `object` | `{ claimCommands, unclaimCommands, remindAfterDays, releaseAfterDays, labels }` |
| `agent` | `object` | `{ guideFiles, prTemplate, defaultVerifyCmd }` |
| `metrics` | `object` | `{ totalTasks, available, claimed, blocked, done, contributors }` |
| `tracks` | `array` | Per-track summary counts (`key`, `label`, `description`, `total`, `available`, `claimed`, `done`) |
| `stages` | `array` | Roadmap stage progress (`id`, `tag`, `title`, `description`, `status`, `tracks`, `done`, `total`) |
| `tasks` | `array` | Normalized task/bug cards (`number`, `repo`, `repoShort`, `kind`, `title`, `url`, `commentUrl`, `state`, `status`, `track`, `difficulty`, `summary`, `goal`, `entries`, `checklist`, `verifyCmd`, `labels`, `assignees`, `comments`, `createdAt`, `updatedAt`) |
| `contributors` | `array` | `{ login, avatarUrl, url, commits, mergedPrs, tracks, badges }` |

## Contributor Badges
- `first-merge`: `mergedPrs >= 1`
- `multi-track`: merged PRs explicitly closing tasks across `>= 2` tracks
- `cross-repo`: merged PRs across `>= 2` repositories in `project.repos`
- `core-builder`: `mergedPrs >= 5`
