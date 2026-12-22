const MIN_PASSWORD_LENGTH = 12;

function passwordPolicyError(password) {
  if (String(password || '').length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  }
  return null;
}

module.exports = { MIN_PASSWORD_LENGTH, passwordPolicyError };
