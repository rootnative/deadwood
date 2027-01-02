# Changelog

All notable changes to `@rootnative/deadwood` are in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow modified semver: a breaking change bumps the middle digit (`0.1.0`), and fixes and additions bump the last digit (`0.0.2`).

## [Unreleased]

## [0.0.0-alpha.3] - 2027-01-02

deadwood has two new rules, and both come from contributors. The JSON output has new names: if a program reads it, update the names.

### Added

- **`server-code`** finds the React server renderer (`react-dom/server`) in the web bundle. It adds about 59 KB after gzip. By [Enrilefty](https://github.com/Enrilefty) in [#11](https://github.com/rootnative/deadwood/pull/11).
- **`test-code`** finds the tests, stories and mocks that the app ships on the web, iOS and Android. For example, Expo Router makes a screen of a test in the `app` folder. The fix names the import, the `require.context` or the file to change. By [SuNeK9](https://github.com/SuNeK9) in [#10](https://github.com/rootnative/deadwood/pull/10).
- **`version`** in the JSON output is the version of deadwood that made the report.
- **`deadwood check --help`** shows the help.

### Changed

- **Breaking: the JSON output has clearer names.** Change these names in a program that reads it:

  | Where | Old name | New name |
  | --- | --- | --- |
  | The report | `problems` | `readProblems` |
  | `items` | `modules` | `moduleCount` |
  | `copies` of `duplicate-package` | `modules` | `moduleCount` |
  | `data` of `icon-font` | `glyphs` | `glyphCount` |
  | `data` of `icon-font` | `names` | `usedGlyphs` |
  | `data` of `icon-font` | `fromPackages` | `glyphsByPackage` |
  | `data` of `locale-data` | `used` | `usedLocales` |
  | `data` of `locale-data` | `kept` | `keptLocales` |
  | `data` of `polyfill` | `source` | `reference` |
  | `data` of `whole-library` | `names` | `usedExports` |
  | `data` of `whole-library` | `exports` | `exportCount` |
  | `data` of `whole-library` | `keep` | `keptFiles` |

- **Breaking: a path in the JSON output has no `/` in front.** `/app/index.tsx` is now `app/index.tsx`. Update a program that compares these paths.

### Removed

- **Breaking: you can't import `@rootnative/deadwood` in your code.** Run `deadwood check --json`, and read the report.

### Fixed

- **An unexpected error gives exit code 2**, and the reason is on stderr. Before, it gave exit code 1, the same as an export over the budget.
- **`locale-data` gives the right fix when a library imports all the locales**, as zod 4 does. The [page of the rule](https://rootnative.org/deadwood/rules/locale-data/) shows how Metro can leave them out.

## [0.0.0-alpha.2] - 2026-12-27

deadwood has a docs site: [rootnative.org/deadwood](https://rootnative.org/deadwood/). The rules and the options are the same as in `0.0.0-alpha.1`.

### Added

- **`llms.txt`** is in the package. It tells an AI agent how to run deadwood, read the JSON and use each rule.

### Changed

- **Each finding links to its page on the docs site**, in the text and in the `docs` field of the JSON. The page shows the fix and the limits of the rule. The links of `0.0.0-alpha.1` still work.

## [0.0.0-alpha.1] - 2026-12-27

deadwood reads an export of your Expo app. It lists the code and assets that the app ships but doesn't use.

### Added

- **`deadwood check [dist]`** reads an `expo export` for the web, iOS or Android. It gives the total size, the size of each web page, the findings, and the heaviest packages and assets. Each item has the import chain that brings it into the app.
- **Eight rules:** `icon-font`, `duplicate-asset`, `duplicate-package`, `whole-library`, `large-json`, `large-asset`, `locale-data` and `polyfill`. Each finding gives the fix, the saving and a link to the page of its rule.
- **`--json`** prints the report for a program or an AI agent.
- **`--budget <size>`** gives exit code 1 when the heaviest page is above this size. An export with no page uses the total.
- **`--platform <name>`** chooses the platform when the folder has more than one.
- **`--top <number>`** sets how many of the heaviest items show.

[unreleased]: https://github.com/rootnative/deadwood/compare/deadwood@0.0.0-alpha.3...main
[0.0.0-alpha.3]: https://github.com/rootnative/deadwood/releases/tag/deadwood@0.0.0-alpha.3
[0.0.0-alpha.2]: https://github.com/rootnative/deadwood/releases/tag/deadwood@0.0.0-alpha.2
[0.0.0-alpha.1]: https://github.com/rootnative/deadwood/releases/tag/deadwood@0.0.0-alpha.1
