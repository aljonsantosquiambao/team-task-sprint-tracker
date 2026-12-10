
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ListTodo,
  Users,
  FileText,
  LogOut,
  UserRound,
  History,
  Search,
  Plus,
  Eye,
  Pencil,
  Download,
  Copy,
  Trash2,
  Lock,
  Loader2,
  CheckCircle,
  X,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { reportHistoryService } from "@/services/reportHistoryService";

import type {
  ReportHistory,
  ReportHistoryList,
  ReportHistoryStatus,
  ReportHistorySummary,
  ReportHistoryUpdate,
} from "@/types/reportHistory";

const PAGE_SIZE = 10;

const navClass =
  "flex w-full items-center gap-3 rounded-lg px-4 py-3 text-slate-600 transition hover:bg-slate-50 hover:text-blue-700";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

const primaryClass =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50";

function formatDate(value: string | null) {
  if (!value) return "—";

  return new Intl.DateTimeFormat("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Manila",
  }).format(
    new Date(
      value.length === 10
        ? `${value}T00:00:00+08:00`
        : value
    )
  );
}

function getErrorMessage(error: unknown) {
  if (typeof error === "object" && error !== null) {
    const response = (
      error as {
        response?: {
          data?: { detail?: unknown };
        };
      }
    ).response;

    if (typeof response?.data?.detail === "string") {
      return response.data.detail;
    }
  }

  return "The operation could not be completed. Please try again.";
}

