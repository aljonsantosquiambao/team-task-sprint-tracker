"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ListTodo,
  Users,
  FileText,
  LogOut,
  Download,
  Eye,
  Plus,
  Trash2,
  Search,
  Loader2,
  UserRound,
  Save,
  Lock,
  History,
} from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { reportService } from "@/services/reportService";
import { userService } from "@/services/userService";
import { reportHistoryService } from "@/services/reportHistoryService";
import type { ReportHistoryUpdate } from "@/types/reportHistory";

import type { TeamMember } from "@/services/userService";

import type {
  AccomplishmentReportResponse,
  AccomplishmentReportExportRequest,
} from "@/types/report";

const MAX_ACCOMPLISHMENTS = 500;
const MAX_ACCOMPLISHMENT_LENGTH = 10000;

const inputClass =
  "mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100";

const labelClass =
  "block text-sm font-medium text-slate-700";

const navClass =
  "flex w-full items-center gap-3 rounded-lg px-4 py-3 text-slate-600 transition hover:bg-slate-50 hover:text-blue-700";

function getPhilippineDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export default function AccomplishmentReportPage() {
  const router = useRouter();

  const {
    user,
    isLoading,
    isAuthenticated,
    logout,
  } = useAuth();

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const today = getPhilippineDate();
      setStartDate(`${today.slice(0, 7)}-01`);
      setEndDate(today);
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  const [selectedUserId, setSelectedUserId] =
    useState("");

  const [teamMembers, setTeamMembers] =
    useState<TeamMember[]>([]);

  const [report, setReport] =
    useState<AccomplishmentReportResponse | null>(null);

  const [fullName, setFullName] = useState("");
  const [position, setPosition] = useState("");
  const [office, setOffice] = useState("");

  const [accomplishments, setAccomplishments] =
    useState<{ id: string; text: string }[]>([]);

  const [submittedDate, setSubmittedDate] =
    useState("");

  const [approverName, setApproverName] =
    useState("");

  const [approverPosition, setApproverPosition] =
    useState("");

  const [approvedDate, setApprovedDate] =
    useState("");

  const [isGenerating, setIsGenerating] =
    useState(false);

  const [isExporting, setIsExporting] =
    useState(false);

  const [showPreview, setShowPreview] =
    useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [isSaving, setIsSaving] = useState(false);
  const [savedReportId, setSavedReportId] = useState<string | null>(null);
  const [savedReportStatus, setSavedReportStatus] = useState<"DRAFT" | "FINALIZED" | null>(null);
  const finalized = savedReportStatus === "FINALIZED";
  const busy = isGenerating || isExporting || isSaving;
  const accomplishmentCount = accomplishments.filter((item) => item.text.trim()).length;

  // Authentication protection.
  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/");
    }
  }, [isLoading, isAuthenticated, router]);

  // Load employee selection for administrators.
  useEffect(() => {
    if (user?.role !== "ADMIN") return;

    let cancelled = false;

    async function loadTeamMembers() {
      try {
        const members = await userService.getUsers();

        if (!cancelled) {
          setTeamMembers(
            members.filter((member) => member.is_active)
          );
        }
      } catch {
        if (!cancelled) {
          setError("Unable to load team members.");
        }
      }
    }

    void loadTeamMembers();

    return () => {
      cancelled = true;
    };
  }, [user?.role]);

  function handleLogout() {
    logout();
    router.replace("/");
  }

  // Reset generated report when filters change.
  function resetReport() {
    setSavedReportId(null);
    setSavedReportStatus(null);
    setReport(null);
    setFullName("");
    setPosition("");
    setOffice("");
    setApproverName("");
    setApproverPosition("");
    setApprovedDate("");
    setSubmittedDate("");
    setAccomplishments([]);
    setShowPreview(false);
    setSuccess("");
    setError("");
  }

  // Retrieve completed tasks.
  async function handleGenerateReport() {
    setError("");
    setSuccess("");
    setShowPreview(false);

    if (!startDate || !endDate) {
      setError("Please select a reporting period.");
      return;
    }

    if (startDate > endDate) {
      setError(
        "End date must not be earlier than start date."
      );
      return;
    }

    if (busy) return;
    setSavedReportId(null);
    setSavedReportStatus(null);
    setIsGenerating(true);
    setReport(null);

    try {
      const data =
        await reportService.getAccomplishments({
          start_date: startDate,
          end_date: endDate,
          user_id: selectedUserId || undefined,
        });

      setReport(data);
      setFullName(data.full_name);
      setPosition(data.position ?? "");
      setOffice(data.office ?? "");
      setApproverName(data.default_approver_name ?? "");
      setApproverPosition(data.default_approver_position ?? "");
      setApprovedDate("");
      setSubmittedDate("");

      const generatedAccomplishments =
        data.accomplishments.flatMap((item) => {
          const descriptions = Array.isArray(item.descriptions)
            ? item.descriptions
                .map((description) => description.trim())
                .filter(Boolean)
            : [];

          const entries =
            descriptions.length > 0
              ? descriptions
              : [item.description?.trim() || item.title];

          return entries.map((description, index) => ({
            id: `${item.task_id}-${index}`,
            text: description,
          }));
        });

      setAccomplishments(generatedAccomplishments);

      setSuccess(
        `Report generated successfully. ${data.total_accomplishments} completed task(s) retrieved, producing ${generatedAccomplishments.length} accomplishment(s).`
      );

    } catch {
      setError(
        "Unable to generate the report. Please check your session and try again."
      );
    } finally {
      setIsGenerating(false);
    }
  }

  // Add a manual accomplishment.
  function handleAddAccomplishment() {
    if (busy || finalized || accomplishments.length >= MAX_ACCOMPLISHMENTS) return;
    const id = crypto.randomUUID();
    setAccomplishments((previous) =>
      previous.length >= MAX_ACCOMPLISHMENTS
        ? previous
        : [...previous, { id, text: "" }]
    );
  }

  function handleUpdateAccomplishment(
    id: string,
    value: string
  ) {
    setAccomplishments((previous) =>
      previous.map((item) =>
        item.id === id
          ? { ...item, text: value }
          : item
      )
    );
  }

  function handleRemoveAccomplishment(id: string) {
    setAccomplishments((previous) =>
      previous.filter((item) => item.id !== id)
    );
  }

  // Validate and prepare the export payload.
  function buildPayload():
    | AccomplishmentReportExportRequest
    | null {
    setError("");

    if (!report) {
      setError("Please generate a report first.");
      return null;
    }

    if (!position.trim() || !office.trim()) {
      setError("Position and office are required.");
      return null;
    }

    const validAccomplishments = accomplishments
      .map((item) => item.text.trim())
      .filter(Boolean);

    if (validAccomplishments.length === 0) {
      setError(
        "Please provide at least one accomplishment."
      );
      return null;
    }

    if (validAccomplishments.length > MAX_ACCOMPLISHMENTS) {
      setError(
        "A report cannot contain more than 500 accomplishments."
      );
      return null;
    }

    if (validAccomplishments.some((item) => Array.from(item).length > MAX_ACCOMPLISHMENT_LENGTH)) {
      setError("Each accomplishment must contain at most 10,000 characters.");
      return null;
    }

    return {
      start_date: report.start_date,
      end_date: report.end_date,
      user_id: report.user_id,
      full_name: fullName,
      position: position.trim(),
      office: office.trim(),
      accomplishments: validAccomplishments,
      submitted_date: submittedDate || null,
      approver_name: approverName.trim() || null,
      approver_position:
        approverPosition.trim() || null,
      approved_date: approvedDate || null,
    };
  }

  function buildHistoryPayload(): ReportHistoryUpdate | null {
    if (!report) return null;
    const items = accomplishments.map(item => item.text.trim()).filter(Boolean);
    if (items.length > MAX_ACCOMPLISHMENTS || items.some(item => Array.from(item).length > MAX_ACCOMPLISHMENT_LENGTH)) {
      setError("Use at most 500 accomplishments, each up to 10,000 characters.");
      return null;
    }
    if (submittedDate && approvedDate && approvedDate < submittedDate) {
      setError("Approval date must not be earlier than submission date.");
      return null;
    }
    return {
      start_date: report.start_date,
      end_date: report.end_date,
      position: position.trim() || null,
      office: office.trim() || null,
      division: report.division ?? null,
      approver_name: approverName.trim() || null,
      approver_position: approverPosition.trim() || null,
      submitted_date: submittedDate || null,
      approved_date: approvedDate || null,
      accomplishments: items,
    };
  }

  async function persistReport(finalize: boolean) {
    if (busy || finalized || !report) return;
    setError("");
    setSuccess("");
    const payload = buildHistoryPayload();
    if (!payload) return;
    if (finalize && !buildPayload()) return;
    if (finalize && !window.confirm("Finalize this report? It can no longer be edited or deleted.")) return;
    setIsSaving(true);
    try {
      const saved = savedReportId
        ? await reportHistoryService.updateReport(savedReportId, payload)
        : await reportHistoryService.createReport({ ...payload, user_id: report.user_id });
      setSavedReportId(saved.id);
      setSavedReportStatus(saved.status);
      if (finalize) {
        const result = await reportHistoryService.finalizeReport(saved.id);
        setSavedReportStatus(result.status);
      }
      setSuccess(finalize ? "Report finalized successfully." : "Draft saved successfully.");
    } catch {
      setError("Unable to complete the operation. Check Report History before retrying.");
    } finally {
      setIsSaving(false);
    }
  }

  function handlePreview() {
    const payload = buildPayload();

    if (!payload) return;

    setShowPreview(true);
  }

  // Download the PDF.
  async function handleDownload() {
    setSuccess("");

    const payload = buildPayload();

    if (!payload) return;

    setIsExporting(true);

    try {
      if (finalized && savedReportId) {
        await reportHistoryService.downloadReport(savedReportId, payload.start_date, payload.end_date);
      } else {
        await reportService.downloadAccomplishments(payload);
      }

      setSuccess(
        "Accomplishment Report downloaded successfully."
      );
    } catch {
      setError(
        "Unable to download the PDF. Please try again."
      );
    } finally {
      setIsExporting(false);
    }
  }

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">
          Loading accomplishment reports...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-slate-200 bg-white p-6 lg:block">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-blue-600 p-2 text-white">
            <ListTodo size={22} />
          </div>

          <span className="text-xl font-bold text-slate-900">
            TaskFlow
          </span>
        </div>

        <nav className="mt-12 space-y-2">
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            className={navClass}
          >
            <LayoutDashboard size={19} />
            Dashboard
          </button>

          <button
            type="button"
            onClick={() => router.push("/tasks")}
            className={navClass}
          >
            <ListTodo size={19} />
            Tasks
          </button>

          <button
            type="button"
            className="flex w-full items-center gap-3 rounded-lg bg-blue-50 px-4 py-3 font-medium text-blue-700"
          >
            <FileText size={19} />
            Accomplishment Reports
          </button>

          <button type="button" disabled={busy} onClick={() => router.push("/reports/history")} className={navClass}>
            <History size={19} /> Report History
          </button>

          {user.role === "ADMIN" && (
            <button
              type="button"
              onClick={() => router.push("/users")}
              className={navClass}
            >
              <Users size={19} />
              Team Members
            </button>
          )}
          <button
            type="button"
            onClick={() => router.push("/profile")}
            className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-slate-600 transition hover:bg-slate-50 hover:text-blue-700"
          >
            <UserRound size={19} className="shrink-0" />
            My Profile
          </button>
        </nav>

        <button
          type="button"
          onClick={handleLogout}
          className="absolute bottom-6 left-6 flex items-center gap-3 text-sm font-medium text-slate-500 hover:text-red-600"
        >
          <LogOut size={19} />
          Sign out
        </button>
      </aside>

      {/* Main Content */}
      <main className="p-6 lg:ml-64 lg:p-10">
        <header>
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            className="mb-4 text-sm font-medium text-blue-600 lg:hidden"
          >
            Back to Dashboard
          </button>

          <p className="text-sm text-slate-500">
            Workspace / Reports
          </p>

          <h1 className="mt-2 text-3xl font-bold text-slate-900">
            Accomplishment Reports
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Generate, review, and export employee
            accomplishment reports.
          </p>
        </header>

        {/* Messages */}
        {error && (
          <div
            role="alert"
            className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {success && (
          <div
            role="status"
            className="mt-6 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700"
          >
            {success}
          </div>
        )}

        {/* Reporting Period */}
        <section className="mt-8 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            Reporting Period
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Select the period for completed tasks.
          </p>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <label className={labelClass}>
              Start Date
              <input
                type="date"
                value={startDate}
                disabled={busy}
                onChange={(event) => {
                  setStartDate(event.target.value);
                  resetReport();
                }}
                className={inputClass}
              />
            </label>

            <label className={labelClass}>
              End Date
              <input
                type="date"
                value={endDate}
                disabled={busy}
                onChange={(event) => {
                  setEndDate(event.target.value);
                  resetReport();
                }}
                className={inputClass}
              />
            </label>

            {user.role === "ADMIN" && (
              <label className={labelClass}>
                Employee
                <select
                  value={selectedUserId}
                  disabled={busy}
                  onChange={(event) => {
                    setSelectedUserId(event.target.value);
                    resetReport();
                  }}
                  className={inputClass}
                >
                  <option value="">
                    My Report
                  </option>

                  {teamMembers
                    .filter(
                      (member) => member.id !== user.id
                    )
                    .map((member) => (
                      <option
                        key={member.id}
                        value={member.id}
                      >
                        {member.full_name}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>

          <button
            type="button"
            onClick={handleGenerateReport}
            disabled={busy}
            className="mt-6 flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {isGenerating ? (
              <Loader2
                size={18}
                className="animate-spin"
              />
            ) : (
              <Search size={18} />
            )}

            {isGenerating
              ? "Generating..."
              : "Generate Report"}
          </button>
        </section>

        {report && (
          <>
            {/* Employee Information */}
            <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">
                Employee Information
              </h2>

              <div className="mt-6 grid gap-5 md:grid-cols-2">
                <label className={labelClass}>
                  Employee Name
                  <input
                    value={fullName}
                    readOnly
                    className={`${inputClass} bg-slate-100`}
                  />
                </label>

                <label className={labelClass}>
                  Position
                  <input
                    value={position}
                    maxLength={150}
                    disabled={busy || finalized}
                    onChange={(event) =>
                      setPosition(event.target.value)
                    }
                    placeholder="Enter position"
                    className={inputClass}
                  />
                </label>

                <label className={`${labelClass} md:col-span-2`}>
                  Office / Division
                  <input
                    value={office}
                    maxLength={255}
                    disabled={busy || finalized}
                    onChange={(event) =>
                      setOffice(event.target.value)
                    }
                    placeholder="Enter office or division"
                    className={inputClass}
                  />
                </label>
              </div>
            </section>

            {/* Accomplishments */}
            <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Accomplishments
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    {report.total_accomplishments} completed task(s) retrieved
                    {" · "}
                    {accomplishmentCount} accomplishment(s) / {MAX_ACCOMPLISHMENTS}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleAddAccomplishment}
                  disabled={busy || finalized || accomplishments.length >= MAX_ACCOMPLISHMENTS}
                  className="flex items-center gap-2 rounded-lg border border-blue-200 px-4 py-2 text-sm font-medium text-blue-600 hover:bg-blue-50 disabled:opacity-50"
                >
                  <Plus size={17} />
                  Add Accomplishment
                </button>
              </div>

              {accomplishmentCount > MAX_ACCOMPLISHMENTS && (
                <p role="alert" className="mt-4 text-sm text-red-700">
                  The report exceeds 500 accomplishments. Remove unnecessary entries or select a shorter reporting period.
                </p>
              )}

              {accomplishments.length === 0 && (
                <div className="mt-6 rounded-lg bg-slate-50 p-5 text-sm text-slate-500">
                  No accomplishment entries available.
                  You may add a manual accomplishment.
                </div>
              )}

              <div className="mt-5 space-y-4">
                {accomplishments.map((item, index) => (
                  <div
                    key={item.id}
                    className="flex items-start gap-3"
                  >
                    <span className="mt-4 text-sm font-medium text-slate-500">
                      {index + 1}.
                    </span>

                    <textarea
                      value={item.text}
                      disabled={busy || finalized}
                      aria-label={`Accomplishment ${index + 1}`}
                      onChange={(event) =>
                        handleUpdateAccomplishment(
                          item.id,
                          event.target.value
                        )
                      }
                      rows={3}
                      placeholder="Enter accomplishment description"
                      className={inputClass}
                    />

                    <button
                      type="button"
                      disabled={busy || finalized}
                      onClick={() =>
                        handleRemoveAccomplishment(item.id)
                      }
                      className="mt-3 rounded-lg p-3 text-red-500 hover:bg-red-50 disabled:opacity-50"
                      aria-label={`Remove accomplishment ${index + 1}`}
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Signature Information */}
            <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">
                Signature Information
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Prepare the submission and approval details.
                Leave dates blank until confirmed.
              </p>

              <div className="mt-6 grid gap-5 md:grid-cols-2">
                <label className={labelClass}>
                  Submitted By
                  <input
                    value={fullName}
                    readOnly
                    className={`${inputClass} bg-slate-100`}
                  />
                </label>

                <label className={labelClass}>
                  Submission Date
                  <input
                    type="date"
                    value={submittedDate}
                    disabled={busy || finalized}
                    onChange={(event) =>
                      setSubmittedDate(event.target.value)
                    }
                    className={inputClass}
                  />
                </label>

                <label className={labelClass}>
                  Approver Name
                  <input
                    value={approverName}
                    maxLength={150}
                    disabled={busy || finalized}
                    onChange={(event) =>
                      setApproverName(event.target.value)
                    }
                    placeholder="Enter approver name"
                    className={inputClass}
                  />
                </label>

                <label className={labelClass}>
                  Approver Position
                  <input
                    value={approverPosition}
                    maxLength={150}
                    disabled={busy || finalized}
                    onChange={(event) =>
                      setApproverPosition(event.target.value)
                    }
                    placeholder="Enter approver position"
                    className={inputClass}
                  />
                </label>

                <label className={labelClass}>
                  Approval Date
                  <input
                    type="date"
                    value={approvedDate}
                    disabled={busy || finalized}
                    onChange={(event) =>
                      setApprovedDate(event.target.value)
                    }
                    className={inputClass}
                  />
                </label>
              </div>
            </section>

            {savedReportStatus && (
              <p className="mt-6 text-sm font-semibold text-slate-700">
                Saved status: {savedReportStatus}
                {finalized && " — This report is locked."}
              </p>
            )}
            {/* Report Actions */}
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button type="button" disabled={busy || finalized} onClick={() => void persistReport(false)} className="flex items-center gap-2 rounded-lg border border-blue-300 px-5 py-3 text-sm font-semibold text-blue-700 disabled:opacity-50">
                <Save size={18} /> {isSaving ? "Saving..." : "Save Draft"}
              </button>
              <button type="button" disabled={busy || finalized} onClick={() => void persistReport(true)} className="flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
                <Lock size={18} /> Finalize Report
              </button>
              <button type="button" disabled={busy} onClick={() => router.push("/reports/history")} className="flex items-center gap-2 rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 disabled:opacity-50">
                <History size={18} /> Report History
              </button>
              <button
                type="button"
                onClick={handlePreview}
                disabled={busy}
                className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <Eye size={18} />
                Preview Report
              </button>

              <button
                type="button"
                onClick={handleDownload}
                disabled={busy}
                className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {isExporting ? (
                  <Loader2
                    size={18}
                    className="animate-spin"
                  />
                ) : (
                  <Download size={18} />
                )}

                {isExporting
                  ? "Generating PDF..."
                  : "Download PDF"}
              </button>
            </div>

            {/* Report Preview */}
            {showPreview && (
              <section className="mt-8 rounded-xl border border-slate-200 bg-white p-6 shadow-sm md:p-10">
                <div className="mb-8 flex items-center justify-between border-b border-slate-200 pb-4">
                  <h2 className="font-semibold text-slate-900">
                    Report Preview
                  </h2>

                  <button
                    type="button"
                    onClick={() => setShowPreview(false)}
                    className="text-sm font-medium text-slate-500 hover:text-slate-900"
                  >
                    Close Preview
                  </button>
                </div>

                <div className="mx-auto max-w-3xl text-slate-900">
                  <h2 className="text-center text-xl font-bold">
                    ACCOMPLISHMENT REPORT
                  </h2>

                  <p className="mt-2 text-center text-sm">
                    For the Period {report.start_date}
                    {" to "}
                    {report.end_date}
                  </p>

                  <div className="mt-8 grid gap-3 text-sm md:grid-cols-2">
                    <p>
                      <strong>NAME:</strong>{" "}
                      {fullName.toUpperCase()}
                    </p>

                    <p>
                      <strong>POSITION:</strong>{" "}
                      {position}
                    </p>

                    <p className="md:col-span-2">
                      <strong>OFFICE:</strong>{" "}
                      {office}
                    </p>
                  </div>

                  <ul className="mt-8 list-disc space-y-3 pl-6 text-sm leading-relaxed">
                    {accomplishments
                      .filter((item) => item.text.trim())
                      .map((item) => (
                        <li
                          key={item.id}
                          className="whitespace-pre-wrap break-words"
                        >
                          {item.text}
                        </li>
                      ))}
                  </ul>

                  <div className="mt-16 grid gap-10 text-sm sm:grid-cols-2">
                    <div>
                      <p className="font-semibold">
                        SUBMITTED BY:
                      </p>

                      <p className="mt-12 font-bold">
                        {fullName.toUpperCase()}
                      </p>

                      <p>{position}</p>

                      <p className="mt-5">
                        DATE:{" "}
                        {submittedDate || "________________"}
                      </p>
                    </div>

                    <div>
                      <p className="font-semibold">
                        APPROVED BY:
                      </p>

                      <p className="mt-12 font-bold">
                        {approverName.toUpperCase() ||
                          "________________"}
                      </p>

                      <p>{approverPosition}</p>

                      <p className="mt-5">
                        DATE:{" "}
                        {approvedDate || "________________"}
                      </p>
                    </div>
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}