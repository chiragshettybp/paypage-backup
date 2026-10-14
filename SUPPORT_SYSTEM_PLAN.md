# SUPPORT SYSTEM IMPLEMENTATION PLAN

## Executive Summary

This document outlines a complete, production-ready support management system for the PayPage creator platform. The system must be fully integrated into the existing codebase (React 19 + Vite + TypeScript + Tailwind v4 + HeroUI v3 + Supabase).

**Key Requirements:**
- Creator-facing support via header icon (desktop: right drawer, mobile: bottom sheet)
- Admin support inbox with full conversation management
- Real-time chat with attachments, internal notes, macros
- Complete RLS, audit trail, and permission enforcement
- Zero mock data, full production integration
## Analysis of Existing Codebase

### What we have
- **Auth/Profiles**: profiles table with roles (creator/admin), useAuth hook, PROFILE_COLUMNS
- **UI Components**: HeroUI v3, extensive UI primitives (Card, EmptyState, ErrorState, LoadingState, ConfirmDialog), AppShell with navigation
- **Realtime**: useCreatorRealtime, dminRealtimeRegistry, typed channels
- **Admin Layout**: AdminLayout, nav structure, RequireAdmin guard
- **Database**: 68 migrations, RLS patterns established, *_admin_all policies
- **Patterns**: RPCs with SECURITY DEFINER, explicit column selects, TanStack Query with named keys, error handling
- **Creator Layout/Header**: ProfileMenu, desktop nav, mobile nav, headerActions pattern

### What we need to build
- Support tables (tickets, messages, attachments, categories, macros, etc.)
- Support icons in header (desktop + mobile)
- Support drawer/sheet components
- Creator support panel (home, ticket list, create ticket, chat)
- Admin support dashboard (inbox, conversation, categories, macros, settings, analytics)
- Real-time subscriptions for support
- Secure attachment storage
## PHASE 1: Database Schema & Security (Foundation)

### 1.1 Create Migration

Create supabase/migrations/YYYYMMDD000000_support_system.sql (use next sequential number after 20261013000007)

### 1.2 Core Tables

#### support_categories
- id uuid PRIMARY KEY DEFAULT gen_random_uuid()
- name text NOT NULL UNIQUE
- description text
- icon text (lucide icon name)
- is_active boolean NOT NULL DEFAULT true
- display_order int DEFAULT 0
- created_at timestamptz NOT NULL DEFAULT now()
- updated_at timestamptz NOT NULL DEFAULT now()

#### support_suggested_questions
- id uuid PRIMARY KEY DEFAULT gen_random_uuid()
- category_id uuid REFERENCES support_categories(id) ON DELETE CASCADE
- question text NOT NULL
- suggested_subject text
- suggested_message text
- display_order int DEFAULT 0
- is_active boolean NOT NULL DEFAULT true
- created_at timestamptz NOT NULL DEFAULT now()

#### support_tickets
- id uuid PRIMARY KEY DEFAULT gen_random_uuid()
- ticket_number text NOT NULL UNIQUE (format: SUP-XXXXX)
- creator_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
- category_id uuid REFERENCES support_categories(id) ON DELETE SET NULL
- subject text NOT NULL
- description text NOT NULL
- status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','open','in_progress','waiting_for_support','waiting_for_creator','resolved','closed'))
- priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent'))
- assigned_agent_id uuid REFERENCES profiles(id) ON DELETE SET NULL
- assigned_team_id uuid
- related_ticket_id uuid REFERENCES support_tickets(id) ON DELETE SET NULL
- related_order_id uuid REFERENCES orders(id) ON DELETE SET NULL
- related_transaction_id uuid REFERENCES ledger_entries(id) ON DELETE SET NULL
- last_message_at timestamptz
- first_response_at timestamptz
- resolved_at timestamptz
- closed_at timestamptz
- sla_due_at timestamptz
- is_spam boolean DEFAULT false
- is_merged boolean DEFAULT false
- merged_into_id uuid REFERENCES support_tickets(id) ON DELETE SET NULL
- deleted_at timestamptz
- created_at timestamptz NOT NULL DEFAULT now()
- updated_at timestamptz NOT NULL DEFAULT now()

Indexes: creator_id, status, priority, assigned_agent_id, category_id, ticket_number, last_message_at, created_at
#### support_messages
- id uuid PRIMARY KEY DEFAULT gen_random_uuid()
- ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE
- sender_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
- sender_role text CHECK (sender_role IN ('creator','admin','system'))
- message_type text NOT NULL DEFAULT 'public' CHECK (message_type IN ('public','internal_note','system_event'))
- body text NOT NULL
- client_message_id text
- edited_at timestamptz
- deleted_at timestamptz
- created_at timestamptz NOT NULL DEFAULT now()
- updated_at timestamptz NOT NULL DEFAULT now()

Indexes: ticket_id, created_at, sender_id

