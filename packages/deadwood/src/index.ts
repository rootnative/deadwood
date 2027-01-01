export { run, type CliResult } from './cli'
export { DeadwoodError } from './errors'
export {
  chainTo,
  chainToAny,
  describeChain,
  reachable,
  removal,
  type Removal,
} from './export/graph'
export { readPage, readPages, type Page } from './export/page'
export { platformsOf, readExport, type Platform } from './export/read'
export type { Asset, Bundle, ExportGraph, Module } from './export/types'
export { formatJson, type JsonOptions } from './report/json'
export {
  buildReport,
  type Budget,
  type Count,
  type Item,
  type PageWeight,
  type Report,
  type ReportOptions,
  type Size,
} from './report/report'
export { parseSize } from './report/size'
export { duplicateAsset } from './rules/duplicate-asset'
export { duplicatePackage } from './rules/duplicate-package'
export { iconFont } from './rules/icon-font'
export { largeAsset } from './rules/large-asset'
export { largeJson } from './rules/large-json'
export { localeData } from './rules/locale-data'
export { POLYFILLS, polyfill, type Polyfill } from './rules/polyfill'
export { rules } from './rules/index'
export {
  createContext,
  runRules,
  type Finding,
  type Rule,
  type RuleContext,
  type RuleFinding,
} from './rules/rule'
export { serverCode } from './rules/server-code'
export { testCode } from './rules/test-code'
export { wholeLibrary } from './rules/whole-library'
export { formatText, type TextOptions } from './report/text'
export { version } from './version'
