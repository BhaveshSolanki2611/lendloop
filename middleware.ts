import { clerkMiddleware } from "@clerk/nextjs/server";

// Public landing page "/" remains readable without sign-in;
// all mutations/queries inside Convex enforce auth & RBAC server-side.
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
