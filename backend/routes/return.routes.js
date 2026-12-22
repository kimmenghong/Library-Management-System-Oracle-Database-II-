const express = require('express');
const router = express.Router();
const returnController = require('../controllers/return.controller');
const { requirePermission } = require('../middleware/permission.middleware');

router.get('/lookup', requirePermission('RETURN_BOOK'), returnController.lookupReturn);
router.post('/', requirePermission('RETURN_BOOK'), returnController.returnBook);

module.exports = router;
