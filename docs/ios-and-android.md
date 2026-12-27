# iOS and Android

Check what your app ships to a phone, without a native build.

You don't need Xcode or the Android SDK. deadwood reads the export of the Expo
CLI, and that export has the JavaScript and the assets of the app.

## Make the export

Add `--no-bytecode`. deadwood reads JavaScript, and can't read Hermes
bytecode:

```bash
npx expo export --platform android --source-maps --no-bytecode
npx @rootnative/deadwood check dist
```

For iOS, use `--platform ios`.

## Check all the platforms

Without `--platform`, the Expo CLI exports each platform of your app into one
folder. deadwood gives one report for one platform, so choose it:

```bash
npx expo export --source-maps --no-bytecode
npx @rootnative/deadwood check dist --platform ios
npx @rootnative/deadwood check dist --platform android
```

## What is different from the web

```text
android export, sizes after gzip
The JavaScript is measured before Hermes compiles it. The app ships bytecode, which can be larger.

Total  1,533 KB  1 bundle 398 KB, 5 assets 1,135 KB
```

- **The size of the JavaScript is from before Hermes.** The app ships
  bytecode, which can be larger. In our test app, it was about two times the
  size after gzip. Use the sizes to compare two exports, not as the download
  size of the app.
- **There are no pages.** So `--budget` measures the total: the bundle and all
  the assets.
- **An image counts in all its scales**, such as `@2x` and `@3x`, because a
  store build has all of them.

## What deadwood doesn't measure

deadwood doesn't read native code, such as pods and `.so` files. An asset can
also be in the native part of the app. For example, a config plugin can put a
font there. When you remove that font from your JavaScript, remove it from the
config plugin too.