#### support_attachments
- id uuid PRIMARY KEY DEFAULT gen_random_uuid()
- ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE
- message_id uuid REFERENCES support_messages(id) ON DELETE SET NULL
- uploaded_by uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
- storage_path text NOT NULL
- original_filename text NOT NULL
- mime_type text NOT NULL
- file_size bigint NOT NULL
- created_at timestamptz NOT NULL DEFAULT now()
- deleted_at timestamptz

Indexes: ticket_id, message_id, uploaded_by

#### support_ticket_events
- id uuid PRIMARY KEY DEFAULT gen_random_uuid()
- ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE
- actor_id uuid REFERENCES profiles(id) ON DELETE SET NULL
- action text NOT NULL
- details jsonb DEFAULT '{}'
- created_at timestamptz NOT NULL DEFAULT now()

Indexes: ticket_id, created_at

#### support_ticket_read_states
- id uuid PRIMARY KEY DEFAULT gen_random_uuid()
- ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE
- user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
- last_read_at timestamptz NOT NULL DEFAULT now()
- UNIQUE(ticket_id, user_id)

#### support_macros
- id uuid PRIMARY KEY DEFAULT gen_random_uuid()
- name text NOT NULL
- content text NOT NULL
- category text
- is_active boolean NOT NULL DEFAULT true
- display_order int DEFAULT 0
- created_by uuid REFERENCES profiles(id) ON DELETE SET NULL
- created_at timestamptz NOT NULL DEFAULT now()
- updated_at timestamptz NOT NULL DEFAULT now()

#### support_faq_articles
- id uuid PRIMARY KEY DEFAULT gen_random_uuid()
- question text NOT NULL
- answer text NOT NULL
- category text
- is_published boolean NOT NULL DEFAULT false
- display_order int DEFAULT 0
- created_by uuid REFERENCES profiles(id) ON DELETE SET NULL
- updated_by uuid REFERENCES profiles(id) ON DELETE SET NULL
- created_at timestamptz NOT NULL DEFAULT now()
- updated_at timestamptz NOT NULL DEFAULT now()

#### support_settings
- id int PRIMARY KEY DEFAULT 1
- allow_new_tickets boolean DEFAULT true
- default_priority text DEFAULT 'normal'
- attachment_max_size_mb int DEFAULT 10
- attachment_allowed_types text[] DEFAULT ARRAY['image/png','image/jpeg','image/webp','application/pdf','text/plain','text/csv']
- require_email_verification boolean DEFAULT true
- creator_can_reopen boolean DEFAULT true
- auto_close_resolved_days int DEFAULT 14
- created_at timestamptz NOT NULL DEFAULT now()
- updated_at timestamptz NOT NULL DEFAULT now()
### 1.3 Row Level Security (RLS)

Implement policies:
- **Creators**: Can only see/create own tickets, own messages, own attachments, own read states
- **Admins**: Can see all (with is_admin() check), manage categories/macros/faq/settings
- **Internal notes**: Only admins can read/write via RLS on message_type check
- **No creator write to categories/macros/faq/settings**

Also add helper function is_admin(user_id uuid) if needed - check existing pattern.

### 1.4 Triggers & Functions
- Auto-generate ticket_number (e.g., SUP- + sequence)
- Auto-update updated_at for all tables
- Create system events on ticket status changes
- Update last_message_at on new messages

### 1.5 Storage Bucket
Create private bucket support-attachments with RLS allowing:
- Upload: creator for own tickets OR admin
- Download: creator for own tickets OR admin
- Signed URLs only

## PHASE 2: Types, API Layer & Utils

### 2.1 TypeScript Types (src/lib/types.ts)
Add support types (Ticket, Message, Attachment, Category, etc.) following existing patterns.

### 2.2 API Helpers (src/lib/api.ts - creator side)
Functions for creators:
- createSupportTicket(data)
- fetchMyTickets(params)
- fetchTicket(ticketId) - with permission check
- sendMessage(ticketId, body, attachments, clientId)
- fetchMessages(ticketId, offset, limit)
- uploadSupportAttachment(file, ticketId, messageId?)
- markTicketRead(ticketId)
- fetchSupportCategories()
- fetchFaqArticles(published=true)

### 2.3 Admin API (src/features/admin/lib/api.ts)
Add support admin functions mirroring existing patterns.

### 2.4 Query Keys
Add support query keys to queryClient.ts and dminQueryKeys.ts

### 2.5 Utils
- ticketNumber generator/formatter
- time formatting for chat
- attachment size/type validation
- permission helpers
## PHASE 3: Creator Support Panel UI

### 3.1 Add Support Icon to Header

**Desktop (PublicNavbar/CreatorLayout context):**
- In ProfileMenu area or near profile - add support button/icon
- In AppShell header actions? Or modify layout headers
- Look at CreatorLayout headerActions - can add icon there

**Mobile:**
- Add to creatorMobileNav? Or add special icon in header
- Check PublicNavbar and creator contexts

Add MessageCircle (or Headset) icon button with badge for unread counts.

### 3.2 Create Support Drawer/Sheet Component

Create src/components/support/SupportDrawer.tsx
- Desktop: HeroUI Drawer (or custom using modal pattern) - slides from right, ~420-480px
- Mobile: bottom sheet variant using Drawer with placement="bottom", height 85-95%
- Shared state management via context

