const db = require('../db');
const bcrypt = require('bcrypt');
const { randomInt } = require('crypto');
const jwt = require('jsonwebtoken');
const oracledb = require('oracledb');
const { sendOtpEmail } = require('../utils/mailer');
const { getUserPermissions } = require('../middleware/permission.middleware');
const { logActivity } = require('../utils/activityLogger');
const { passwordPolicyError } = require('../utils/passwordPolicy');

const LOGIN_ERROR_MESSAGE = 'Incorrect username or password. Please try again.';

async function getPasswordResetColumns(connection) {
  const result = await connection.execute(
    `select column_name
     from user_tab_cols
     where table_name = 'PASSWORD_RESET_REQUESTS'`,
    [],
    { outFormat: oracledb.OUT_FORMAT_OBJECT }
  );

  return new Set(result.rows.map(row => row.COLUMN_NAME));
}

function buildPasswordResetInsert(columns) {
  const insertColumns = ['request_id'];
  const values = ['seq_password_reset_requests.nextval'];

  function add(columnName, valueExpression) {
    if (columns.has(columnName.toUpperCase())) {
      insertColumns.push(columnName.toLowerCase());
      values.push(valueExpression);
    }
  }

  add('USER_ID', ':staffId');
  add('STAFF_ID', ':staffId');
  add('STAFF_NAME', ':staffName');
  add('USERNAME', ':username');
  add('EMAIL', ':email');
  add('REQUEST_MESSAGE', ':requestMessage');
  add('STATUS', `'Pending'`);
  add('REQUEST_DATE', 'sysdate');
  add('REQUESTED_AT', 'sysdate');

  return `insert into PASSWORD_RESET_REQUESTS
          (${insertColumns.join(', ')})
          values
          (${values.join(', ')})`;
}

