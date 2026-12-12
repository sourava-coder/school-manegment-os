# School OS

School OS is a React/Vite application with an Express API and Supabase/PostgreSQL persistence.

## Run locally

**Prerequisites:** Node.js 22.12 or newer.

1. Install dependencies:
   ```powershell
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in the server-side Supabase settings plus `ADMIN_ID` and `ADMIN_PASSWORD`. Admin credentials are read from this file, not created during installation or through an in-app setup screen. To change them later, edit `.env.local` and restart `npm run dev`. Never add a `VITE_` prefix to secret values.
3. In Supabase, open **SQL Editor**, run the complete `supabase/schema.sql` script (including the student ID-card text migration), and wait for it to finish.
4. Start the app:
   ```powershell
   npm run dev
   ```
5. Open `http://localhost:4173`.

Without a database URL the app uses local PGlite for development. Vercel deployments require a hosted PostgreSQL/Supabase database.

To use another local port:
```powershell
$env:PORT="4300"; npm run dev
```

## Deploy to Vercel

### 1. Prepare Supabase

1. Create or open your Supabase project.
2. In **SQL Editor**, run the full `supabase/schema.sql` script. If this is an existing project, run the updated script too; its `ADD COLUMN IF NOT EXISTS` migration adds the student ID-card template and editable-text columns without removing existing records.
3. In **Project Settings → Database → Connection Pooling**, copy the **Transaction** pooler connection string (usually port `6543`). Replace its password with your database password and URL-encode special characters in that password.
4. In **Project Settings → API**, copy the Project URL and the `service_role` key. The service-role key is a server secret; never put it in frontend code or expose it in browser settings.

### 2. Put the project in GitHub

Vercel needs a Git repository for automatic deployments. Create a private GitHub repository, add this project, and push the branch you want to deploy. Do not commit `.env.local`, database passwords, service-role keys, or production administrator passwords.

### 3. Import into Vercel

1. In Vercel, choose **Add New → Project** and import the GitHub repository.
2. Keep the project root at the repository root. `vercel.json` configures the Vite build (`npm run build`, output folder `dist`), sends portal routes to the SPA, and rewrites all `/api/*` paths through the shared Express function.
3. Select Node.js **22.x** or newer (the project requires Node 22.12+).

### 4. Add environment variables

For local development, store these in the ignored `.env.local` file. Vercel does **not** upload or read `.env.local`: add the same production values under **Project Settings → Environment Variables**:

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` key; server-only |
| `SUPABASE_DATABASE_URL` | Supabase Transaction pooler URL |
| `JWT_ACCESS_SECRET` | Stable, random secret (at least 32 characters) for access tokens |
| `JWT_REFRESH_SECRET` | A separate stable, random secret (at least 32 characters) for refresh tokens |
| `ADMIN_ID` or `ADMIN_EMAIL` | Admin sign-in identifier (`ADMIN_ID` takes precedence; environment-only) |
| `ADMIN_PASSWORD` | A new, strong production password (environment-only) |
| `ADMIN_NAME` | Admin display name |
| `APP_URL` | The deployed origin, for example `https://your-project.vercel.app` |

Generate `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` as two different random values; for example, run `node -e "console.log(require('node:crypto').randomBytes(64).toString('hex'))"` twice. Do not share or commit them. Vercel API instances must use the same stable secrets, or tokens issued by one instance will be rejected by another. Changing either secret signs out existing sessions. Do not add quotes around Vercel values. Do not use a production database or production admin password for Preview deployments; use a separate Supabase project and separate credentials, or leave Preview deployments disabled. Admin self-setup and database-password fallback are disabled: if the environment credentials are absent, Admin sign-in is unavailable. For Vercel, update these values in Project Environment Variables and redeploy; `.env.local` is local-only.

### 5. Deploy and verify

1. Click **Deploy** in Vercel. Later pushes to the connected branch deploy automatically.
2. Open `https://your-project.vercel.app/api/health`. A successful response should include `"database":"supabase"`. A `503` means check that `SUPABASE_DATABASE_URL` is set in Vercel, use the Supabase Transaction Pooler URL (port `6543`), run `supabase/schema.sql` in the Supabase SQL Editor, and review the Vercel Function logs.
3. Open the site and sign in with the `ADMIN_EMAIL` and `ADMIN_PASSWORD` values above. If an API request returns Vercel's plain `NOT_FOUND` page, confirm the latest deployment includes the shared `/api/*` rewrite.
4. In **Admin → School Settings → Academic Years**, create an academic year and set it as current before admitting students.
5. In **Admin → Digital ID Card**, preview student-specific card details, replace the supplied portrait artwork, and edit shared card text. Save those changes in that section; they are saved separately from the other school settings. Add student photos and roll numbers during admission; each card uses that student's own details. The Student/Parent portal opens cards from the **ID Card** navigation section, where they can print or save a PDF.

If `/api/health` reports a database error, check the Vercel Function logs, confirm the Supabase pooler URL and schema, then redeploy after changing environment variables. Vercel does not persist local PGlite files, so production must use Supabase/PostgreSQL.

## School settings and student admission

- Payment fields may be left blank until UPI/bank details are configured. Faculty check-in cutoff uses a 24-hour time such as `08:15`.
- The current academic year is created in **Admin → School Settings → Academic Years**. Student admission is disabled until one is set as current.
- Roll number is optional; the system assigns the next available number in the selected section when left blank.
- Faculty IDs can be changed in **Admin → Faculty → Edit**. The new ID is also updated as the faculty login ID and must be unique.
- The supplied 3:4 portrait card artwork is used by default. School Settings lets Admin replace the background image and edit the card's organization/session text, labels, signature caption, and footer contacts while preserving the template layout.
- Student-specific details and photo appear only on that student's generated card. The Student/Parent portal has a separate **ID Card** navigation section with print and PDF export; the dashboard no longer embeds the card.
