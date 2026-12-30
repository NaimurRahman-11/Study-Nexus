# StudyNexus — Cross-Subject AI Study Assistant (\$0 Free Tier)

A personal, mobile-friendly web app for government job exam preparation (BCS, Bank, Primary, etc.) across **10 subjects**. Upload screenshots, phone photos, or small chapter PDFs in **Bengali (বাংলা) and English**, and StudyNexus extracts atomic facts with exact **book name + page number** citations, automatically links related concepts across subjects (e.g., *Charyapad → Nepal → Pala Dynasty* connecting *Bengali Literature* and *Bangladesh Affairs*), and shows everything together in **Revision Mode** and an **Interactive Knowledge Graph**.

## 100% Free Stack (\$0)
- **Hosting & API:** Vercel Hobby (\$0)
- **Database + Vectors + Storage + Auth:** Supabase Free Tier (\$0 — 500 MB DB with `pgvector`, 1 GB Storage)
- **AI OCR, Linking & Embeddings:** Google Gemini API via Google AI Studio Free Tier (\$0 — `gemini-3.5-flash-lite` + `gemini-embedding-001` at 768 dims)

## Quick Setup (5 minutes)

### 1. Create a Free Supabase Project
1. Go to [supabase.com](https://supabase.com/dashboard) and create a new **Free** project.
2. Open **SQL Editor → New Query**, paste the contents of [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql), and click **Run**.
   - This enables `pgvector`, creates all tables, RLS security policies, vector matching RPCs, and the private `study-sources` storage bucket.
3. Optional (recommended for personal apps): In **Authentication → Providers → Email**, disable "Confirm email" so you can log in immediately after creating your account.
4. Copy your **Project URL** and **Anon Key** from **Project Settings → API**.

### 2. Get a Free Gemini API Key
1. Go to [Google AI Studio](https://aistudio.google.com/apikey) and create a free API key (no credit card required).

### 3. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your values:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash
GEMINI_EMBED_MODEL=gemini-embedding-001
NEXT_PUBLIC_ALLOW_SIGNUP=true
```

### 4. Run Locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000`, create your personal account, and your 10 standard BCS subjects will be seeded automatically!

### 5. Deploy Free on Vercel Hobby (PC + Phone Access)
1. Push this repo to a private GitHub repository.
2. Import it into [Vercel](https://vercel.com/new) (Hobby plan — \$0).
3. Add the same environment variables in Vercel Project Settings.
4. Once you create your account on the live URL, set `NEXT_PUBLIC_ALLOW_SIGNUP=false` and redeploy so nobody else can register.
5. On your phone browser, use **"Add to Home Screen"** for an app-like experience!

## Verify Logic
```bash
node --experimental-strip-types --test tests/core.test.ts
npm run lint
npm run build
```

## Free-Tier Notes
- **Privacy:** Google AI Studio's free tier may use prompts/images to improve Google models. Ideal for published textbooks; avoid uploading private personal IDs.
- **Inactivity Pause:** Free Supabase projects auto-pause after 7 days with zero traffic (restore in 1 click from the Supabase dashboard).
- **Storage Efficiency:** Phone photos are compressed client-side (max 1600px WebP/JPEG) and uploaded directly to Supabase Storage (bypassing Vercel's 4.5 MB limit). Embeddings use 768 dims (`vector(768)`) to save 75% DB space.
