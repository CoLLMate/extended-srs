/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  mutate: ['mbt/ts/shell.ts'],
  testRunner: 'command',
  commandRunner: {
    command:
      'sh -c "cd bdd && npx cucumber-js --config ts/cucumber.mjs && cd ../mbt && node --test ts/test/*.test.ts"',
  },
  inPlace: true,
  concurrency: 1,
  timeoutMS: 30000,
  tempDirName: 'mutation/.stryker-tmp',
  reporters: ['clear-text', 'progress', 'json'],
  jsonReporter: {
    fileName: 'mutation/reports/stryker-ts.json',
  },
  coverageAnalysis: 'off',
};
