# Run it in CI

Stop a pull request that makes your app too heavy.

The same export always gives the same result, so the job doesn't fail at
random.

## Add deadwood to your project

```bash
npm install --save-dev @rootnative/deadwood
```

Your lockfile then keeps one version of deadwood, and `npx` runs that version.
So a new release of deadwood can't break your job.

## Choose a budget

```bash
npx expo export --platform web --source-maps
npx @rootnative/deadwood check dist
```

Look at the first page below "Pages": it's the heaviest one. Take its size, and
add a small margin. When a page becomes heavier than the budget, deadwood gives
exit code 1, and the job fails:

```bash
npx @rootnative/deadwood check dist --budget 900kb
```

```text
Over the budget by 166 KB: index.html is 1,066 KB, and the budget is 900 KB.
```

Make the budget smaller after each fix, so that the weight doesn't come back.

## GitHub Actions

Put this in `.github/workflows/app-weight.yml`. It uses npm. For another package
manager, change `cache: npm` and `npm ci`:

```yaml
name: App weight

on: pull_request

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npx expo export --platform web --source-maps
      - run: npx @rootnative/deadwood check dist --budget 900kb
```

## iOS and Android

A Linux runner is enough, because the export needs no native build:

```bash
npx expo export --platform android --source-maps --no-bytecode
npx @rootnative/deadwood check dist --budget 1.5mb
```

An export for a phone has no pages, so the budget measures the total: the
bundle and all the assets.

## Fail on a finding

A finding doesn't change the exit code: only the budget does. To fail on each
finding, read the JSON output with `jq`:

```bash
npx @rootnative/deadwood check dist --json > deadwood.json
jq --exit-status '.findings | length == 0' deadwood.json
```

To fail only on some rules, name them:

```bash
jq --exit-status 'all(.findings[]; .rule != "icon-font")' deadwood.json
```

[JSON output](json-output.md) lists all the fields.
