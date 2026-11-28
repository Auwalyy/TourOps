import { z } from 'zod';

/**
 * Roles an agency can hand to its own staff. Never `customer` (customers sign
 * up through the portal) and never `agency_owner` (there is one, the person
 * who registered). `system_admin` here is an agency-scoped administrator: it
 * keeps its agencyId, so it is not the platform owner.
 */
export const STAFF_ROLES = [
  'travel_consultant',
  'visa_officer',
  'finance_officer',
  'customer_support',
  'system_admin',
] as const;

const name = z.string().trim().min(1).max(50);
const phone = z.string().trim().max(30).optional().or(z.literal(''));

// `.strict()` is the point of these schemas: anything else in the body — a
// role, agencyId, password or isActive smuggled into a profile update — is
// rejected rather than written to the user record.

export const inviteUserSchema = z
  .object({
    firstName: name,
    lastName: name,
    email: z.string().trim().toLowerCase().email(),
    role: z.enum(STAFF_ROLES),
    phone,
  })
  .strict();

export const updateUserSchema = z
  .object({
    firstName: name.optional(),
    lastName: name.optional(),
    phone,
    role: z.enum(STAFF_ROLES).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    firstName: name.optional(),
    lastName: name.optional(),
    phone,
    avatar: z.string().trim().url().max(500).optional().or(z.literal('')),
  })
  .strict();
