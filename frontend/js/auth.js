const authHero = document.getElementById('authHero');
const loginForm = document.getElementById('loginForm');
const passwordInput = document.getElementById('password');
const passwordToggle = document.getElementById('passwordToggle');
const loginMessage = document.getElementById('loginMessage');
const forgotPasswordForm = document.getElementById('forgotPasswordForm');
const forgotPasswordMessage = document.getElementById('forgotPasswordMessage');
const savedBanner = localStorage.getItem('library_banner_image');

function getDashboardDestination(user, permissions = null) {
  const role = String(user?.role || '').trim().toLowerCase();
  if (!(role === 'admin' || role === 'staff')) return null;
  if (role === 'admin') return 'dashboard.html';
  if (permissions && typeof getFirstPermittedPage === 'function') {
    return getFirstPermittedPage(permissions, 'dashboard.html');
  }
  return 'dashboard.html';
}

document.addEventListener('DOMContentLoaded', async () => {
  const token = api.getToken();
  if (!token) return;
  try {
    const res = await fetch(`${api.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      clearSession();
      return;
    }
    const data = await res.json().catch(() => ({}));
    const destination = getDashboardDestination(data.user || api.getUser(), data.permissions);
    if (destination) {
      if (data.user) localStorage.setItem('library_user', JSON.stringify(data.user));
      window.location.href = destination;
    }
  } catch (e) {}
});

if (savedBanner && authHero) {
  setBannerImage(savedBanner);
}

passwordToggle?.addEventListener('click', () => {
  const isPassword = passwordInput.type === 'password';
  passwordInput.type = isPassword ? 'text' : 'password';
  passwordToggle.innerHTML = `<i class="fa-solid ${isPassword ? 'fa-eye-slash' : 'fa-eye'}"></i>`;
  passwordToggle.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
});

loginForm?.addEventListener('submit', async event => {
  event.preventDefault();
  const submitButton = loginForm.querySelector('button[type="submit"]');
  const username = document.getElementById('username').value.trim();
  const password = passwordInput.value.trim();

  if (submitButton) {
    submitButton.disabled = true;
    submitButton.classList.add('is-loading');
  }
  if (loginMessage) {
    showAlert(loginMessage, 'Checking credentials...', 'secondary');
  }

  try {
    const result = await api.post('/api/auth/login', { username, password });
    if (result && result.token) {
      const destination = getDashboardDestination(result.user, result.permissions);
      if (!destination) {
        showAlert(loginMessage, 'This login is only available to authorized staff and administrators.', 'danger');
        return;
      }
      localStorage.setItem('library_token', result.token);
      if (result.user) localStorage.setItem('library_user', JSON.stringify(result.user));
      document.body.classList.add('page-loading');
      window.location.href = destination;
    } else if (loginMessage) {
      showAlert(loginMessage, result?.message || 'Incorrect username or password. Please try again.', 'danger');
    }
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.classList.remove('is-loading');
    }
  }
});

const sendOtpBtn = document.getElementById('sendOtpBtn');
const verifyOtpBtn = document.getElementById('verifyOtpBtn');
const resetPasswordBtn = document.getElementById('resetPasswordBtn');
const resetIdentifier = document.getElementById('resetIdentifier');
const resetOtpCode = document.getElementById('resetOtpCode');
const newPasswordGroup = document.getElementById('newPasswordGroup');
const confirmPasswordGroup = document.getElementById('confirmPasswordGroup');
const otpVerifiedBadge = document.getElementById('otpVerifiedBadge');
let otpTimer = null;
let isOtpVerified = false;
let recoveryAccountUsername = '';

function getRecoveryAccountUsername() {
  const loginUsername = document.getElementById('username')?.value.trim().toLowerCase();
  const recoveryIdentifier = resetIdentifier?.value.trim().toLowerCase();
  const selectedAccount = [loginUsername, recoveryIdentifier].find(username => username === 'admin' || username === 'staff');
  return selectedAccount || (loginUsername ? '' : 'admin');
}

sendOtpBtn?.addEventListener('click', async () => {
  const identifier = resetIdentifier ? resetIdentifier.value.trim() : '';

  if (!identifier) {
    showAlert(forgotPasswordMessage, 'Please enter your username or email first.', 'danger');
    resetIdentifier?.focus();
    return;
  }
  recoveryAccountUsername = getRecoveryAccountUsername();
  if (!recoveryAccountUsername) {
    showAlert(forgotPasswordMessage, 'Enter admin or staff in the sign-in Username field before requesting an OTP.', 'warning');
    document.getElementById('username')?.focus();
    return;
  }

  sendOtpBtn.disabled = true;
  const originalText = sendOtpBtn.innerHTML;
  sendOtpBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Sending...';
  showAlert(forgotPasswordMessage, 'Sending OTP to email...', 'secondary');

  try {
    const account_username = recoveryAccountUsername;
    const response = await api.post('/api/auth/send-otp', { identifier, account_username });
    if (response?.account_selection_required) {
      showAlert(forgotPasswordMessage, 'Enter admin or staff in the sign-in Username field, then try again.', 'warning');
      sendOtpBtn.disabled = false;
      sendOtpBtn.innerHTML = originalText;
      return;
    }
    const isSuccess = response && response.message && !response.error;

    if (isSuccess) {
      if (Number.isFinite(Number(response.attempts_remaining))) {
        showAlert(forgotPasswordMessage, `${response.message} ${response.attempts_remaining} send${response.attempts_remaining === 1 ? '' : 's'} remaining for this account in 24 hours.`, 'success');
      } else showAlert(forgotPasswordMessage, response.message, 'success');
      startOtpCountdown();
    } else {
      showAlert(forgotPasswordMessage, response.message || response.error || 'Failed to send OTP.', 'danger');
      sendOtpBtn.disabled = false;
      sendOtpBtn.innerHTML = originalText;
    }
  } catch (err) {
    showAlert(forgotPasswordMessage, err.message || 'Failed to send OTP code.', 'danger');
    sendOtpBtn.disabled = false;
    sendOtpBtn.innerHTML = originalText;
  }
});

verifyOtpBtn?.addEventListener('click', async () => {
  const identifier = resetIdentifier ? resetIdentifier.value.trim() : '';
  const otp = resetOtpCode ? resetOtpCode.value.trim() : '';

  if (!identifier) {
    showAlert(forgotPasswordMessage, 'Please enter your username or email first.', 'danger');
    resetIdentifier?.focus();
    return;
  }
  if (!otp) {
    showAlert(forgotPasswordMessage, 'Please enter the 6-digit OTP code sent to your email.', 'danger');
    resetOtpCode?.focus();
    return;
  }

  verifyOtpBtn.disabled = true;
  const originalText = verifyOtpBtn.innerHTML;
  verifyOtpBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> Verifying...';
  showAlert(forgotPasswordMessage, 'Verifying OTP code...', 'secondary');

  try {
    const account_username = recoveryAccountUsername || getRecoveryAccountUsername();
    const response = await api.post('/api/auth/verify-otp', { identifier, account_username, otp });
    const isVerified = response && response.verified === true;

    if (isVerified) {
      isOtpVerified = true;
      showAlert(forgotPasswordMessage, 'OTP verified successfully. Please enter your new password below.', 'success');

      resetIdentifier.disabled = true;
      sendOtpBtn.disabled = true;
      resetOtpCode.disabled = true;
      verifyOtpBtn.disabled = true;

      if (otpVerifiedBadge) otpVerifiedBadge.style.display = 'inline-block';
      if (newPasswordGroup) newPasswordGroup.style.display = 'block';
      if (confirmPasswordGroup) confirmPasswordGroup.style.display = 'block';
      if (resetPasswordBtn) resetPasswordBtn.style.display = 'inline-block';

      document.getElementById('resetNewPassword')?.focus();
    } else {
      isOtpVerified = false;
      showAlert(forgotPasswordMessage, response.message || 'Invalid or expired OTP.', 'danger');
      verifyOtpBtn.disabled = false;
      verifyOtpBtn.innerHTML = originalText;
    }
  } catch (err) {
    isOtpVerified = false;
    showAlert(forgotPasswordMessage, err.message || 'Invalid or expired OTP.', 'danger');
    verifyOtpBtn.disabled = false;
    verifyOtpBtn.innerHTML = originalText;
  }
});

function startOtpCountdown() {
  let seconds = 30;
  sendOtpBtn.disabled = true;
  sendOtpBtn.innerHTML = `<i class="fa-solid fa-clock me-1"></i> Resend in ${seconds}s`;

  if (otpTimer) clearInterval(otpTimer);

  otpTimer = setInterval(() => {
    seconds--;
    if (seconds <= 0) {
      clearInterval(otpTimer);
      if (!isOtpVerified) {
        sendOtpBtn.disabled = false;
        sendOtpBtn.innerHTML = '<i class="fa-solid fa-rotate-right me-1"></i> Resend OTP';
      }
    } else {
      sendOtpBtn.innerHTML = `<i class="fa-solid fa-clock me-1"></i> Resend in ${seconds}s`;
    }
  }, 1000);
}

forgotPasswordForm?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!isOtpVerified) {
    showAlert(forgotPasswordMessage, 'Please verify your OTP code before resetting password.', 'danger');
    return;
  }

  const identifier = resetIdentifier.value.trim();
  const otp = resetOtpCode ? resetOtpCode.value.trim() : '';
  const newPassword = document.getElementById('resetNewPassword')?.value || '';
  const confirmPassword = document.getElementById('resetConfirmPassword')?.value || '';

  if (!newPassword || !confirmPassword) {
    showAlert(forgotPasswordMessage, 'Please enter and confirm your new password.', 'danger');
    return;
  }

  if (newPassword !== confirmPassword) {
    showAlert(forgotPasswordMessage, 'New password and confirmation do not match.', 'danger');
    return;
  }

  if (newPassword.length < 12) {
    showAlert(forgotPasswordMessage, 'New password must be at least 12 characters long.', 'danger');
    return;
  }

  if (resetPasswordBtn) {
    resetPasswordBtn.disabled = true;
    resetPasswordBtn.classList.add('is-loading');
  }
  showAlert(forgotPasswordMessage, 'Updating password in database...', 'secondary');

  try {
    const response = await api.post('/api/auth/reset-password', {
      identifier,
      account_username: recoveryAccountUsername || getRecoveryAccountUsername(),
      otp,
      new_password: newPassword,
      confirm_password: confirmPassword,
    });
    const isSuccess = response.message && response.message.toLowerCase().includes('successful');
    showAlert(
      forgotPasswordMessage,
      response.message || 'Password reset successful. You can now log in.',
      isSuccess ? 'success' : 'danger'
    );
    if (isSuccess) {
      setTimeout(() => {
        const modalEl = document.getElementById('forgotPasswordModal');
        const modalInstance = bootstrap.Modal.getInstance(modalEl);
        if (modalInstance) modalInstance.hide();
        resetForgotPasswordModalState();
      }, 1800);
    }
  } catch (err) {
    showAlert(forgotPasswordMessage, err.message || 'Failed to reset password.', 'danger');
  } finally {
    if (resetPasswordBtn) {
      resetPasswordBtn.disabled = false;
      resetPasswordBtn.classList.remove('is-loading');
    }
  }
});

function resetForgotPasswordModalState() {
  isOtpVerified = false;
  recoveryAccountUsername = '';
  if (forgotPasswordForm) forgotPasswordForm.reset();
  if (forgotPasswordMessage) {
    forgotPasswordMessage.className = 'mt-3';
    forgotPasswordMessage.textContent = '';
  }
  
  if (resetIdentifier) resetIdentifier.disabled = false;
  if (resetOtpCode) resetOtpCode.disabled = false;
  if (sendOtpBtn) {
    sendOtpBtn.disabled = false;
    sendOtpBtn.innerHTML = '<i class="fa-solid fa-paper-plane me-1"></i> Send OTP';
  }
  if (verifyOtpBtn) {
    verifyOtpBtn.disabled = false;
    verifyOtpBtn.innerHTML = '<i class="fa-solid fa-circle-check me-1"></i> Verify OTP';
  }
  if (otpTimer) clearInterval(otpTimer);

  if (otpVerifiedBadge) otpVerifiedBadge.style.display = 'none';
  if (newPasswordGroup) newPasswordGroup.style.display = 'none';
  if (confirmPasswordGroup) confirmPasswordGroup.style.display = 'none';
  if (resetPasswordBtn) resetPasswordBtn.style.display = 'none';
}

document.getElementById('forgotPasswordModal')?.addEventListener('hidden.bs.modal', resetForgotPasswordModalState);

function setBannerImage(imageUrl) {
  authHero.style.setProperty('--auth-bg-image', `url("${imageUrl}")`);
}

function showAlert(element, message, tone) {
  if (!element) return;
  element.textContent = message;
  element.className = `alert alert-${tone} py-2 mb-0`;
}
