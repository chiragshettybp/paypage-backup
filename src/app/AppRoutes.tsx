import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { ScrollToTop } from './ScrollToTop'
import { SkipLink } from '../components/ui/SkipLink'
import { PageSkeleton } from '../components/ui/LoadingState'
import { GuestOnly, RedirectIfAuthenticated, RequireAdmin, RequireCompleteProfile, RequireCreator } from './guards'
import { PublicLayout } from '../components/layout/PublicLayout'
import { LandingLayout } from '../components/layout/LandingLayout'
import { StorefrontLayout } from '../components/layout/StorefrontLayout'
import { AuthLayout } from '../components/layout/AuthLayout'
import { LegalLayout } from '../components/layout/LegalLayout'
import { CreatorLayout } from '../components/layout/CreatorLayout'
import { AdminLayout } from '../components/layout/AdminLayout'
import { ForbiddenPage } from '../pages/errors/ForbiddenPage'
import { NotFoundPage } from '../pages/errors/NotFoundPage'
import { ServerErrorPage } from '../pages/errors/ServerErrorPage'
import { SignupPage } from '../features/auth/pages/SignupPage'
import { LoginPage } from '../features/auth/pages/LoginPage'
import { ForgotPasswordPage } from '../features/auth/pages/ForgotPasswordPage'
import { ResetPasswordPage } from '../features/auth/pages/ResetPasswordPage'
import { AuthCallbackPage } from '../features/auth/pages/AuthCallbackPage'
import { OnboardingPage } from '../features/onboarding/pages/OnboardingPage'
import { LandingPage } from '../features/landing/pages/LandingPage'

/**
 * Route-level code splitting (Workstream E).
 *
 * The eager set is deliberately tiny: the layouts, guards, auth screens
 * (sign-in is a first paint for many users), the error pages the guards render
 * directly, and the landing page (the marketing LCP entry). Everything else is
 * fetched on first visit to its route:
 *
 *   - the 15 legal pages (~the single largest block of prose in the app) are
 *     never needed by a shopper mid-checkout;
 *   - a buyer landing on a storefront or checkout no longer downloads the
 *     creator CRUD editors or the AutoDM surface;
 *   - admin was already split.
 *
 * The <Suspense fallback={<PageSkeleton />}> below covers every chunk fetch.
 */
