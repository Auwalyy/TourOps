# Build prompt — single-company travel operations system

Give this whole file to a coding agent as its task. It is self-contained: the
agent does not need the TourOps repository. Replace `{{COMPANY_NAME}}` with the
company's name before you hand it over.

---

## 1. The task

Build a complete, production-ready, self-hosted operations system for
**{{COMPANY_NAME}}**, a travel and visa agency in Kano, Nigeria. The company
sells Umrah and Hajj trips, visa processing, flight tickets, hotels, tours and
study-abroad services. Several staff use the system at once, each with a role
that limits what they can see and do. Customers can track their own travel file
through a public page.

This is **one company's system**, not a SaaS product. There is:

- **no** multi-tenancy (no `agencyId` on records, no tenant isolation logic),
- **no** self-service sign-up of new companies,
- **no** subscriptions, plans, trials, billing, payment gateway for the company
  itself, or feature locking by plan,
- **no** "platform owner" super-admin above the company.

Every feature listed in this document is always on.

Build every module in Section 6. Do not stub, skip or leave "TODO" in any
module. When a step is finished, run its acceptance checks (Section 11) before
moving to the next.

## 2. Fixed technical decisions — do not substitute

| Layer | Choice |
|---|---|
| Repo | npm workspaces monorepo: `apps/api`, `apps/web` |
| Backend | Node.js 20+, Express 4, TypeScript (strict) |
| Database | MongoDB 7 + Mongoose 8 |
| Validation | zod on every request body and query |
| Auth | JWT access token (15 min) + rotating refresh token (7 days), bcrypt (cost 12) |
| Security middleware | helmet, cors (single allowed origin), express-rate-limit, express-mongo-sanitize, hpp, compression, cookie-parser |
| File storage | Cloudinary (uploads via multer memory storage → upload stream) |
| Email | Nodemailer (SMTP) |
| PDF | PDFKit |
| AI | Google Gemini via `@google/generative-ai`; model name from `GEMINI_MODEL` env var |
| Logging | winston + morgan |
| Tests | vitest |
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS v4 |
| Server state | TanStack Query v5 |
| Client state | zustand |
| Forms | react-hook-form + zod |
| HTTP | axios with a refresh-on-401 interceptor |
| Charts | Recharts |
| Icons | lucide-react |
| Toasts | sonner |
| Dates | date-fns |
| Deploy | Dockerfile per app + `docker-compose.yml` (mongo, api, web) |

## 3. Non-negotiable product rules

1. **One fixed brand colour.** Accent `#0d6e52` (green); `#1c3a5e` (navy) as a
   rare secondary. Background `#fbfbfa`, surface `#ffffff`, text `#1a1a1a`.
   No theme picker, no colour setting, no dark mode. The company's logo and
   name appear on **printed documents** (invoices, receipts, manifests) and in
   the sidebar header, never as a recolouring of the interface.
2. **Payments are the single source of truth for money.** Every money movement
   is one row in the `Payment` collection. `amountPaid`, `balance` and
   `outstandingBalance` on travel files, invoices, bookings and visa
   applications are **cached values recalculated from verified payments** by
   one function (`recalculate`, Section 7.1). Nothing else may write them.
   The browser never computes a total that is saved.
3. **Currency** is Nigerian Naira. Show it as `₦1,250,000` through one shared
   `formatCurrency` helper. Store amounts as plain numbers in naira.
4. **Dates** display as `DD/MM/YYYY`; timezone `Africa/Lagos`.
5. **Internal notes never leak to customers.** Any public or customer-facing
   endpoint strips internal notes, status history and staff-only task detail.
6. **Customers may have no email or phone.** Pilgrims booked by one payer often
   have neither. Only first and last name are required.
7. **Every list endpoint is paginated** (`page`, `limit`, max 100, default 20)
   and returns `{ data, pagination: { page, limit, total, pages } }`.
8. **Every error** returns `{ success: false, message, errors? }` with a correct
   HTTP status. Every success returns `{ success: true, data, message? }`.
9. **Plain English in the UI.** No jargon like "entity", "record ID", "null".

## 4. Roles and permissions

Seven roles. Enforce on the server with an `authorize(permission)` middleware;
hide what a role can't use on the client (but never rely on hiding).

| Permission | owner | admin | consultant | visa officer | finance | support | customer |
|---|---|---|---|---|---|---|---|
| customers:read | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | |
| customers:write | ✔ | ✔ | ✔ | | | ✔ | |
| customers:delete | ✔ | ✔ | | | | | |
| visas:read | ✔ | ✔ | ✔ | ✔ | | ✔ | own |
| visas:write | ✔ | ✔ | | ✔ | | | |
| visas:delete | ✔ | ✔ | | | | | |
| bookings:read | ✔ | ✔ | ✔ | | ✔ | ✔ | own |
| bookings:write | ✔ | ✔ | ✔ | | | | |
| bookings:delete | ✔ | ✔ | | | | | |
| packages:read | ✔ | ✔ | ✔ | | | | |
| packages:write / delete | ✔ | ✔ | | | | | |
| payments:read | ✔ | ✔ | | | ✔ | | own |
| payments:write | ✔ | ✔ | | | ✔ | | |
| payments:delete | ✔ | ✔ | | | | | |
| refunds:read / write | ✔ | ✔ | | | ✔ | | |
| refunds:approve | ✔ | ✔ | | | | | |
| branches:read | ✔ | ✔ | ✔ | | ✔ | | |
| branches:write | ✔ | ✔ | | | | | |
| reports:read | ✔ | ✔ | | | ✔ | | |
| documents:read | ✔ | ✔ | ✔ | ✔ | | ✔ | own |
| documents:write | ✔ | ✔ | ✔ | ✔ | | | own |
| users:read / write / delete | ✔ | ✔ | | | | | |
| settings:read / write | ✔ | ✔ | | | | | |

