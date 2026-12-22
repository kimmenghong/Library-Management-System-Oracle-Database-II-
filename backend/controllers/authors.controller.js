const db = require('../db');
const oracledb = require('oracledb');

exports.getAuthors = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select author_id, author_name, nationality, description from AUTHORS order by author_name`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to load authors' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.createAuthor = async (req, res) => {
  const { author_name, nationality, description } = req.body;
  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(
      `insert into AUTHORS(author_name, nationality, description)
       values(:author_name, :nationality, :description)`,
      { author_name, nationality, description }
    );
    await connection.commit();
    res.status(201).json({ message: 'Author added successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to add author', error: err.message });
  } finally {
    if (connection) await connection.close();
  }
};

exports.updateAuthor = async (req, res) => {
  const authorId = Number(req.params.id);
  const { author_name, nationality, description } = req.body;
  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(
      `update AUTHORS
       set author_name = :author_name,
           nationality = :nationality,
           description = :description
       where author_id = :authorId`,
      { authorId, author_name, nationality, description }
    );
    await connection.commit();
    res.json({ message: 'Author updated successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to update author', error: err.message });
  } finally {
    if (connection) await connection.close();
  }
};

exports.deleteAuthor = async (req, res) => {
  const authorId = Number(req.params.id);
  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(`delete from AUTHORS where author_id = :authorId`, { authorId });
    await connection.commit();
    res.json({ message: 'Author deleted successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to delete author. Check if books still use this author.' });
  } finally {
    if (connection) await connection.close();
  }
};
