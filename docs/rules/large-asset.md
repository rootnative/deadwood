# large-asset

A large image that the app can make smaller.

An image file ships as it is: a server doesn't compress it, and the app
keeps it as it is. A photo of 4,000 × 3,000 px has more pixels than a
phone or a tablet can show.

```text
large-asset  300 KB  photo.png: an image of 4,000 × 3,000 px
                     app/_layout.tsx → images/photo.png
                     Fix: Scale it down to 3,000 px on the long side. Saves about 131 KB.
                     https://github.com/rootnative/deadwood/blob/main/docs/rules/large-asset.md
```

deadwood checks each PNG, JPEG, GIF, WebP and AVIF file over 100 KB. It
reads the size in pixels from the header of the file, and gives one of
these fixes:

- When the long side is over 3,000 px: scale it down to 3,000 px.
- When the file is a PNG or a JPEG: convert it to WebP.

On iOS and Android, an image can have a file for each scale, such as
`photo@2x.png` and `photo@3x.png`. deadwood adds the sizes of these files:
the 100 KB limit and the saving are for all of them together. The message
gives the pixels of the largest one.

When both can apply, deadwood gives the fix with the larger saving. It
reports an image when the fix saves 10 KB or more.

## How to fix it

- To scale an image down, export it again at 3,000 px or less on the long
  side. A screen with 3 pixels for each point shows 3,000 px on a view of
  1,000 points.
- To convert an image to WebP, use an image tool or `cwebp`. React Native
  and Expo show WebP images on iOS, Android and the web.
- For a photo, use lossy WebP. For an icon or a drawing, use lossless
  WebP.

## How deadwood counts the saving

The limits use the size of the file, not its gzip size.

- Scaling: the file size of a photo goes with its number of pixels. At
  3,000 px of 4,000 on the long side, the image keeps 9/16 of its pixels,
  so the saving is 7/16 of the file.
- WebP: 25% of the file. Google's WebP study found lossy WebP files 25% to
  34% smaller than JPEG files of the same quality, and lossless WebP files
  26% smaller than PNG files.

Both are estimates. The real saving depends on the image and on the kind
of WebP. In our test, a lossy WebP of a PNG with transparency saved 70%, and
a lossless WebP of the same PNG was larger than the PNG. Compare the files
before you replace one.

## Limits

- deadwood doesn't check fonts, video or audio. A text font needs a check
  of the glyphs that the app uses.
- deadwood doesn't read the size at which the app shows an image. A small
  view can need far fewer pixels than 3,000. When your app shows a large
  image in a small view, scale it down to 3 times the size of the view.
  This often saves more than the fix in the finding.

## JSON output

The finding has these fields in `data`:

| Field | What it is |
| --- | --- |
| `format` | `png`, `jpeg`, `gif`, `webp` or `avif`, from the header of the file. With more than one scale, the three fields are for the largest one |
| `width` | The width in pixels |
| `height` | The height in pixels |
