"use client";

import { FormEvent, useEffect, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import {
  Wrench,
  BadgeCheck,
  Plus,
  Trash2,
  Shield,
  Clock,
  Check,
  X,
  RotateCcw,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  CATEGORIES,
  CONDITIONS,
  ToolCategory,
  ToolCondition,
  categoryLabel,
  relativeTime,
} from "@/lib/constants";

type Tab = "browse" | "my-listings" | "my-requests" | "incoming" | "admin";

const STATUS_STYLE: Record<string, string> = {
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  approved: "bg-emerald-50 text-emerald-800 border-emerald-200",
  declined: "bg-rose-50 text-rose-800 border-rose-200",
  returned: "bg-slate-100 text-slate-700 border-slate-200",
};

export function Dashboard() {
  const syncUser = useMutation(api.users.syncCurrentUser);
  const me = useQuery(api.users.me);
  const [tab, setTab] = useState<Tab>("browse");
  const [categoryFilter, setCategoryFilter] = useState<ToolCategory | "all">("all");
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);

  // Borrow modal state
  const [borrowToolId, setBorrowToolId] = useState<Id<"tools"> | null>(null);
  const [borrowToolName, setBorrowToolName] = useState("");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() =>
    new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
  );
  const [borrowNote, setBorrowNote] = useState("");

  // Tool creation / edit form state
  const [editingId, setEditingId] = useState<Id<"tools"> | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ToolCategory>("power-tools");
  const [condition, setCondition] = useState<ToolCondition>("good");
  const [description, setDescription] = useState("");
  const [isAvailable, setIsAvailable] = useState(true);

  useEffect(() => {
    void syncUser();
  }, [syncUser]);

  const allTools = useQuery(
    api.tools.listAll,
    categoryFilter === "all" ? {} : { category: categoryFilter }
  );
  const myListings = useQuery(api.tools.listMine);
  const myRequests = useQuery(api.loans.listMyRequests);
  const incoming = useQuery(api.loans.listIncomingRequests);
  const allLoans = useQuery(api.admin.listAllLoans, me?.role === "admin" ? {} : "skip");
  const lenders = useQuery(api.users.listLenders, me?.role === "admin" ? {} : "skip");

  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const removeTool = useMutation(api.tools.remove);
  const requestBorrow = useMutation(api.loans.requestBorrow);
  const updateLoanStatus = useMutation(api.loans.updateStatus);
  const setTrustedLender = useMutation(api.admin.setTrustedLender);

  const flash = (kind: "ok" | "err", msg: string) => {
    setBanner({ kind, msg });
    setTimeout(() => setBanner(null), 4500);
  };

  const resetToolForm = () => {
    setEditingId(null);
    setName("");
    setCategory("power-tools");
    setCondition("good");
    setDescription("");
    setIsAvailable(true);
  };

  const handleSaveTool = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        await updateTool({ toolId: editingId, name, category, condition, description, isAvailable });
        flash("ok", "Listing updated.");
      } else {
        await createTool({ name, category, condition, description });
        flash("ok", "Tool listed on LendLoop.");
      }
      resetToolForm();
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "Could not save tool.");
    }
  };

  const handleBorrowSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!borrowToolId) return;
    try {
      await requestBorrow({ toolId: borrowToolId, startDate, endDate, note: borrowNote });
      setBorrowToolId(null);
      setBorrowNote("");
      flash("ok", "Borrow request sent — notification queued via n8n.");
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "Could not request tool.");
    }
  };

  const handleLoanAction = async (
    loanId: Id<"loans">,
    status: "approved" | "declined" | "returned"
  ) => {
    try {
      await updateLoanStatus({ loanId, status });
      flash("ok", `Loan marked ${status}.`);
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "Action failed.");
    }
  };

  return (
    <div className="min-h-screen bg-sand text-ink">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-pine text-white">
              <Wrench className="h-4 w-4" />
            </span>
            <span className="font-bold tracking-tight">LendLoop</span>
            {me?.role === "admin" && (
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                Admin
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-slate-500 sm:inline">
              {me?.displayName ?? ""}
            </span>
            <UserButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8">
        {banner && (
          <div
            role="status"
            className={`mb-5 rounded-xl border px-4 py-3 text-sm ${
              banner.kind === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            {banner.msg}
          </div>
        )}

        <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-4">
          {[
            { id: "browse", label: "All tools" },
            { id: "my-listings", label: `My listings (${myListings?.length ?? 0})` },
            { id: "my-requests", label: `My requests (${myRequests?.length ?? 0})` },
            { id: "incoming", label: `Incoming requests (${incoming?.length ?? 0})` },
            ...(me?.role === "admin" ? [{ id: "admin", label: "Admin" }] : []),
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as Tab)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
                tab === item.id
                  ? "bg-ink text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:border-slate-300"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* BROWSE */}
        {tab === "browse" && (
          <section className="mt-6">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCategoryFilter("all")}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  categoryFilter === "all"
                    ? "bg-pine text-white"
                    : "bg-white text-slate-600 border border-slate-200"
                }`}
              >
                All
              </button>
              {CATEGORIES.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setCategoryFilter(c.value)}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    categoryFilter === c.value
                      ? "bg-pine text-white"
                      : "bg-white text-slate-600 border border-slate-200"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {allTools?.map((tool) => (
                <div
                  key={tool._id}
                  className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-pine">
                      {categoryLabel(tool.category)}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        tool.isAvailable ? "text-emerald-700" : "text-slate-400"
                      }`}
                    >
                      {tool.isAvailable ? "Available" : "On loan / paused"}
                    </span>
                  </div>
                  <h3 className="mt-3 font-semibold">{tool.name}</h3>
                  <p className="mt-1 flex-1 text-sm text-slate-600">{tool.description}</p>
                  <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      {tool.ownerName}
                      {tool.ownerTrusted && (
                        <span
                          title="Trusted Lender"
                          className="inline-flex items-center gap-0.5 text-pine font-medium"
                        >
                          <BadgeCheck className="h-3.5 w-3.5" /> Trusted
                        </span>
                      )}
                    </span>
                    <span className="capitalize">{tool.condition.replace("-", " ")}</span>
                  </div>
                  {!tool.isOwner && tool.isAvailable && (
                    <button
                      type="button"
                      onClick={() => {
                        setBorrowToolId(tool._id);
                        setBorrowToolName(tool.name);
                      }}
                      className="mt-4 w-full rounded-xl bg-ink py-2 text-sm font-medium text-white hover:bg-slate-800"
                    >
                      Request to borrow
                    </button>
                  )}
                  {me?.role === "admin" && !tool.isOwner && (
                    <button
                      type="button"
                      onClick={() =>
                        void removeTool({ toolId: tool._id }).then(
                          () => flash("ok", "Removed listing (admin)."),
                          (e) => flash("err", e instanceof Error ? e.message : "Delete failed.")
                        )
                      }
                      className="mt-2 inline-flex items-center justify-center gap-1 rounded-xl border border-rose-200 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Admin remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* MY LISTINGS */}
        {tab === "my-listings" && (
          <section className="mt-6 grid gap-6 lg:grid-cols-3">
            <form
              onSubmit={handleSaveTool}
              className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 h-fit"
            >
              <h2 className="font-semibold flex items-center gap-1.5">
                <Plus className="h-4 w-4 text-pine" />
                {editingId ? "Edit listing" : "List a tool"}
              </h2>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tool name (e.g. Bosch Cordless Drill)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ToolCategory)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as ToolCondition)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  {CONDITIONS.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short description, bits/accessories included..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              {editingId && (
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input
                    type="checkbox"
                    checked={isAvailable}
                    onChange={(e) => setIsAvailable(e.target.checked)}
                  />
                  Available for borrowing
                </label>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-pine py-2 text-sm font-medium text-white hover:bg-teal-800"
                >
                  {editingId ? "Save changes" : "Publish tool"}
                </button>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetToolForm}
                    className="rounded-xl border border-slate-200 px-3 text-sm"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <div className="lg:col-span-2 grid gap-3 sm:grid-cols-2 h-fit">
              {myListings?.map((tool) => (
                <div key={tool._id} className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="flex justify-between text-xs">
                    <span className="text-pine font-medium">{categoryLabel(tool.category)}</span>
                    <span className={tool.isAvailable ? "text-emerald-700" : "text-slate-400"}>
                      {tool.isAvailable ? "Available" : "Unavailable"}
                    </span>
                  </div>
                  <h3 className="mt-2 font-semibold">{tool.name}</h3>
                  <p className="mt-1 text-sm text-slate-600">{tool.description}</p>
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(tool._id);
                        setName(tool.name);
                        setCategory(tool.category);
                        setCondition(tool.condition);
                        setDescription(tool.description);
                        setIsAvailable(tool.isAvailable);
                      }}
                      className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium hover:bg-slate-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void removeTool({ toolId: tool._id }).then(
                          () => flash("ok", "Tool deleted."),
                          (e) => flash("err", e instanceof Error ? e.message : "Delete failed.")
                        )
                      }
                      className="rounded-lg border border-rose-200 px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* MY REQUESTS */}
        {tab === "my-requests" && (
          <section className="mt-6 space-y-3">
            {myRequests?.map((loan) => (
              <div key={loan._id} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">{loan.toolName}</h3>
                    <p className="text-xs text-slate-500">
                      From {loan.lenderName} · {loan.startDate} to {loan.endDate}
                    </p>
                  </div>
                  <span className={`rounded-full border px-3 py-0.5 text-xs font-medium capitalize ${STATUS_STYLE[loan.status]}`}>
                    {loan.status}
                  </span>
                </div>
                {loan.recentActivity.length > 0 && (
                  <div className="mt-3 space-y-1 border-t border-slate-100 pt-3">
                    {loan.recentActivity.map((ev, i) => (
                      <p key={i} className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Clock className="h-3 w-3 text-pine" />
                        {ev.summary} · {relativeTime(ev.createdAt)}
                      </p>
                    ))}
                  </div>
                )}
                {loan.status === "approved" && (
                  <button
                    type="button"
                    onClick={() => void handleLoanAction(loan._id, "returned")}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Mark returned
                  </button>
                )}
              </div>
            ))}
          </section>
        )}

        {/* INCOMING REQUESTS */}
        {tab === "incoming" && (
          <section className="mt-6 space-y-3">
            {incoming?.map((loan) => (
              <div key={loan._id} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">{loan.toolName}</h3>
                    <p className="text-xs text-slate-500">
                      Requested by {loan.borrowerName} · {loan.startDate} to {loan.endDate}
                    </p>
                    {loan.note && <p className="mt-1 text-sm text-slate-600">&ldquo;{loan.note}&rdquo;</p>}
                  </div>
                  <span className={`rounded-full border px-3 py-0.5 text-xs font-medium capitalize ${STATUS_STYLE[loan.status]}`}>
                    {loan.status}
                  </span>
                </div>
                {loan.recentActivity.length > 0 && (
                  <div className="mt-3 space-y-1 border-t border-slate-100 pt-3">
                    {loan.recentActivity.map((ev, i) => (
                      <p key={i} className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Clock className="h-3 w-3 text-pine" />
                        {ev.summary} · {relativeTime(ev.createdAt)}
                      </p>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {loan.status === "pending" && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleLoanAction(loan._id, "approved")}
                        className="inline-flex items-center gap-1 rounded-lg bg-pine px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleLoanAction(loan._id, "declined")}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        <X className="h-3.5 w-3.5" /> Decline
                      </button>
                    </>
                  )}
                  {loan.status === "approved" && (
                    <button
                      type="button"
                      onClick={() => void handleLoanAction(loan._id, "returned")}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Mark returned
                    </button>
                  )}
                </div>
              </div>
            ))}
          </section>
        )}

        {/* ADMIN */}
        {tab === "admin" && me?.role === "admin" && (
          <section className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold flex items-center gap-1.5">
                <Shield className="h-4 w-4 text-indigo-600" /> Lenders &amp; Trusted Status
              </h2>
              <div className="mt-3 divide-y divide-slate-100">
                {lenders?.map((u) => (
                  <div key={u._id} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="flex items-center gap-1.5">
                      {u.displayName}
                      {u.isTrustedLender && <BadgeCheck className="h-4 w-4 text-pine" />}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void setTrustedLender({
                          userId: u._id,
                          isTrusted: !u.isTrustedLender,
                        }).then(() => flash("ok", "Updated trusted status."))
                      }
                      className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium hover:bg-slate-50"
                    >
                      {u.isTrustedLender ? "Remove badge" : "Mark Trusted Lender"}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold">All Loans ({allLoans?.length ?? 0})</h2>
              <div className="mt-3 space-y-2">
                {allLoans?.map((loan) => (
                  <div key={loan._id} className="rounded-xl border border-slate-100 p-3 text-xs">
                    <div className="flex justify-between font-medium">
                      <span>{loan.toolName}</span>
                      <span className="capitalize">{loan.status}</span>
                    </div>
                    <p className="mt-0.5 text-slate-500">
                      {loan.lenderName} → {loan.borrowerName} · {loan.startDate} to {loan.endDate} · reminders: {loan.reminderCount}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* BORROW MODAL */}
      {borrowToolId && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleBorrowSubmit}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-3"
          >
            <h3 className="text-lg font-semibold">Request {borrowToolName}</h3>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-slate-600">
                Start date
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
              <label className="text-xs text-slate-600">
                Return date
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </label>
            </div>
            <textarea
              rows={2}
              value={borrowNote}
              onChange={(e) => setBorrowNote(e.target.value)}
              placeholder="Optional pickup note..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBorrowToolId(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-pine px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
              >
                Send request
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
