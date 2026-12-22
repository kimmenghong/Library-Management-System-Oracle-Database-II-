const express = require('express');
const router = express.Router();
const notificationsController = require('../controllers/notifications.controller');
const { requirePermission } = require('../middleware/permission.middleware');

router.get('/', requirePermission('VIEW_NOTIFICATIONS'), notificationsController.getNotifications);
router.put('/read-all', requirePermission('VIEW_NOTIFICATIONS'), notificationsController.markAllAsRead);
router.put('/:id/read', requirePermission('VIEW_NOTIFICATIONS'), notificationsController.markAsRead);
router.delete('/:id', requirePermission('VIEW_NOTIFICATIONS'), notificationsController.deleteNotification);

module.exports = router;
