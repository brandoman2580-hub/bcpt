'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import Image from 'next/image';
import bcptIcon from '@/public/bcpt-icon.svg';

const NAV_LINKS = [
  { path: '/', label: 'Home' },
  { path: '/about', label: 'About' },
  { path: '/services', label: 'Services' },
  { path: '/resources', label: 'Resources' },
  { path: '/contact', label: 'Contact' },
] as const;

/**
 * Content-driven breakpoint: full horizontal nav only when the long brand
 * name and 5 links (+ CTA) fit without collision. Below that, progressive
 * enhancement keeps a stacked wordmark + disclosure menu.
 */
const DESKTOP_NAV_MQ = '(min-width: 1024px)';

export function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname();
  const [menuPathname, setMenuPathname] = useState(pathname);
  const menuId = useId();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileNavRef = useRef<HTMLElement>(null);

  // Close the disclosure when the route changes (render-time reset, not an effect).
  if (pathname !== menuPathname) {
    setMenuPathname(pathname);
    setMobileMenuOpen(false);
  }

  const isActive = (path: string) => pathname === path;

  useEffect(() => {
    const media = window.matchMedia(DESKTOP_NAV_MQ);
    const onChange = () => {
      if (media.matches) setMobileMenuOpen(false);
    };

    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    const firstLink = mobileNavRef.current?.querySelector<HTMLElement>('a');
    firstLink?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const linkClassName = (path: string, compact = false) => {
    const active = isActive(path);
    return [
      'rounded-lg transition-colors duration-150',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2',
      compact
        ? 'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-2 text-[0.9375rem] xl:px-3 xl:text-base'
        : 'block min-h-11 px-3 py-3 text-base',
      active
        ? compact
          ? 'font-semibold text-teal-700'
          : 'bg-teal-50 font-semibold text-teal-700'
        : 'text-gray-700 hover:text-teal-700',
      !active && !compact ? 'hover:bg-teal-50/70' : '',
      !active && compact ? 'hover:bg-teal-50/60' : '',
    ]
      .filter(Boolean)
      .join(' ');
  };

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-teal-600 focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-50 border-b border-teal-100/80 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/90">
        <div className="mx-auto w-full max-w-6xl px-[clamp(1rem,3vw,2rem)]">
          <div className="flex items-center justify-between gap-3 py-[clamp(0.75rem,1.5vw,1.125rem)] lg:gap-4 xl:gap-6">
            <Link
              href="/"
              className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-xl sm:gap-3 lg:flex-none"
            >
              <Image
                src={bcptIcon}
                alt=""
                width={64}
                height={64}
                sizes="(max-width: 640px) 40px, (max-width: 1024px) 52px, 64px"
                className="h-10 w-10 shrink-0 sm:h-12 sm:w-12 lg:h-12 lg:w-12 xl:h-16 xl:w-16"
                priority
              />
              <span
                className="min-w-0 font-bold leading-[1.15] tracking-tight text-teal-700"
                style={{ fontSize: 'clamp(0.95rem, 0.75rem + 0.85vw, 1.35rem)' }}
              >
                <span className="block whitespace-nowrap xl:inline">Blossoming Connections</span>
                <span className="block whitespace-nowrap text-teal-600/90 xl:inline xl:text-teal-700 xl:before:content-['\00a0']">
                  Pediatric Therapy
                </span>
              </span>
            </Link>

            <nav
              className="hidden shrink-0 items-center gap-0.5 lg:flex xl:gap-2"
              aria-label="Primary"
            >
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.path}
                  href={link.path}
                  className={linkClassName(link.path, true)}
                  aria-current={isActive(link.path) ? 'page' : undefined}
                >
                  {link.label}
                </Link>
              ))}
              <Link
                href="/contact"
                className="ml-1 inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-teal-600 px-4 text-[0.9375rem] font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 xl:ml-3 xl:px-6 xl:text-base"
              >
                Get Started
              </Link>
            </nav>

            <button
              ref={menuButtonRef}
              type="button"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-teal-100 bg-teal-50/80 px-3 text-sm font-semibold text-teal-800 transition-colors duration-150 hover:bg-teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 lg:hidden"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-expanded={mobileMenuOpen}
              aria-controls={menuId}
            >
              {mobileMenuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
              <span>{mobileMenuOpen ? 'Close' : 'Menu'}</span>
            </button>
          </div>

          <div
            id={menuId}
            className={mobileMenuOpen ? 'border-t border-teal-100 lg:hidden' : 'hidden'}
            hidden={!mobileMenuOpen}
          >
            {mobileMenuOpen ? (
              <nav
                ref={mobileNavRef}
                className="flex max-h-[min(70vh,28rem)] flex-col gap-1 overflow-y-auto overscroll-contain py-3"
                aria-label="Mobile"
              >
                {NAV_LINKS.map((link) => (
                  <Link
                    key={link.path}
                    href={link.path}
                    className={linkClassName(link.path)}
                    aria-current={isActive(link.path) ? 'page' : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {link.label}
                  </Link>
                ))}
                <Link
                  href="/contact"
                  className="mt-2 inline-flex min-h-12 items-center justify-center rounded-full bg-teal-600 px-6 text-base font-semibold text-white transition-colors duration-150 hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  Get Started
                </Link>
              </nav>
            ) : null}
          </div>
        </div>
      </header>
    </>
  );
}
