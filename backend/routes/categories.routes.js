const express = require('express');
const router = express.Router();
const categoriesController = require('../controllers/categories.controller');
const { requireRole } = require('../middleware/role.middleware');

router.get('/', categoriesController.getCategories);
router.post('/', requireRole('Admin'), categoriesController.createCategory);
router.put('/:id', requireRole('Admin'), categoriesController.updateCategory);
router.delete('/:id', requireRole('Admin'), categoriesController.deleteCategory);

module.exports = router;
