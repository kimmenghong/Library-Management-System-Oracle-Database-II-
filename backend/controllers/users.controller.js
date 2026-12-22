const bcrypt = require('bcrypt');
const db = require('../db');
const oracledb = require('oracledb');
const { passwordPolicyError } = require('../utils/passwordPolicy');

exports.getUsers = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select user_id, username, role, status
       from LOGIN_USERS
       order by role, username`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to load users' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.createUser = async (req, res) => {
  const { username, password, role, status } = req.body;
  if (!username || !password) {
    return res.status(400).json({ message: 'Username and password are required' });
  }
  const passwordError = passwordPolicyError(password);
  if (passwordError) return res.status(400).json({ message: passwordError });

  let connection;
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    connection = await db.getConnection();
    await connection.execute(
      `insert into LOGIN_USERS(username, password, role, status)
       values(:username, :passwordHash, :role, :status)`,
      {
        username,
        passwordHash,
        role: role || 'Staff',
        status: status || 'Active',
      }
    );
    await connection.commit();
    res.status(201).json({ message: 'User added successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to add user', error: err.message });
  } finally {
    if (connection) await connection.close();
  }
};

exports.updateUser = async (req, res) => {
  const userId = Number(req.params.id);
  const { username, password, role, status } = req.body;
  if (await isProtectedAdminUser(userId)) {
    return res.status(400).json({ message: 'The default admin account cannot be edited.' });
  }
  if (password) {
    const passwordError = passwordPolicyError(password);
    if (passwordError) return res.status(400).json({ message: passwordError });
  }

  let connection;
  try {
    connection = await db.getConnection();

    if (password) {
      const passwordHash = await bcrypt.hash(password, 10);
      await connection.execute(
        `update LOGIN_USERS
         set username = :username,
             password = :passwordHash,
             role = :role,
             status = :status
         where user_id = :userId`,
        { userId, username, passwordHash, role, status }
      );
    } else {
      await connection.execute(
        `update LOGIN_USERS
         set username = :username,
             role = :role,
             status = :status
         where user_id = :userId`,
        { userId, username, role, status }
      );
    }

    await connection.commit();
    res.json({ message: 'User updated successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to update user', error: err.message });
  } finally {
    if (connection) await connection.close();
  }
};

exports.deleteUser = async (req, res) => {
  const userId = Number(req.params.id);
  if (Number(req.user.user_id) === userId) {
    return res.status(400).json({ message: 'You cannot delete your own account' });
  }
  if (await isProtectedAdminUser(userId)) {
    return res.status(400).json({ message: 'The default admin account cannot be deleted.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(`delete from LOGIN_USERS where user_id = :userId`, { userId });
    await connection.commit();
    res.json({ message: 'User deleted successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to delete user', error: err.message });
  } finally {
    if (connection) await connection.close();
  }
};

async function isProtectedAdminUser(userId) {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select username, role
       from LOGIN_USERS
       where user_id = :userId`,
      { userId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const user = result.rows[0];
    return Boolean(user && Number(userId) === 1001 && String(user.USERNAME).toLowerCase() === 'admin');
  } finally {
    if (connection) await connection.close();
  }
}
