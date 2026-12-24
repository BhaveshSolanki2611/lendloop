"use client";

import { SignInButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { Wrench, ShieldCheck, Clock3 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { categoryLabel } from "@/lib/constants";

export function PublicBoard() {
  // Data-minimized public query: exposes ONLY _id, name, and category.
  const tools = useQuery(api.tools.listPublicAvailable);

  return (
    <div className="min-h-screen bg-sand text-ink">
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-pine text-white">
              <Wrench className="h-4 w-4" />
            </span>
            <span className="text-lg font-bold tracking-tight">LendLoop</span>
          </div>
          <SignInButton mode="modal">
            <button
              type="button"
              className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
            >
              Sign in to lend or borrow
            </button>
          </SignInButton>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-14">
        <section className="max-w-2xl">
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            Borrow what you need.
            <br />
            Lend what you don&apos;t.
          </h1>
          <p className="mt-4 text-base text-slate-600">
            A lightweight neighborhood tool board. Browse currently available
            tools below — sign in to view condition details, list your own
            tools, or send a borrow request.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-4">
            <SignInButton mode="modal">
              <button
                type="button"
                className="rounded-full bg-pine px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800"
              >
                Sign in to lend or borrow
              </button>
            </SignInButton>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-pine" />
                Zero owner PII shown publicly
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock3 className="h-3.5 w-3.5 text-pine" />
                Automated reminders
              </span>
            </div>
          </div>
        </section>

        <section className="mt-14">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">Available tools</h2>
            <span className="text-xs text-slate-500">
              {tools === undefined
                ? "Loading..."
                : `${tools.length} available right now`}
            </span>
          </div>

          {tools === undefined ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white"
                />
              ))}
            </div>
          ) : tools.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No tools listed yet. Sign in to share the first tool with your
              neighbors.
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tools.map((tool) => (
                <div
                  key={tool._id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-slate-300"
                >
                  <span className="inline-block rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-pine">
                    {categoryLabel(tool.category)}
                  </span>
                  <h3 className="mt-2 font-semibold text-ink">{tool.name}</h3>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
