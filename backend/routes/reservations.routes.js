const express = require('express');
const router = express.Router();
const reservationsController = require('../controllers/reservations.controller');
const { requirePermission } = require('../middleware/permission.middleware');

router.get('/options', requirePermission('VIEW_RESERVATIONS'), requirePermission('ADD_RESERVATION'), reservationsController.getReservationOptions);
router.get('/stats', requirePermission('VIEW_RESERVATIONS'), reservationsController.getStats);
router.get('/', requirePermission('VIEW_RESERVATIONS'), reservationsController.getReservations);
router.get('/:id', requirePermission('VIEW_RESERVATIONS'), reservationsController.getReservationById);
router.post('/', requirePermission('ADD_RESERVATION'), reservationsController.createReservation);
router.put('/:id/approve', requirePermission('MANAGE_RESERVATIONS'), reservationsController.approveReservation);
router.put('/:id/reject', requirePermission('MANAGE_RESERVATIONS'), reservationsController.rejectReservation);
router.put('/:id/cancel', requirePermission('MANAGE_RESERVATIONS'), reservationsController.cancelReservation);
router.post('/:id/borrow', requirePermission('MANAGE_RESERVATIONS'), requirePermission('BORROW_BOOK'), reservationsController.convertToBorrow);

module.exports = router;
