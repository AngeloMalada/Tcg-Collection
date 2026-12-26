import { clerkMiddleware } from '@clerk/nextjs/server'

/** Keeps the session of whoever is signed in fresh, for `auth()` in lib/api.ts. Which pages need one is up to them. */
export default clerkMiddleware({ signInUrl: '/app/login' })

// The app and what people share, but not the landing page: nobody signs in there.
export const config = { matcher: ['/app/:path*', '/lists/:path*', '/decks/:path*', '/people/:path*'] }
