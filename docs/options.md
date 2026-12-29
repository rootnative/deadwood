# Options and exit codes

This page lists the commands, the options of `check`, and the exit codes.

## Commands

| Command | What it does |
| --- | --- |
| `deadwood check [dist]` | Checks an export. The default folder is `dist` |
| `deadwood version` | Prints the version |
| `deadwood help` | Prints the commands and the options |

In a terminal, start each command with `npx @rootnative/`, such as
`npx @rootnative/deadwood check dist`. Don't leave out `@rootnative/`: npm has
another tool with the name `deadwood`, and that tool can remove code.

## Options of check

| Option | What it does |
| --- | --- |
| `--budget <size>` | Gives exit code 1 when the heaviest page is above this size after gzip. With no page, as on iOS and Android, it measures the total |
| `--platform <name>` | Reads `web`, `ios` or `android`. You need it only when the folder has more than one of them |
| `--json` | Prints [JSON](json-output.md) for a program or an AI agent |
| `--top <number>` | Lists this number of the heaviest items. The default is 10, and all of them with `--json`. deadwood always prints all the findings |

Give a size with a unit: `512b`, `900kb` or `1.5mb`. A KB is 1,024 bytes. You
can also write an option with an equals sign, such as `--budget=900kb`.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | The command was successful. A finding doesn't change the exit code |
| 1 | The export is over the budget |
| 2 | There is no report: the command line is wrong, deadwood can't read the export, or an unexpected error stopped it |

To fail on a finding, see [Run it in CI](ci.md#fail-on-a-finding).

## When deadwood can't read the export

deadwood then prints the reason on stderr, with exit code 2:

| Message | What to do |
| --- | --- |
| `has no bundles in _expo/static/js` | Make an export with `npx expo export`, or give the folder that has it |
| `has no source map` | Add `--source-maps` to the export |
| `is Hermes bytecode` | Add `--no-bytecode` to the export. See [iOS and Android](ios-and-android.md) |
| `has more than one platform` | Choose one with `--platform` |
| `can't read the modules` | [Open an issue](https://github.com/rootnative/deadwood/issues) with the message and your Expo SDK |
| `an unexpected error stopped the check` | When the message names a file, check that you can open it. If not, [open an issue](https://github.com/rootnative/deadwood/issues) with the message |

deadwood reads only an export of the Expo CLI. It can't read the output of
`npx react-native bundle` yet.
