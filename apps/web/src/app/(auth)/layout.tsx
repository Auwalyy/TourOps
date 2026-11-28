'use client';
import { ReactNode, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, FileCheck2, Receipt, Users2, Plane } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { useAuthStore } from '@/stores/auth.store';

/**
 * Sign-in, sign-up and password screens. These belong to the TourOps product,
 * not to any one agency — before signing in there is no agency to brand with.
 */
const highlights = [
  { icon: Users2, title: 'Customers & families', desc: 'Every traveller, passport and group in one record.' },
  { icon: FileCheck2, title: 'Visa pipeline', desc: 'Know exactly where each application stands.' },
  { icon: Receipt, title: 'Invoices & receipts', desc: 'Branded documents and a ledger that balances.' },
  { icon: Plane, title: 'Hajj & Umrah seasons', desc: 'Packages, seats and manifests without spreadsheets.' },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  // Someone already signed in has no business on these screens. Checked once
  // on arrival only — after a sign-in here, the page itself decides where to
  // go (e.g. back to the ?next= page) and this must not race it.
  useEffect(() => {
    const { isAuthenticated, user } = useAuthStore.getState();
    if (isAuthenticated && localStorage.getItem('accessToken'))
      router.replace(user?.role === 'customer' ? '/portal/dashboard' : '/dashboard');
  }, [router]);

  return (
    <div className="flex min-h-screen bg-white">
      {/* Product panel */}
      <aside className="relative hidden w-[44%] max-w-[640px] flex-col overflow-hidden bg-blue-600 text-white lg:flex">
        {/* Quiet depth: a soft light from the top corner and a faint grid. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(ellipse 80% 60% at 0% 0%, rgba(255,255,255,0.16), transparent 60%), radial-gradient(ellipse 70% 50% at 100% 100%, rgba(0,0,0,0.22), transparent 60%)',
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)',
            backgroundSize: '44px 44px',
            maskImage: 'linear-gradient(to bottom, black, transparent 85%)',
          }}
        />

        <div className="relative flex flex-1 flex-col justify-between p-10 xl:p-14">
          <Link href="/" className="w-fit" aria-label="TourOps home">
            <Logo size={34} variant="bare" className="text-white" wordmarkClassName="text-white text-xl" />
          </Link>

          <div className="max-w-md">
            <h1 className="text-[2.1rem] font-semibold leading-[1.15] tracking-tight xl:text-[2.5rem]">
              Run your whole travel agency from one place.
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-white/75">
              Bookings, visas, payments and documents — organised, shared with your team, and always up to date.
            </p>

            <ul className="mt-10 space-y-5">
              {highlights.map(({ icon: Icon, title, desc }) => (
                <li key={title} className="flex gap-3.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{title}</p>
                    <p className="mt-0.5 text-sm text-white/65">{desc}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-white/70">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-white/90" /> Free trial, every feature
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-white/90" /> No card required
            </span>
            <span className="w-full text-white/45">© {new Date().getFullYear()} TourOps</span>
          </div>
        </div>
      </aside>

      {/* Form */}
      <main className="flex flex-1 flex-col bg-[var(--background)]">
        <div className="flex items-center justify-between px-5 py-5 sm:px-8 lg:hidden">
          <Link href="/" aria-label="TourOps home">
            <Logo size={30} className="text-blue-600" />
          </Link>
        </div>
        <div className="flex flex-1 items-start justify-center px-5 pb-12 pt-2 sm:px-8 lg:items-center lg:py-12">
          <div className="w-full max-w-[440px]">{children}</div>
        </div>
      </main>
    </div>
  );
}