Role keys: `owner`, `admin`, `travel_consultant`, `visa_officer`,
`finance_officer`, `customer_support`, `customer`.

Separation of duties: finance can **request** a refund but only owner/admin can
**approve, reject or complete** it, so no one person can raise and release a
payout.

## 5. Data model

Use Mongoose with `timestamps: true` on every schema. All references are
ObjectIds. Add the indexes listed.

### 5.1 CompanySettings (exactly one document)

`name, email, phone, whatsappNumber, address, country, website, rcNumber,
licenseNumber, logoUrl, tagline, bankDetails { bankName, accountName,
accountNumber }, currency ('NGN'), timezone ('Africa/Lagos'), dateFormat
('DD/MM/YYYY'), invoiceTerms, receiptFooter`.

Used on every PDF letterhead and on the public tracking/deals pages. Cache it in
memory and drop the cache on update.

### 5.2 Counter

`{ _id: 'invoice' | 'receipt' | 'booking' | 'visaGroup', seq: Number }`.
Generate numbers with an atomic `findOneAndUpdate({$inc})`, so two staff saving
at once never collide:

- Invoice `INV-2026-000123`, Receipt `RCP-2026-000123`, Booking `BKG-26-000123`.
- **Travel file numbers are different:** `TF-YYYYMM-NNNNNN` where `NNNNNN` is
  `crypto.randomInt(100000, 1000000)`, retried on duplicate. They are looked
  up on a public page, so they must not be guessable in sequence.

### 5.3 User

`firstName, lastName, email (unique, lowercase), password (select:false, min 8),
role, phone, avatar, branchId?, isActive, isEmailVerified,
passwordResetToken (hashed, select:false), passwordResetExpires,
refreshTokens [String] (hashed, select:false),
rotatedRefreshTokens [{ token, rotatedAt }] (select:false), lastLogin`.
Virtual `fullName`. Strip secrets in `toJSON`. Index `{ role: 1 }`.

### 5.4 Branch

`name, address, phone, isActive`. Optional — a single-office company has one
branch or none. Travel files and staff may carry `branchId`.

### 5.5 Customer

`userId? (portal login), firstName*, lastName*, email?, phone?, dateOfBirth,
nationality, gender (male|female|other), address { street, city, state,
country, postalCode }, passport { number, issuedDate, expiryDate,
issuedCountry, issuedAt }, emergencyContact { name, phone, relationship },
tags [String], notes, status (active|inactive|archived), source, assignedTo
(User)`. Virtual `fullName`.
Indexes: unique **partial** index on `email` (only where email is a string);
`status`; text index on firstName, lastName, email; `passport.number`.

### 5.6 TravelFile — the centre of the system

One file per traveller per trip. Everything about that trip hangs off it.

Fields:
- `fileNumber*` (unique), `customerId*`, `branchId?`, `groupId?` (BookingGroup),
  `seasonId?` (Season), `packageId?`, `bookingId?`, `visaApplicationId?`
- `travelType*`: `umrah | hajj | study_abroad | tourist_visa | business | medical | other`
- `destination*`, `departureDate`, `returnDate`, `departureGroup`
- `assignedConsultant`, `assignedVisaOfficer` (User)
- `status`: `draft | open | pending_payment | awaiting_documents |
  visa_processing | ready_for_departure | completed | cancelled | archived`
  (default `open`)
- `statusHistory [{ previousStatus, newStatus, changedBy, changedAt, reason }]`
- `priority`: `low | normal | high | urgent`
- `timeline [{ action, description, performedBy, performedAt, source
  (payment|document|visa|booking|system|staff), referenceId }]`
- `tasks [{ title, description, assignedTo, createdBy, dueDate, completedAt,
  remindedAt, priority (low|medium|high), status (todo|in_progress|completed|cancelled) }]`
- `notes [{ content, createdBy, visibility (internal|shared), createdAt }]`
- `physicalFile { physicalFileNumber, cabinetLocation, shelfLocation, status
  (at_branch|with_visa_officer|sent_for_processing|with_embassy|returned|archived),
  originalPassportReceived, passportReceivedDate, passportReceivedBy,
  passportReturnedDate, passportReturnedBy, staffResponsible, notes }`
- `totalCost` (≥ 0), `amountPaid` (**cached**, from payments)
- `paymentSchedule [{ dueDate, amount, note, remindedAt }]` (instalments)
- `departureRemindersSent [Number]`
- `invoiceIds [Invoice]`, `documentIds [Document]`

Virtual `balance = totalCost − amountPaid`.
Indexes: `status`, `customerId`, `travelType`, `priority`, `departureDate`,
`groupId`, `seasonId`.

Every meaningful change (status, payment, document, booking, note, physical
file move) pushes a `timeline` entry.

### 5.7 Season (Umrah & Hajj folder)

A departure sold as one product, e.g. "November Umrah 2026".
`type* (umrah|hajj), name*, month* (1–12), year*, departureDate, returnDate,
destination (default 'Saudi Arabia'), packageId?, pricePerPerson (default for
new pilgrims), capacity (0 = no cap), airline, makkahHotel, madinahHotel,
status (planning|open|closed|departed|completed|archived), notes, createdBy`.
Index `{ type, year: -1, month: -1 }`.

