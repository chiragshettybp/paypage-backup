import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { ScrollToTop } from './ScrollToTop'
import { PageSkeleton } from '../components/ui/LoadingState'
import { GuestOnly, RedirectIfAuthenticated, RequireAdmin, RequireCompleteProfile, RequireCreator } from './guards'
import { PublicLayout } from '../components/layout/PublicLayout'
import { LandingLayout } from '../components/layout/LandingLayout'
import { StorefrontLayout } from '../components/layout/StorefrontLayout'
import { AuthLayout } from '../components/layout/AuthLayout'
import { LegalLayout } from '../components/layout/LegalLayout'
import { CreatorLayout } from '../components/layout/CreatorLayout'
import { AdminLayout } from '../components/layout/AdminLayout'
import { AutoDMPage } from '../features/autodm/pages/AutoDMPage'
import { ForbiddenPage } from '../pages/errors/ForbiddenPage'
import { NotFoundPage } from '../pages/errors/NotFoundPage'
import { ServerErrorPage } from '../pages/errors/ServerErrorPage'
import { SignupPage } from '../features/auth/pages/SignupPage'
import { LoginPage } from '../features/auth/pages/LoginPage'
import { ForgotPasswordPage } from '../features/auth/pages/ForgotPasswordPage'
import { ResetPasswordPage } from '../features/auth/pages/ResetPasswordPage'
import { AuthCallbackPage } from '../features/auth/pages/AuthCallbackPage'
import {
  AboutPage,
  AcceptableUsePage,
  CareersPage,
  ContactPage,
  DevelopersPage,
  FeaturesPage,
  HelpPage,
  MerchantAgreementPage,
  PricingPage,
  RefundPage,
  SecurityPage,
  StatusPage,
  TermsPage,
  PrivacyPage,
  TrustSafetyPage,
} from '../features/legal/pages'
import { OnboardingPage } from '../features/onboarding/pages/OnboardingPage'
import { DashboardPage } from '../features/dashboard/pages/DashboardPage'
import { ProductNewPage } from '../features/products/pages/ProductNewPage'
import { ProductEditPage } from '../features/products/pages/ProductEditPage'
import { SessionNewPage } from '../features/sessions/pages/SessionNewPage'
import { SessionEditPage } from '../features/sessions/pages/SessionEditPage'
import { LandingPage } from '../features/landing/pages/LandingPage'
import { StorefrontPage } from '../features/storefront/pages/StorefrontPage'
import { ProductDetailPage } from '../features/storefront/pages/ProductDetailPage'
import { SessionDetailPage } from '../features/storefront/pages/SessionDetailPage'
import { CheckoutPage } from '../features/checkout/pages/CheckoutPage'
import { PaymentSuccessPage } from '../features/checkout/pages/PaymentSuccessPage'
import { PaymentFailedPage } from '../features/checkout/pages/PaymentFailedPage'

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
