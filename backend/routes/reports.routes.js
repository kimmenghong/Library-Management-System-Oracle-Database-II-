const express = require('express');
const router = express.Router();
const reportsController = require('../controllers/reports.controller');
const { requirePermission } = require('../middleware/permission.middleware');

// Bind the institutional report keys and enforce the configured report permissions.
// These fixed routes bind their report key
// before they reach controllers that read req.params.type.
const bindReportType = type => (req, res, next) => { req.params.type = type; next(); };
router.get('/data/category-report', requirePermission('VIEW_REPORTS'), bindReportType('category-report'), reportsController.getReportData);
router.get('/data/inventory-report', requirePermission('VIEW_REPORTS'), bindReportType('inventory-report'), reportsController.getReportData);
router.get('/pdf/category-report', requirePermission('EXPORT_REPORTS'), bindReportType('category-report'), reportsController.downloadPdfReport);
router.get('/pdf/inventory-report', requirePermission('EXPORT_REPORTS'), bindReportType('inventory-report'), reportsController.downloadPdfReport);
router.get('/export/category-report', requirePermission('EXPORT_REPORTS'), bindReportType('category-report'), reportsController.exportCsvReport);
router.get('/export/inventory-report', requirePermission('EXPORT_REPORTS'), bindReportType('inventory-report'), reportsController.exportCsvReport);

// New unified Semester 2 report endpoints
router.get('/data/:type', requirePermission('VIEW_REPORTS'), reportsController.getReportData);
router.get('/pdf/:type', requirePermission('EXPORT_REPORTS'), reportsController.downloadPdfReport);
router.get('/export/:type', requirePermission('EXPORT_REPORTS'), reportsController.exportCsvReport);

// Backward-compatible endpoints
router.get('/overdue', requirePermission('VIEW_REPORTS'), (req, res) => {
  req.params.type = 'overdue';
  reportsController.getReportData(req, res);
});
router.get('/fines', requirePermission('VIEW_REPORTS'), (req, res) => {
  req.params.type = 'unpaid-fines';
  reportsController.getReportData(req, res);
});
router.get('/book-stock', requirePermission('VIEW_REPORTS'), (req, res) => {
  req.params.type = 'book-stock';
  reportsController.getReportData(req, res);
});
router.get('/members', requirePermission('VIEW_REPORTS'), (req, res) => {
  req.params.type = 'members';
  reportsController.getReportData(req, res);
});
router.get('/returns', requirePermission('VIEW_REPORTS'), (req, res) => {
  req.params.type = 'returns';
  reportsController.getReportData(req, res);
});
router.get('/:type', requirePermission('EXPORT_REPORTS'), reportsController.downloadPdfReport);

module.exports = router;
