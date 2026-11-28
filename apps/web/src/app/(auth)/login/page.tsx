'use client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { AuthField, PasswordField, apiErrorMessage } from '@/components/features/auth/AuthFields';
import { authApi } from '@/services/api.service';
import { useAuthStore } from '@/stores/auth.store';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});

type FormData = z.infer<typeof schema>;

export default function LoginPage() {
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
      setAuth(user, res.data.data.accessToken);
      if (user.role === 'customer') {
        router.push('/portal/dashboard');
        return;
      }
      // Back to where the session ended — same-site paths only, never "//evil".
      const next = new URLSearchParams(window.location.search).get('next') || '';
      router.push(next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard');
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
    <div>
      <div className="mb-8">
        <h2 className="text-[1.65rem] font-semibold tracking-tight text-neutral-900">Welcome back</h2>
        <p className="mt-1.5 text-sm text-neutral-500">Sign in to your agency workspace.</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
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
        <PasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          placeholder="Enter your password"
          error={errors.password?.message}
          labelAside={
            <Link href="/forgot-password" className="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline">
              Forgot password?
            </Link>
          }
          {...register('password')}
        />
        <Button type="submit" size="lg" className="!mt-6 h-11 w-full rounded-lg text-sm" loading={isSubmitting}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <div className="mt-8 rounded-xl border border-neutral-200 bg-white p-4 text-center text-sm text-neutral-600">
        New to TourOps?{' '}
        <Link href="/register" className="font-medium text-blue-600 hover:text-blue-700 hover:underline">
          Create your agency account
        </Link>
      </div>
    </div>
  );
}
