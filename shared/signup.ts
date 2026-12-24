export const usernamePattern = /^[a-z0-9][a-z0-9_.-]{2,39}$/;
export const usernameHint = 'Use 3–40 characters. Start with a letter or number. Dots, dashes and underscores are allowed.';

export const clinicPasswordRules = [
  { label: '12–128 characters', met: (password: string) => password.length >= 12 && password.length <= 128 },
  { label: 'At least one letter', met: (password: string) => /\p{L}/u.test(password) },
  { label: 'At least one number', met: (password: string) => /[0-9]/.test(password) },
  { label: 'At least one special character, such as ! or @', met: (password: string) => /[\p{P}\p{S}]/u.test(password) },
];