exports.login = async (req, res) => {
  const { username, password } = req.body;
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select user_id, username, password, role, status from LOGIN_USERS where username = :username`,
      { username },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const user = result.rows[0];
    if (!user || !['admin', 'staff'].includes(String(user.ROLE || '').trim().toLowerCase())) {
      return res.status(401).json({ message: LOGIN_ERROR_MESSAGE });
    }
    const isMatch = await bcrypt.compare(password, user.PASSWORD);
    if (!isMatch) {
      return res.status(401).json({ message: LOGIN_ERROR_MESSAGE });
    }
    if (user.STATUS !== 'Active') {
      return res.status(403).json({ message: 'User account is inactive' });
    }
    try {
      await connection.execute(
        `update LOGIN_USERS set last_login = sysdate where user_id = :userId`,
        { userId: user.USER_ID }
      );
      await connection.commit();
    } catch (e) {}

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      throw new Error('JWT_SECRET is not configured.');
    }

    let fullName = user.USERNAME;
    try {
      const libRes = await connection.execute(
        `select full_name from LIBRARIANS where lower(trim(username)) = lower(trim(:username)) fetch first 1 rows only`,
        { username: user.USERNAME },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      if (libRes.rows[0]?.FULL_NAME) {
        fullName = libRes.rows[0].FULL_NAME;
      }
    } catch (e) {}

    const permissions = await getUserPermissions(connection, {
      user_id: user.USER_ID,
      username: user.USERNAME,
      role: user.ROLE,
    });

    const token = jwt.sign({ user_id: user.USER_ID, username: user.USERNAME, role: user.ROLE }, jwtSecret, { expiresIn: '8h' });
    res.json({
      token,
      user: { user_id: user.USER_ID, username: user.USERNAME, role: user.ROLE, full_name: fullName },
      permissions,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Login failed', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (ignored) {}
    }
  }
};

async function findStaffOrAdminAccount(connection, identifierInput) {
  const identifier = String(identifierInput || '').trim();
  if (!identifier) return null;

  const result = await connection.execute(
    `select coalesce(lu.user_id, l.librarian_id) as user_id,
            coalesce(lu.username, l.username) as username,
            coalesce(lu.role, l.role) as role,
            coalesce(lu.status, l.status) as status,
            l.email
     from LOGIN_USERS lu
     full outer join LIBRARIANS l on lower(trim(l.username)) = lower(trim(lu.username))
     where lower(trim(coalesce(lu.username, l.username))) in ('admin', 'staff')
       and (
            lower(trim(lu.username)) = lower(trim(:identifier))
         or lower(trim(l.username)) = lower(trim(:identifier))
         or lower(trim(l.email)) = lower(trim(:identifier))
       )`,
    { identifier },
    { outFormat: oracledb.OUT_FORMAT_OBJECT }
  );

  return result.rows[0] || null;
}

function getConfiguredRecoveryEmail() {
  return String(
    process.env.PASSWORD_RESET_EMAIL || process.env.EMAIL_USER || process.env.SMTP_USER || ''
  ).trim();
}

async function getActiveRecoveryAccounts(connection) {
  const result = await connection.execute(
    `select lu.user_id, lu.username, lu.role, lu.status, l.email
     from LOGIN_USERS lu
     left join LIBRARIANS l on lower(trim(l.username)) = lower(trim(lu.username))
     where lower(trim(lu.role)) in ('admin', 'staff')
       and lower(trim(lu.username)) in ('admin', 'staff')
       and lower(trim(lu.status)) = 'active'
     order by case when lower(trim(lu.username)) = 'admin' then 0 else 1 end`,
    [],
    { outFormat: oracledb.OUT_FORMAT_OBJECT }
  );
  return result.rows;
}

async function resolveRecoveryAccount(connection, identifierInput, accountUsernameInput) {
  const identifier = String(identifierInput || '').trim();
  const accountUsername = String(accountUsernameInput || '').trim().toLowerCase();
  const recoveryEmail = getConfiguredRecoveryEmail();
  const isSharedRecoveryEmail = Boolean(
    recoveryEmail && identifier.toLowerCase() === recoveryEmail.toLowerCase()
  );

  if (isSharedRecoveryEmail) {
    const accounts = await getActiveRecoveryAccounts(connection);
    if (!accountUsername) {
      if (accounts.length > 1) {
        return { account: null, recoveryEmail, isSharedRecoveryEmail, accountSelectionRequired: true };
      }
      return {
        account: accounts[0] || null,
        recoveryEmail,
        isSharedRecoveryEmail,
      };
    }

    const account = accounts.find(row => String(row.USERNAME).trim().toLowerCase() === accountUsername);
    return { account: account || null, recoveryEmail, isSharedRecoveryEmail };
  }

  let account = await findStaffOrAdminAccount(connection, identifier);
  if (!account && recoveryEmail && identifier.includes('@')) {
    const accounts = await getActiveRecoveryAccounts(connection);
    const matchesRecoveryAddress = accounts.filter(row =>
      String(row.EMAIL || '').trim().toLowerCase() === identifier.toLowerCase()
    );
    if (matchesRecoveryAddress.length === 1) account = matchesRecoveryAddress[0];
    else if (matchesRecoveryAddress.length > 1) {
      if (!accountUsername) {
        return { account: null, recoveryEmail, isSharedRecoveryEmail: false, accountSelectionRequired: true };
      }
      account = matchesRecoveryAddress.find(row => String(row.USERNAME).trim().toLowerCase() === accountUsername) || null;
    }
  }
  if (!account) return { account: null, recoveryEmail, isSharedRecoveryEmail: false };
  if (accountUsername && String(account.USERNAME).trim().toLowerCase() !== accountUsername) {
    return { account: null, recoveryEmail, isSharedRecoveryEmail: false };
  }

  return {
    account,
    recoveryEmail,
    recipientEmail: account.EMAIL || recoveryEmail,
    isSharedRecoveryEmail: false,
  };
}

async function getLatestActiveRecoveryOtp(connection, account) {
  const result = await connection.execute(
    `select otp_id, otp_code, expires_at
     from STAFF_OTP_CODES
     where lower(trim(identifier)) = lower(trim(:username))
       and is_used = 0
       and expires_at > sysdate
     order by created_at desc, otp_id desc
     fetch first 1 rows only`,
    { username: account.USERNAME },
    { outFormat: oracledb.OUT_FORMAT_OBJECT }
  );
  return result.rows[0] || null;
}

exports.sendStaffOtp = async (req, res) => {
  const identifier = String(req.body.identifier || req.body.username || req.body.email || req.body.usernameOrEmail || '').trim();
  const requestedUsername = String(req.body.account_username || '').trim().toLowerCase();
  if (!identifier) {
    return res.status(400).json({ message: 'Please enter your username or email.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    const resolved = await resolveRecoveryAccount(connection, identifier, requestedUsername);
    if (resolved.accountSelectionRequired) {
      const accounts = (await getActiveRecoveryAccounts(connection)).map(row => ({ username: row.USERNAME, role: row.ROLE }));
      await connection.rollback();
      return res.json({ account_selection_required: true, accounts });
    }
    const account = resolved.account;

    if (!account) {
      return res.status(404).json({ message: 'No account found for this username or email.' });
    }

    if (String(account.STATUS).toLowerCase() !== 'active') {
      return res.status(403).json({ message: 'This account is inactive. Please contact the admin.' });
    }

    const recipientEmail = resolved.isSharedRecoveryEmail ? resolved.recoveryEmail : (account.EMAIL || resolved.recoveryEmail);
    if (!recipientEmail) {
      return res.status(400).json({ message: 'No email address is linked to this account. Contact an administrator.' });
    }

    // Generate a 6-digit numeric OTP code
    const otpCode = String(randomInt(100000, 1_000_000));
    const otpHash = await bcrypt.hash(otpCode, 10);

    // Lock the account row and enforce three successful sends in a rolling 24-hour window.
    await connection.execute(
      `select user_id from LOGIN_USERS where user_id = :userId for update`,
      { userId: account.USER_ID },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
  const attemptsResult = await connection.execute(
      `select count(*) as send_count from STAFF_OTP_CODES
       where lower(trim(identifier)) = lower(trim(:username))
         and created_at >= sysdate - 1`,
      { username: account.USERNAME },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const sendCount = Number(attemptsResult.rows[0]?.SEND_COUNT || 0);
    if (sendCount >= 3) {
      await connection.rollback();
      return res.status(429).json({ message: 'This account has reached the limit of 3 password reset emails in 24 hours. Try again later.', attempts_remaining: 0 });
    }

    // Inactivate any existing unused OTPs for this account.
    await connection.execute(
      `update STAFF_OTP_CODES
       set is_used = 1
       where lower(trim(identifier)) = lower(trim(:username))`,
      {
        username: account.USERNAME || '',
      }
    );

    // Insert new OTP record with 10 minute expiration
    await connection.execute(
      `insert into STAFF_OTP_CODES(otp_id, identifier, otp_code, expires_at, is_used, created_at)
       values(seq_staff_otp_codes.nextval, :identifier, :otpHash, sysdate + 10/(24*60), 0, sysdate)`,
      { identifier: String(account.USERNAME).toLowerCase(), otpHash }
    );

    // Send real email with OTP
    const mailResult = await sendOtpEmail(recipientEmail, otpCode);
    if (!mailResult.success) {
      await connection.rollback();
      const emailError = mailResult.error || 'Please check email server configuration.';
      return res.status(500).json({
        message: /^Unable to send OTP email\./i.test(emailError)
          ? emailError
          : `Unable to send OTP email. ${emailError}`,
        error: emailError
      });
    }

    await connection.commit();

    res.json({
      message: 'OTP sent successfully. Please check your email.',
      email: maskEmail(recipientEmail),
      attempts_remaining: Math.max(0, 2 - sendCount),
      account_username: account.USERNAME
    });
  } catch (err) {
    console.error(err);
    if (connection) {
      try { await connection.rollback(); } catch (ignored) {}
    }
    res.status(500).json({ message: 'Failed to send OTP code', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (ignored) {}
    }
  }
};

exports.verifyStaffOtp = async (req, res) => {
  const identifier = String(req.body.identifier || req.body.username || req.body.email || '').trim();
  const requestedUsername = String(req.body.account_username || '').trim().toLowerCase();
  const otp = String(req.body.otp || req.body.otp_code || '').trim();

  if (!identifier) {
    return res.status(400).json({ message: 'Please enter your username or email.' });
  }
  if (!otp) {
    return res.status(400).json({ message: 'Please enter the 6-digit OTP code.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    const resolved = await resolveRecoveryAccount(connection, identifier, requestedUsername);
    if (resolved.accountSelectionRequired) return res.status(400).json({ message: 'Select Admin or Staff first.' });
    const account = resolved.account;

    if (!account) {
      return res.status(404).json({ message: 'No account found for this username or email.' });
    }

    if (String(account.STATUS).toLowerCase() !== 'active') {
      return res.status(403).json({ message: 'This account is inactive. Please contact the admin.' });
    }

    const otpRow = await getLatestActiveRecoveryOtp(connection, account);

    if (!otpRow) {
      return res.status(400).json({ message: 'Invalid or expired OTP.' });
    }

    const isOtpValid = await bcrypt.compare(otp, otpRow.OTP_CODE);
    if (!isOtpValid) {
      return res.status(400).json({ message: 'Invalid or expired OTP.' });
    }

    res.json({
      message: 'OTP verified successfully.',
      verified: true
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to verify OTP', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (ignored) {}
    }
  }
};

exports.requestPasswordReset = async (req, res) => {
  const identifier = String(req.body.identifier || req.body.username || req.body.email || '').trim();
  const requestMessage = String(req.body.request_message || 'Staff requested password reset approval.').trim();
  if (!identifier) {
    return res.status(400).json({ message: 'Please enter your username or email.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    const account = await findStaffOrAdminAccount(connection, identifier);

    if (!account) {
      return res.status(404).json({ message: 'No staff account found for this username or email.' });
    }

    if (String(account.ROLE).toLowerCase() !== 'staff') {
      return res.status(403).json({ message: 'Only staff accounts can request admin password reset approval.' });
    }

    if (String(account.STATUS).toLowerCase() !== 'active') {
      return res.status(403).json({ message: 'This staff account is inactive. Please contact the admin.' });
    }

    const resetColumns = await getPasswordResetColumns(connection);
    const resetUserColumn = resetColumns.has('STAFF_ID') ? 'staff_id' : 'user_id';
    const pending = await connection.execute(
      `select request_id
       from PASSWORD_RESET_REQUESTS
       where ${resetUserColumn} = :staffId
         and status = 'Pending'
       fetch first 1 rows only`,
      { staffId: account.USER_ID },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    if (!pending.rows.length) {
      await connection.execute(buildPasswordResetInsert(resetColumns), {
        staffId: account.USER_ID,
        staffName: account.USERNAME,
        username: account.USERNAME,
        email: account.EMAIL || null,
        requestMessage,
      });
      await connection.commit();
    }

    res.json({
      message: 'Your password reset request has been sent to the admin. Please wait for admin approval.',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to send password reset request', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (ignored) {}
    }
  }
};

exports.resetStaffPassword = async (req, res) => {
  const identifier = String(req.body.identifier || req.body.username || req.body.email || '').trim();
  const requestedUsername = String(req.body.account_username || '').trim().toLowerCase();
  const otp = String(req.body.otp || '').trim();
  const newPassword = String(req.body.new_password || '');
  const confirmPassword = String(req.body.confirm_password || '');

  if (!identifier) {
    return res.status(400).json({ message: 'Please enter your username or email.' });
  }

  if (!otp) {
    return res.status(400).json({ message: 'Please enter the OTP verification code sent to your email.' });
  }

  const passwordError = validateResetPassword(newPassword, confirmPassword);
  if (passwordError) {
    return res.status(400).json({ message: passwordError });
  }

  let connection;
  try {
    connection = await db.getConnection();
    const resolved = await resolveRecoveryAccount(connection, identifier, requestedUsername);
    if (resolved.accountSelectionRequired) return res.status(400).json({ message: 'Select Admin or Staff first.' });
    const account = resolved.account;

    if (!account) {
      return res.status(404).json({ message: 'No account found for this username or email.' });
    }

    if (String(account.STATUS).toLowerCase() !== 'active') {
      return res.status(403).json({ message: 'This account is inactive. Please contact the admin.' });
    }

    const otpRow = await getLatestActiveRecoveryOtp(connection, account);

    if (!otpRow) {
      return res.status(400).json({ message: 'Invalid or expired OTP.' });
    }

    const isOtpValid = await bcrypt.compare(otp, otpRow.OTP_CODE);
    if (!isOtpValid) {
      return res.status(400).json({ message: 'Invalid or expired OTP.' });
    }

    // Hash the new password securely
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await connection.execute(
      `update LOGIN_USERS
       set password = :hashedPassword
       where user_id = :userId`,
      { hashedPassword, userId: account.USER_ID }
    );
    await connection.execute(
      `update LIBRARIANS
       set password = :hashedPassword
       where lower(trim(username)) = lower(trim(:username))`,
      { hashedPassword, username: account.USERNAME }
    );

    // Mark OTP as used
    await connection.execute(
      `update STAFF_OTP_CODES set is_used = 1 where otp_id = :otpId`,
      { otpId: otpRow.OTP_ID }
    );

    await connection.commit();

    res.json({ message: 'Password reset successful. You can now log in with your new password.' });
  } catch (err) {
    console.error(err);
    if (connection) {
      try { await connection.rollback(); } catch (ignored) {}
    }
    res.status(500).json({ message: 'Failed to reset password', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (ignored) {}
    }
  }
};

function validateResetPassword(newPassword, confirmPassword) {
  if (!newPassword || !confirmPassword) {
    return 'Please enter and confirm your new password.';
  }
  if (newPassword !== confirmPassword) {
    return 'New password and confirmation do not match.';
  }
  const policyError = passwordPolicyError(newPassword);
  if (policyError) return `New ${policyError.charAt(0).toLowerCase()}${policyError.slice(1)}`;
  return null;
}

function maskEmail(email = '') {
  if (!email || !email.includes('@')) return email;
  const [name, domain] = email.split('@');
  if (name.length <= 2) return `${name}***@${domain}`;
  return `${name.substring(0, 2)}***@${domain}`;
}

exports.me = async (req, res) => {
  let connection;
  let permissions = {};
  let userProfile = {
    user_id: req.user.user_id,
    username: req.user.username,
    role: req.user.role,
    status: 'Active',
    full_name: req.user.username,
    email: null,
    last_login: null,
  };

  try {
    connection = await db.getConnection();
    permissions = await getUserPermissions(connection, req.user);

    const profileRes = await connection.execute(
      `select lu.user_id,
              lu.username,
              lu.role,
              lu.status,
              lu.last_login,
              l.full_name,
              l.email
       from LOGIN_USERS lu
       left join LIBRARIANS l on lower(trim(l.username)) = lower(trim(lu.username))
       where lu.user_id = :userId or lower(trim(lu.username)) = lower(trim(:username))
       fetch first 1 rows only`,
      { userId: Number(req.user.user_id) || 0, username: req.user.username || '' },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    if (profileRes.rows.length) {
      const p = profileRes.rows[0];
      userProfile = {
        user_id: p.USER_ID,
        username: p.USERNAME,
        role: p.ROLE,
        status: p.STATUS,
        full_name: p.FULL_NAME || p.USERNAME,
        email: p.EMAIL || null,
        last_login: p.LAST_LOGIN || null,
      };
    }
  } catch (err) {
    console.error('Failed to load user profile and permissions:', err);
  } finally {
    if (connection) {
      try { await connection.close(); } catch (ignored) {}
    }
  }

  res.json({
    user: userProfile,
    permissions
  });
};

exports.changePassword = async (req, res) => {
  const currentPassword = String(req.body.current_password || '');
  const newPassword = String(req.body.new_password || '');
  const confirmPassword = String(req.body.confirm_password || '');

  if (!currentPassword) {
    return res.status(400).json({ message: 'Please enter your current password.' });
  }

  const passwordError = validateResetPassword(newPassword, confirmPassword);
  if (passwordError) {
    return res.status(400).json({ message: passwordError });
  }

  if (currentPassword === newPassword) {
    return res.status(400).json({ message: 'New password must be different from your current password.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    const userRes = await connection.execute(
      `select user_id, username, password, role, status
       from LOGIN_USERS
       where user_id = :userId`,
      { userId: Number(req.user.user_id) },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const account = userRes.rows[0];
    if (!account) {
      return res.status(404).json({ message: 'User account not found.' });
    }
    if (String(account.STATUS || '').toLowerCase() !== 'active') {
      return res.status(403).json({ message: 'Inactive accounts cannot change password.' });
    }

    const isMatch = await bcrypt.compare(currentPassword, account.PASSWORD);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await connection.execute(
      `update LOGIN_USERS set password = :hashedPassword where user_id = :userId`,
      { hashedPassword, userId: account.USER_ID }
    );
    await connection.execute(
      `update LIBRARIANS set password = :hashedPassword where lower(trim(username)) = lower(trim(:username))`,
      { hashedPassword, username: account.USERNAME }
    );
    await connection.commit();

    await logActivity({
      userId: account.USER_ID,
      username: account.USERNAME,
      actionType: 'PASSWORD_CHANGE',
      targetEntity: 'User',
      targetId: account.USER_ID,
      details: `User "${account.USERNAME}" changed their account password.`,
      ipAddress: req.ip,
    });

    res.json({ message: 'Your password has been updated successfully.' });
  } catch (err) {
    console.error('Change password error:', err);
    if (connection) {
      try { await connection.rollback(); } catch (ignored) {}
    }
    res.status(500).json({ message: 'Failed to change password', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (ignored) {}
    }
  }
};

