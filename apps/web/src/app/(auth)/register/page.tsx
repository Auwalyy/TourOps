'use client';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { AuthField, PasswordField, PasswordChecklist, PASSWORD_RULES, apiErrorMessage } from '@/components/features/auth/AuthFields';
import { authApi } from '@/services/api.service';
import { useAuthStore } from '@/stores/auth.store';
import { cn } from '@/lib/utils';

/** Mirrors the API's registerAgencySchema so mistakes are caught before sending. */
const schema = z.object({
  firstName: z.string().trim().min(1, 'Enter your first name').max(50),
  lastName: z.string().trim().min(1, 'Enter your last name').max(50),
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email address'),
  password: z
    .string()
    .refine((v) => PASSWORD_RULES.every((r) => r.test(v)), 'Your password doesn’t meet all the requirements yet'),
  agencyName: z.string().trim().min(2, 'Enter your agency’s name').max(100),
  agencyEmail: z.string().trim().min(1, 'Enter your agency’s email').email('Enter a valid email address'),
  agencyPhone: z
    .string()
    .trim()
    .min(7, 'Enter a phone number customers can reach')
    .max(30)
    .regex(/^[+\d][\d\s()-]*$/, 'Use digits, spaces and an optional leading +'),
  agencyCountry: z.string().trim().min(2, 'Choose a country').max(60),
  agencyAddress: z.string().trim().min(5, 'Enter your office address').max(250),
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'Please accept to continue' }) }),
});

type FormData = z.infer<typeof schema>;

const STEPS = [
  { title: 'Your account', fields: ['firstName', 'lastName', 'email', 'password'] as const },
  {
    title: 'Your agency',
    fields: ['agencyName', 'agencyEmail', 'agencyPhone', 'agencyCountry', 'agencyAddress', 'acceptTerms'] as const,
  },
];

const COUNTRIES = [
  'Nigeria', 'Ghana', 'Niger', 'Cameroon', 'Chad', 'Benin', 'Senegal', 'Gambia', 'Sierra Leone', 'Liberia',
  'Côte d’Ivoire', 'Mali', 'Burkina Faso', 'Togo', 'Kenya', 'Uganda', 'Tanzania', 'Ethiopia', 'South Africa',
  'Egypt', 'Morocco', 'Sudan', 'Saudi Arabia', 'United Arab Emirates', 'Qatar', 'United Kingdom', 'United States',
  'Canada', 'Pakistan', 'India', 'Malaysia', 'Indonesia', 'Turkey',
];

