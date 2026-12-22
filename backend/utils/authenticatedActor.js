function getAuthenticatedActor(user) {
  const userId = Number(user?.user_id);
  const username = String(user?.username || '').trim();

  if (!Number.isSafeInteger(userId) || userId < 1 || !username) {
    return null;
  }

  return { userId, username };
}

module.exports = { getAuthenticatedActor };
