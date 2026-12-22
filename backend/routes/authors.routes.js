const express = require('express');
const router = express.Router();
const authorsController = require('../controllers/authors.controller');
const { requireRole } = require('../middleware/role.middleware');

router.get('/', authorsController.getAuthors);
router.post('/', requireRole('Admin'), authorsController.createAuthor);
router.put('/:id', requireRole('Admin'), authorsController.updateAuthor);
router.delete('/:id', requireRole('Admin'), authorsController.deleteAuthor);

module.exports = router;
