const express = require('express');
const router = express.Router();
const dashboardController = require('../controllers/dashboard.controller');
const { requirePermission } = require('../middleware/permission.middleware');
const { requireRole } = require('../middleware/role.middleware');

router.get('/summary', requirePermission('DASHBOARD'), dashboardController.getSummary);
router.get('/staff-operations', requirePermission('DASHBOARD'), dashboardController.getStaffOperations);
router.get('/monthly-borrow', requirePermission('DASHBOARD'), dashboardController.getMonthlyBorrow);
router.get('/category-chart', requirePermission('DASHBOARD'), dashboardController.getCategoryChart);
router.get('/top-books', requirePermission('DASHBOARD'), dashboardController.getTopBooks);
router.get('/recent-transactions', requireRole('Admin'), dashboardController.getRecentTransactions);
router.get('/recent-borrow', requirePermission('BORROW_BOOK'), dashboardController.getRecentBorrow);
router.get('/recent-returns', requirePermission('RETURN_BOOK'), dashboardController.getRecentReturns);
router.get('/recent-barcode-logs', requireRole('Admin'), dashboardController.getRecentBarcodeLogs);

module.exports = router;
