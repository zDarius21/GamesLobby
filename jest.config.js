module.exports = {
  preset: 'jest-expo',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testMatch: ['**/__tests__/**/*.test.ts?(x)'],
  // i test lenti (partite intere simulate tra computer) solo con `npm run test:all`, che usa jest.all.config.js
  testPathIgnorePatterns: ['/node_modules/', String.raw`\.slow\.test\.`],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@supabase/.*|nativewind|react-native-css-interop|@noble/.*)',
  ],
};
