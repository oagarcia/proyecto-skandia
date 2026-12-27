// CommonJS por formato (.cjs): aquí no se puede usar `import`.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { join } = require('path');

/**
 * @type {import("puppeteer").Configuration}
 */
module.exports = {
  // Changes the cache location for Puppeteer.
  cacheDirectory: join(__dirname, '.cache', 'puppeteer'),
};
