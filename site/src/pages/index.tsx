import Link from '@docusaurus/Link'
import useBaseUrl from '@docusaurus/useBaseUrl'
import useDocusaurusContext from '@docusaurus/useDocusaurusContext'
import Layout from '@theme/Layout'
import ThemedImage from '@theme/ThemedImage'
import { useState, type ReactNode } from 'react'

import { REPORT } from '../test-app-report'
import styles from './index.module.css'

const COMMANDS = [
  'npx expo export --platform web --source-maps',
  'npx @rootnative/deadwood check dist',
]

/** A command that wraps between its words, and never after the `--`. */
function Command({ children }: { children: string }) {
  return (
    <code className={styles.command}>
      {children.split(' ').map((word, index) => (
        <span key={index}>
          {index > 0 && ' '}
          <span className={styles.word}>{word}</span>
        </span>
      ))}
    </code>
  )
}

function CopyCommands() {
  const [copied, setCopied] = useState(false)

  const copy = () => {
    navigator.clipboard?.writeText(COMMANDS.join('\n')).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    })
  }

  return (
    <div className={styles.commands}>
      <div className={styles.commandLines}>
        {COMMANDS.map((command) => (
          <Command key={command}>{command}</Command>
        ))}
      </div>
      <button type="button" className={styles.copy} onClick={copy}>
        <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  )
}

function Hero() {
  const light = useBaseUrl('/img/trunk.svg')
  const dark = useBaseUrl('/img/trunk-dark.svg')

  return (
    <header className={styles.hero}>
      <div className={styles.heroInner}>
        <div className={styles.heroText}>
          <Link className={styles.pill} to="/introduction#status">
            <span className={styles.pillTag}>In alpha</span>
            <span>What can still change</span>
            <span aria-hidden="true">→</span>
          </Link>
          <h1 className={styles.heroTitle}>
            Find what your app ships but never uses.
          </h1>
          <p className={styles.heroLead}>
            deadwood reads an export of your React Native or Expo app. It lists
            the code and assets that the app doesn’t use, and for each one, the
            import that brings it in and how to cut it.
          </p>
          <CopyCommands />
          <div className={styles.actions}>
            <Link className={styles.primary} to="/get-started">
              Get started
            </Link>
            <Link className={styles.secondary} to="/ios-and-android">
              For iOS and Android
            </Link>
          </div>
        </div>
        <figure className={styles.trunk}>
          <ThemedImage
            sources={{ light, dark }}
            alt="A cut tree trunk made of 7,448 dots. 26 of them are green."
            width={600}
            height={600}
          />
          <figcaption>
            This is the icon font of a real app. Each dot is a glyph. The app
            draws the <strong>26 green ones</strong> and ships all 7,448: 581 KB
            after gzip. <Link to="/rules/icon-font">See the fix</Link>
          </figcaption>
        </figure>
      </div>
    </header>
  )
}

const TONES: readonly (readonly [RegExp, string | undefined])[] = [
  [/^ {2}[a-z]+-[a-z-]+(?= )/, styles.rule],
  [/^(?:Total|Pages|Findings|Heaviest)\b/, styles.heading],
  [/Saves about [\d.,]+ KB/, styles.saving],
  [/^ +\S+ → .*/, styles.quiet],
]

/** One line of the report, with the parts that the eye looks for in colour. */
function ReportLine({ line }: { line: string }): ReactNode {
  const link = /https:\S+/.exec(line)?.[0]
  if (link !== undefined) {
    return (
      <>
        {line.slice(0, line.indexOf(link))}
        <a className={styles.reportLink} href={link}>
          {link}
        </a>
      </>
    )
  }
  for (const [pattern, className] of TONES) {
    const match = pattern.exec(line)
    if (match === null) continue
    const end = match.index + match[0].length
    return (
      <>
        {line.slice(0, match.index)}
        <span className={className}>{match[0]}</span>
        {line.slice(end)}
      </>
    )
  }
  return line
}

function Terminal({
  command,
  label,
  children,
}: {
  command: string
  label: string
  children: ReactNode
}) {
  return (
    <div className={styles.terminal}>
      <div className={styles.terminalCommand}>
        <Command>{command}</Command>
      </div>
      <pre
        className={styles.terminalOutput}
        role="region"
        aria-label={label}
        tabIndex={0}
      >
        <code>{children}</code>
      </pre>
    </div>
  )
}

function Report() {
  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        <h2 className={styles.title}>Each finding tells you what to cut.</h2>
        <p className={styles.lead}>
          This is the report of the test app in the repository, a small app with
          five problems on purpose. A finding has its size, the import chain
          from your code, the fix and the saving.{' '}
          <Link to="/read-the-report">Read the report</Link> explains each part.
        </p>
        <Terminal
          command="npx @rootnative/deadwood check dist --top 3"
          label="The report of the test app"
        >
          {REPORT.split('\n').map((line, index) => (
            <span key={index}>
              <ReportLine line={line} />
              {'\n'}
            </span>
          ))}
        </Terminal>
      </div>
    </section>
  )
}

