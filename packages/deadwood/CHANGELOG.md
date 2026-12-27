# Changelog

All notable changes to `@rootnative/deadwood` are in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow modified semver: a breaking change bumps the middle digit (`0.1.0`), and fixes and additions bump the last digit (`0.0.2`).

## [Unreleased]

deadwood reads an export of your Expo app. It lists the code and assets that the app ships but doesn't use.

### Added

- **`deadwood check [dist]`** reads an `expo export` for the web, iOS or Android. It gives the total size, the size of each web page, the findings, and the heaviest packages and assets. Each item has the import chain that brings it into the app.
- **Eight rules:** `icon-font`, `duplicate-asset`, `duplicate-package`, `whole-library`, `large-json`, `large-asset`, `locale-data` and `polyfill`. Each finding gives the fix, the saving and a link to the page of its rule.
- **`--json`** prints the report for a program or an AI agent.
- **`--budget <size>`** gives exit code 1 when the heaviest page is above this size. An export with no page uses the total.
- **`--platform <name>`** chooses the platform when the folder has more than one.
- **`--top <number>`** sets how many of the heaviest items show.

[unreleased]: https://github.com/rootnative/deadwood/commits/main
