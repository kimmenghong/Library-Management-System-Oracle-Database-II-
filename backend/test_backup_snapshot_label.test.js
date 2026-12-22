const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const projectRoot = path.join(__dirname, '..');

test('Admin labels the JSON export as a partial snapshot and documents full restore separately', () => {
  const settingsHtml = fs.readFileSync(path.join(projectRoot, 'frontend/settings.html'), 'utf8');
  const settingsJs = fs.readFileSync(path.join(projectRoot, 'frontend/js/settings.js'), 'utf8');
  const backupGuide = fs.readFileSync(path.join(projectRoot, 'database/BACKUP_RESTORE.md'), 'utf8');

  assert.match(settingsHtml, /partial JSON snapshot/i);
  assert.match(settingsHtml, /cannot be restored from this screen/i);
  assert.match(settingsHtml, /Export Partial Data Snapshot/i);
  assert.match(settingsJs, /not a complete or restorable Oracle backup/i);
  assert.doesNotMatch(settingsJs, /full JSON backup exported successfully/i);
  assert.match(backupGuide, /not a complete Oracle backup/i);
  assert.match(backupGuide, /Oracle Data Pump/i);
});
