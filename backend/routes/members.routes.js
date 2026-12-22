const express = require('express');
const router = express.Router();
const membersController = require('../controllers/members.controller');
const { requirePermission } = require('../middleware/permission.middleware');

router.get('/stats', requirePermission('VIEW_MEMBERS'), membersController.getMemberStats);
router.get('/', requirePermission('VIEW_MEMBERS'), membersController.getMembers);
router.get('/:id/details', requirePermission('VIEW_MEMBERS'), membersController.getMemberDetails);
router.get('/:id', requirePermission('VIEW_MEMBERS'), membersController.getMemberById);
router.post('/', requirePermission('ADD_MEMBER'), membersController.createMember);
router.put('/:id', requirePermission('EDIT_MEMBER'), membersController.updateMember);
router.delete('/:id', requirePermission('DELETE_MEMBER'), membersController.deleteMember);

module.exports = router;