Each pilgrim is an ordinary TravelFile with `seasonId` set. The season holds
shared defaults and shows the roll-up; it does not duplicate pilgrim data.

### 5.8 BookingGroup (family / cohort)

`name*, primaryContactCustomerId*, departureGroup, notes, createdBy`.
Members are TravelFiles tagged with `groupId`. The group ledger is Payments
filtered by `groupId` — no separate money store.

### 5.9 Booking

`bookingNumber*` (unique), `travelFileId?`, `customerId*`,
`bookingType*`: `flight | ticket | visa | hotel | transport | tour | activity | package | other`,
`title*`, `status`: `draft | pending | reserved | confirmed | ticketed | cancelled | completed`
(default `pending`), `statusHistory [{ from, to, reason, changedBy, changedAt }]`,
`provider, startDate, endDate, cost, amountPaid (cached), currency,
tourPackageId?, visaApplicationId?, documents [{ documentId, visibleToCustomer }],
createdBy, updatedBy`, and a `details` sub-document whose fields depend on type:

- Flight/ticket: airline, flightNumber, departureLocation, arrivalLocation,
  departureDateTime, arrivalDateTime, returnDepartureDateTime,
  returnArrivalDateTime, ticketNumber, pnr, baggageAllowance, seatNumber
- Hotel: hotelName, hotelAddress, city, checkInDate, checkOutDate, roomType,
  numberOfRooms, numberOfNights, guestCount
- Transport: vehicleType, driverName, driverPhone, pickupLocation,
  dropoffLocation, pickupDateTime
- Visa: visaType, destinationCountry, numberOfApplicants, entryType,
  processingType
- Tour/activity: tourName, location, startDateTime, endDateTime,
  numberOfParticipants
- Shared: providerName, passengerCount, bookingReference, notes

The booking form shows only the fields for the chosen type.

### 5.10 TourPackage

`title*, slug* (unique), description*, category* (tour|hajj_umrah|study_abroad|visa|custom),
destinations* [String], duration { days, nights }, pricing { basePrice,
currency, pricePerPerson, discountedPrice }, inclusions [], exclusions [],
itinerary [{ day, title, description, activities [], accommodation, meals [] }],
gallery [url], coverImage, availability { startDate, endDate, maxCapacity,
currentBookings }, status (draft|active|inactive|archived), tags [], isFeatured,
eventDate, whatsappNumber, createdBy`. Text index on title + description.

### 5.11 VisaApplication

`customerId*, assignedOfficer, visaType*, destinationCountry*, purposeOfTravel*,
applicationDate, travelDate, returnDate,
status: draft | documents_pending | documents_submitted | appointment_scheduled |
under_review | approved | rejected | cancelled,
statusHistory [{ status, changedBy, changedAt, note }],
appointment { date, time, location, confirmationNumber },
embassy { name, address, phone, email }, documents [Document], notes, dueDate,
fees, amountPaid (cached), referenceNumber, visaNumber, visaIssuedDate`.
Virtual `balance = max(0, fees − amountPaid)`. Derived payment state:
`no_fee` (fees ≤ 0), `unpaid`, `partially_paid`, `paid`.

### 5.12 VisaGroup + VisaIssuance (issued visas / tickets register)

A batch of issued visas or tickets kept under one group number, often handed
over by a partner travel company and filled in over several days.

- VisaGroup: `groupNumber* (unique), name*, partnerCompany, destination,
  travelDate, notes, status (open|closed), createdBy`.
- VisaIssuance: `groupId?, type (visa|ticket|other), travellerName*,
  passportNumber* (uppercase), documentNumber, purpose, issueDate, expiryDate,
  fileUrl, publicId, fileType, fileSize, notes, customerId?, visaApplicationId?,
  createdBy`. **Not** required to link to a Customer — partner travellers are
  not the company's customers.

### 5.13 Payment — the money ledger

`customerId*, travelFileId?, invoiceId?, visaApplicationId?, bookingId?,
groupId?, amount* (> 0), currency, method* (cash|bank_transfer|card|mobile_money|other),
reference, proofUrl, notes, status (pending|verified|rejected), recordedBy*,
verifiedBy, verifiedAt, rejectionReason, paidAt`.
A payment must be attached to at least one of travel file, invoice, visa
application or booking. Indexes on `status` and each parent id.

### 5.14 Invoice

`invoiceNumber*, customerId*, bookingId?, lineItems [{ description, quantity,
unitPrice, total }], subtotal, taxRate, tax, discount, totalAmount,
amountPaid (cached), outstandingBalance (cached), totalRefunded, currency,
status (draft|sent|partially_paid|paid|overdue|cancelled|refunded), dueDate,
notes, issuedAt`. Line totals and subtotal are computed **on the server**.

### 5.15 Receipt

`receiptNumber*, customerId*, invoiceId?, bookingId?, travelFileId?,
paymentId? (unique, sparse — one receipt per payment), amount, currency,
method, reference, description*, notes, paidAt, issuedBy*`.

### 5.16 Refund

`customerId*, invoiceId?, travelFileId?, amount* (> 0), currency, reason*,
method, status (requested|approved|rejected|completed), requestedBy*,
approvedBy, approvedAt, processedAt, reference, rejectionReason, notes`.

### 5.17 Document

`customerId?, bookingId?, visaApplicationId?, travelFileId?, uploadedBy*,
reviewedBy, reviewedAt, reviewNote,
status (required|missing|submitted|under_review|approved|rejected|expired|not_applicable),
name*, originalName*, category (passport|visa|ticket|hotel|insurance|financial|photo|other),
fileUrl*, publicId*, fileType*, fileSize*, expiryDate, isExpired, version,
previousVersions [{ fileUrl, publicId, uploadedAt, version }], tags, notes,
aiValidation { isValid, issues [], suggestions [], processedAt }`.
Uploads: max 10 MB; allow PDF, JPEG, PNG, WEBP only.

