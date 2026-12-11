# School OS

School OS is a React/Vite application with an Express API and Supabase/PostgreSQL persistence.

## Run locally

**Prerequisites:** Node.js 22.12 or newer.

1. Install dependencies:
   ```powershell
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in the server-side Supabase and administrator settings. Never add a `VITE_` prefix to secret values.
3. In Supabase, open **SQL Editor**, run the complete `supabase/schema.sql` script, and wait for it to finish.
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
2. In **SQL Editor**, run the full `supabase/schema.sql` script. If this is an existing project, run the updated script too; its `ADD COLUMN IF NOT EXISTS` migration adds the student ID-card template column without removing existing records.
3. In **Project Settings → Database → Connection Pooling**, copy the **Transaction** pooler connection string (usually port `6543`). Replace its password with your database password and URL-encode special characters in that password.
4. In **Project Settings → API**, copy the Project URL and the `service_role` key. The service-role key is a server secret; never put it in frontend code or expose it in browser settings.

### 2. Put the project in GitHub

Vercel needs a Git repository for automatic deployments. Create a private GitHub repository, add this project, and push the branch you want to deploy. Do not commit `.env.local`, database passwords, service-role keys, or production administrator passwords.

### 3. Import into Vercel

1. In Vercel, choose **Add New → Project** and import the GitHub repository.
2. Keep the project root at the repository root. `vercel.json` configures the Vite build (`npm run build`, output folder `dist`) and sends portal routes to the SPA while keeping `/api/*` on the Express function.
3. Select Node.js **22.x** or newer (the project requires Node 22.12+).

### 4. Add environment variables

In **Project Settings → Environment Variables**, add these for **Production**:

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` key; server-only |
| `SUPABASE_DATABASE_URL` | Supabase Transaction pooler URL |
| `ADMIN_EMAIL` | Admin sign-in email |
| `ADMIN_PASSWORD` | A new, strong production password |
| `ADMIN_NAME` | Admin display name |
| `APP_URL` | The deployed origin, for example `https://your-project.vercel.app` |

Do not add quotes around Vercel values. Do not use a production database or production admin password for Preview deployments; use a separate Supabase project and separate credentials, or leave Preview deployments disabled.

### 5. Deploy and verify

1. Click **Deploy** in Vercel. Later pushes to the connected branch deploy automatically.
2. Open `https://your-project.vercel.app/api/health`. A successful response should include `"database":"supabase"`.
3. Open the site and sign in with the `ADMIN_EMAIL` and `ADMIN_PASSWORD` values above.
4. In **Admin → School Settings → Academic Years**, create an academic year and set it as current before admitting students.
5. In **School Settings**, upload the shared student ID-card image. On **Students → New Student Admission**, optionally add each student's photo and roll number. The generated card appears in the Admin student list and Student/Parent dashboard.

If `/api/health` reports a database error, check the Vercel Function logs, confirm the Supabase pooler URL and schema, then redeploy after changing environment variables. Vercel does not persist local PGlite files, so production must use Supabase/PostgreSQL.

## School settings and student admission

- Payment fields may be left blank until UPI/bank details are configured. Faculty check-in cutoff uses a 24-hour time such as `08:15`.
- The current academic year is created in **Admin → School Settings → Academic Years**. Student admission is disabled until one is set as current.
- Roll number is optional; the system assigns the next available number in the selected section when left blank.
- Faculty IDs can be changed in **Admin → Faculty → Edit**. The new ID is also updated as the faculty login ID and must be unique.
- Upload one card design in School Settings. The app overlays each student's details and optional admission photo; use an image with clear space for those fields.
