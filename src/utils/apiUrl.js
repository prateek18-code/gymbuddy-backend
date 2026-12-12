// Public address of THIS backend. Used for the link inside the password-reset email and for the Google
// redirect URI. Reads API_URL, or APP_URL (same meaning), or falls back to localhost on the server's port.
export const getApiBaseUrl = () =>
  (process.env.API_URL || process.env.APP_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/+$/, "");
