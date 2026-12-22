const express = require('express');
const router = express.Router();
const usersController = require('../controllers/users.controller');
const { requireRole } = require('../middleware/role.middleware');

router.use(requireRole('Admin'));

router.get('/', usersController.getUsers);
router.post('/', usersController.createUser);
router.put('/:id', usersController.updateUser);
router.delete('/:id', usersController.deleteUser);

module.exports = router;