function StatusBadge({
  status,
}: {
  status: ReportHistoryStatus;
}) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
        status === "FINALIZED"
          ? "bg-emerald-100 text-emerald-700"
          : "bg-amber-100 text-amber-700"
      }`}
    >
      {status}
    </span>
  );
}

export default function ReportHistoryPage() {
  const router = useRouter();

  const {
    user,
    isLoading,
    isAuthenticated,
    logout,
  } = useAuth();

  const [data, setData] = useState<ReportHistoryList>({
    total: 0,
    total_drafts: 0,
    total_finalized: 0,
    reports: [],
  });

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<
    ReportHistoryStatus | ""
  >("");

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(0);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [selectedReport, setSelectedReport] =
    useState<ReportHistory | null>(null);

  const [editing, setEditing] = useState(false);

  const [form, setForm] =
    useState<ReportHistoryUpdate | null>(null);

  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/");
    }
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    if (isLoading || !isAuthenticated) return;

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      if (cancelled) return;

      if (
        startDate &&
        endDate &&
        startDate > endDate
      ) {
        setError(
          "End date must not be earlier than start date."
        );
        setLoading(false);
        return;
      }

      setLoading(true);
      setError("");

      try {
        const result =
          await reportHistoryService.getReports({
            search: search.trim() || undefined,
            status: status || undefined,
            start_date: startDate || undefined,
            end_date: endDate || undefined,
            skip: page * PAGE_SIZE,
            limit: PAGE_SIZE,
          });

        if (!cancelled) {
          if (page > 0 && page * PAGE_SIZE >= result.total) {
            setPage(
              Math.max(
                0,
                Math.ceil(result.total / PAGE_SIZE) - 1
              )
            );
          } else {
            setData(result);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    isLoading,
    isAuthenticated,
    user?.id,
    search,
    status,
    startDate,
    endDate,
    page,
    refreshKey,
  ]);

  const refresh = useCallback(() => {
    setRefreshKey((previous) => previous + 1);
  }, []);

  function clearMessages() {
    setError("");
    setSuccess("");
  }

  function resetFilters() {
    setSearch("");
    setStatus("");
    setStartDate("");
    setEndDate("");
    setPage(0);
  }

  function closeModal() {
    if (busy) return;

    setSelectedReport(null);
    setEditing(false);
    setForm(null);
  }

  async function openReport(
    reportId: string,
    edit = false
  ) {
    setBusy(true);
    clearMessages();

    try {
      const report =
        await reportHistoryService.getReport(reportId);

      setSelectedReport(report);

      const canEdit =
        edit && report.status === "DRAFT";

      setEditing(canEdit);

      setForm({
        start_date: report.start_date,
        end_date: report.end_date,
        position: report.position,
        office: report.office,
        division: report.division,
        approver_name: report.approver_name,
        approver_position: report.approver_position,
        submitted_date: report.submitted_date,
        approved_date: report.approved_date,
        accomplishments: [...report.items]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((item) => item.description),
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    if (!selectedReport || !form) return;

    clearMessages();

    if (
      !form.start_date ||
      !form.end_date ||
      form.end_date < form.start_date
    ) {
      setError("Please enter a valid reporting period.");
      return;
    }

    if (
      form.submitted_date &&
      form.approved_date &&
      form.approved_date < form.submitted_date
    ) {
      setError(
        "Approved date must not be earlier than submitted date."
      );
      return;
    }

    const accomplishments = form.accomplishments
      .map((item) => item.trim())
      .filter(Boolean);

    setBusy(true);

    try {
      const updated =
        await reportHistoryService.updateReport(
          selectedReport.id,
          {
            ...form,
            position: form.position?.trim() || null,
            office: form.office?.trim() || null,
            division: form.division?.trim() || null,
            approver_name:
              form.approver_name?.trim() || null,
            approver_position:
              form.approver_position?.trim() || null,
            submitted_date:
              form.submitted_date || null,
            approved_date:
              form.approved_date || null,
            accomplishments,
          }
        );

      setSelectedReport(updated);
      setEditing(false);
      setForm(null);
      setSuccess("Draft report updated successfully.");
      refresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function finalizeReport(reportId: string) {
    if (
      !window.confirm(
        "Finalize this report? It can no longer be edited or deleted."
      )
    ) {
      return;
    }

    setBusy(true);
    clearMessages();

    try {
      const report =
        await reportHistoryService.finalizeReport(
          reportId
        );

      setSelectedReport((previous) =>
        previous?.id === reportId
          ? report
          : previous
      );

      setEditing(false);
      setSuccess("Report finalized successfully.");
      refresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function duplicateReport(reportId: string) {
    if (
      !window.confirm(
        "Create a new editable copy of this report?"
      )
    ) {
      return;
    }

    setBusy(true);
    clearMessages();

    try {
      await reportHistoryService.duplicateReport(
        reportId
      );

      resetFilters();
      setSelectedReport(null);
      setEditing(false);
      setForm(null);
      setSuccess("Report duplicated successfully.");
      refresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function deleteReport(reportId: string) {
    if (
      !window.confirm(
        "Permanently delete this draft report?"
      )
    ) {
      return;
    }

    setBusy(true);
    clearMessages();

    try {
      await reportHistoryService.deleteReport(
        reportId
      );

      setSelectedReport(null);
      setEditing(false);
      setForm(null);
      setSuccess("Draft report deleted successfully.");
      refresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function downloadReport(
    report: ReportHistorySummary | ReportHistory
  ) {
    setBusy(true);
    clearMessages();

    try {
      await reportHistoryService.downloadReport(
        report.id,
        report.start_date,
        report.end_date
      );

      setSuccess("PDF download started.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function updateAccomplishment(
    index: number,
    value: string
  ) {
    setForm((previous) =>
      previous
        ? {
            ...previous,
            accomplishments:
              previous.accomplishments.map(
                (item, itemIndex) =>
                  itemIndex === index ? value : item
              ),
          }
        : previous
    );
  }

  function addAccomplishment() {
    setForm((previous) =>
      previous &&
      previous.accomplishments.length < 500
        ? {
            ...previous,
            accomplishments: [
              ...previous.accomplishments,
              "",
            ],
          }
        : previous
    );
  }

  function removeAccomplishment(index: number) {
    setForm((previous) =>
      previous
        ? {
            ...previous,
            accomplishments:
              previous.accomplishments.filter(
                (_, itemIndex) =>
                  itemIndex !== index
              ),
          }
        : previous
    );
  }

  const totalPages = Math.max(
    1,
    Math.ceil(data.total / PAGE_SIZE)
  );

  if (isLoading || !isAuthenticated || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-slate-200 bg-white p-6 lg:flex">
        <div className="flex items-center gap-3">
          <ListTodo className="h-8 w-8 text-blue-600" />

          <span className="text-xl font-bold text-slate-900">
            TaskFlow
          </span>
        </div>

        <nav className="mt-12 space-y-2">
          <button
            className={navClass}
            onClick={() => router.push("/dashboard")}
          >
            <LayoutDashboard size={20} />
            Dashboard
          </button>

          <button
            className={navClass}
            onClick={() => router.push("/tasks")}
          >
            <ListTodo size={20} />
            Tasks
          </button>

          <button
            className={navClass}
            onClick={() =>
              router.push("/reports/accomplishments")
            }
          >
            <FileText size={20} />
            Accomplishment Report
          </button>

          <button
            className="flex w-full items-center gap-3 rounded-lg bg-blue-50 px-4 py-3 font-medium text-blue-700"
            onClick={() =>
              router.push("/reports/history")
            }
          >
            <History size={20} />
            Report History
          </button>

          {user.role === "ADMIN" && (
            <button
              className={navClass}
              onClick={() => router.push("/users")}
            >
              <Users size={20} />
              Team Members
            </button>
          )}

          <button
            className={navClass}
            onClick={() => router.push("/profile")}
          >
            <UserRound size={20} />
            My Profile
          </button>
        </nav>

        <div className="mt-auto border-t border-slate-200 pt-4">
          <p className="truncate px-4 text-sm font-semibold text-slate-900">
            {user.full_name}
          </p>

          <button
            className={`${navClass} mt-2`}
            onClick={() => {
              logout();
              router.replace("/");
            }}
          >
            <LogOut size={20} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="p-6 lg:ml-64 lg:p-10">
        <button
          className={`${buttonClass} mb-6 lg:hidden`}
          onClick={() => router.push("/dashboard")}
        >
          <ChevronLeft size={16} />
          Dashboard
        </button>

        <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">
              Report History
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Manage your saved accomplishment reports.
            </p>
          </div>

          <button
            className={primaryClass}
            onClick={() =>
              router.push("/reports/accomplishments")
            }
          >
            <Plus size={18} />
            New Report
          </button>
        </header>

        {/* Summary cards */}
        <div className="mb-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <FileText className="mb-3 h-6 w-6 text-blue-600" />

            <p className="text-sm text-slate-500">
              Matching Reports
            </p>

            <p className="mt-2 text-3xl font-bold text-slate-900">
              {data.total}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <Pencil className="mb-3 h-6 w-6 text-amber-600" />

            <p className="text-sm text-slate-500">
              Drafts
            </p>

            <p className="mt-2 text-3xl font-bold text-slate-900">
              {data.total_drafts}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <CheckCircle className="mb-3 h-6 w-6 text-emerald-600" />

            <p className="text-sm text-slate-500">
              Finalized
            </p>

            <p className="mt-2 text-3xl font-bold text-slate-900">
              {data.total_finalized}
            </p>
          </div>
        </div>

        {/* Messages */}
        {!selectedReport && error && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {!selectedReport && success && (
          <div
            role="status"
            className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700"
          >
            {success}
          </div>
        )}

        {/* Filters */}
        <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div>
              <label
                htmlFor="report-search"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Search
              </label>

              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />

                <input
                  id="report-search"
                  className={`${inputClass} pl-9`}
                  placeholder="Name, office, position..."
                  value={search}
                  maxLength={150}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(0);
                  }}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="report-status"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Status
              </label>

              <select
                id="report-status"
                className={inputClass}
                value={status}
                onChange={(event) => {
                  setStatus(
                    event.target.value as
                      | ReportHistoryStatus
                      | ""
                  );
                  setPage(0);
                }}
              >
                <option value="">All statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="FINALIZED">
                  Finalized
                </option>
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-start"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Start Date
              </label>

              <input
                id="filter-start"
                type="date"
                className={inputClass}
                value={startDate}
                onChange={(event) => {
                  setStartDate(event.target.value);
                  setPage(0);
                }}
              />
            </div>

            <div>
              <label
                htmlFor="filter-end"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                End Date
              </label>

              <input
                id="filter-end"
                type="date"
                className={inputClass}
                value={endDate}
                onChange={(event) => {
                  setEndDate(event.target.value);
                  setPage(0);
                }}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button
              className={buttonClass}
              onClick={resetFilters}
              disabled={busy}
            >
              Clear Filters
            </button>

            <button
              className={buttonClass}
              onClick={refresh}
              disabled={busy || loading}
            >
              <RefreshCw size={16} />
              Refresh
            </button>
          </div>
        </section>

        {/* Report list */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 p-5">
            <h2 className="font-semibold text-slate-900">
              Saved Reports
            </h2>

            <span className="text-sm text-slate-500">
              {data.total} results
            </span>
          </div>

          {loading ? (
            <div className="flex justify-center p-12">
              <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
            </div>
          ) : data.reports.length === 0 ? (
            <div className="p-12 text-center">
              <History className="mx-auto mb-4 h-12 w-12 text-slate-300" />

              <h3 className="font-semibold text-slate-700">
                No reports found
              </h3>

              <p className="mt-2 text-sm text-slate-500">
                Create a new report or change your filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-4">
                      Employee
                    </th>

                    <th className="px-5 py-4">
                      Reporting Period
                    </th>

                    <th className="px-5 py-4">
                      Accomplishments
                    </th>

                    <th className="px-5 py-4">
                      Status
                    </th>

                    <th className="px-5 py-4">
                      Updated
                    </th>

                    <th className="px-5 py-4">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {data.reports.map((report) => (
                    <tr
                      key={report.id}
                      className="hover:bg-slate-50"
                    >
                      <td className="px-5 py-4 font-medium text-slate-900">
                        {report.full_name}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                        {formatDate(report.start_date)}
                        {" – "}
                        {formatDate(report.end_date)}
                      </td>

                      <td className="px-5 py-4 text-slate-600">
                        {report.total_accomplishments}
                      </td>

                      <td className="px-5 py-4">
                        <StatusBadge
                          status={report.status}
                        />
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-slate-500">
                        {formatDate(report.updated_at)}
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center gap-1">
                          <button
                            title="View report"
                            aria-label="View report"
                            disabled={busy}
                            className="rounded-lg p-2 text-blue-600 hover:bg-blue-50 disabled:opacity-50"
                            onClick={() =>
                              openReport(report.id)
                            }
                          >
                            <Eye size={17} />
                          </button>

                          {report.status === "DRAFT" && (
                            <>
                              <button
                                title="Edit draft"
                                aria-label="Edit draft"
                                disabled={busy}
                                className="rounded-lg p-2 text-amber-600 hover:bg-amber-50 disabled:opacity-50"
                                onClick={() =>
                                  openReport(
                                    report.id,
                                    true
                                  )
                                }
                              >
                                <Pencil size={17} />
                              </button>

                              <button
                                title="Finalize report"
                                aria-label="Finalize report"
                                disabled={busy}
                                className="rounded-lg p-2 text-emerald-600 hover:bg-emerald-50 disabled:opacity-50"
                                onClick={() =>
                                  finalizeReport(
                                    report.id
                                  )
                                }
                              >
                                <Lock size={17} />
                              </button>
                            </>
                          )}

                          <button
                            title="Download PDF"
                            aria-label="Download PDF"
                            disabled={busy}
                            className="rounded-lg p-2 text-blue-600 hover:bg-blue-50 disabled:opacity-50"
                            onClick={() =>
                              downloadReport(report)
                            }
                          >
                            <Download size={17} />
                          </button>

                          <button
                            title="Duplicate report"
                            aria-label="Duplicate report"
                            disabled={busy}
                            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                            onClick={() =>
                              duplicateReport(report.id)
                            }
                          >
                            <Copy size={17} />
                          </button>

                          {report.status === "DRAFT" && (
                            <button
                              title="Delete draft"
                              aria-label="Delete draft"
                              disabled={busy}
                              className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"
                              onClick={() =>
                                deleteReport(report.id)
                              }
                            >
                              <Trash2 size={17} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-5">
            <p className="text-sm text-slate-500">
              Page {page + 1} of {totalPages}
            </p>

            <div className="flex gap-2">
              <button
                className={buttonClass}
                disabled={
                  page === 0 || loading || busy
                }
                onClick={() =>
                  setPage((previous) => previous - 1)
                }
              >
                <ChevronLeft size={16} />
                Previous
              </button>

              <button
                className={buttonClass}
                disabled={
                  page + 1 >= totalPages ||
                  loading ||
                  busy
                }
                onClick={() =>
                  setPage((previous) => previous + 1)
                }
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* View and edit modal */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-dialog-title"
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white shadow-xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white p-5">
              <div>
                <h2
                  id="report-dialog-title"
                  className="text-xl font-bold text-slate-900"
                >
                  {editing
                    ? "Edit Draft Report"
                    : "Accomplishment Report"}
                </h2>

                <div className="mt-2">
                  <StatusBadge
                    status={selectedReport.status}
                  />
                </div>
              </div>

              <button
                aria-label="Close report"
                disabled={busy}
                onClick={closeModal}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <X size={22} />
              </button>
            </div>

            <div className="space-y-5 p-6">
              {error && (
                <div
                  role="alert"
                  className="rounded-lg bg-red-50 p-4 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              {success && (
                <div
                  role="status"
                  className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-700"
                >
                  {success}
                </div>
              )}

              <div>
                <p className="text-sm text-slate-500">
                  Employee Name
                </p>

                <p className="mt-1 font-semibold text-slate-900">
                  {selectedReport.full_name}
                </p>
              </div>

              {editing && form ? (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {(
                      [
                        ["start_date", "Start Date"],
                        ["end_date", "End Date"],
                        [
                          "submitted_date",
                          "Submitted Date",
                        ],
                        [
                          "approved_date",
                          "Approved Date",
                        ],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="block text-sm font-medium text-slate-700"
                      >
                        {label}

                        <input
                          type="date"
                          className={`${inputClass} mt-2`}
                          value={form[key] || ""}
                          disabled={busy}
                          onChange={(event) =>
                            setForm({
                              ...form,
                              [key]: event.target.value,
                            })
                          }
                        />
                      </label>
                    ))}

                    {(
                      [
                        ["position", "Position", 150],
                        ["office", "Office", 255],
                        ["division", "Division", 150],
                        [
                          "approver_name",
                          "Approver Name",
                          150,
                        ],
                        [
                          "approver_position",
                          "Approver Position",
                          150,
                        ],
                      ] as const
                    ).map(([key, label, maxLength]) => (
                      <label
                        key={key}
                        className="block text-sm font-medium text-slate-700"
                      >
                        {label}

                        <input
                          className={`${inputClass} mt-2`}
                          value={form[key] || ""}
                          maxLength={maxLength}
                          disabled={busy}
                          onChange={(event) =>
                            setForm({
                              ...form,
                              [key]: event.target.value,
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>

                  <div className="border-t border-slate-200 pt-5">
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="font-semibold text-slate-900">
                        Accomplishments
                      </h3>

                      <button
                        className={buttonClass}
                        disabled={
                          busy ||
                          form.accomplishments.length >=
                            500
                        }
                        onClick={addAccomplishment}
                      >
                        <Plus size={16} />
                        Add Item
                      </button>
                    </div>

                    <div className="space-y-3">
                      {form.accomplishments.map(
                        (item, index) => (
                          <div
                            key={index}
                            className="flex items-start gap-2"
                          >
                            <textarea
                              aria-label={`Accomplishment ${index + 1}`}
                              className={inputClass}
                              rows={3}
                              maxLength={10000}
                              value={item}
                              disabled={busy}
                              onChange={(event) =>
                                updateAccomplishment(
                                  index,
                                  event.target.value
                                )
                              }
                            />

                            <button
                              aria-label={`Remove accomplishment ${index + 1}`}
                              disabled={busy}
                              className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                              onClick={() =>
                                removeAccomplishment(index)
                              }
                            >
                              <Trash2 size={18} />
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {[
                      [
                        "Reporting Period",
                        `${formatDate(
                          selectedReport.start_date
                        )} – ${formatDate(
                          selectedReport.end_date
                        )}`,
                      ],
                      ["Position", selectedReport.position],
                      ["Office", selectedReport.office],
                      ["Division", selectedReport.division],
                      [
                        "Approver Name",
                        selectedReport.approver_name,
                      ],
                      [
                        "Approver Position",
                        selectedReport.approver_position,
                      ],
                      [
                        "Submitted Date",
                        formatDate(
                          selectedReport.submitted_date
                        ),
                      ],
                      [
                        "Approved Date",
                        formatDate(
                          selectedReport.approved_date
                        ),
                      ],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <p className="text-sm text-slate-500">
                          {label}
                        </p>

                        <p className="mt-1 font-medium text-slate-900">
                          {value || "—"}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="border-t border-slate-200 pt-5">
                    <h3 className="mb-4 font-semibold text-slate-900">
                      Accomplishments (
                      {selectedReport.items.length})
                    </h3>

                    <ol className="list-decimal space-y-3 pl-6 text-sm text-slate-700">
                      {[...selectedReport.items]
                        .sort(
                          (a, b) =>
                            a.sort_order - b.sort_order
                        )
                        .map((item) => (
                          <li
                            key={item.id}
                            className="whitespace-pre-wrap"
                          >
                            {item.description}
                          </li>
                        ))}
                    </ol>
                  </div>

                  {selectedReport.status ===
                    "FINALIZED" && (
                    <div className="flex items-center gap-2 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-700">
                      <Lock size={18} />
                      This report is finalized and cannot
                      be edited or deleted.
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Modal actions */}
            <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-white p-5">
              {editing ? (
                <>
                  <button
                    className={buttonClass}
                    disabled={busy}
                    onClick={() => {
                      setEditing(false);
                      setForm(null);
                      clearMessages();
                    }}
                  >
                    Cancel
                  </button>

                  <button
                    className={primaryClass}
                    disabled={busy}
                    onClick={saveDraft}
                  >
                    {busy && (
                      <Loader2
                        size={16}
                        className="animate-spin"
                      />
                    )}
                    Save Changes
                  </button>
                </>
              ) : (
                <>
                  {selectedReport.status === "DRAFT" && (
                    <>
                      <button
                        className={buttonClass}
                        disabled={busy}
                        onClick={() =>
                          openReport(
                            selectedReport.id,
                            true
                          )
                        }
                      >
                        <Pencil size={16} />
                        Edit Draft
                      </button>

                      <button
                        className={buttonClass}
                        disabled={busy}
                        onClick={() =>
                          finalizeReport(
                            selectedReport.id
                          )
                        }
                      >
                        <Lock size={16} />
                        Finalize
                      </button>
                    </>
                  )}

                  <button
                    className={buttonClass}
                    disabled={busy}
                    onClick={() =>
                      duplicateReport(selectedReport.id)
                    }
                  >
                    <Copy size={16} />
                    Duplicate
                  </button>

                  <button
                    className={primaryClass}
                    disabled={busy}
                    onClick={() =>
                      downloadReport(selectedReport)
                    }
                  >
                    <Download size={16} />
                    Download PDF
                  </button>

                  <button
                    className={buttonClass}
                    disabled={busy}
                    onClick={closeModal}
                  >
                    Close
                  </button>
                </>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
