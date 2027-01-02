import { duplicateAsset } from './duplicate-asset'
import { duplicatePackage } from './duplicate-package'
import { iconFont } from './icon-font'
import { largeAsset } from './large-asset'
import { largeJson } from './large-json'
import { localeData } from './locale-data'
import { polyfill } from './polyfill'
import type { Rule } from './rule'
import { serverCode } from './server-code'
import { testCode } from './test-code'
import { wholeLibrary } from './whole-library'

/** All the rules of `deadwood check`. */
export const rules: readonly Rule[] = [
  iconFont,
  duplicateAsset,
  duplicatePackage,
  wholeLibrary,
  largeJson,
  largeAsset,
  localeData,
  polyfill,
  serverCode,
  testCode,
]
