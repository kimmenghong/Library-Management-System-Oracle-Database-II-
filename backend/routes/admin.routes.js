const express = require('express');
const router = express.Router();
const adminController = require('../controllers/admin.controller');
const { requireRole } = require('../middleware/role.middleware');

router.use(requireRole('Admin'));

router.get('/activity', adminController.getActivityLogs);
router.get('/password-reset-requests', adminController.getPasswordResetRequests);
router.patch('/password-reset-requests/:id', adminController.reviewPasswordResetRequest);
router.post('/password-reset-requests/:id/approve', adminController.approvePasswordResetRequest);
router.post('/password-reset-requests/:id/reject', adminController.rejectPasswordResetRequest);
router.get('/status', adminController.getSystemStatus);
router.get('/settings', adminController.getBorrowSettings);
router.put('/settings', adminController.updateBorrowSettings);
router.get('/settings/opening-hours', adminController.getOpeningHours);
router.put('/settings/opening-hours', adminController.updateOpeningHours);
router.get('/holidays', adminController.getHolidays);
router.post('/holidays', adminController.createHoliday);
router.put('/holidays/:id', adminController.updateHoliday);
router.delete('/holidays/:id', adminController.deleteHoliday);
router.get('/permissions', adminController.getPermissions);
router.post('/permissions', adminController.updatePermissions);
router.put('/permissions', adminController.updatePermissions);
router.get('/backup', adminController.downloadBackup);

module.exports = router;
