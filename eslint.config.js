import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores([
    'dist',
    'release',
    'backups',
    'voice-worker',
    '.venv',
    '.venv-sensevoice',
    'tests/archive',
    '**/*.before-*',
    '**/*.broken-*',
    '**/*.stable-*',
  ]),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  {
    files: ['**/*.test.js', 'tests/**/*.{js,mjs,cjs}'],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    files: [
      'src/layout/useStableViewport.js',
      'src/v5/ui/V5AppShell.jsx',
      'src/v5/ui/hooks/useV5LegacyProjectionRender.js',
    ],
    rules: {
      'react-hooks/set-state-in-effect': 'off',
    },
  },
])
