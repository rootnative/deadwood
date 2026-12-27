const TOKEN =
  /\/\/[^\n]*|\/\*[\s\S]*?\*\/|(['"`])((?:\\.|(?!\1)[^\\])*)\1|[^\s\w]|\w+/g

/** A value longer than this isn't an icon name. */
const MAX_VALUE = 400

/**
 * The strings that an expression can give, from the start of the code to the
 * end of the expression: `open ? 'home' : 'close'` gives both. A string in a
 * comparison (`state === 'open'`) doesn't count. JSX ends the expression: it
 * has props of its own.
 */
export function stringsOfValue(code: string): string[] {
  const strings: string[] = []
  let depth = 0
  let before = ''
  let end = 0
  for (const match of code.slice(0, MAX_VALUE).matchAll(TOKEN)) {
    const [token, quote, text = ''] = match
    if (/^\/[/*]/.test(token)) continue
    const newLine = code.slice(end, match.index).includes('\n')
    end = match.index + token.length
    if (depth === 0 && before !== '') {
      if (token === ',' || token === ';') break
      if (newLine && !'?:|&.)'.includes(token) && !'?:|&=('.includes(before)) {
        break
      }
    }
    if (token === '<') break
    if (quote) {
      if (before !== '=') strings.push(text)
    } else if ('{[('.includes(token)) depth++
    else if ('}])'.includes(token) && --depth < 0) break
    before = token
  }
  return strings
}

/**
 * The strings of the object or the array at the start of the code, without
 * its keys and its comments. Code with no closing bracket gives nothing.
 */
export function stringsOfTable(code: string): string[] {
  const strings: string[] = []
  let depth = 0
  let before = ''
  let key: string | null = null
  for (const [token, quote, text = ''] of code.matchAll(TOKEN)) {
    if (/^\/[/*]/.test(token)) continue
    if (key !== null && token !== ':') strings.push(key)
    key = null
    if (quote) {
      // Only a string after `{` or `,` can be a key: `a ? 'x' : 'y'` has none.
      if (before === '{' || before === ',') key = text
      else strings.push(text)
    } else if ('{[('.includes(token)) depth++
    else if ('}])'.includes(token) && --depth === 0) return strings
    before = token
  }
  return []
}
