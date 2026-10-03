import { Link } from 'react-router-dom';
import { Logo } from '../ui/Logo';
import { APP_NAME, TAGLINE } from '../../lib/constants';
import { RuixenGradientFooter } from '../ui/ruixen-gradient-footer';
import { Mail, Twitter, Instagram, Linkedin, Github } from 'lucide-react';

const footerLinks = [
  {
    title: 'Product',
    links: [
      { name: 'Pricing', href: '/pricing' },
      { name: 'Features', href: '/features' },
      { name: 'Security & Compliance', href: '/security' },
      { name: 'Status', href: '/status' },
    ],
  },
  {
    title: 'Company',
    links: [
      { name: 'About Us', href: '/about' },
      { name: 'Contact', href: '/contact' },
      { name: 'Help Center', href: '/help' },
      { name: 'Careers', href: '/careers' },
    ],
  },
  {
    title: 'Developers',
    links: [
      { name: 'API Docs', href: '/developers' },
      { name: 'Integration Guide', href: '/developers#integration' },
      { name: 'Webhooks', href: '/developers#webhooks' },
      { name: 'SDKs', href: '/developers#sdk' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { name: 'Terms of Service', href: '/terms' },
      { name: 'Privacy Policy', href: '/privacy' },
      { name: 'Refund Policy', href: '/refund' },
      { name: 'Acceptable Use', href: '/acceptable-use' },
      { name: 'Merchant Agreement', href: '/merchant-agreement' },
    ],
  },
];

export function PublicFooterWithGradient() {
  const year = new Date().getFullYear();

  return (
    <RuixenGradientFooter gradientHeight="40vh" minReveal={0} bars={6} blur={10}>
      <div className="container-marketing w-full py-10 sm:py-12">
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <Logo />
            <p className="max-w-xs text-sm leading-5 text-muted">{TAGLINE}</p>
            <div className="flex items-center gap-3 pt-2">
              <a href="mailto:paypageapp@yahoo.com" className="rounded-md p-2 text-muted hover:text-foreground transition-colors" aria-label="Email">
                <Mail className="h-4 w-4" />
              </a>
              <a href="https://twitter.com" target="_blank" rel="noopener noreferrer" className="rounded-md p-2 text-muted hover:text-foreground transition-colors" aria-label="Twitter">
                <Twitter className="h-4 w-4" />
              </a>
              <a href="https://instagram.com" target="_blank" rel="noopener noreferrer" className="rounded-md p-2 text-muted hover:text-foreground transition-colors" aria-label="Instagram">
                <Instagram className="h-4 w-4" />
              </a>
              <a href="https://linkedin.com" target="_blank" rel="noopener noreferrer" className="rounded-md p-2 text-muted hover:text-foreground transition-colors" aria-label="LinkedIn">
                <Linkedin className="h-4 w-4" />
              </a>
              <a href="https://github.com" target="_blank" rel="noopener noreferrer" className="rounded-md p-2 text-muted hover:text-foreground transition-colors" aria-label="GitHub">
                <Github className="h-4 w-4" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-8">
            {footerLinks.map((column) => (
              <div key={column.title}>
                <h3 className="text-sm font-semibold text-foreground">{column.title}</h3>
                <ul className="mt-4 space-y-2">
                  {column.links.map((link) => (
                    <li key={link.name}>
                      <Link
                        to={link.href}
                        className="text-sm text-muted hover:text-foreground transition-colors"
                      >
                        {link.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-4 border-t border-separator/60 pt-6 sm:flex-row">
          <p className="text-xs text-muted">
            © {year} {APP_NAME}. All rights reserved. Email: paypageapp@yahoo.com
          </p>
          <div className="flex items-center gap-4 text-xs text-muted">
            <Link to="/privacy" className="hover:text-foreground transition-colors">Privacy</Link>
            <Link to="/terms" className="hover:text-foreground transition-colors">Terms</Link>
            <Link to="/security" className="hover:text-foreground transition-colors">Security</Link>
          </div>
        </div>
      </div>
    </RuixenGradientFooter>
  );
}
