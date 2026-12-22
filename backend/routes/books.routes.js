const express = require('express');
const router = express.Router();
const booksController = require('../controllers/books.controller');
const { requirePermission } = require('../middleware/permission.middleware');
const multer = require('multer');
const upload = multer({ dest: __dirname + '/../uploads/' });

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/', requirePermission('VIEW_BOOKS'), booksController.getBooks);
router.get('/search/:keyword', requirePermission('VIEW_BOOKS'), booksController.searchBooks);
router.get('/barcode/:barcode', requirePermission('VIEW_BOOKS'), booksController.getBookByBarcode);
router.get('/:id', requirePermission('VIEW_BOOKS'), booksController.getBookById);

// Permission-based: create/update/delete
router.post('/', requirePermission('ADD_BOOK'), booksController.createBook);
router.put('/:id', requirePermission('EDIT_BOOK'), booksController.updateBook);
router.delete('/:id', requirePermission('DELETE_BOOK'), booksController.deleteBook);

// Upload book cover image
router.post('/:id/image', requirePermission('EDIT_BOOK'), upload.single('cover_image'), booksController.uploadBookImage);

// Individual book copies (BOOK_ITEMS)
router.get('/:id/copies', requirePermission('VIEW_BOOKS'), booksController.getBookCopies);
router.post('/:id/copies', requirePermission('MANAGE_INVENTORY'), booksController.addBookCopy);
router.put('/copies/:itemId', requirePermission('MANAGE_INVENTORY'), booksController.updateBookCopy);
router.delete('/copies/:itemId', requirePermission('MANAGE_INVENTORY'), booksController.deleteBookCopy);

module.exports = router;