### 5.18 Notification

`userId*, title*, message*, type (booking|visa|payment|appointment|document|task|system),
referenceId, referenceModel, isRead, readAt`. Index `{ userId, isRead }`.

### 5.19 AuditLog

`userId*, action*, resource*, resourceId, changes (Mixed), ipAddress,
userAgent`. Written by middleware for every successful POST/PUT/PATCH/DELETE.
Never log passwords, tokens or file bytes in `changes`.

## 6. Modules and behaviour

### 6.1 Authentication

- **First-run setup** instead of agency sign-up: if no user exists, `GET
  /setup/status` returns `{ needsSetup: true }` and the web app shows a setup
  screen that creates the company settings and the first `owner` account.
  Once any user exists, the setup endpoint returns 403 for ever.
- Login (rate-limited 10 per 15 min per IP), logout, `me`, change password,
  forgot password (emails a single-use token, hashed in DB, 1-hour expiry;
  always respond the same way whether or not the email exists), reset password.
- Tokens: access token in memory + `Authorization: Bearer`; refresh token in an
  httpOnly, secure, sameSite cookie. Store refresh tokens **hashed**. Rotate on
  every refresh. Keep the just-rotated token valid for 60 seconds so two tabs
  refreshing at once don't log the user out. A reused token older than that
  revokes all of that user's sessions.
- Deactivated users cannot log in and their existing tokens stop working.
- Client: on 401, refresh once, retry the request, otherwise log out. Queue
  concurrent requests behind the single refresh.

### 6.2 Team (staff)

Owner/admin invite staff by email with a role (sends an email with a
set-password link), edit role/branch/phone, deactivate (never hard-delete —
history references them). Users edit their own profile and password.
An owner cannot deactivate themselves or remove the last owner.

### 6.3 Customers

List with search (name, phone, email, passport number), filter by status and
tag, sort. Create/edit form with all fields, passport section, emergency
contact. Customer detail page shows profile plus tabs: travel files, bookings,
visas, payments, documents, invoices.
- **Duplicate detection** on create: match by email, phone or passport number;
  warn before saving.
- **Merge**: move every travel file, booking, visa, payment, invoice, receipt,
  refund and document from the secondary to the primary customer, then archive
  the secondary. Do it in a MongoDB transaction.
- Archive (soft) vs delete (owner/admin only, refused if the customer has
  any payments).
- **Passport scan**: upload a photo → AI extracts fields (Section 6.15) → form
  pre-fills for staff to confirm.

### 6.4 Travel Files

- List with tabs/filters by status, travel type, priority, season, group,
  consultant, departure date range; search by file number, customer name,
  phone or passport. Status summary counts at the top.
- **Attention list** endpoint: files with overdue tasks, overdue instalments,
  departure within 7 days and not ready, expired/expiring passports.
- Create (pick or create customer), **bulk create** up to 100 files at once from
  a list of travellers (name + passport required) sharing destination, travel
  type, dates, season or group — used for scanning a stack of passports.
- Detail page with tabs: Overview, Bookings, Payments, Documents, Visa,
  Invoices & Receipts, Tasks, Notes, Physical File, Timeline.
- **Health banner** (`GET /travel-files/:id/health`) computed on the server:
  - Issues: overdue tasks; outstanding balance; overdue invoices; rejected
    documents; expired documents; passport expired or expiring within 90 days;
    departure within 7 days; cancelled bookings; unconfirmed bookings within 7
    days of departure.
  - Score: `green` if no issues; `red` if any issue mentions expired, overdue
    or imminent departure; otherwise `yellow`.
  - **Next action**, first match wins: overdue tasks (critical) → cancelled
    flight (critical) → flight exists but none confirmed/ticketed (critical) →
    hotel still pending within 5 days of departure (warning) → ticketed flight
    with uploaded ticket, "review and share with customer" (info) →
    outstanding balance (warning) → passport expired (critical) / under 90
    days (warning) → departure passed and not completed (critical) →
    departure ≤ 7 days and not ready (critical) → departure ≤ 30 days
    (warning) → otherwise a message per status.
  - **Progress %** = status weight × 0.4 + payment % × 0.3 + approved documents
    % × 0.2 + completed tasks % × 0.1. Status weights: draft 5, open 15,
    pending_payment 25, awaiting_documents 40, visa_processing 60,
    ready_for_departure 85, completed 100, archived 100, cancelled 0.
- Status change requires a reason when moving to `cancelled`; writes
  `statusHistory` and `timeline`.
- Tasks: add, assign, set due date and priority, move through statuses.
- Notes: internal or shared (shared notes show on the customer tracking page).
- **Payment schedule** (instalments): set a list of due dates and amounts; the
  sum may not exceed `totalCost`. Show each instalment as paid / due / overdue
  by allocating verified payments oldest-first.
- **Physical file**: cabinet and shelf location, where the paper file is now,
  whether the original passport was received/returned, by whom and when.
  Every change writes a timeline entry.
- Link existing documents and invoices; create bookings directly on the file.
- Delete only if there are no verified payments; otherwise cancel or archive.

### 6.5 Umrah & Hajj Seasons

- Season list grouped by type and year, showing pilgrims, seats left
  (`capacity − active pilgrims`, or "No limit"), total billed, collected and
  outstanding.
