const express = require('express');
const router = express.Router();
const barcodeController = require('../controllers/barcode.controller');
const { requireRole } = require('../middleware/role.middleware');
const { requirePermission } = require('../middleware/permission.middleware');

router.get('/book/:barcode', requirePermission('BARCODE_SEARCH'), barcodeController.getBookByBarcode);
router.post('/scan', requirePermission('BARCODE_SEARCH'), barcodeController.scanBarcode);
router.get('/logs', requireRole('Admin'), barcodeController.getLogs);

module.exports = router;
