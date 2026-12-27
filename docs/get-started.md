# Get started

Make an export of your app, run deadwood on it, and fix the first finding.

You need Node.js 22.13 or later, and an app that you can export with the Expo
CLI. We test deadwood with Expo SDK 57, 58 and 59.

## 1. Make an export

Run this command in the folder of your app:

```bash
npx expo export --platform web --source-maps
```

It writes the export to the `dist` folder. For an app on a phone, the command
is different: see [iOS and Android](ios-and-android.md).

deadwood needs the source maps, because they tell it which file each piece of
code comes from. They also contain your source code. So don't deploy this
folder when your code is private. Make the export for your server again,
without `--source-maps`.

## 2. Run deadwood

```bash
npx @rootnative/deadwood check dist
```

deadwood only reads the folder. It changes no file, needs no network, and
sends nothing. You don't have to install it: `npx` downloads it for you.

## 3. Look at the first finding

The finding with the largest saving comes first:

```text
Findings: 5
  icon-font        581 KB  MaterialDesignIcons.ttf: the app draws 1 of 7,448 glyphs
                           test-app/index.js → test-app/App.tsx → @react-native-vector-icons/material-design-icons
                           Fix: Draw the icon as an SVG path. Saves about 634 KB.
                           https://github.com/rootnative/deadwood/blob/main/docs/rules/icon-font.md
```

1. The second line is the chain of imports. It starts at the first file of
   your app, and shows which import brings the font in.
2. Open the link. The page of the rule shows how to make the fix, and lists
   what the rule can't see.
3. Compare the finding with your code before you remove something. For
   example, the app can make an icon name at run time, and deadwood doesn't
   see that name.

Did deadwood print "No findings"? Then none of its rules found dead weight.
Look at the list below "Heaviest" to see what your app is made of.

## 4. Check the result

Make the export again, and run deadwood again. The finding is gone, and the
size after "Total" is smaller.

## Next

- [Read the report](read-the-report.md) explains each part of the output.
- [Run it in CI](ci.md) stops a change that makes your app too heavy.
