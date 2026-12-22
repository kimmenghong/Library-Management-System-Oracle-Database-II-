const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup(preview) {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: '', textContent: '', innerHTML: '', className: '',
      classList: { add() {}, remove() {} },
    });
    return elements.get(id);
  };
  const context = vm.createContext({
    document: { getElementById: element, querySelector: () => null, addEventListener() {} },
    protectPage() {}, renderLogout() {}, console: { error() {} },
    api: { get: async () => preview, assetUrl: url => url || '' },
    getBookCoverMarkup: (url, title) => `<cover>${title}</cover>`,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../frontend/js/borrow.js'), 'utf8'), context);
  element('item_barcode').value = '001029';
  return { context, element };
}

test('barcode verification records the found copy, including when it has no cover', async () => {
  const { context, element } = setup({ book: {
    ITEM_BARCODE: '001029', TITLE: 'Test Book', ITEM_STATUS: 'Available',
  } });
  await vm.runInContext('lookupBarcode()', context);
  assert.equal(vm.runInContext('selectedBarcodeValue', context), '001029');
  assert.equal(vm.runInContext('activeBookData.TITLE', context), 'Test Book');
  assert.equal(element('prevBookTitle').textContent, 'Test Book');
  assert.match(element('prevCopyStatusBadge').innerHTML, /Available/);
  assert.match(element('prevBookCover').innerHTML, /Test Book/);
});

test('lookup API errors are shown instead of being reported as a missing barcode', async () => {
  const { context, element } = setup({ error: 'Database unavailable', message: 'Borrow preview failed' });
  await vm.runInContext('lookupBarcode()', context);
  assert.equal(vm.runInContext('activeBookData', context), null);
  assert.match(element('borrowMessage').innerHTML, /Borrow preview failed/);
});
