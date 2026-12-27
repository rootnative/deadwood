# Write a rule

A rule is one file that looks for one kind of dead weight.

This page writes a small rule, `demo-data`, from start to end. It finds the
files of a `demo` folder that an app ships. deadwood doesn't have this rule:
it's only an example. For real rules, read the folder
[`src/rules/`](https://github.com/rootnative/deadwood/tree/main/packages/deadwood/src/rules).

You don't need an app for this. The tests write a small export of their own.

## Before you start

1. Look for an
   [issue](https://github.com/rootnative/deadwood/issues) about the rule. Open
   one when there is none, so that two people don't write the same rule.
2. Set up the repository:
   [CONTRIBUTING.md](https://github.com/rootnative/deadwood/blob/main/CONTRIBUTING.md)
   has the commands.

A good rule follows these points:

- It finds something that the app ships, and that the app can remove.
- It reads only the export. It uses no network, no AI, and no file of the
  project. So the same export always gives the same result.
- It reports nothing when it isn't sure. A person removes code because of a
  finding, so a wrong finding is worse than a missing one.
- It has a limit, and it reports nothing below it. Most of our rules start at a
  saving of 1 KB or 10 KB after gzip.

## 1. Write the rule

Make the file `packages/deadwood/src/rules/demo-data.ts`:

```ts
import type { Rule, RuleFinding } from './rule'

/** A smaller saving isn't worth the change. */
const MIN_SAVING = 1024

export const demoData: Rule = {
  id: 'demo-data',
  title: 'A file with demo data that the app ships',
  docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/demo-data.md',
  check(context) {
    const findings: RuleFinding[] = []
    for (const module of context.modulesOf(null)) {
      if (!module.path.includes('/demo/')) continue
      const gone = context.removal([module.id])
      if (gone.gzip < MIN_SAVING) continue
      findings.push({
        subject: module.path,
        size: { bytes: module.bytes, gzip: module.gzip },
        message: 'a file from a demo folder',
        chain: context.chain([module.id]),
        fix: 'Remove the import from the code of the release.',
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        removes: gone,
      })
    }
    return findings
  },
}
```

The `id` is in kebab case. The file, the tests and the page have the same name.

`check` gives one object for each problem:

| Field | What to put there |
| --- | --- |
| `subject` | The path of the module or the asset, or the name of the package |
| `size` | The size of the subject now |
| `message` | What is wrong, with no size in it: the report adds the size |
| `chain` | The import that brings the subject in, from `context.chain()` |
| `fix` | What to change, in one sentence. The report adds the saving after it |
| `saving` | What the export loses with the fix. When the fix adds something, take that off |
| `removes` | The result of `context.removal()`, when the saving comes from it |
| `data` | Optional. The facts for a program or an AI agent, such as a list of names. Sort each list |

`removes` keeps the report short. When the fix of a finding also removes the
subject of another finding, the report shows only the one with the larger
saving.

## 2. Add it to the list

Import the rule in `packages/deadwood/src/rules/index.ts`, and add it to the
`rules` array. Then export it in `packages/deadwood/src/index.ts`, next to the
other rules.

## 3. Write the tests

Make the file `packages/deadwood/src/rules/demo-data.test.ts`:

```ts
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { readExport } from '../export/read'
import { type ModuleSpec, writeExport } from '../testing/write-export'
import { demoData } from './demo-data'
import { runRules } from './rule'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-demo-data-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

/** Checks an app with one screen that imports one file. */
function check(file: Omit<ModuleSpec, 'id'>) {
  writeExport(dist, {
    bundles: [
      {
        name: 'entry',
        modules: [
          { id: 1, path: '/App.tsx', deps: [2] },
          { id: 2, ...file },
        ],
        roots: [1],
      },
    ],
  })
  return runRules(readExport(dist), [demoData])
}

it('finds a file from a demo folder', () => {
  const findings = check({ path: '/demo/users.ts', padding: 4000 })

  expect(findings).toHaveLength(1)
  expect(findings[0]).toMatchObject({
    subject: '/demo/users.ts',
    chain: ['App.tsx', 'demo/users.ts'],
  })
  expect(findings[0]?.saving.gzip).toBeGreaterThan(1024)
})

it.each([
  ['another folder', { path: '/data/users.ts', padding: 4000 }],
  ['a package', { path: '/node_modules/kit/demo/users.ts', padding: 4000 }],
  ['a small file', { path: '/demo/users.ts', padding: 400 }],
])('finds nothing in %s', (_, file) => {
  expect(check(file)).toEqual([])
})
```

`writeExport()` writes the bundles, the source maps, the assets and the HTML
pages of an export. These fields of a module are the ones that you need most:

| Field | What it does |
| --- | --- |
| `id` | The number of the module |
| `path` | The path in the source map, such as `/App.tsx` or `/node_modules/react/index.js` |
| `deps` | The ids of the modules that it imports |
| `source` | The original source. Use it when your rule reads the code of the app |
| `body` | The code in the bundle. Without `source`, it's also the source |
| `padding` | Adds this number of characters that gzip can't make much smaller |
| `asset` | Makes the module an asset: `{ path: '/assets/logo.png', bytes: 5000 }` |

`roots` has the ids of the modules that the app starts with. A saving counts
only the modules that a root reaches.

For an export of iOS, add `platform: 'ios'` next to `bundles`, and read it with
`readExport(dist, 'ios')`.

Write these tests for each rule:

- The problem, with its subject, its chain and its saving.
- An app that looks almost the same, but has no problem.
- A case just below the limit.
- iOS or Android, when the rule or its fix is different there.

Then break your rule on purpose. For example, remove the line with the limit. A
test must fail now. When all the tests still pass, a test is missing.

## 4. Write the page

Make the file `docs/rules/demo-data.md`. A finding links to this page, so it
tells the reader how to make the fix. It starts with the id and the title of the
rule, and a test checks these lines:

```md
# demo-data

A file with demo data that the app ships.

Say here why the app doesn't need it, and show a finding.

## How to fix it

## How deadwood counts the saving

## Limits
```

Write in "Limits" what the rule can't see. When the finding has `data`, add the
section "JSON output" with a table of the fields. The page appears on the site
by itself.

Also add the rule to the lists in four other files. A test checks them:

- `README.md`
- `packages/deadwood/README.md`
- `packages/deadwood/llms.txt`
- `site/src/pages/index.tsx`

## 5. Check it

Format the code. Then run the tests, the types and the lint:

```bash
pnpm run format
pnpm run test
pnpm run typecheck
pnpm run lint
```

Then try the rule on an export of a real app, when you have one:

```bash
pnpm run build
node packages/deadwood/dist/bin.js check path/to/dist
```

In the pull request, tell us what the rule found in that app, and what the app
saved with the fix.

## The context

`check` gets a `context` with these parts:

| Part | What it gives |
| --- | --- |
| `graph` | The export: its `platform`, `bundles`, `modules` and `assets` |
| `modulesOf(pkg)` | The modules of a package. For `null`, the files of the app |
| `dependents(id)` | The modules that import this module |
| `removal(cut, keep)` | What leaves the export when the app doesn't import the modules of `cut`. The modules of `keep` stay |
| `chain(targets)` | The import chain to the nearest module of `targets` |

`removal()` also counts the modules and the assets that only the removed modules
use. It compresses the bundle with and without them, so the saving is measured.
Use it when your fix removes an import.

### A module

`graph.modules` is a `Map` with the id as the key.

| Field | What it is |
| --- | --- |
| `path` | The path in the project, such as `/app/index.tsx` or `/node_modules/react/index.js` |
| `package` | The name of the npm package, or `null` for a file of the app |
| `source` | The original source, or `null` when the source map doesn't have it |
| `code` | The code in the bundle |
| `bytes` | The size of the code in the bundle |
| `gzip` | Its share of the bundle after gzip. It's an estimate, so don't use it as a saving |
| `deps` | The ids of the modules that it imports |
| `assets` | The paths of the assets that it exports |

### An asset

`graph.assets` is a `Map` with the path as the key.

| Field | What it is |
| --- | --- |
| `path` | The path of the asset, such as `/assets/images/logo.png`. On the web, the name also has a hash |
| `files` | The files in the export. An image of iOS or Android can have one for each scale |
| `bytes` | The size of all the files |
| `gzip` | The same after gzip |
| `hash` | The hash of the content, or `null` when a file is missing |
| `modules` | The ids of the modules that export it |
