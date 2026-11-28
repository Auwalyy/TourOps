import { z } from 'zod';

// Login trims what is typed, so registration must store the same thing,
// otherwise a stray trailing space at signup makes the account unreachable.
const strongPassword = z
  .string()
  .trim()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'Password must contain uppercase, lowercase, and number',
  });

export const registerAgencySchema = z.object({
  agencyName: z.string().trim().min(2).max(100),
  agencyEmail: z.string().trim().toLowerCase().email(),
  agencyPhone: z.string().trim().min(7).max(30),
  agencyAddress: z.string().trim().min(5).max(250),
  agencyCountry: z.string().trim().min(2).max(60),
  firstName: z.string().trim().min(1).max(50),
  lastName: z.string().trim().min(1).max(50),
  email: z.string().trim().toLowerCase().email(),
  password: strongPassword,
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: strongPassword,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: strongPassword,
});
