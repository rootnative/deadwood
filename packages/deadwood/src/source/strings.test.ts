import { describe, expect, it } from 'vitest'

import { stringsOfTable, stringsOfValue } from './strings'

describe('stringsOfValue', () => {
  it.each<[string, string[]]>([
    [`"home" size={24} label="close" />`, ['home']],
    [`'home', label: 'close' }`, ['home']],
    [`'home'\nconst label = 'close'`, ['home']],
    [`open ? 'home' : 'close'} label="search"`, ['home', 'close']],
    [`open\n  ? 'home'\n  : 'close'\n} label="search"`, ['home', 'close']],
    [`name ??\n  'home'\nconst label = 'close'`, ['home']],
    [`(open ? 'home' : 'close'), label: 'search'`, ['home', 'close']],
    [`pick(['home', 'close'], id), 'search'`, ['home', 'close']],
    [`mode === 'search' ? 'home' : 'close'}`, ['home', 'close']],
    [`mode !== 'search' && 'home'}`, ['home']],
    [`({ size }) => <Icon name="home" />`, []],
    [`'home' // 'close'\n`, ['home']],
    [`props.icon}`, []],
    [``, []],
  ])('gives the strings of %j', (code, strings) => {
    expect(stringsOfValue(code)).toEqual(strings)
  })
})

describe('stringsOfTable', () => {
  it.each<[string, string[]]>([
    [`['home', 'close'], 'search'`, ['home', 'close']],
    [`{ feed: 'home', 'close': 'plus' }`, ['home', 'plus']],
    [`{ feed: { on: 'home', off: 'close' } }`, ['home', 'close']],
    [`{ feed: 'home', /* 'close' */ }`, ['home']],
    [`{ feed: 'home',`, []],
  ])('gives the values of %j', (code, strings) => {
    expect(stringsOfTable(code)).toEqual(strings)
  })
})
