[🇧🇷 Ler em Português](README.md)

# darkJAM

Frontend for an anime streaming platform. Built with Next.js 16 using the App Router, with a custom video player, admin panel, and full watch history tracking.

> **Status:** project paused since December 2026. The code is functional
> (tested locally in Termux with the backend on `localhost:8080`); this README
> describes the current state of the code.

## Tech stack

- **Next.js 16** (App Router)
- **React 19** + **TypeScript**
- **Tailwind CSS 4** + CSS variables for theming
- **Axios** for API requests with automatic JWT injection
- **js-cookie** for token storage
- **`src/proxy.ts`** for edge-level route protection

## Requirements

- Node.js 18+
- npm, yarn, or pnpm
- A running instance of [anime-api](https://github.com/WirkLichKeit1/java-animes-manager) (the backend)

## Environment variables

Create a `.env.local` file in the project root (see `.env.example` for the full list):

```env
# Used server-side only — by Route Handlers, Server Components and rewrites
# Never bundled into the client
API_URL=http://localhost:8080

# Used client-side by Axios (lib/api.ts) and to build subtitle URLs
NEXT_PUBLIC_API_URL=http://localhost:8080

# Disables Next.js image optimization — only in environments without native sharp
# (e.g. Termux/Android). On Vercel leave it commented to keep optimization.
# NEXT_IMAGE_UNOPTIMIZED=1
```

In development, `API_URL` and `NEXT_PUBLIC_API_URL` point to the same address. In production on Vercel, add both as Environment Variables in the project settings. `API_URL` is never exposed to the browser.

There are no Cloudinary variables anymore: the project has not used Cloudinary
since the December 2026 resumption (uploads and images use the backend's local
storage).

## Running locally

```bash
npm install
npm run dev
```

The application will be available at `http://localhost:3000`.

### On Termux (Android/ARM64)

Turbopack does not support Android/ARM64 — use Webpack, and disable image
optimization (`sharp` has no native binary for ARM64 and the `/_next/image`
optimizer returns 500):

```bash
NEXT_IMAGE_UNOPTIMIZED=1 npx next dev --webpack
```

For a production build on Termux: `npx next build --webpack`.

## Building for production

```bash
npm run build
npm run start
```

## Project structure

```
src/
├── app/
│   ├── (admin)/admin/        # Admin panel
│   │   ├── layout.tsx        # Auth guard — validates the JWT server-side (exp + role)
│   │   ├── AdminShell.tsx    # Sidebar and layout shell (client component)
│   │   ├── page.tsx          # Dashboard with stats
│   │   ├── animes/           # Anime CRUD
│   │   │   ├── page.tsx
│   │   │   ├── new/page.tsx
│   │   │   └── [id]/
│   │   │       ├── edit/page.tsx
│   │   │       └── episodes/
│   │   │           ├── EpisodeForm.tsx  # Form with FormData upload
│   │   │           ├── new/page.tsx
│   │   │           └── [epId]/edit/page.tsx
│   │   └── episodes/page.tsx # Global episode list
│   ├── (auth)/               # Login and registration pages
│   ├── (main)/               # Public-facing pages
│   │   ├── animes/           # Anime listing, detail, and watch pages
│   │   ├── favorites/        # User favorites
│   │   └── history/          # Watch history
│   └── api/
│       └── stream/[episodeId]/
│           └── route.ts      # Server-side proxy for video streaming
├── components/
│   ├── anime/                # AnimeCard, AnimeFilters
│   ├── layout/               # Navbar, Footer
│   ├── player/               # VideoPlayer (controls + settings menu)
│   └── ui/                   # Button, Input, Badge, Skeleton
├── lib/
│   ├── api.ts                # Axios instance and typed API functions
│   ├── auth.ts               # Cookie-based token storage
│   ├── images.ts             # Normalization of image URLs from the API
│   └── hooks/
│       ├── useAuth.ts        # Login, register, logout
│       └── useWatchProgress.ts # Periodic saving + keepalive fetch on unload
├── proxy.ts                  # Edge middleware for route protection
└── types/
    └── api.ts                # TypeScript types for all API contracts
```

## Authentication flow

After login, the JWT is stored in a cookie via `js-cookie`.

> **Note — the token is NOT httpOnly.** The cookie is readable by JavaScript, so a successful XSS attack could steal the token. The future mitigation is a server-side login Route Handler that sets the token in an `httpOnly` cookie (with `SameSite` and `Secure`). Until then, defense depends on the app having no XSS (never rendering unsanitized HTML, keeping dependencies updated).

The `proxy.ts` middleware runs at the edge and redirects unauthenticated requests to `/login` based on cookie presence.

Admin route protection happens at two levels:

1. **`proxy.ts`** — fast cookie check at the edge; redirects if no token is found
2. **`src/app/(admin)/admin/layout.tsx`** — Server Component that decodes the JWT payload server-side, checks expiration (`exp`) and role, and calls `redirect()` before rendering anything if the check fails. It does **not** trust the `user` cookie (client-set JSON, easily forged). The role is normalized to accept both `ADMIN` and `ROLE_ADMIN` (the backend stores the Spring authority in the JWT `role` claim).

This ensures that even if someone manually crafts a `user` cookie with the `ADMIN` role, the layout will catch it on the server before any admin UI is sent to the client.

> **The layout check is UX only.** Real security stays in the backend: every admin endpoint must validate the JWT (signature + role) server-side, since nothing running or validated in the frontend is trustworthy.

## Images (local storage)

Images (covers, banners, thumbnails) live in the backend's local storage, which
serves them under `/images/**`. The backend returns relative paths (e.g.
`images/abc.jpg`) in the `coverImageUrl`, `bannerImageUrl` and `thumbnailUrl`
fields; the `resolveImageUrl` helper (`src/lib/images.ts`) normalizes those
paths for Next.js `<Image>`.

`next.config.ts` rewrites `/images/:path*` to the backend (`API_URL`), so
images resolve on the frontend origin. The `remotePatterns` include
`localhost:8080` and `*.onrender.com`, and keep `res.cloudinary.com` only for
compatibility with old data that still has Cloudinary URLs (the project used
Cloudinary until March 2026).

In environments without native `sharp` (Termux/Android), Next.js image
optimization does not work — set `NEXT_IMAGE_UNOPTIMIZED=1` to serve images
as-is (see "On Termux" above). On Vercel, optimization stays enabled.

## Video upload

Video upload is `multipart/form-data` straight to the backend — no Cloudinary
and no third-party widget:

1. Admin fills the episode form and picks the video file
2. The episode is saved to the database
3. The frontend sends the file with `episodeApi.uploadVideo` (`POST /api/animes/{animeId}/episodes/{id}/video`, field `file`)
4. The backend saves the file to local storage and marks the episode as `READY`
5. At upload time, the backend extracts embedded subtitles (ffmpeg → WebVTT) when present

Thumbnail upload follows the same pattern (`POST .../episodes/{id}/thumbnail`).
The backend multipart limit is 2 GB. New episodes start as drafts
(`published: false`); the admin anime edit page also lists drafts (paged
endpoint).

## Video streaming

Videos are not fetched directly from the backend by the browser. Instead, the player points its `src` to `/api/stream/[episodeId]`, which is a Next.js Route Handler that:

1. Reads the JWT from the server-side cookie
2. Forwards the request to the backend with an `Authorization` header
3. Passes through `Range` headers for seek support
4. Streams the response body directly without buffering it in memory

The reason for the proxy is technical: the browser `<video>` element cannot send an `Authorization` header, so the Route Handler injects the token server-side and keeps the token out of the video URL. **This does not mean the JWT is outside client-side JavaScript** — the token is stored with `js-cookie` and is therefore readable by JS (see the authentication section). Removing this proxy in favor of direct playback from a storage URL is described in [`REDESIGN.md`](REDESIGN.md).

The backend streams the file from local storage with `Range` support and counts
a view only at the start of playback.

## Video player

The `VideoPlayer` (`src/components/player/VideoPlayer.tsx`) is custom-built:

- Controls: play/pause, progress bar (with buffered range), volume, ±10 s skip, fullscreen, auto-hiding controls, keyboard shortcuts (space, arrows, `f`, `m`), loading spinner, and retry without reloading the page
- **Settings menu (⚙️)** with three sections:
  - **Audio** — switches the embedded audio track (e.g. MKV files with multiple tracks) via the browser's `video.audioTracks` API (Chrome/Edge/Safari; the API does not exist in Firefox, so the section is hidden there)
  - **Subtitles** — lists subtitles extracted by the backend at upload time (WebVTT, via `GET /api/animes/{animeId}/episodes/{id}/subtitles`), with a "Disabled" option. Episodes uploaded before subtitle extraction was added only get subtitles if re-uploaded
  - **Playback speed** — 0.5x, 0.75x, 1x, 1.25x, 1.5x, 2x
- On mobile, the menu scrolls internally and has 44 px touch targets; the volume slider is hidden (the device has a physical volume button)

## Watch progress

The `useWatchProgress` hook saves playback progress to the backend every 10 seconds. When the user navigates away or closes the tab, a final save is sent using `fetch` with `keepalive: true` and an `Authorization: Bearer <token>` header, so the request completes even as the page unloads. (The previous version used `navigator.sendBeacon`, which cannot send the `Authorization` header — the final save failed with 401.)

Progress is only saved for authenticated users. Unauthenticated playback works but progress is not persisted.

## Admin panel

Accessible at `/admin`. Only users with the `ADMIN` role can access it.

Features:
- Dashboard with anime and status counts
- Anime CRUD with cover and banner image upload
- Episode CRUD with video upload (multipart) and thumbnail upload
- Global episode list at `/admin/episodes` (`/admin/episodios` redirects there)
- Video status tracking (Processing / Ready / Error)
- Draft and published states for episodes
- Responsive layout: on mobile the sidebar becomes a horizontal top nav and grids stack

## Deployment (Vercel)

1. Connect the repository to a Vercel project
2. Add environment variables in **Settings → Environment Variables**:
   - `API_URL` — backend URL (e.g. `https://your-backend.onrender.com`)
   - `NEXT_PUBLIC_API_URL` — same value, exposed to the browser for Axios
3. Deploy

The `proxy.ts` file is automatically picked up by Next.js 16 as the edge middleware entry point.

## CI

The `.github/workflows/frontend.yml` workflow runs on push and PR to `main`:
`npm ci`, `npm run lint` and `npm run build` (Node 20, ubuntu).

## Linting

```bash
npm run lint
```

ESLint is configured with `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript`.
