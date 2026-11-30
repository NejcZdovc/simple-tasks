import { VitePlugin } from '@electron-forge/plugin-vite'
import type { ForgeConfig } from '@electron-forge/shared-types'

// Vite bundles our code; only externals listed in vite.main.config.ts ship from node_modules.
const runtimeModules = [
  'electron-updater',
  'builder-util-runtime',
  'lazy-val',
  'tiny-typed-emitter',
  'semver',
  'fs-extra',
  'graceful-fs',
  'jsonfile',
  'universalify',
  'js-yaml',
  'argparse',
  'lodash.escaperegexp',
  'lodash.isequal',
  'sax',
  'debug',
  'ms',
].map((name) => `/node_modules/${name}`)

const signing = process.env.APPLE_ID
  ? {
      osxSign: {
        optionsForFile: () => ({ entitlements: './entitlements.mac.plist', hardenedRuntime: true }),
      },
      osxNotarize: {
        appleId: process.env.APPLE_ID,
        appleIdPassword: process.env.APPLE_PASSWORD!,
        teamId: process.env.APPLE_TEAM_ID!,
      },
    }
  : {}

const config: ForgeConfig = {
  packagerConfig: {
    name: 'Simple Tasks',
    executableName: 'Simple Tasks',
    appBundleId: 'io.nejc.simple-tasks',
    icon: './assets/icon',
    asar: true,
    extraResource: ['./assets/app-update.yml', './build/native/simple-tasks-voice'],
    ignore: (file: string) => {
      if (!file) return false
      if (file.startsWith('/.vite')) return false
      if (file === '/package.json') return false
      if (file.startsWith('/assets')) return false
      if (file === '/node_modules') return false
      if (runtimeModules.some((mod) => file.startsWith(mod))) return false
      return true
    },
    extendInfo: {
      LSUIElement: true,
      LSMinimumSystemVersion: '26.0',
      NSMicrophoneUsageDescription: 'Simple Tasks listens while you dictate a task.',
      NSSpeechRecognitionUsageDescription: 'Simple Tasks turns your dictation into text on this Mac.',
    },
    ...signing,
  },
  rebuildConfig: {},
  makers: [
    { name: '@electron-forge/maker-zip', platforms: ['darwin'], config: {} },
    { name: '@electron-forge/maker-dmg', config: { format: 'ULFO' } },
  ],
  plugins: [
    new VitePlugin({
      build: [
        { entry: 'src/main/main.ts', config: 'vite.main.config.ts', target: 'main' },
        { entry: 'src/renderer/preload.ts', config: 'vite.preload.config.ts', target: 'preload' },
        { entry: 'src/renderer/tray-preload.ts', config: 'vite.preload.config.ts', target: 'preload' },
        { entry: 'src/renderer/hud-preload.ts', config: 'vite.preload.config.ts', target: 'preload' },
      ],
      renderer: [
        { name: 'main_window', config: 'vite.renderer.config.ts' },
        { name: 'tray_popup', config: 'vite.renderer.config.ts' },
        { name: 'hud', config: 'vite.renderer.config.ts' },
      ],
    }),
  ],
  publishers: [
    {
      name: '@electron-forge/publisher-github',
      config: {
        repository: { owner: 'NejcZdovc', name: 'simple-tasks' },
        prerelease: false,
        draft: false,
      },
    },
  ],
}

export default config