### 3.3 Support Context

Create src/contexts/SupportContext.tsx or src/hooks/useSupport.tsx
- Manages open/close, current view (home, list, create, chat), selected ticket
- Unread counts

### 3.4 Support Panel Components

Create src/components/support/:
- SupportPanel.tsx - main container with view routing
- SupportHome.tsx - entry points, recent tickets
- TicketList.tsx - list with filters/status
- TicketCreate.tsx - multi-step form (category, suggested questions, details, attachments)
- TicketChat.tsx - chat interface
- MessageBubble.tsx - creator vs admin, internal notes (hidden from creator)
- MessageComposer.tsx - textarea, attachments, send
- AttachmentPreview.tsx
- CategorySelector.tsx
- SuggestedQuestions.tsx

All use HeroUI components, match existing design tokens.

### 3.5 Integrate into Layouts

- Add support trigger in CreatorLayout headerActions (desktop)
- Add support icon accessible in mobile header - modify AppShell or add to mobile nav
- Wire up context provider at app level
## PHASE 4: Admin Support Dashboard

### 4.1 Routes

Add support routes to admin:
- In dminNavSections, add 'Support' section? Check existing nav - admin has many items. Add MessageCircle nav item "Support" pointing to /admin?view=support or maybe separate route? Follow existing query-based pattern like others.

Add to dminNavSections under appropriate section or new one. Also add to mobile/more nav.

### 4.2 Admin Support Pages

Create src/features/admin/support/:
- pages/SupportInboxPage.tsx - main inbox with multi-column layout (desktop)
- pages/SupportTicketDetailPage.tsx - ticket conversation + metadata panel
- pages/SupportCategoriesPage.tsx - manage categories & suggested questions
- pages/SupportMacrosPage.tsx - saved replies
- pages/SupportSettingsPage.tsx - configuration
- pages/SupportAnalyticsPage.tsx - metrics

Or integrate into AdminPage view switcher like other views.

### 4.3 Admin Components

- SupportInbox.tsx - ticket list with filters, search, bulk actions
- TicketConversation.tsx - admin chat (can send internal notes)
- TicketMetadataPanel.tsx - assignment, priority, status, tags, customer context
- InternalNote.tsx - distinguished styling
- MacroSelector.tsx - insert saved replies
- AssignmentDropdown.tsx
- PriorityStatusControls.tsx

### 4.4 Admin API Integration

Wire up all admin support RPCs, enforce permissions.

## PHASE 5: Real-time & Notifications

### 5.1 Real-time Hooks

Create:
- src/hooks/useSupportRealtime.tsx (creator)
- src/features/admin/hooks/useSupportAdminRealtime.ts.tsx (admin)

Subscribe to support_tickets, support_messages changes filtered by permissions.

### 5.2 Unread Counts

Track per user across all tickets. Update on message received/viewed.

### 5.3 Typing Indicators (optional but nice)
Transient, not persisted. Use broadcast if available or simple state.

## PHASE 6: Migration, Testing & Verification

### 6.1 Create & Apply Migration
Generate proper migration with all tables, RLS, triggers, functions, indexes.

### 6.2 Seed Initial Data
Categories: Account & Login, Profile, Payments, Payouts, Earnings, Auto DM, Clipping, Technical Issue, Feature Request, Other
Suggested questions for key categories

### 6.3 Test Scenarios
- Creator creates ticket, sees in list
- Admin sees in inbox, replies, changes status
- Real-time works between sessions
- Attachments upload/download securely
- Internal notes hidden from creator
- Permissions enforced (cannot access others' tickets)
- RLS blocks unauthorized access
- Mobile drawer/sheet works correctly
## PHASE 7: Integration Checklist

- [ ] Migration created and reviewed
- [ ] Types added
- [ ] API functions complete
- [ ] Support icon in desktop header
- [ ] Support icon in mobile header
- [ ] Drawer (desktop) + Sheet (mobile) working
- [ ] Creator support panel fully functional
- [ ] Admin support inbox fully functional
- [ ] Real-time sync working
- [ ] Attachments secure (signed URLs, private bucket)
- [ ] RLS policies verified
- [ ] No mock data
- [ ] Follows existing UI patterns
- [ ] Mobile responsive
- [ ] Accessibility considerations
- [ ] All CRUD operations work
- [ ] State updates propagate instantly

## Implementation Notes

- Follow existing codebase patterns exactly
- Use HeroUI v3 components (no raw buttons/inputs)
- Use existing utils (cn, format, etc.)
- Match spacing system (8px-based)
- Use query keys consistently
- All server operations through Supabase with proper auth
- Never expose service role keys
- Validate on server side too
- Use TypeScript strictly

## Next Steps

After approval of this plan, I will:
1. Create the database migration with all tables, RLS, triggers
2. Add TypeScript types
3. Build API layer
4. Implement creator UI (header icons + panel)
5. Implement admin UI
6. Add real-time hooks
7. Test thoroughly
8. Fix any issues

This is a complete, production-ready implementation with zero gaps.
