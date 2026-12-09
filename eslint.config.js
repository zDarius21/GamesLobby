// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const globals = require('globals');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'android/*', 'ios/*', 'coverage/*', '.expo/*', 'expo-env.d.ts', 'supabase/functions/*'],
  },
  {
    // i file generati hanno un `eslint-disable` generico anche quando non serve
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      // Regole del React Compiler: l'app non lo usa e segnalano come errori schemi voluti
      // (es. `shared.value = …` di Reanimated, ref letti durante il render).
      'react-hooks/refs': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/use-memo': 'off',
      // già controllato da TypeScript, che vede anche gli enum riesportati (es. Notifications.AndroidImportance)
      'import/namespace': 'off',
    },
  },
  {
    // script e configurazioni eseguiti da Node
    files: ['scripts/**', 'app.config.js', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // nei test i `jest.mock` vanno prima degli import, e a volte serve `require` dopo il mock
    files: ['**/__tests__/**'],
    rules: { 'import/first': 'off', '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    // funzioni Edge di Supabase (Deno): importano i pacchetti con `npm:`
    files: ['supabase/functions-src/**'],
    rules: { 'import/no-unresolved': ['error', { ignore: ['^npm:', '^jsr:'] }] },
  },
]);
