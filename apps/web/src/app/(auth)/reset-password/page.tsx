'use client';
import { Suspense } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { LinkIcon } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { PasswordField, PasswordChecklist, PASSWORD_RULES, apiErrorMessage } from '@/components/features/auth/AuthFields';
import { authApi } from '@/services/api.service';

const schema = z
  .object({
    password: z
      .string()
      .refine((v) => PASSWORD_RULES.every((r) => r.test(v)), 'Your password doesn’t meet all the requirements yet'),
    confirmPassword: z.string().min(1, 'Re-enter your new password'),
  })
  .refine((d) => d.password === d.confirmPassword, { message: 'Passwords don’t match', path: ['confirmPassword'] });

type FormData = z.infer<typeof schema>;

function InvalidLink() {
  return (
    <div className="text-center">
      <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-amber-600">
        <LinkIcon className="h-6 w-6" />
      </span>
      <h2 className="text-[1.5rem] font-semibold tracking-tight text-neutral-900">This link isn’t valid</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-500">
        The reset link is missing or incomplete. Request a new one and use the latest email we send.
      </p>
      <Link href="/forgot-password" className="mt-8 flex h-11 w-full items-center justify-center rounded-lg bg-blue-600 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1">
        Request a new link
      </Link>
    </div>
  );
}

function ResetPasswordForm() {
  const router = useRouter();
  const token = useSearchParams().get('token') || '';

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema), mode: 'onTouched', defaultValues: { password: '' } });
  const password = watch('password') ?? '';

  if (!token) return <InvalidLink />;

  async function onSubmit(data: FormData) {
    try {
      await authApi.resetPassword(token, data.password.trim());
      toast.success('Password updated', { description: 'Sign in with your new password.' });
      router.push('/login');
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Reset failed — the link may have expired. Request a new one.'));
    }
  }

  return (
    <div>
      <div className="mb-8">
        <h2 className="text-[1.65rem] font-semibold tracking-tight text-neutral-900">Choose a new password</h2>
        <p className="mt-1.5 text-sm text-neutral-500">You’ll use it to sign in from now on.</p>
      </div>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div>
          <PasswordField
            id="password"
            label="New password"
            autoComplete="new-password"
            autoFocus
            placeholder="Create a password"
            error={errors.password?.message}
            {...register('password')}
          />
          <PasswordChecklist value={password} />
        </div>
        <PasswordField
          id="confirmPassword"
          label="Confirm new password"
          autoComplete="new-password"
          placeholder="Re-enter it"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <Button type="submit" size="lg" className="!mt-6 h-11 w-full rounded-lg text-sm" loading={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Update password'}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-neutral-500">
        <Link href="/login" className="font-medium text-blue-600 hover:underline">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="text-sm text-neutral-500">Loading…</div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
