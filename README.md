# Techneed Project Command Center

Custom Trello-style project management dashboard for Techneed LLC, built with Next.js and prepared for Supabase Auth, Postgres, RLS, and owner-managed employee access.

## What is included

- Boards, lists, cards, labels, members, comments, attachments, due dates, checklists, activity, estimates, filters, and drag movement.
- Board, table, calendar, and workload views.
- Owner panel for creating employee credentials, assigning roles, selecting board access, and setting permissions.
- Secure API route at `/api/employees` that uses Supabase Admin Auth from the server only.
- Supabase schema with organizations, profiles, members, boards, cards, checklists, comments, attachments, automation rules, and RLS policies.
- Techneed-branded UI using the public website direction: clean agency look, black and white foundation, bright green accent, and a compact operations-first layout.

## Run locally

```bash
npm install
npm run dev
```

Then open `http://localhost:3000`.

If PowerShell blocks `npm`, run the commands from Command Prompt or use the direct Node npm entrypoint:

```powershell
& 'C:\Program Files\nodejs\node.exe' 'C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js' install
& 'C:\Program Files\nodejs\node.exe' 'C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js' run dev
```

## Supabase setup

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the Supabase SQL editor.
3. Copy `.env.example` to `.env.local`.
4. Add:

```bash
NEXT_PUBLIC_SUPABASE_URL=your-project-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

The service role key must stay server-side. It is only read by the employee creation API route.

## Employee credentials

The owner credential route requires an authenticated owner or admin session:

```http
POST /api/employees
Authorization: Bearer <supabase-user-access-token>
Content-Type: application/json
```

Body:

```json
{
  "organizationId": "org-id",
  "fullName": "Employee Name",
  "email": "employee@techneedllc.com",
  "password": "temporary-password",
  "role": "member",
  "department": "Delivery",
  "boardIds": ["board-id"],
  "permissions": ["moveCards", "editCards"]
}
```

## Recommended next approvals

- Supabase Realtime for live multi-user board updates.
- Supabase Storage for card attachments.
- Resend or SendGrid for branded employee credential emails.
- dnd-kit for production-grade accessible drag and drop.
