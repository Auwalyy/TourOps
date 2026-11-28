'use client';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { customersApi } from '@/services/api.service';
import { Customer } from '@/types';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';

/** An empty select or input means "not given", not an invalid value. */
const blankToUndefined = (v: unknown) => (v === '' || v === null ? undefined : v);

const schema = z.object({
  firstName: z.string().trim().min(1, 'Required'),
  lastName: z.string().trim().min(1, 'Required'),
  // Optional, like the record itself: travellers booked by one payer often
  // have no email of their own.
  email: z.preprocess(blankToUndefined, z.string().trim().email('Invalid email').optional()),
  phone: z.string().trim().min(7, 'Enter a valid phone number'),
  nationality: z.string().trim().optional(),
  gender: z.preprocess(blankToUndefined, z.enum(['male', 'female', 'other']).optional()),
  dateOfBirth: z.string().optional(),
  notes: z.string().optional(),
  // Nested to match how the inputs register ("passport.number").
  passport: z
    .object({
      number: z.string().trim().optional(),
      expiryDate: z.string().optional(),
    })
    .optional(),
});

type FormData = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  customer?: Customer;
}

const toDateInput = (v?: string) => (v ? v.slice(0, 10) : '');

function defaultsFor(customer?: Customer): FormData {
  return {
    firstName: customer?.firstName ?? '',
    lastName: customer?.lastName ?? '',
    email: customer?.email ?? '',
    phone: customer?.phone ?? '',
    nationality: customer?.nationality ?? '',
    gender: (customer?.gender as FormData['gender']) ?? undefined,
    dateOfBirth: toDateInput(customer?.dateOfBirth),
    notes: customer?.notes ?? '',
    passport: {
      number: customer?.passport?.number ?? '',
      expiryDate: toDateInput(customer?.passport?.expiryDate),
    },
  };
}

export function CustomerFormModal({ open, onClose, customer }: Props) {
  const qc = useQueryClient();
  const isEdit = !!customer;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema), defaultValues: defaultsFor(customer) });

  // Each opening starts from the record as it is now — not from whatever was
  // loaded the first time, or typed and abandoned last time.
  useEffect(() => {
    if (open) reset(defaultsFor(customer));
  }, [open, customer, reset]);

  async function onSubmit(data: FormData) {
    try {
      const payload = {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email || undefined,
        phone: data.phone,
        nationality: data.nationality || undefined,
        gender: data.gender,
        dateOfBirth: data.dateOfBirth || null,
        notes: data.notes,
        // Keep what this form doesn't show (issuing country, issue date):
        // the passport is saved as a whole object.
        passport: {
          ...(customer?.passport ?? {}),
          number: data.passport?.number || undefined,
          expiryDate: data.passport?.expiryDate || null,
        },
      };

      if (isEdit) {
        await customersApi.update(customer!._id, payload);
        toast.success('Customer updated');
      } else {
        await customersApi.create(payload);
        toast.success('Customer created');
      }

      qc.invalidateQueries({ queryKey: ['customers'] });
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save customer');
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Edit Customer' : 'Add Customer'} size="lg">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4 p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="cf-first">First Name *</Label>
            <Input id="cf-first" autoFocus error={errors.firstName?.message} {...register('firstName')} />
          </div>
          <div>
            <Label htmlFor="cf-last">Last Name *</Label>
            <Input id="cf-last" error={errors.lastName?.message} {...register('lastName')} />
          </div>
          <div>
            <Label htmlFor="cf-phone">Phone *</Label>
            <Input id="cf-phone" type="tel" error={errors.phone?.message} {...register('phone')} />
          </div>
          <div>
            <Label htmlFor="cf-email">Email</Label>
            <Input id="cf-email" type="email" placeholder="Optional" error={errors.email?.message} {...register('email')} />
          </div>
          <div>
            <Label htmlFor="cf-nat">Nationality</Label>
            <Input id="cf-nat" {...register('nationality')} />
          </div>
          <div>
            <Label htmlFor="cf-gender">Gender</Label>
            <Select id="cf-gender" error={errors.gender?.message} {...register('gender')}>
              <option value="">Select</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="cf-dob">Date of Birth</Label>
            <Input id="cf-dob" type="date" {...register('dateOfBirth')} />
          </div>
          <div>
            <Label htmlFor="cf-pp">Passport Number</Label>
            <Input id="cf-pp" {...register('passport.number')} />
          </div>
          <div>
            <Label htmlFor="cf-ppx">Passport Expiry</Label>
            <Input id="cf-ppx" type="date" {...register('passport.expiryDate')} />
          </div>
        </div>
        <div>
          <Label htmlFor="cf-notes">Notes</Label>
          <Textarea id="cf-notes" {...register('notes')} />
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={isSubmitting}>{isEdit ? 'Save Changes' : 'Create Customer'}</Button>
        </div>
      </form>
    </Modal>
  );
}
