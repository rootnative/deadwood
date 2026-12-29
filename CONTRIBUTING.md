# Contributing to deadwood

Thanks for your help. Keep each change small, so that a reviewer can check it.

The best first change is a new rule: [Write a rule](docs/write-a-rule.md) shows
each step. A report of a wrong finding helps us just as much:
[open an issue](https://github.com/rootnative/deadwood/issues).

## Setup

You need Node.js 24 (the version in `.nvmrc`) and pnpm 10.

```bash
git clone https://github.com/rootnative/deadwood.git
cd deadwood
pnpm install --node-linker=isolated --filter '!deadwood-test-app' --filter '!deadwood-site'
pnpm run build
node packages/deadwood/dist/bin.js check path/to/dist
```

This installs only what the package needs. For the test app and the docs site,
run `pnpm install` with no options. It adds Expo and Docusaurus, more than
500 MB.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm run build` | Builds the package |
| `pnpm run test` | Runs the tests |
| `pnpm run typecheck` | Checks the types |
| `pnpm run lint` | Runs ESLint |
| `pnpm run format` | Formats the code. Prettier skips Markdown, so write it by hand |
| `pnpm --filter deadwood-test-app run check` | Exports the test app for the web, iOS and Android, and checks what deadwood finds. Build the package first |
| `pnpm --filter deadwood-site run start` | Opens the docs site in dev mode |

To run the tests of one rule, add its name:

```bash
pnpm --filter @rootnative/deadwood run test icon-font
```

## Where the code is

| Path | What it is |
| --- | --- |
| `packages/deadwood/src/export/` | Reads an export, and makes the module graph |
| `packages/deadwood/src/rules/` | The rules, one file each, with their tests |
| `packages/deadwood/src/report/` | Makes the report as text and JSON |
| `packages/deadwood/src/testing/` | Writes a small export for a test |
| `docs/` | The pages of the docs site, with one page for each rule |
| `site/` | The app of the docs site |
| `test-app/` | A small Expo app with known findings |
