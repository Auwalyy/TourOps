import { userRepository } from '../repositories/user.repository';
import { emailService } from './email.service';
import { Agency } from '../models/Agency';
import { NotFoundError, ConflictError, AppError, ForbiddenError } from '../utils/errors';
import { getPaginationParams } from '../utils/helpers';
import { UserRole } from '../types/roles';

export const userService = {
  async listStaff(agencyId: string, query: Record<string, unknown>) {
    const { page, limit } = getPaginationParams(query);
    const users = await userRepository.findByAgency(agencyId);
    return { data: users, total: users.length };
  },

  async getById(agencyId: string, id: string) {
    const user = await userRepository.findOne({ _id: id, agencyId });
    if (!user) throw new NotFoundError('User');
    return user;
  },

  async invite(agencyId: string, data: { firstName: string; lastName: string; email: string; role: UserRole; phone?: string }) {
    const existing = await userRepository.findByEmail(data.email);
    if (existing) throw new ConflictError('Email already registered');

    const agency = await Agency.findById(agencyId);
    if (!agency) throw new NotFoundError('Agency');

    const tempPassword = `TourOps@${Math.random().toString(36).slice(-8)}`;
    // Only the fields the invite form collects; the route validator has
    // already rejected anything else.
    const user = await userRepository.create({
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      role: data.role,
      phone: data.phone || undefined,
      agencyId,
      password: tempPassword,
      isEmailVerified: true,
    } as any);

    await emailService.sendWelcome(user.email, user.firstName, agency.name);
    return user;
  },

  async update(
    agencyId: string,
    id: string,
    data: { firstName?: string; lastName?: string; phone?: string; role?: UserRole; isActive?: boolean },
    actorId?: string
  ) {
    const user = await userRepository.findOne({ _id: id, agencyId });
    if (!user) throw new NotFoundError('User');

    // The owner's account is managed by the owner, through their profile.
    if (user.role === 'agency_owner' && (data.role !== undefined || data.isActive === false)) {
      throw new ForbiddenError("The agency owner's role and access can't be changed here");
    }
    if (actorId && user.id === actorId && (data.role !== undefined || data.isActive === false)) {
      throw new AppError("You can't change your own role or deactivate yourself", 400);
    }
    return userRepository.updateById(id, { $set: data });
  },

  async deactivate(agencyId: string, id: string, actorId?: string) {
    const user = await userRepository.findOne({ _id: id, agencyId });
    if (!user) throw new NotFoundError('User');
    if (user.role === 'agency_owner') throw new ForbiddenError("The agency owner can't be deactivated");
    if (actorId && user.id === actorId) throw new AppError("You can't deactivate your own account", 400);
    // Signing them out everywhere is what deactivation means in practice.
    return userRepository.updateById(id, { isActive: false, refreshTokens: [] });
  },

  /** Your own name, phone and avatar — never your role, agency or password. */
  async updateProfile(userId: string, data: { firstName?: string; lastName?: string; phone?: string; avatar?: string }) {
    return userRepository.updateById(userId, { $set: data });
  },
};
