const express = require('express');
const router = express.Router();
const borrowController = require('../controllers/borrow.controller');
const { requirePermission, requireAnyPermission } = require('../middleware/permission.middleware');

router.get('/preview', requirePermission('BORROW_BOOK'), borrowController.previewBorrow);
router.post('/', requirePermission('BORROW_BOOK'), borrowController.borrowBook);
router.get('/history', requireAnyPermission('BORROW_BOOK', 'RETURN_BOOK'), borrowController.getBorrowHistory);
router.get('/dashboard', requirePermission('BORROW_BOOK'), borrowController.getBorrowDashboard);
router.get('/member/:memberId', requirePermission('BORROW_BOOK'), borrowController.getMemberBorrowHistory);

module.exports = router;
