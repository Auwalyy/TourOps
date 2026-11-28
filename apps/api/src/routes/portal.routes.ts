import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { TravelFile } from '../models/TravelFile';
import { TourPackage } from '../models/TourPackage';
import { Agency } from '../models/Agency';
import { Payment } from '../models/Payment';
import { sendSuccess } from '../utils/response';
import { NotFoundError } from '../utils/errors';
import { cloudinary } from '../config/cloudinary';
import { Readable } from 'stream';
import { createDocumentUpload } from '../utils/upload';
import { subscriptionService } from '../services/subscription.service';

const router = Router();
const upload = createDocumentUpload();

/**
 * The public portal is a paid feature. These routes are unauthenticated, so
 * the plan is resolved from the agency that owns the record being looked up.
 * A disabled portal reads as "not found" rather than advertising the agency's
 * billing state to the public.
 */
async function assertPortalEnabled(agencyId: unknown): Promise<void> {
  const agency = await Agency.findById(agencyId as string);
  if (!agency || !subscriptionService.entitlements(agency).portal) {
    throw new NotFoundError('Travel file not found. Please check the file number.');
  }
}

// This endpoint looks up a travel file by its human-readable file number with
// no login required, so it needs its own tight limit — independent of the
// general API ceiling — to make guessing another customer's file number
// impractical.
const trackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many requests, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

function uploadToCloudinary(buffer: Buffer, folder: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ folder, resource_type: 'auto' }, (err: any, result: any) => {
      if (err || !result) return reject(err);
      resolve(result.secure_url);
    });
    Readable.from(buffer).pipe(stream);
  });
}

// Public — no authenticate middleware
router.get('/track/:fileNumber', trackLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const file = await TravelFile.findOne({ fileNumber: req.params.fileNumber.toUpperCase() })
      .populate('customerId', 'firstName lastName phone email nationality passport dateOfBirth')
      .populate('assignedConsultant', 'firstName lastName phone email')
      .populate('assignedVisaOfficer', 'firstName lastName phone email')
      .populate('packageId', 'title category duration')
      .populate('documentIds', 'name originalName category fileUrl expiryDate fileType status')
      .populate('timeline.performedBy', 'firstName lastName')
      .lean({ virtuals: true });

    if (!file) throw new NotFoundError('Travel file not found. Please check the file number.');

    await assertPortalEnabled(file.agencyId);

    // Payment history now lives in its own collection; expose only the fields a
    // customer should see, and flag anything still awaiting verification so an
    // uploaded receipt doesn't silently look like it was ignored.
    const payments = await Payment.find({ travelFileId: file._id, status: { $ne: 'rejected' } })
      .select('amount method paidAt notes status')
      .sort({ paidAt: -1 })
      .lean();

    // SECURITY: strip internal notes — customers must never see internal staff notes
    const c = file.customerId as any;
    const safeFile = {
      ...file,
      // Anyone holding the file number sees this page, so identity details are
      // masked: enough for the traveller to recognise their own file, not
      // enough to reuse.
      customerId: c
        ? {
            _id: c._id,
            firstName: c.firstName,
            lastName: c.lastName,
            fullName: c.fullName,
            nationality: c.nationality,
            phone: maskTail(c.phone, 4),
            email: maskEmail(c.email),
            passport: c.passport?.number ? { number: maskTail(c.passport.number, 4) } : undefined,
          }
        : c,
      payments,
      notes: (file.notes || []).filter((n: any) => n.visibility === 'shared'),
      // strip internal tasks details — only expose title, status, priority, dueDate
      tasks: (file.tasks || []).map((t: any) => ({
        _id: t._id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate,
        completedAt: t.completedAt,
      })),
      // never expose statusHistory internals
      statusHistory: undefined,
    };

    sendSuccess(res, safeFile);
  } catch (e) { next(e); }
});

// Public — deals/packages for a specific agency (shareable link)
router.get('/deals/:agencyId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { agencyId } = req.params;
    const agency = await Agency.findById(agencyId).select('name branding logo phone').lean();
    if (!agency) throw new NotFoundError('Agency not found');
    await assertPortalEnabled(agencyId);

    const deals = await TourPackage.find({ agencyId, status: 'active' })
      .select('title description category destinations duration pricing coverImage gallery isFeatured eventDate tags availability whatsappNumber')
      .sort({ isFeatured: -1, createdAt: -1 })
      .lean();

    sendSuccess(res, { agency, deals });
  } catch (e) { next(e); }
});

// Public — customer uploads payment receipt for a travel file
router.post('/track/:fileNumber/receipt', trackLimiter, upload.single('receipt'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const file = await TravelFile.findOne({ fileNumber: req.params.fileNumber.toUpperCase() });
    if (!file) throw new NotFoundError('Travel file not found');
    await assertPortalEnabled(file.agencyId);
    if (!req.file) throw new Error('No file uploaded');

    const url = await uploadToCloudinary(req.file.buffer, 'payment-receipts');
    const amount = parseFloat(req.body.amount) || 0;
    const note = req.body.note || '';

    // Self-reported by the customer, so it lands in the verification queue as
    // `pending` with the teller photo attached — it does not count as money
    // received until a staff member checks it against the bank.
    await Payment.create({
      agencyId: file.agencyId,
      customerId: file.customerId,
      travelFileId: file._id,
      groupId: file.groupId,
      amount,
      currency: 'NGN',
      method: 'bank_transfer',
      proofUrl: url,
      notes: note || 'Receipt uploaded by customer',
      status: 'pending',
      recordedBy: file.customerId, // submitted on the customer's own behalf
      paidAt: new Date(),
    });

    file.timeline.push({
      action: 'Payment Receipt Uploaded',
      description: `Customer uploaded a payment receipt${amount ? ` for ${amount.toLocaleString()}` : ''} — awaiting verification`,
      performedBy: (file as any).customerId,
      performedAt: new Date(),
      source: 'customer',
    } as any);

    await (file as any).save();
    sendSuccess(res, { receiptUrl: url }, 'Receipt uploaded — our team will verify it shortly');
  } catch (e) { next(e); }
});

// Public — customer sends a note on their travel file
router.post('/track/:fileNumber/note', trackLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const file = await TravelFile.findOne({ fileNumber: req.params.fileNumber.toUpperCase() });
    if (!file) throw new NotFoundError('Travel file not found');
    await assertPortalEnabled(file.agencyId);

    const { content } = req.body;
    if (!content?.trim()) throw new Error('Note content is required');

    file.notes.push({
      content: `[Customer] ${content.trim()}`,
      createdBy: (file as any).customerId,
      visibility: 'shared',
      createdAt: new Date(),
    } as any);

    file.timeline.push({
      action: 'Customer Note Added',
      description: content.trim().slice(0, 100),
      performedBy: (file as any).customerId,
      performedAt: new Date(),
      source: 'customer',
    } as any);

    await (file as any).save();
    sendSuccess(res, {}, 'Note sent successfully');
  } catch (e) { next(e); }
});

export default router;

/** "A12345678" → "•••••5678". */
function maskTail(value: unknown, keep: number): string | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  const v = value.replace(/\s+/g, '');
  if (v.length <= keep) return '•'.repeat(v.length);
  return '•'.repeat(Math.min(v.length - keep, 6)) + v.slice(-keep);
}

/** "amina.bello@gmail.com" → "am•••@gmail.com". */
function maskEmail(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.includes('@')) return undefined;
  const [user, domain] = value.split('@');
  return `${user.slice(0, 2)}•••@${domain}`;
}
