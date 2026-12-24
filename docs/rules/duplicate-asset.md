# duplicate-asset

One file in the export two or more times, under other names.

Two copies of the same image or font are two files in the export. The app
ships both, and on the web a page can load both.

```text
duplicate-asset  12 KB  logo.png: the same file is also at node_modules/ui-kit/assets/logo.png
                        app/_layout.tsx → ui-kit
                        Fix: Import the file from one place. Saves about 12 KB.
                        https://github.com/rootnative/deadwood/blob/main/docs/rules/duplicate-asset.md
```

deadwood compares the bytes of each asset file (SHA-256), not the names.
On iOS and Android, an export keeps one file for two copies with the same
bytes. A store build has both copies, in each scale, so deadwood counts
both.

The subject is the first copy by path. The message gives the paths of the
other copies, as files of your project. The chain is the import of the
second copy.

deadwood reports copies when they save 1 KB or more after gzip.

## How to fix it

1. Keep one copy of the file.
2. Import that copy in each place that uses the file.
3. Delete the other copies.

When a library ships its own copy of a file that your app has too, use the
copy of the library, or ask the library for an option that takes your file.

## How deadwood counts the saving

The saving is the size of each copy but one, after gzip.

## JSON output

The finding has these fields in `data`:

| Field | What it is |
| --- | --- |
| `copies` | Each copy, in order of its path: its `path` and its import `chain`. On the web, `path` is the file in the export. On iOS and Android, it's the path of the source, because the files in the export have no name |
