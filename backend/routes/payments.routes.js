const express = require('express');
const router = express.Router();
const paymentsController = require('../controllers/payments.controller');
const { requirePermission } = require('../middleware/permission.middleware');

router.get('/', requirePermission('MANAGE_PAYMENTS'), paymentsController.getPayments);
router.get('/stats', requirePermission('MANAGE_PAYMENTS'), paymentsController.getStats);
router.post('/', requirePermission('MANAGE_PAYMENTS'), paymentsController.createPayment);
router.put('/:id', requirePermission('MANAGE_PAYMENTS'), paymentsController.updatePaymentStatus);
router.put('/:id/pay', requirePermission('MANAGE_PAYMENTS'), paymentsController.updatePaymentStatus);
router.put('/:id/status', requirePermission('MANAGE_PAYMENTS'), paymentsController.updatePaymentStatus);

module.exports = router;
