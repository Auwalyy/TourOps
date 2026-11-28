import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { Agency } from '../models/Agency';
import { authenticate } from '../middleware/authenticate';
import { authorizeRoles } from '../middleware/authorize';
import { sendSuccess } from '../utils/response';

const router = Router();

// Public — used by frontend before login to load branding
router.get('/branding', async (req, res, next) => {
  try {
    // Only ever return the agency that was asked for. Without an id (the
    // login and signup screens) there is no agency yet, so there is no
    // branding — falling back to "any agency" would show one tenant's name
    // and logo to every visitor.
    const agencyId = req.query.agencyId;
    if (typeof agencyId !== 'string' || !isValidObjectId(agencyId)) {
      sendSuccess(res, {});
      return;
    }
    const agency = await Agency.findById(agencyId).select('name branding logo').lean();
    sendSuccess(res, agency ?? {});
  } catch (err) { next(err); }
});

// Protected — agency_owner updates their own branding
router.put('/branding', authenticate, authorizeRoles('agency_owner', 'system_admin'), async (req: any, res, next) => {
  try {
    // Only these are an agency's to set. The interface colour is fixed
    // TourOps brand, so primaryColor and faviconUrl are ignored rather than
    // trusted from the client. Field-wise $set so omitted keys are kept
    // instead of the whole branding object being replaced.
    const allowed = ['companyName', 'tagline', 'logoUrl', 'whatsappNumber'] as const;
    const update: Record<string, unknown> = {};
    for (const key of allowed) {
      if (req.body?.[key] !== undefined) update[`branding.${key}`] = req.body[key];
    }

    const agency = await Agency.findByIdAndUpdate(
      req.user.agencyId,
      { $set: update },
      { new: true, runValidators: true }
    ).select('name branding logo');
    sendSuccess(res, agency, 'Branding updated');
  } catch (err) { next(err); }
});

// Protected — get full agency profile (for settings page)
router.get('/profile', authenticate, authorizeRoles('agency_owner', 'system_admin'), async (req: any, res, next) => {
  try {
    const agency = await Agency.findById(req.user.agencyId).lean();
    sendSuccess(res, agency ?? {});
  } catch (err) { next(err); }
});

// Protected — update company details
router.put('/profile', authenticate, authorizeRoles('agency_owner', 'system_admin'), async (req: any, res, next) => {
  try {
    const { name, email, phone, address, country, website, licenseNumber, rcNumber, whatsappNumber, bankDetails } = req.body;
    const agency = await Agency.findByIdAndUpdate(
      req.user.agencyId,
      { $set: { name, email, phone, address, country, website, licenseNumber, rcNumber, whatsappNumber, bankDetails } },
      { new: true, runValidators: true }
    );
    sendSuccess(res, agency, 'Company profile updated');
  } catch (err) { next(err); }
});

export default router;
