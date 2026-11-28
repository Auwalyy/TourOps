'use client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';
import { AuthField, PasswordField, apiErrorMessage } from '@/components/features/auth/AuthFields';
import { authApi } from '@/services/api.service';
import { useAuthStore } from '@/stores/auth.store';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});
type FormData = z.infer<typeof schema>;

export default function PortalLoginPage() {
  const router = useRouter();
  const { setAuth } = useAuthStore();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema), mode: 'onTouched' });

  async function onSubmit(data: FormData) {
    try {
      const res = await authApi.login(data.email.trim(), data.password.trim());
      const user = res.data.data.user;
      if (user.role !== 'customer') {
        toast.error('This portal is for customers', {
          description: 'Agency staff sign in on the staff page.',
          action: { label: 'Go there', onClick: () => router.push('/login') },
        });
        return;
      }
      setAuth(user, res.data.data.accessToken);
      router.push('/portal/dashboard');
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 401) {
        setError('password', { message: 'That email and password don’t match. Check them and try again.' }, { shouldFocus: true });
        return;
      }
      toast.error(apiErrorMessage(err, 'Sign in failed. Please try again.'));
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--background)] px-5 py-12">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <Logo size={36} className="text-blue-600" />
          <h1 className="mt-6 text-[1.6rem] font-semibold tracking-tight text-neutral-900">Customer portal</h1>
          <p className="mt-1.5 text-sm text-neutral-500">Check your bookings, visa progress, invoices and documents.</p>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8">
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            <AuthField
              id="email"
              type="email"
              label="Email address"
              autoComplete="email"
              inputMode="email"
              autoFocus
              placeholder="you@email.com"
              error={errors.email?.message}
              {...register('email')}
            />
            <PasswordField
              id="password"
              label="Password"
              autoComplete="current-password"
              placeholder="Enter your password"
              error={errors.password?.message}
              {...register('password')}
            />
            <Button type="submit" size="lg" className="!mt-6 h-11 w-full rounded-lg text-sm" loading={isSubmitting}>
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
        </div>

        <p className="mt-6 text-center text-sm text-neutral-500">
          Have a file number?{' '}
          <Link href="/track" className="font-medium text-blue-600 hover:underline">
            Track your application
          </Link>
          <span className="mx-2 text-neutral-300">·</span>
          <Link href="/login" className="font-medium text-neutral-600 hover:underline">
            Staff sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