export default function RegisterPage() {
  const router = useRouter();
  const { setAuth } = useAuthStore();
  const [step, setStep] = useState(0);
  const [sameEmail, setSameEmail] = useState(true);

  const {
    register,
    handleSubmit,
    trigger,
    watch,
    setValue,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: { agencyCountry: 'Nigeria', password: '' },
  });

  const email = watch('email');
  const password = watch('password') ?? '';

  // Most small agencies use one address for everything — keep it in step
  // unless the user says otherwise.
  useEffect(() => {
    if (sameEmail) setValue('agencyEmail', email ?? '', { shouldValidate: !!errors.agencyEmail });
  }, [sameEmail, email, setValue, errors.agencyEmail]);

  async function next() {
    const ok = await trigger([...STEPS[0].fields], { shouldFocus: true });
    if (ok) setStep(1);
  }

  async function onSubmit(data: FormData) {
    const payload: Partial<FormData> = { ...data };
    delete payload.acceptTerms;
    try {
      const res = await authApi.register(payload);
      setAuth(res.data.data.user, res.data.data.accessToken);
      toast.success(`Welcome to TourOps, ${data.firstName}!`, { description: 'Your agency is ready to go.' });
      router.push('/dashboard');
    } catch (err) {
      const message = apiErrorMessage(err, 'We couldn’t create your account. Please try again.');
      const status = (err as { response?: { status?: number } })?.response?.status;
      // An email that is already taken belongs to step one — take the user
      // back there and point at the field instead of a toast they might miss.
      if (status === 409) {
        setStep(0);
        // Wait for step one to slide back in before pointing at the field.
        setTimeout(() => setError('email', { message }, { shouldFocus: true }), 250);
        return;
      }
      toast.error(message);
    }
  }

  return (
    <div>
      <div className="mb-7">
        <h2 className="text-[1.65rem] font-semibold tracking-tight text-neutral-900">Create your agency account</h2>
        <p className="mt-1.5 text-sm text-neutral-500">
          Start your free trial — every feature included, no card required.
        </p>
      </div>

      <Stepper step={step} />

      <form
        noValidate
        className="mt-7"
        onSubmit={(e) => {
          // Enter on the first step moves forward; it must not validate (and
          // flag) agency fields the user hasn't reached yet.
          if (step === 0) {
            e.preventDefault();
            void next();
            return;
          }
          void handleSubmit(onSubmit)(e);
        }}
      >
        <AnimatePresence mode="wait" initial={false}>
          {step === 0 ? (
            <motion.div
              key="account"
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.18 }}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <AuthField
                  id="firstName"
                  label="First name"
                  autoFocus
                  autoComplete="given-name"
                  placeholder="Amina"
                  error={errors.firstName?.message}
                  {...register('firstName')}
                />
                <AuthField
                  id="lastName"
                  label="Last name"
                  autoComplete="family-name"
                  placeholder="Bello"
                  error={errors.lastName?.message}
                  {...register('lastName')}
                />
              </div>
              <AuthField
                id="email"
                type="email"
                label="Work email"
                autoComplete="email"
                inputMode="email"
                placeholder="amina@youragency.com"
                hint="You’ll use this to sign in."
                error={errors.email?.message}
                {...register('email')}
              />
              <div>
                <PasswordField
                  id="password"
                  label="Password"
                  autoComplete="new-password"
                  placeholder="Create a password"
                  error={errors.password?.message}
                  {...register('password')}
                />
                <PasswordChecklist value={password} />
              </div>

              <Button type="button" size="lg" className="mt-2 h-11 w-full rounded-lg text-sm" onClick={next}>
                Continue <ArrowRight className="h-4 w-4" />
              </Button>
            </motion.div>
          ) : (
            <motion.div
              key="agency"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 12 }}
              transition={{ duration: 0.18 }}
              className="space-y-4"
            >
              <AuthField
                id="agencyName"
                label="Agency name"
                autoFocus
                autoComplete="organization"
                placeholder="Sunrise Travel & Tours"
                hint="Shown on your invoices, receipts and documents."
                error={errors.agencyName?.message}
                {...register('agencyName')}
              />

              <div>
                <AuthField
                  id="agencyEmail"
                  type="email"
                  label="Agency email"
                  inputMode="email"
                  placeholder="info@youragency.com"
                  readOnly={sameEmail}
                  className={cn(sameEmail && 'bg-neutral-50 text-neutral-600')}
                  error={errors.agencyEmail?.message}
                  {...register('agencyEmail')}
                />
                <label className="mt-2 flex w-fit cursor-pointer items-center gap-2 text-xs text-neutral-600">
                  <input
                    type="checkbox"
                    checked={sameEmail}
                    onChange={(e) => {
                      setSameEmail(e.target.checked);
                      if (!e.target.checked) {
                        setValue('agencyEmail', '');
                        setTimeout(() => setFocus('agencyEmail'), 0);
                      }
                    }}
                    className="h-3.5 w-3.5 rounded border-neutral-300 accent-[var(--color-primary)]"
                  />
                  Same as my work email
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <AuthField
                  id="agencyPhone"
                  type="tel"
                  label="Phone"
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder="+234 800 000 0000"
                  error={errors.agencyPhone?.message}
                  {...register('agencyPhone')}
                />
                <AuthField
                  id="agencyCountry"
                  label="Country"
                  autoComplete="country-name"
                  list="country-options"
                  placeholder="Nigeria"
                  error={errors.agencyCountry?.message}
                  {...register('agencyCountry')}
                />
                <datalist id="country-options">
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <AuthField
                id="agencyAddress"
                label="Office address"
                autoComplete="street-address"
                placeholder="12 Ahmadu Bello Way, Kano"
                error={errors.agencyAddress?.message}
                {...register('agencyAddress')}
              />

              <div>
                <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug text-neutral-600">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-[var(--color-primary)]"
                    aria-invalid={!!errors.acceptTerms}
                    {...register('acceptTerms')}
                  />
                  <span>
                    I agree to the TourOps terms of service and privacy policy, and confirm I’m authorised to
                    register this agency.
                  </span>
                </label>
                {errors.acceptTerms && (
                  <p role="alert" className="mt-1.5 pl-6 text-xs font-medium text-red-600">
                    {errors.acceptTerms.message}
                  </p>
                )}
              </div>

              <div className="flex gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="h-11 rounded-lg px-4 text-sm"
                  onClick={() => setStep(0)}
                  disabled={isSubmitting}
                >
                  <ArrowLeft className="h-4 w-4" /> Back
                </Button>
                <Button type="submit" size="lg" className="h-11 flex-1 rounded-lg text-sm" loading={isSubmitting}>
                  {isSubmitting ? 'Creating your agency…' : 'Create agency account'}
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </form>

      <p className="mt-8 text-center text-sm text-neutral-500">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-blue-600 hover:text-blue-700 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-3" aria-label="Sign-up progress">
      {STEPS.map((s, i) => {
        const done = i < step;
        const current = i === step;
        return (
          <li key={s.title} className="flex flex-1 items-center gap-3" aria-current={current ? 'step' : undefined}>
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors',
                done && 'bg-blue-600 text-white',
                current && 'bg-blue-600 text-white ring-4 ring-blue-600/15',
                !done && !current && 'border border-neutral-300 bg-white text-neutral-500'
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cn('text-[13px] font-medium', current || done ? 'text-neutral-900' : 'text-neutral-500')}>
              {s.title}
            </span>
            {i < STEPS.length - 1 && (
              <span className={cn('h-px flex-1 transition-colors', done ? 'bg-blue-600' : 'bg-neutral-200')} />
            )}
          </li>
        );
      })}
    </ol>
  );
}