- Season detail = the folder: arrangements panel (airline, Makkah and Madinah
  hotels, dates), pilgrim table (name, passport, passport expiry, file status,
  visa status, paid/balance), roll-up totals.
- **Add pilgrim**: pick an existing customer or create one inline; creates a
  TravelFile with `seasonId`, `travelType` = season type, destination and dates
  from the season, `totalCost` = `pricePerPerson` (editable). Refuse if the
  season is closed/departed/completed/archived, if it is full, or if the
  customer is already on it (409, naming their file number).
- **Attach existing files** to a season and **detach** them.
- **Add arrangement to many pilgrims at once**: choose booking type (flight,
  hotel, transport, visa), title, provider, dates, cost per person and the
  selected pilgrims → creates one Booking per pilgrim's travel file.
- **Manifest PDF** (Section 6.13).
- Delete a season only when it has no pilgrims.

### 6.6 Family / Group Bookings

Create a group with a primary contact; add/remove member travel files; member
list shows each person's own status, cost and paid. **Group ledger** = all
payments with that `groupId`, plus group totals (billed, paid, balance).
**Record a group payment**: one amount split across members — either evenly
or by entering an amount per member — creating one Payment per member file,
all tagged with `groupId`.

### 6.7 Bookings

Two tabs: **Bookings** (all bookings, filter by type/status/date) and **Family
Groups** (Section 6.6). Booking detail shows type-specific details, status
history, linked documents (each with a "visible to customer" toggle) and
payments. Status changes write history.
**Package seat control**: creating a booking on a package claims a seat with a
single atomic update — `{ currentBookings < maxCapacity } → $inc: 1` — and
fails with a clear message if full ("'X' is fully booked (100 seats). Increase
the capacity before adding more bookings."). Cancelling releases the seat;
un-cancelling claims it again and may fail. No capacity set = unlimited.

### 6.8 Visas

- Two views: pipeline (kanban by status, drag to move, confirms the move) and
  table. Filter by status, officer, destination, payment state.
- Assign officer (notifies them), schedule appointment (date, time, location,
  confirmation number), record embassy details, set fees, record payments,
  record visa number and issue date when approved.
- Upcoming appointments list.
- **Batch PDF**: select applications → one branded PDF list.
- When a visa is approved/rejected, notify the assigned consultant and push to
  the linked travel file timeline.

### 6.9 Issued Visas register

Two tabs: **Groups** (VisaGroup list, open/closed) and **Individual** entries.
Add entries one by one with the visa/ticket file attached, or many at once via
a spreadsheet-style entry table (traveller name, passport number, document
number, purpose, issue date, expiry date, file). Search by passport number or
name across all groups. Group PDF manifest and batch PDF of selected entries.

### 6.10 Payments

- **Pending verification queue**: customer-uploaded teller photos and
  unconfirmed entries. Each shows the proof image, amount, customer, file.
  Verify or reject (reason required).
- **Record payment** from a travel file, invoice, visa, booking or group.
  Defaults to `pending`; staff who physically received the money tick
  "Received — verify now", which records it verified immediately.
- Verifying a payment → `recalculate` → **auto-issue a receipt**
  (idempotent: the unique `paymentId` on Receipt makes duplicates impossible;
  a duplicate-key error is treated as success; a receipt failure never undoes
  the verification) → timeline entry → notification.
- Rejecting a payment that was verified removes it from totals.
- Editing amount of a verified payment recalculates. Deleting recalculates.
- List with filters: status, method, customer, date range on
  `paidAt | createdAt | verifiedAt`.

### 6.11 Invoices and Receipts

- Invoice builder: line items (description, qty, unit price), tax rate,
  discount, due date, notes. Totals computed on the server. Statuses as in 5.14;
  status is derived after every payment (see 7.1). Record payment against an
  invoice. Download branded PDF. Financial summary endpoint (total invoiced,
  collected, outstanding, overdue).
- Receipts: list, view, download branded PDF; manual receipt creation for
  legacy money (does not create a Payment and is marked "manual").
- PDF letterhead on both: logo, company name, address, phone, RC number,
  bank details (invoice), document number, date, customer block, table,
  totals, footer text from settings.

### 6.12 Refunds

Request (finance/admin/owner) against an invoice or travel file. Amount may not
exceed what is refundable (`amountPaid − totalRefunded`). Owner/admin approve
or reject (reason required); then mark completed with a payout reference.
Completing adds to the invoice's `totalRefunded`, recalculates, and sets the
invoice to `refunded` when net paid reaches zero. Every step notifies the
requester and writes the audit log.

### 6.13 PDF manifests

PDFKit, A4 landscape, used for season manifests, visa groups and batches:
- Header: company logo, name, contact line, RC number on the left; document
  title, reference and "Prepared: date" on the right.
- Summary cells (group name, destination, travel date, partner company,
  count).
- Table: columns chosen from the data; **hide any column nobody has data for**.
  Columns scale to the page width; long text is truncated with an ellipsis.
  Continuation pages repeat a compact header and the column headings.
- Certification block with three signature slots: "Prepared by" (filled with
  the current user's name), "Checked by", "Authorised signatory & stamp".
- Footer on every page: company name · "Confidential — contains personal
  passport data" · reference and "Page X of Y".

### 6.14 Documents

Global document library with filters (category, status, customer, expiring),
upload with category/expiry/links, new version upload (keeps previous
versions), review (approve/reject with note), delete (removes from Cloudinary).
"Expiring soon" list (next 30/60/90 days).

### 6.15 AI features (Gemini)

All AI calls are optional: if `GEMINI_API_KEY` is missing or the call fails,
the feature reports "AI unavailable" and the rest of the app keeps working.
Ask the model for **JSON only**, strip ``` fences before parsing, and treat a
parse failure as "unavailable".
- **Passport extraction** (single and batch up to 20 images): returns
  firstName, lastName, passportNumber, dateOfBirth, expiryDate, nationality,
  gender; unclear fields are null. Staff always review before saving.
- **Document validation**: download the stored file bytes first and send them
  as base64 inline data with the real MIME type (do not send the URL as if it
  were image data). Returns isValid, issues, suggestions, isExpired,
  isLowQuality; saved to `aiValidation`.
- **Missing documents** for a travel type + destination.
- **Business summary** (Insights page): send aggregate numbers only — counts and
  totals, never names, passport numbers or phone numbers — and get back a
  short summary, highlights and recommended actions.
- **Package recommendations** for a customer's stated budget/preferences, and
  "similar packages".

### 6.16 Dashboard

KPI cards: active travel files, pending payments to verify, revenue this month
(verified payments), outstanding balance, visas in progress, departures in the
next 14 days. Revenue chart (verified payments by month, last 12 months).
Upcoming appointments. Attention list (6.4). Recent activity (latest timeline
and audit entries). Every figure uses verified payments only. Finance sees
money; visa officers see visa figures; each role sees what its permissions
allow.

### 6.17 Reports

Revenue (by month, by travel type, by payment method), bookings (by type,
status), outstanding (who owes what, oldest first), season profitability,
consultant performance. Date range filter on every report. CSV export for
invoices, bookings, payments and outstanding balances. Escape CSV fields and
prefix cells starting with `= + - @` with a `'` to prevent formula injection.

### 6.18 Notifications

In-app bell with unread count (poll every 60 s), list, mark read, mark all
read. Email for: staff invite, password reset, appointment reminder to
customer, payment received (to customer, with receipt link if they have email).
`notifyStaff({ roles?, userIds? })` helper sends to the relevant staff only.

### 6.19 Background jobs

A small scheduler that runs each job ~30–60 s after boot (randomised) and then
on an interval, and **skips a run if the previous one is still going**. Every
job must be safe to run twice (use "already sent" markers):
- Every hour: mark overdue invoices.
- Every 6 h: mark expired documents.
- Every 12 h: email customers with a visa appointment in the next 24–48 h.
- Every 12 h: instalment reminders to staff for instalments due within 3 days
  or overdue on files with a balance; at most once per day per instalment
  (`remindedAt`).
- Every 6 h: departure reminders to staff at 5 days and 3 days before
  departure, once each (`departureRemindersSent`), including outstanding
  balance in the message.
- Every 6 h: task reminders for tasks due within 3 days or overdue, once per
  day (`remindedAt`), to the assignee.

### 6.20 Customer portal and public tracking

- **Public tracking page** `/track?file=TF-...`: no login. Rate limit 30
  requests per 15 min per IP. Shows customer name, trip details, status and
  progress, consultant contact, shared notes, task titles and status only,
  documents marked visible, and payments (amount, method, date, status —
  pending shown as "awaiting verification"; rejected hidden).
  Customer can **upload a payment receipt** (creates a `pending` Payment with
  proofUrl and notifies finance) and **send a note** (added as a shared note
  flagged "from customer").
- **Customer portal** (`/portal`, role `customer`): login, dashboard, own
  bookings, visas, invoices (download PDF), documents (upload requested
  documents). A customer only ever sees records where `customerId` is their
  own — enforce in every query on the server.
- **Public deals page** `/deals`: active packages with cover image, price,
  duration, inclusions and a WhatsApp button (`https://wa.me/<number>` with a
  prefilled message naming the package).

### 6.21 Settings

Company profile (all CompanySettings fields), logo upload (shown on PDFs and
sidebar), bank details, invoice terms, receipt footer, branches management.
**No colour or theme settings.**

### 6.22 Audit trail

Owner/admin page listing audit entries with filters (user, resource, action,
date range) and a detail drawer showing the change.

## 7. Core rules the code must implement exactly

### 7.1 `recalculate(travelFileId?, invoiceId?, visaApplicationId?, bookingId?)`

Called after every payment create (if verified), verify, reject, update,
delete and refund completion:
- Travel file / visa / booking: `amountPaid` = sum of **verified** payments
  linked to it.
- Invoice: `paid` = sum of verified payments; `net = max(0, paid − totalRefunded)`;
  `outstandingBalance = max(0, totalAmount − net)`. If status is not
  `cancelled` or `refunded`: outstanding 0 → `paid`; net > 0 → `partially_paid`;
  past due date → `overdue`; else keep `draft` or `sent`.

Use a MongoDB aggregation `$sum`, not a loop in JavaScript.

### 7.2 Payment record

Derive `customerId` from whichever parent was given (travel file → invoice →
visa → booking); 400 if none or if amount ≤ 0. Inherit `groupId` from the
travel file. Write timeline, notify finance staff.

### 7.3 Atomic seat claim

As in 6.7. Never "read count, then write count+1".

### 7.4 Transactions

Use MongoDB transactions (requires a replica set — configure docker-compose's
mongo as a single-node replica set `rs0`) for: customer merge, group payment
split, bulk travel file creation, refund completion.

## 8. API surface

Base `/api/v1`. All routes except `auth/login`, `auth/refresh`,
`auth/forgot-password`, `auth/reset-password`, `setup/*`, `public/*` and
`/health` require authentication.

```
GET  /health
GET  /setup/status                 POST /setup
POST /auth/login  /auth/refresh  /auth/logout  /auth/forgot-password  /auth/reset-password  /auth/change-password
GET  /auth/me
GET/PUT /settings                  POST /settings/logo
GET/POST /branches                 GET/PUT/DELETE /branches/:id
GET  /users                        POST /users/invite   PUT /users/profile
GET/PUT /users/:id                 PATCH /users/:id/deactivate
GET/POST /customers                GET /customers/duplicates   POST /customers/merge
GET/PUT/DELETE /customers/:id      PATCH /customers/:id/archive
GET/POST /travel-files             POST /travel-files/bulk
GET  /travel-files/summary  /travel-files/attention  /travel-files/overdue-installments
GET/PUT/DELETE /travel-files/:id   GET /travel-files/:id/health
PATCH /travel-files/:id/status     PATCH /travel-files/:id/physical-file
POST /travel-files/:id/tasks       PATCH /travel-files/:id/tasks/:taskId
POST /travel-files/:id/notes       PUT /travel-files/:id/payment-schedule
GET/POST /travel-files/:id/payments
GET/POST /travel-files/:id/bookings
POST /travel-files/:id/documents   POST /travel-files/:id/invoices
GET/POST /seasons                  GET/PUT/DELETE /seasons/:id
GET  /seasons/:id/manifest         POST /seasons/:id/pilgrims
POST /seasons/:id/pilgrims/attach  DELETE /seasons/:id/pilgrims/:travelFileId
POST /seasons/:id/arrangements
GET/POST /groups                   GET/PUT/DELETE /groups/:id
GET  /groups/:id/members  /groups/:id/ledger
POST /groups/:id/members           DELETE /groups/:id/members/:travelFileId
POST /groups/:id/payments
GET/POST /bookings                 GET/PUT/DELETE /bookings/:id
PATCH /bookings/:id/status         POST /bookings/:id/documents
GET/POST /bookings/:id/payments
GET/POST /packages                 GET/PUT/DELETE /packages/:id   GET /packages/:id/availability
GET/POST /visas                    GET /visas/appointments/upcoming   POST /visas/batch/pdf
GET/PUT/DELETE /visas/:id          PATCH /visas/:id/status  /visas/:id/assign  /visas/:id/appointment
GET/POST /visas/:id/payments
GET/POST /issued-visas/groups      GET/PUT/DELETE /issued-visas/groups/:id   GET /issued-visas/groups/:id/pdf
GET/POST /issued-visas             GET/PUT/DELETE /issued-visas/:id          POST /issued-visas/pdf
GET/POST /payments                 GET /payments/pending
GET/PATCH/DELETE /payments/:id     PATCH /payments/:id/verify  /payments/:id/reject
GET/POST /invoices                 GET /invoices/summary
GET  /invoices/:id  /invoices/:id/pdf   POST /invoices/:id/payments
GET/POST /receipts                 GET/DELETE /receipts/:id   GET /receipts/:id/pdf
GET/POST /refunds                  GET /refunds/:id
PATCH /refunds/:id/approve  /refunds/:id/reject  /refunds/:id/complete
GET/POST /documents                GET /documents/expiring
GET/DELETE /documents/:id          POST /documents/:id/version   PATCH /documents/:id/review
GET  /dashboard/kpis  /dashboard/revenue-chart  /dashboard/upcoming-appointments  /dashboard/recent-activity
GET  /reports/revenue  /reports/bookings  /reports/outstanding  /reports/seasons  /reports/consultants
GET  /reports/export/invoices  /reports/export/bookings  /reports/export/payments  /reports/export/outstanding
GET  /notifications  /notifications/unread-count
PATCH /notifications/:id/read  /notifications/mark-all-read
POST /ai/passport/extract  /ai/passports/extract-batch  /ai/documents/:id/validate  /ai/documents/missing
GET  /ai/reports/summary           POST /ai/recommendations/packages   GET /ai/recommendations/similar/:id
GET  /audit
GET  /public/settings              GET /public/deals
GET  /public/track/:fileNumber     POST /public/track/:fileNumber/receipt   POST /public/track/:fileNumber/note
GET  /portal/me  /portal/bookings  /portal/visas  /portal/invoices  /portal/documents
POST /portal/documents
```

Backend layering: `routes → controllers (thin) → services (business rules) →
repositories / models`. Validators in `validators/`. Errors via an `AppError`
class with status code and a central error handler (turns Mongoose validation,
cast and duplicate-key errors into 400/404/409 with readable messages).

## 9. Web app

### 9.1 Layout

Left sidebar (collapses to a drawer below `lg`), top bar with search, bell and
user menu. Sidebar header shows the company logo and name. Navigation, filtered
by the user's permissions:

- **Dashboard**
- **Operations:** Umrah & Hajj · Travel Files · Bookings · Visas · Issued Visas · Customers · Documents
- **Finance:** Payments · Invoices · Receipts · Refunds · Reports
- **Company:** Packages · Insights · Team · Audit Trail · Settings

### 9.2 Pages

`/setup`, `/login`, `/forgot-password`, `/reset-password`, `/dashboard`,
`/seasons`, `/seasons/[id]`, `/travel-files`, `/travel-files/[id]`,
`/bookings` (tabs: bookings, family groups), `/bookings/[id]`, `/groups/[id]`,
`/visas`, `/visas/[id]`, `/issued-visas` (tabs: groups, individual),
`/issued-visas/[id]`, `/customers`, `/customers/[id]`, `/documents`,
`/payments`, `/invoices`, `/invoices/[id]`, `/receipts`, `/receipts/[id]`,
`/refunds`, `/reports`, `/packages`, `/packages/[id]`, `/ai`, `/users`,
`/audit`, `/settings`, `/notifications`, `/track`, `/deals`,
`/portal/login`, `/portal/dashboard`, `/portal/bookings`, `/portal/visas`,
`/portal/invoices`, `/portal/documents`, plus `not-found`, `error` and
`loading` states.

### 9.3 Shared components

Button, Input, Select, Textarea, Card, Modal, Tabs, DataTable (sortable,
paginated, empty state, loading skeleton), StatusBadge (one colour map for
every status in the system), PaymentStatusBadge, PageHeader, SearchInput
(debounced 300 ms), DateRangeFilter (presets: today, this week, this month,
last month, this year, custom), ConfirmDialog, FileUpload (drag-drop, preview,
size/type check), Currency, EmptyState, top progress bar on navigation.

### 9.4 UX rules

- Every mutation shows a toast and invalidates the related queries.
- Destructive actions use a confirm dialog that names the thing being deleted.
- Forms show field-level errors from zod and from the server.
- Tables keep filters and page in the URL query so a link reproduces the view.
- Works on a phone screen (staff use it at the counter and at the airport).
- Prefetch the detail query on row hover.
- Accessible: labels on every input, focus states, keyboard-usable modals.

## 10. Configuration, seed and deployment

`apps/api/.env.example`:

```
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb://localhost:27017/company?replicaSet=rs0
JWT_ACCESS_SECRET=change_me
JWT_REFRESH_SECRET=change_me_too
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
CLIENT_URL=http://localhost:3000
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM="{{COMPANY_NAME}} <noreply@example.com>"
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash
```

`apps/web/.env.local.example`: `NEXT_PUBLIC_API_URL=http://localhost:5000`.

Refuse to start in production if a JWT secret is missing or still `change_me`.

Scripts:
- `npm run dev` at the root runs api and web together.
- `npm run seed:demo` — **only when `NODE_ENV !== 'production'` or
  `--force`**: creates one user per role (password printed once), 40
  customers with Nigerian names, 2 Umrah seasons and 1 Hajj season with
  pilgrims, travel files across every status, bookings of every type, visas
  across the pipeline, issued-visa groups, payments (verified, pending,
  rejected), invoices, receipts, a refund, tasks and notes, spread over the
  last 45 days. Running it twice must not duplicate data.
- `npm run sync-indexes` — syncs Mongoose indexes.
- `npm test` — vitest.

Docker: `docker-compose up --build` starts mongo (single-node replica set
`rs0`, with an init step that runs `rs.initiate()`), api and web. Add a backup
note to the README: a `mongodump` command and a suggested daily schedule.

## 11. Build order and acceptance checks

Work in this order. After each step, run the type-checker, linter and tests, and
fix everything before moving on.

1. **Skeleton** — monorepo, both apps boot, `/health` returns ok, docker-compose
   works, error handler and response helpers in place.
2. **Auth, setup, team, settings** — first-run setup creates the owner; login,
   refresh rotation, logout, password reset; invite staff; permission
   middleware.
   *Check:* a `visa_officer` calling `POST /payments` gets 403; a second call
   to `POST /setup` gets 403; two parallel refreshes with the same token both
   succeed.
3. **Customers and documents** — CRUD, duplicates, merge, uploads, versions.
   *Check:* two customers with no email can both be saved; merge moves every
   linked record.
4. **Travel files** — all tabs, tasks, notes, physical file, timeline, health,
   next action, progress, bulk create.
   *Check:* health returns `red` for a file departing in 3 days; internal notes
   never appear on `/public/track/:fileNumber`.
5. **Payments, invoices, receipts, refunds** — ledger, verification queue,
   `recalculate`, auto receipts, PDFs, refund approval flow.
   *Check (write these as tests):* verifying the same payment twice in parallel
   creates exactly one receipt; rejecting a verified payment lowers
   `amountPaid`; an invoice with ₦100,000 total and ₦100,000 verified becomes
   `paid`; a refund larger than refundable is refused; finance cannot approve
   a refund.
6. **Bookings, packages, groups** — type-specific forms, seat control, group
   ledger and split payment.
   *Check:* 20 parallel bookings on a 10-seat package create exactly 10.
7. **Visas and issued visas** — pipeline, appointments, assignment, batches,
   manifests.
8. **Seasons** — folder view, add/attach/detach pilgrims, bulk arrangements,
   manifest.
   *Check:* adding a pilgrim to a full season is refused; adding the same
   customer twice returns 409 with their file number.
9. **Dashboard, reports, CSV, notifications, jobs, audit trail.**
   *Check:* running each job twice in a row sends each reminder once; a CSV cell
   `=SUM(1)` is exported as `'=SUM(1)`.
10. **AI features** — with and without `GEMINI_API_KEY`.
    *Check:* with no key, every AI screen shows "AI unavailable" and nothing
    else breaks.
11. **Public tracking, deals, customer portal.**
    *Check:* a logged-in customer requesting another customer's invoice gets
    404; the 31st tracking request in 15 minutes gets 429.
12. **Seed, polish, README** — demo seed, empty/loading/error states on every
    page, mobile layout pass, README with setup, env, backup and deployment
    steps.

## 12. Definition of done

- Every module in Section 6 works end to end in the browser with the demo
  seed.
- `npm run build`, lint and all tests pass with zero errors.
- No `any` in services or models except where a library forces it.
- No secrets in the repo; `.env` files are git-ignored.
- No mention of subscriptions, plans, tenants or a platform owner anywhere in
  code or UI.
- README explains: install, configure, first-run setup, seed, run, docker,
  backup and restore.