const DashboardPage = lazy(() =>
  import('../features/dashboard/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const ProductNewPage = lazy(() =>
  import('../features/products/pages/ProductNewPage').then((m) => ({ default: m.ProductNewPage })),
)
const ProductEditPage = lazy(() =>
  import('../features/products/pages/ProductEditPage').then((m) => ({ default: m.ProductEditPage })),
)
const SessionNewPage = lazy(() =>
  import('../features/sessions/pages/SessionNewPage').then((m) => ({ default: m.SessionNewPage })),
)
const SessionEditPage = lazy(() =>
  import('../features/sessions/pages/SessionEditPage').then((m) => ({ default: m.SessionEditPage })),
)
const StorefrontPage = lazy(() =>
  import('../features/storefront/pages/StorefrontPage').then((m) => ({ default: m.StorefrontPage })),
)
const ProductDetailPage = lazy(() =>
  import('../features/storefront/pages/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage })),
)
const SessionDetailPage = lazy(() =>
  import('../features/storefront/pages/SessionDetailPage').then((m) => ({ default: m.SessionDetailPage })),
)
const CheckoutPage = lazy(() =>
  import('../features/checkout/pages/CheckoutPage').then((m) => ({ default: m.CheckoutPage })),
)
const PaymentSuccessPage = lazy(() =>
  import('../features/checkout/pages/PaymentSuccessPage').then((m) => ({ default: m.PaymentSuccessPage })),
)
const PaymentFailedPage = lazy(() =>
  import('../features/checkout/pages/PaymentFailedPage').then((m) => ({ default: m.PaymentFailedPage })),
)
const AutoDMPage = lazy(() =>
  import('../features/autodm/pages/AutoDMPage').then((m) => ({ default: m.AutoDMPage })),
)

/**
 * The legal/marketing-copy pages are the single largest block of prose in the
 * app and share one chunk: a buyer never needs them mid-checkout, and a creator
 * only pays for them if they open one from the footer.
 */
type LegalModule = typeof import('../features/legal/pages')
const legalPage = <K extends keyof LegalModule>(name: K) =>
  lazy(async () => ({ default: (await import('../features/legal/pages'))[name] }))

const AboutPage = legalPage('AboutPage')
const AcceptableUsePage = legalPage('AcceptableUsePage')
const CareersPage = legalPage('CareersPage')
const ContactPage = legalPage('ContactPage')
const DevelopersPage = legalPage('DevelopersPage')
const FeaturesPage = legalPage('FeaturesPage')
const HelpPage = legalPage('HelpPage')
const MerchantAgreementPage = legalPage('MerchantAgreementPage')
const PricingPage = legalPage('PricingPage')
const RefundPage = legalPage('RefundPage')
const SecurityPage = legalPage('SecurityPage')
const StatusPage = legalPage('StatusPage')
const TermsPage = legalPage('TermsPage')
const PrivacyPage = legalPage('PrivacyPage')
const TrustSafetyPage = legalPage('TrustSafetyPage')

/**
 * Admin is a large, admins-only surface. Splitting it (and its detail pages)
 * into lazily-fetched chunks removes it from every creator's and shopper's
 * initial bundle; the <Suspense> skeleton below covers the brief chunk fetch.
 */
const AdminPage = lazy(() => import('../features/admin/pages/AdminPage').then((m) => ({ default: m.AdminPage })))
const AdminForbiddenGate = lazy(() => import('../features/admin/components/AdminForbiddenGate').then((m) => ({ default: m.AdminForbiddenGate })))
const CreatorDetailPage = lazy(() => import('../features/admin/creators/pages/CreatorDetailPage').then((m) => ({ default: m.CreatorDetailPage })))
const ClipCampaignDetailPage = lazy(() => import('../features/admin/clips/pages/ClipCampaignDetailPage').then((m) => ({ default: m.ClipCampaignDetailPage })))
const ClipCampaignCreatePage = lazy(() => import('../features/admin/clips/pages/ClipCampaignCreatePage').then((m) => ({ default: m.ClipCampaignCreatePage })))
const ClipSubmissionDetailPage = lazy(() => import('../features/admin/clips/pages/ClipSubmissionDetailPage').then((m) => ({ default: m.ClipSubmissionDetailPage })))
const AdminProductDetailPage = lazy(() => import('../features/admin/catalogue/pages/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage })))
const AdminSessionDetailPage = lazy(() => import('../features/admin/catalogue/pages/SessionDetailPage').then((m) => ({ default: m.SessionDetailPage })))
const AdminOrderDetailPage = lazy(() => import('../features/admin/commerce/pages/OrderDetailPage').then((m) => ({ default: m.OrderDetailPage })))
const AdminBookingDetailPage = lazy(() => import('../features/admin/commerce/pages/BookingDetailPage').then((m) => ({ default: m.BookingDetailPage })))
const AdminPaymentDetailPage = lazy(() => import('../features/admin/commerce/pages/PaymentDetailPage').then((m) => ({ default: m.PaymentDetailPage })))
const WithdrawalDetailPage = lazy(() => import('../features/admin/withdrawals/pages/WithdrawalDetailPage').then((m) => ({ default: m.WithdrawalDetailPage })))
const AutoDMRequestsPage = lazy(() => import('../features/admin/autodm/pages/AutoDMRequestsPage').then((m) => ({ default: m.AutoDMRequestsPage })))
const AutoDMRequestDetailPage = lazy(() => import('../features/admin/autodm/pages/AutoDMRequestDetailPage').then((m) => ({ default: m.AutoDMRequestDetailPage })))
const SupportTicketDetailPage = lazy(() => import('../features/admin/support/pages/SupportTicketDetailPage').then((m) => ({ default: m.SupportTicketDetailPage })))
const ThemeWorkspacePage = lazy(() => import('../features/admin/themes/pages/ThemeWorkspacePage').then((m) => ({ default: m.ThemeWorkspacePage })))
const PageCustomizerEditorPage = lazy(() => import('../features/pages/pages/PageCustomizerEditorPage').then((m) => ({ default: m.PageCustomizerEditorPage })))

export function AppRoutes() {
  return (
    <>
      <ScrollToTop />
      <SkipLink />
      <Suspense fallback={<PageSkeleton />}>
      <Routes>
      {/* Status pages */}
      <Route path="/403" element={<ForbiddenPage />} />
      <Route path="/404" element={<NotFoundPage />} />
      <Route path="/500" element={<ServerErrorPage />} />

      {/* Guest-only auth flow */}
      <Route element={<GuestOnly />}>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        </Route>
      </Route>

      {/* Email confirmation + password recovery run with an active session */}
      <Route element={<AuthLayout />}>
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
      </Route>

      {/* Legal */}
      <Route element={<LegalLayout />}>
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/refund" element={<RefundPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/security" element={<SecurityPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/acceptable-use" element={<AcceptableUsePage />} />
        <Route path="/merchant-agreement" element={<MerchantAgreementPage />} />
        <Route path="/status" element={<StatusPage />} />
        <Route path="/developers" element={<DevelopersPage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/careers" element={<CareersPage />} />
        <Route path="/trust-safety" element={<TrustSafetyPage />} />
      </Route>

      {/* Landing — header only, no marketing footer (it ends on its own panel) */}
      <Route element={<LandingLayout />}>
        <Route element={<RedirectIfAuthenticated />}>
          <Route path="/" element={<LandingPage />} />
        </Route>
      </Route>

      {/* Public */}
      <Route element={<PublicLayout />}>
        <Route path="/checkout/:type/:id" element={<CheckoutPage />} />
        <Route path="/payment/success" element={<PaymentSuccessPage />} />
        <Route path="/payment/failed" element={<PaymentFailedPage />} />
      </Route>

      {/* Creator storefront (self-contained reference-exact pages) */}
      <Route element={<StorefrontLayout />}>
        <Route path="/:username" element={<StorefrontPage />} />
        <Route path="/:username/product/:productId" element={<ProductDetailPage />} />
        <Route path="/:username/session/:sessionId" element={<SessionDetailPage />} />
      </Route>

      {/* Onboarding */}
      <Route element={<RequireCreator />}>
        <Route path="/onboarding" element={<OnboardingPage />} />
      </Route>

      {/* Creator dashboard */}
      <Route element={<RequireCreator />}>
        <Route element={<RequireCompleteProfile />}>
          <Route element={<CreatorLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/dashboard/products/new" element={<ProductNewPage />} />
            <Route path="/dashboard/products/:id" element={<ProductEditPage />} />
            <Route path="/dashboard/sessions/new" element={<SessionNewPage />} />
            <Route path="/dashboard/sessions/:id" element={<SessionEditPage />} />
            <Route path="/pages/product/:productId" element={<PageCustomizerEditorPage />} />
            <Route path="/pages/session/:sessionId" element={<PageCustomizerEditorPage />} />
          </Route>
        </Route>
      </Route>

      {/* AutoDM access gateway. Deliberately outside RequireCompleteProfile:
          AutoDM does not depend on a creator having finished onboarding. */}
      <Route element={<RequireCreator />}>
        <Route element={<CreatorLayout />}>
          <Route path="/autodm" element={<AutoDMPage />} />
        </Route>
      </Route>

      {/* Admin */}
      <Route element={<RequireAdmin />}>
        <Route element={<AdminLayout />}>
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/autodm" element={<AutoDMRequestsPage />} />
          <Route
            path="/admin/autodm/:id"
            element={
              <AdminForbiddenGate>
                <AutoDMRequestDetailPage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/creators/:id"
            element={
              <AdminForbiddenGate>
                <CreatorDetailPage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/clips/campaigns/new"
            element={
              <AdminForbiddenGate>
                <ClipCampaignCreatePage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/clips/campaigns/:id"
            element={
              <AdminForbiddenGate>
                <ClipCampaignDetailPage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/clips/submissions/:id"
            element={
              <AdminForbiddenGate>
                <ClipSubmissionDetailPage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/products/:id"
            element={
              <AdminForbiddenGate>
                <AdminProductDetailPage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/sessions/:id"
            element={
              <AdminForbiddenGate>
                <AdminSessionDetailPage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/themes/new"
            element={
              <AdminForbiddenGate>
                <ThemeWorkspacePage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/themes/:id"
            element={
              <AdminForbiddenGate>
                <ThemeWorkspacePage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/orders/:id"
            element={
              <AdminForbiddenGate>
                <AdminOrderDetailPage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/bookings/:id"
            element={
              <AdminForbiddenGate>
                <AdminBookingDetailPage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/payments/:id"
            element={
              <AdminForbiddenGate>
                <AdminPaymentDetailPage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/withdrawals/:id"
            element={
              <AdminForbiddenGate>
                <WithdrawalDetailPage />
              </AdminForbiddenGate>
            }
          />
          <Route
            path="/admin/support/:id"
            element={
              <AdminForbiddenGate>
                <SupportTicketDetailPage />
              </AdminForbiddenGate>
            }
          />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </Suspense>
    </>
  )
}
