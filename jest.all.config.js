// Tutti i test, compresi quelli lenti (*.slow.test.ts): `npm run test:all`, usato anche dalla CI.
const base = require('./jest.config');

module.exports = { ...base, testPathIgnorePatterns: ['/node_modules/'] };
