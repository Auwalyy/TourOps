/**
 * Reconciles MongoDB's actual indexes with what the Mongoose schemas declare.
 *
 * Mongoose creates missing indexes automatically but never removes stale ones,
 * so a renamed or dropped field leaves its old index behind. When that index is
 * unique, every document written without the field collides on `null` — which
 * silently breaks creating more than one booking, document or payment.
 *
 * Safe to run on every deploy: it only drops indexes no schema declares.
 */
import dotenv from 'dotenv';
dotenv.config();
import mongoose from 'mongoose';

import { Agency } from '../models/Agency';
import { User } from '../models/User';
import { Customer } from '../models/Customer';
import { TourPackage } from '../models/TourPackage';
import { TravelFile } from '../models/TravelFile';
import { Booking } from '../models/Booking';
import { VisaApplication } from '../models/VisaApplication';
import { Invoice } from '../models/Invoice';
import { Receipt } from '../models/Receipt';
import { DocumentFile } from '../models/Document';
import { Notification } from '../models/Notification';
import { AuditLog } from '../models/AuditLog';
import { Payment } from '../models/Payment';
import { Refund } from '../models/Refund';
import { BookingGroup } from '../models/BookingGroup';
import { Branch } from '../models/Branch';
import { VisaGroup } from '../models/VisaGroup';
import { VisaIssuance } from '../models/VisaIssuance';
import { SubscriptionPayment } from '../models/SubscriptionPayment';
import { Season } from '../models/Season';

const MODELS = [
  Agency, User, Customer, TourPackage, TravelFile, Booking, VisaApplication,
  Invoice, Receipt, DocumentFile, Notification, AuditLog, Payment, Refund,
  BookingGroup, Branch, VisaGroup, VisaIssuance, SubscriptionPayment, Season,
];

const sameKey = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  JSON.stringify(Object.entries(a)) === JSON.stringify(Object.entries(b));

/**
 * syncIndexes() only notices indexes on fields the schema no longer has. An
 * index on the same fields whose *options* changed (e.g. unique email made
 * partial so customers without an email don't collide on null) is left as it
 * was, and the corrected one is never built. Rebuild those here.
 */
async function repairChangedOptions(model: mongoose.Model<any>) {
  const existing = await model.collection.indexes().catch(() => []);
  for (const [key, options] of model.schema.indexes()) {
    const current = existing.find((i: any) => sameKey(i.key, key));
    if (!current || current.name === '_id_') continue;
    const wantUnique = !!options?.unique;
    const wantPartial = JSON.stringify(options?.partialFilterExpression ?? null);
    const hasPartial = JSON.stringify(current.partialFilterExpression ?? null);
    if (!!current.unique === wantUnique && wantPartial === hasPartial) continue;

    await model.collection.dropIndex(current.name!);
    await model.collection.createIndex(key as Record<string, 1 | -1>, { ...(options as object), name: current.name });
    console.log(`  ${model.collection.name}: rebuilt ${current.name} with updated options`);
  }
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI!, { serverSelectionTimeoutMS: 15000 });
  console.log('Connected to MongoDB — syncing indexes');

  for (const model of MODELS) {
    try {
      await repairChangedOptions(model);
      const dropped = await model.syncIndexes();
      if (dropped?.length) {
        console.log(`  ${model.collection.name}: dropped stale index(es) ${dropped.join(', ')}`);
      } else {
        console.log(`  ${model.collection.name}: up to date`);
      }
    } catch (err: any) {
      // Never let index maintenance take down a deploy.
      console.error(`  ${model.collection.name}: sync failed — ${err.message}`);
    }
  }

  console.log('Index sync complete.');
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
