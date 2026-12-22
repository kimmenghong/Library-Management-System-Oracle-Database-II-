const express = require('express');
const catalogController = require('../controllers/catalog.controller');

const router = express.Router();

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/stats', catalogController.getPublicStats);
router.get('/categories', catalogController.getPublicCategories);
router.get('/authors', catalogController.getPublicAuthors);
router.get('/new-arrivals', catalogController.getNewArrivals);
router.get('/popular', catalogController.getPopularBooks);
router.get('/library-info', catalogController.getPublicLibraryInfo);
router.get('/library-hours', catalogController.getPublicLibraryHours);
router.get('/books', catalogController.getPublicBooks);
router.get('/books/:id', catalogController.getPublicBookById);

module.exports = router;
