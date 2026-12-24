"use client";

import { SignedIn, SignedOut } from "@clerk/nextjs";
import { PublicBoard } from "@/components/PublicBoard";
import { Dashboard } from "@/components/Dashboard";

export default function HomePage() {
  return (
    <>
      <SignedOut>
        <PublicBoard />
      </SignedOut>
      <SignedIn>
        <Dashboard />
      </SignedIn>
    </>
  );
}
