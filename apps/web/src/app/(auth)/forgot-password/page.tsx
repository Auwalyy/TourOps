'use client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { AuthField, apiErrorMessage } from '@/components/features/auth/AuthFields';
import { authApi } from '@/services/api.service';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email address'),
});
type FormData = z.infer<typeof schema>;

export default function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema), mode: 'onTouched' });

  async function onSubmit(data: FormData) {
    try {
      await authApi.forgotPassword(data.email.trim());
      setSentTo(data.email.trim());
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Something went wrong. Please try again.'));
    }
  }

  if (sentTo) {
    return (
      <div className="text-center">
        <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-600">
          <MailCheck className="h-7 w-7" />
        </span>
        <h2 className="text-[1.5rem] font-semibold tracking-tight text-neutral-900">Check your email</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-neutral-500">
          If an account exists for <span className="font-medium text-neutral-800">{sentTo}</span>, we’ve sent a link
          to reset your password. It may take a minute to arrive — check your spam folder too.
        </p>
        <div className="mt-8 flex flex-col gap-3">
          <Link href="/login" className="flex h-11 w-full items-center justify-center rounded-lg bg-blue-600 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1">
            Back to sign in
          </Link>
          <button
            type="button"
            onClick={() => setSentTo(null)}
            className="text-sm font-medium text-neutral-500 hover:text-neutral-800"
          >
            Use a different email
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Link
        href="/login"
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-neutral-500 hover:text-neutral-800"
      >
        <ArrowLeft className="h-4 w-4" /> Back to sign in
      </Link>
      <div className="mb-8">
        <h2 className="text-[1.65rem] font-semibold tracking-tight text-neutral-900">Reset your password</h2>
        <p className="mt-1.5 text-sm text-neutral-500">
          Enter the email you sign in with and we’ll send you a reset link.
        </p>
      </div>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        <AuthField
          id="email"
          type="email"
          label="Email address"
          autoComplete="email"
          inputMode="email"
          autoFocus
          placeholder="you@youragency.com"
          error={errors.email?.message}
          {...register('email')}
        />
        <Button type="submit" size="lg" className="h-11 w-full rounded-lg text-sm" loading={isSubmitting}>
          {isSubmitting ? 'Sending…' : 'Send reset link'}
        </Button>
      </form>
    </div>
  );
}
