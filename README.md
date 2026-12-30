# FeeTrack

**Track every student's fees, dues and receipts in one place.**

FeeTrack is a focused, multi-tenant SaaS application built for Indian tuition centres and small coaching institutes (30–150 students) with INR paise-accurate accounting, English & Tamil support, digital PDF receipts, and WhatsApp click-to-chat reminders.

## Tech Stack

- **Framework**: Next.js 16 (App Router, React 19, TypeScript)
- **Styling & UI**: Tailwind CSS v4, shadcn/ui (`base-nova`), Lucide React
- **Validation**: Zod
- **Backend / Auth / DB**: Supabase (`@supabase/ssr`, `@supabase/supabase-js`, PostgreSQL + RLS)
- **Locale & Currency Defaults**: `en` / `ta` (`Noto Sans Tamil`), `INR` (stored in integer paise), `Asia/Kolkata`

## Local Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` (PowerShell):

   ```powershell
   Copy-Item .env.example .env.local
   ```

3. Fill in your Supabase credentials in `.env.local`:

   - `NEXT_PUBLIC_SUPABASE_URL`: Supabase Dashboard → Project Settings → API → Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Supabase Dashboard → Project Settings → API → `anon` `public` key
   - `SUPABASE_SERVICE_ROLE_KEY`: Supabase Dashboard → Project Settings → API → `service_role` secret key (server-only; never expose in browser code)
   - `NEXT_PUBLIC_APP_URL`: `http://localhost:3000` for local development

4. Run the development server:

   ```bash
   npm run dev
   ```

5. Run verification checks:

   ```bash
   npm run typecheck
   npm run lint
   npm run build
   ```

## Milestone Progress

- [x] **Milestone 1**: Project foundation (Next.js 16, TypeScript, Tailwind CSS v4, shadcn/ui, Supabase client/server/proxy setup, `.env.example`, layout shell, public landing page, `/api/health`)
- [x] **Milestone 2**: Authentication and institute onboarding (register, login, forgot/reset password, `/auth/callback`, logout, `/onboarding`, protected `/dashboard` shell, `supabase/migrations/202612290001_milestone2_auth_onboarding.sql`)
- [x] **Milestone 3**: Core database schema, multi-tenant RLS, RBAC, student/batch/fee foundations, and row-locked subscription student-limit enforcement (`supabase/migrations/202612290003_milestone3_core_business_tables.sql`)
- [ ] **Milestone 4**: Students and batches management + CSV import/export
- [ ] **Milestone 5**: Fees and payments (recurring generation, partial payments, reversals)
- [ ] **Milestone 6**: PDF receipts and English/Tamil WhatsApp click-to-chat reminders
- [ ] **Milestone 7**: Dashboard statistics, charts, and financial reports
- [ ] **Milestone 8**: Subscription plans, limit enforcement, final QA, and deployment prep
