# JSON output

Use `--json` to give the report to a program or an AI agent.

```bash
npx @rootnative/deadwood check dist --json > deadwood.json
```

The JSON has the same facts as the text, with all the findings and all the
items. To get fewer items, add `--top 20`. The findings don't change with it.

deadwood is in alpha, so a field can change between versions.

## The report

| Field | What it is |
| --- | --- |
| `version` | The version of deadwood that made the report |
| `platform` | `web`, `ios` or `android` |
| `total` | The [size](#a-size) of the bundles and of the assets that the code uses |
| `bundles` | The size of the bundles, with their `count` |
| `assets` | The size of the assets, with their `count` |
| `pages` | Each [HTML page](#a-page), the heaviest first. Empty for iOS and Android |
| `rules` | The ids of the rules that ran |
| `findings` | Each [finding](#a-finding), the largest saving first |
| `items` | Each [item](#an-item): the packages, the assets and your code, the heaviest first |
| `readProblems` | What deadwood couldn't read, one string for each problem. The report can then miss a finding. Empty when it read everything |
| `budget` | The [result of the budget](#the-budget). Only with `--budget` |

A path starts at the root of your project or of the export, with no `/` in
front: `app/index.tsx`, `node_modules/react/index.js` or `index.html`.

## A size

All the sizes are in bytes.

| Field | What it is |
| --- | --- |
| `bytes` | The size before compression |
| `gzip` | The size after gzip. For an item with code, it's a share of the size of its bundle |

## A page

| Field | What it is |
| --- | --- |
| `file` | The path of the HTML file in the export |
| `bytes` | The size of the HTML, the scripts and the fonts, before compression |
| `gzip` | The same after gzip. The budget measures this number |
| `html` | The size of the HTML file |
| `scripts` | The size of the scripts, with their `count` |
| `fonts` | The size of the fonts, with their `count` |

## A finding

```json
{
  "rule": "large-asset",
  "subject": "assets/generated/photo.ba0bae834db6f25a97414b745b6dce19.png",
  "size": {
    "bytes": 270448,
    "gzip": 270551
  },
  "saving": {
    "bytes": 67612,
    "gzip": 67638
  },
  "message": "an image of 300 × 300 px",
  "chain": [
    "test-app/index.js",
    "test-app/App.tsx",
    "test-app/generated/photo.png"
  ],
  "fix": "Convert it to WebP.",
  "docs": "https://rootnative.org/deadwood/rules/large-asset/",
  "data": {
    "format": "png",
    "width": 300,
    "height": 300
  }
}
```

| Field | What it is |
| --- | --- |
| `rule` | The id of the rule |
| `subject` | The path of an asset or a module, or the name of a package. Each rule always gives the same kind |
| `size` | The [size](#a-size) of the subject now |
| `saving` | The size that the app loses with the fix |
| `message` | What is wrong |
| `chain` | The import chain, from the first file of your app |
| `fix` | What to change |
| `docs` | The link to the page of the rule |
| `data` | The facts of the rule. The page of each rule lists its fields |

## An item

| Field | What it is |
| --- | --- |
| `kind` | `package`, `asset` or `app` |
| `name` | The name of the package, the path of the asset, or `app` for your code |
| `bytes` | The size before compression |
| `gzip` | The size after gzip |
| `share` | The part of the total after gzip, from 0 to 1 |
| `moduleCount` | The number of modules of the package or of your code. For an asset, the number of modules that use it |
| `chain` | The import chain, from the first file of your app. Empty for your code |

## The budget

| Field | What it is |
| --- | --- |
| `limit` | Your limit in bytes |
| `page` | The file of the heaviest page, or `null` for an export with no page |
| `gzip` | The size that deadwood compared with the limit |
| `over` | `true` when the size is above the limit. Then the exit code is 1 |

## Give it to an AI agent

deadwood finds the problems with fixed rules, and an agent can help you with
the fixes. Save the JSON in a file, and then ask, for example:

```text
Read deadwood.json. For each finding, open the page in "docs" and compare the
names in "data" with my code. Then propose a fix. Don't change a file yet.
```

An agent can also read
[llms.txt](https://rootnative.org/deadwood/llms.txt).
It has the commands, the fields and the rules for an agent in one short file.
The npm package has the same file.

The JSON has the names of your files and packages. Make sure that you can share
them before you send it to a service.
