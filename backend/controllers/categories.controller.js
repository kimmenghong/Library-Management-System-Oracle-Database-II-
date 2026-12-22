const db = require('../db');
const oracledb = require('oracledb');

exports.getCategories = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select category_id, category_name, description from CATEGORIES order by category_name`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to load categories' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.createCategory = async (req, res) => {
  const { category_name, description } = req.body;
  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(
      `insert into CATEGORIES(category_name, description)
       values(:category_name, :description)`,
      { category_name, description }
    );
    await connection.commit();
    res.status(201).json({ message: 'Category added successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to add category', error: err.message });
  } finally {
    if (connection) await connection.close();
  }
};

exports.updateCategory = async (req, res) => {
  const categoryId = Number(req.params.id);
  const { category_name, description } = req.body;
  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(
      `update CATEGORIES
       set category_name = :category_name,
           description = :description
       where category_id = :categoryId`,
      { categoryId, category_name, description }
    );
    await connection.commit();
    res.json({ message: 'Category updated successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to update category', error: err.message });
  } finally {
    if (connection) await connection.close();
  }
};

exports.deleteCategory = async (req, res) => {
  const categoryId = Number(req.params.id);
  let connection;
  try {
    connection = await db.getConnection();
    const history = await connection.execute(
      `select count(*) as cnt from BORROW_RECORDS br
       join BOOK_ITEMS bi on bi.item_id = br.item_id
       join BOOKS b on b.book_id = bi.book_id
       where b.category_id = :categoryId`,
      { categoryId }, { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (Number(history.rows[0]?.CNT || 0) > 0) {
      return res.status(400).json({ message: 'Cannot delete category: Books in this category have borrowing history, including current and returned loans.' });
    }
    const books = await connection.execute(
      `select count(*) as cnt from BOOKS where category_id = :categoryId`,
      { categoryId }, { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (Number(books.rows[0]?.CNT || 0) > 0) {
      return res.status(400).json({ message: 'Cannot delete category: Delete its books from Book Management first. Only books that have never been borrowed can be deleted.' });
    }
    const result = await connection.execute(`delete from CATEGORIES where category_id = :categoryId`, { categoryId });
    if (result.rowsAffected === 0) return res.status(404).json({ message: 'Category not found' });
    await connection.commit();
    res.json({ message: 'Category deleted successfully' });
  } catch (err) {
    console.error(err);
    if (connection) { try { await connection.rollback(); } catch (_) {} }
    res.status(400).json({ message: 'Failed to delete category. Check if books still use this category.' });
  } finally {
    if (connection) await connection.close();
  }
};
