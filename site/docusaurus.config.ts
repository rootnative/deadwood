import type * as Preset from '@docusaurus/preset-classic'
import type { Config } from '@docusaurus/types'
import { themes } from 'prism-react-renderer'

import { analyticsScript } from './analytics.ts'
import { llmsPlugin } from './llms.ts'

// Docusaurus adds `baseUrl` to `favicon`, but not to a `headTags` href.
const baseUrl = '/deadwood/'

const config: Config = {
  title: 'deadwood',
  tagline:
    'Finds the code and assets that your React Native or Expo app ships but never uses',
  url: 'https://rootnative.org',
  baseUrl,
  // GitHub Pages sends an address with no final slash to the one with it. The
  // links, the canonical tags and the sitemap must name the final address.
  trailingSlash: true,
  favicon: 'img/favicon.png',
  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',

  markdown: {
    // The pages also show on GitHub, so `.md` is plain Markdown, not MDX.
    format: 'detect',
    hooks: {
      onBrokenMarkdownLinks: 'throw',
    },
  },

  headTags: [
    {
      tagName: 'link',
      attributes: {
        rel: 'apple-touch-icon',
        sizes: '180x180',
        href: `${baseUrl}img/favicon.png`,
      },
    },
    {
      tagName: 'link',
      attributes: { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
    },
    {
      tagName: 'link',
      attributes: {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossorigin: 'anonymous',
      },
    },
    {
      tagName: 'link',
      attributes: {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap',
      },
    },
    {
      tagName: 'script',
      attributes: {},
      innerHTML: analyticsScript,
    },
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          // Published versions of the CLI print links to `docs/rules/` on
          // GitHub, so the pages can't move into this folder.
          path: '../docs',
          routeBasePath: '/',
          sidebarPath: './sidebars.ts',
          editUrl: ({ docPath }) =>
            `https://github.com/rootnative/deadwood/edit/main/docs/${docPath}`,
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  plugins: [llmsPlugin],

  themes: [
    [
      '@easyops-cn/docusaurus-search-local',
      {
        hashed: true,
        docsDir: '../docs',
        docsRouteBasePath: '/',
        indexBlog: false,
      },
    ],
  ],

  themeConfig: {
    image: 'img/social-card.jpg',
    colorMode: {
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'deadwood',
      logo: {
        src: 'img/logo.svg',
        srcDark: 'img/logo-dark.svg',
      },
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'docs',
          label: 'Docs',
          position: 'left',
        },
        {
          href: 'https://github.com/rootnative/deadwood',
          position: 'right',
          className: 'navbar-github-link',
          'aria-label': 'GitHub repository',
        },
      ],
    },
    footer: {
      links: [
        {
          title: 'Docs',
          items: [
            { label: 'Introduction', to: '/introduction' },
            { label: 'Get started', to: '/get-started' },
            { label: 'Options', to: '/options' },
          ],
        },
        {
          title: 'More',
          items: [
            {
              label: 'GitHub',
              href: 'https://github.com/rootnative/deadwood',
            },
            {
              label: 'npm',
              href: 'https://www.npmjs.com/package/@rootnative/deadwood',
            },
            {
              label: 'Changelog',
              href: 'https://github.com/rootnative/deadwood/blob/main/packages/deadwood/CHANGELOG.md',
            },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Root Native. MIT License.`,
    },
    prism: {
      theme: themes.github,
      darkTheme: themes.dracula,
      additionalLanguages: ['bash'],
    },
  } satisfies Preset.ThemeConfig,
}

export default config