// The titles of the rules in the CLI. A test compares the two.
const RULES = [
  {
    kind: 'Assets',
    rules: [
      {
        id: 'icon-font',
        title: 'An icon font where the app draws a few of the glyphs',
      },
      {
        id: 'large-asset',
        title: 'A large image that the app can make smaller',
      },
      {
        id: 'duplicate-asset',
        title: 'One file in the export two or more times, under other names',
      },
    ],
  },
  {
    kind: 'Code',
    rules: [
      {
        id: 'whole-library',
        title: 'A whole library where the app imports a few of its exports',
      },
      {
        id: 'duplicate-package',
        title: 'One package in the export two or more times',
      },
      {
        id: 'locale-data',
        title: 'The locales of a library that the app doesn’t use',
      },
      {
        id: 'polyfill',
        title: 'A polyfill of a feature that the platform has',
      },
      {
        id: 'server-code',
        title: 'The React server renderer in the browser',
      },
      {
        id: 'large-json',
        title: 'A large JSON module that the app loads at start',
      },
      {
        id: 'test-code',
        title: 'A test file that the app ships',
      },
    ],
  },
]

function Rules() {
  return (
    <section className={`${styles.section} ${styles.muted}`}>
      <div className={styles.inner}>
        <h2 className={styles.title}>What it looks for</h2>
        <p className={styles.lead}>
          deadwood uses fixed rules and no AI, so the same export always gives
          the same result. The page of each rule shows the fix, how deadwood
          decides, and what it can’t see.
        </p>
        <div className={styles.kinds}>
          {RULES.map(({ kind, rules }) => (
            <div key={kind}>
              <h3 className={styles.kind}>{kind}</h3>
              <ul className={styles.rules}>
                {rules.map(({ id, title }) => (
                  <li key={id}>
                    <Link className={styles.ruleRow} to={`/rules/${id}`}>
                      <code>{id}</code>
                      <span>{title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className={styles.after}>
          Do you know another kind of dead weight?{' '}
          <Link to="/write-a-rule">Write a rule</Link>
        </p>
      </div>
    </section>
  )
}

// Real output for the test app too. `…` is the report above.
const OVER_BUDGET = `…

Over the budget by 166 KB: index.html is 1,066 KB, and the budget is 900 KB.`

const JSON_FINDING = `{
  "rule": "large-asset",
  "chain": [
    "test-app/index.js",
    "test-app/App.tsx",
    "test-app/generated/photo.png"
  ],
  "fix": "Convert it to WebP."
}`

function KeepItOut() {
  const llms = useBaseUrl('/llms.txt')

  return (
    <section className={styles.section}>
      <div className={`${styles.inner} ${styles.pair}`}>
        <div>
          <h2 className={styles.pairTitle}>Stop it in CI</h2>
          <p className={styles.lead}>
            Set a budget. When a page becomes heavier, deadwood gives exit code
            1, and the job fails. <Link to="/ci">Run it in CI</Link>
          </p>
          <Terminal
            command="npx @rootnative/deadwood check dist --budget 900kb"
            label="The end of the report, over the budget"
          >
            {OVER_BUDGET}
          </Terminal>
        </div>
        <div>
          <h2 className={styles.pairTitle}>Give it to your agent</h2>
          <p className={styles.lead}>
            <Link to="/json-output">The JSON output</Link> has the facts of each
            finding. An AI agent can read <a href={llms}>llms.txt</a> to learn
            the commands and the limits.
          </p>
          <Terminal
            command="npx @rootnative/deadwood check dist --json | jq '.findings[3] | {rule, chain, fix}'"
            label="A finding as JSON"
          >
            {JSON_FINDING}
          </Terminal>
        </div>
      </div>
    </section>
  )
}

function End() {
  return (
    <section className={styles.end}>
      <h2 className={styles.title}>What does your app ship?</h2>
      <p className={styles.lead}>
        deadwood only reads the export. It changes no file and sends nothing.
      </p>
      <div className={styles.actions}>
        <Link className={styles.primary} to="/get-started">
          Get started
        </Link>
        <Link
          className={styles.secondary}
          href="https://github.com/rootnative/deadwood"
        >
          See the code on GitHub
        </Link>
      </div>
    </section>
  )
}

export default function Home(): ReactNode {
  const { siteConfig } = useDocusaurusContext()

  return (
    <Layout
      title="Find unused code and assets in React Native and Expo apps"
      description={`${siteConfig.tagline}.`}
    >
      <main className={styles.landing}>
        <Hero />
        <Report />
        <Rules />
        <KeepItOut />
        <End />
      </main>
    </Layout>
  )
}
