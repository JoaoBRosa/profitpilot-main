/** Política mínima de password (alinhada com app.md). */
export function validatePasswordStrength(password: string): string | null {
  if (!password || password.length < 8) {
    return "The password must be at least 8 characters.";
  }
  if (password.length > 128) {
    return "The password is too long.";
  }
  if (!/[A-Za-zÀ-ÿ]/.test(password) || !/\d/.test(password)) {
    return "The password must include letters and numbers.";
  }
  return null;
}
