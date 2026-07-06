const fs = require('node:fs');
const path = require('node:path');

function stripQuotes(value) {
  const trimmed = String(value || '').trim();

  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

function loadEnvFile(filePath = path.resolve(process.cwd(), '.env')) {
  if (!fs.existsSync(filePath)) {
    return false;
  }

  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);

  lines.forEach((line) => {
    const clean = line.trim();

    if (!clean || clean.startsWith('#')) {
      return;
    }

    const equalsIndex = clean.indexOf('=');

    if (equalsIndex <= 0) {
      return;
    }

    const key = clean.slice(0, equalsIndex).trim();
    const value = stripQuotes(clean.slice(equalsIndex + 1));

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  });

  return true;
}

module.exports = { loadEnvFile };
