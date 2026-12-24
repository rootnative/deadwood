# duplicate-package

One package in the export two or more times.

When two packages need different versions of a third one, the package
manager installs both versions. Metro then puts both copies in the bundle.

```text
duplicate-package  18 KB  b: the export has 2 copies, 2.0.0 and 1.0.0
                          app/_layout.tsx → a → b
                          Fix: Use one version of b: align the versions of the packages that need it, or set an override. Saves about 6.1 KB.
                          https://github.com/rootnative/deadwood/blob/main/docs/rules/duplicate-package.md
```

A copy is an install folder: the path of a module up to the name of its
package. For example, `node_modules/b` and `node_modules/a/node_modules/b`
are two copies of `b`.

The message gives each copy, the largest first. It gives the version of a
copy from the name of its pnpm store folder, such as
`node_modules/.pnpm/b@2.0.0/node_modules/b`. For another install, it gives
the folder.

Sometimes all the copies have the same code. Then the message says "2
copies of the same code", and the fix is easier:

```text
duplicate-package  3.6 KB  b: the export has 2 copies of the same code, node_modules/b and node_modules/a/node_modules/b
                           app/_layout.tsx → a → b
                           Fix: Install b one time: set an override, or dedupe the lockfile. Saves about 1.8 KB.
                           https://github.com/rootnative/deadwood/blob/main/docs/rules/duplicate-package.md
```

The versions can still be different: a release doesn't always change the
code.

The chain is the import of the second copy. It names the package that
brings that copy into the export.

deadwood reports a package when the fix saves 1 KB or more after gzip.

## How to fix it

1. Find the package that brings the extra copy. It's the step before the
   package in the chain.
2. Update that package, or the package of your app, so that both need the
   same version.
3. If they can't, make the package manager install one version for all:
   `overrides` in npm, `resolutions` in Yarn, or `pnpm.overrides` in pnpm.
   Check that the packages still work with that version.

For copies of the same code, start with step 3. When the lockfile has two
versions that fit the same range, a dedupe is enough: `npm dedupe`,
`yarn dedupe` (Yarn 2 and later), `npx yarn-deduplicate` (Yarn 1), or
`pnpm dedupe`.

## How deadwood counts the saving

The largest copy stays. deadwood removes the modules of the other copies
from the module graph, and the code that only they use. Their importers
then use the copy that stays.

## Limits

- deadwood reads only the export, so it gives a version only for a pnpm
  store folder. For npm and Yarn, it gives the folder.
- deadwood compares only the files that are in the export, and it needs
  their source in the source maps.

## JSON output

The finding has these fields in `data`:

| Field | What it is |
| --- | --- |
| `sameCode` | `true` when each copy has the same code as the largest one |
| `copies` | Each copy, the largest first: its `folder`, `version` (or `null`), `modules`, `bytes`, `gzip` and import `chain` |
