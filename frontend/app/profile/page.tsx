
"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  History,
  LayoutDashboard,
  ListTodo,
  FileText,
  Users,
  UserRound,
  LogOut,
  Save,
  RotateCcw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Briefcase,
  ArrowLeft,
} from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { profileService } from "@/services/profileService";
import AccountSecurity from "@/components/profile/AccountSecurity";
import type { User } from "@/types/auth";

function getFormValues(user: User) {
  return {
    full_name: user.full_name,
    position: user.position ?? "",
    office: user.office ?? "",
    division: user.division ?? "",
    default_approver_name: user.default_approver_name ?? "",
    default_approver_position:
      user.default_approver_position ?? "",
  };
}

type ProfileFormValues = ReturnType<typeof getFormValues>;

const inputClass =
  "mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100 disabled:text-slate-500";

export default function ProfilePage() {
  const router = useRouter();

  const {
    user,
    isLoading,
    isAuthenticated,
    logout,
    refreshUser,
  } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/");
    }
  }, [isLoading, isAuthenticated, router]);

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-sm text-slate-500">
          <Loader2 className="animate-spin" size={20} />
          Loading profile...
        </div>
      </div>
    );
  }

  function handleLogout() {
    logout();
    router.replace("/");
  }

  const navigation = [
    {
      label: "Dashboard",
      href: "/dashboard",
      icon: LayoutDashboard,
    },
    {
      label: "Tasks",
      href: "/tasks",
      icon: ListTodo,
    },
    {
      label: "Accomplishment Reports",
      href: "/reports/accomplishments",
      icon: FileText,
    },
          {
      label: "Report History",
      href: "/reports/history",
      icon: History,
    },
    ...(user.role === "ADMIN"
      ? [
          {
            label: "Team Members",
            href: "/users",
            icon: Users,
          },
        ]
      : []),
    {
      label: "My Profile",
      href: "/profile",
      icon: UserRound,
    },
  ];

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
          {navigation.map((item) => {
            const Icon = item.icon;
            const active = item.href === "/profile";

            return (
              <button
                key={item.href}
                type="button"
                onClick={() => router.push(item.href)}
                aria-current={active ? "page" : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left transition ${
                  active
                    ? "bg-blue-50 font-medium text-blue-700"
                    : "text-slate-600 hover:bg-slate-50 hover:text-blue-700"
                }`}
              >
                <Icon size={19} className="shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={handleLogout}
          className="absolute bottom-6 left-6 flex items-center gap-3 text-sm font-medium text-slate-500 transition hover:text-red-600"
        >
          <LogOut size={19} />
          Sign out
        </button>
      </aside>

      {/* Main Content */}
      <main className="p-6 lg:ml-64 lg:p-10">
        <button
          type="button"
          onClick={() => router.push("/dashboard")}
          className="mb-6 flex items-center gap-2 text-sm font-medium text-blue-600 lg:hidden"
        >
          <ArrowLeft size={18} />
          Back to Dashboard
        </button>

        <header>
          <p className="text-sm text-slate-500">
            Workspace / Account Settings
          </p>

          <h1 className="mt-2 text-3xl font-bold text-slate-900">
            My Profile
          </h1>

         <p className="mt-2 text-sm text-slate-500">
            Manage your personal information, account security
            and accomplishment report preferences.
          </p>
        </header>

        <ProfileForm
          key={user.id}
          user={user}
          refreshUser={refreshUser}
        />
      </main>
    </div>
  );
}

function ProfileForm({
  user,
  refreshUser,
}: {
  user: User;
  refreshUser: () => Promise<void>;
}) {
  const [form, setForm] = useState(() => getFormValues(user));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const initials = user.full_name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((name) => name.charAt(0).toUpperCase())
    .join("");

  function handleChange(
    field: keyof ProfileFormValues,
    value: string
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    setError("");
    setSuccess("");
  }

  function handleReset() {
    setForm(getFormValues(user));
    setError("");
    setSuccess("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (form.full_name.trim().length < 2) {
      setError("Full name must contain at least 2 characters.");
      return;
    }

    setIsSaving(true);

    try {
      const updatedUser = await profileService.updateProfile({
        full_name: form.full_name.trim(),
        position: form.position.trim() || null,
        office: form.office.trim() || null,
        division: form.division.trim() || null,
        default_approver_name:
          form.default_approver_name.trim() || null,
        default_approver_position:
          form.default_approver_position.trim() || null,
      });

      setForm(getFormValues(updatedUser));

      try {
        await refreshUser();
        setSuccess("Your profile has been updated successfully.");
      } catch {
        setSuccess("Your profile has been saved.");
        setError(
          "Unable to refresh account information. Reload the page to see the latest details."
        );
      }
    } catch {
      setError(
        "Unable to save your profile. Please check your information and try again."
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="mt-8 max-w-5xl space-y-6">
      {/* Profile Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-blue-100 text-2xl font-bold text-blue-700">
            {initials}
          </div>

          <div className="flex-1">
            <h2 className="text-xl font-bold text-slate-900">
              {user.full_name}
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              {user.position || "Position not specified"}
            </p>

            <p className="mt-1 text-sm text-slate-500">
              {user.email}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              {user.role}
            </span>

            <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
              {user.is_active ? "Active" : "Inactive"}
            </span>
          </div>
        </div>
      </section>

        {/* Account Security */}
        <AccountSecurity
          key={user.id}
          user={user}
          refreshUser={refreshUser}
        />

      {success && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700"
        >
          <CheckCircle2 size={20} className="shrink-0" />
          {success}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <AlertCircle size={20} className="shrink-0" />
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Personal Information */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
              <UserRound size={20} />
            </div>

            <div>
              <h2 className="font-semibold text-slate-900">
                Personal Information
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Manage your basic account information.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">
              Full Name
              <input
                type="text"
                value={form.full_name}
                onChange={(event) =>
                  handleChange("full_name", event.target.value)
                }
                className={inputClass}
                minLength={2}
                maxLength={150}
                required
                disabled={isSaving}
              />
            </label>

            <label className="text-sm font-medium text-slate-700">
              Email Address
              <input
                type="email"
                value={user.email}
                className={inputClass}
                disabled
              />
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Email address cannot be changed here.
              </span>
            </label>
          </div>
        </section>

        {/* Employment Information */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
              <Briefcase size={20} />
            </div>

            <div>
              <h2 className="font-semibold text-slate-900">
                Employment Information
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Your position, office and assigned division.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">
              Position / Designation
              <input
                type="text"
                value={form.position}
                onChange={(event) =>
                  handleChange("position", event.target.value)
                }
                placeholder="Enter your position"
                maxLength={150}
                className={inputClass}
                disabled={isSaving}
              />
            </label>

            <label className="text-sm font-medium text-slate-700">
              Division / Unit
              <input
                type="text"
                value={form.division}
                onChange={(event) =>
                  handleChange("division", event.target.value)
                }
                placeholder="Enter your division"
                maxLength={150}
                className={inputClass}
                disabled={isSaving}
              />
            </label>

            <label className="text-sm font-medium text-slate-700 md:col-span-2">
              Office / Department
              <input
                type="text"
                value={form.office}
                onChange={(event) =>
                  handleChange("office", event.target.value)
                }
                placeholder="Enter your office or department"
                maxLength={255}
                className={inputClass}
                disabled={isSaving}
              />
            </label>
          </div>
        </section>

        {/* Report Preferences */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
              <FileText size={20} />
            </div>

            <div>
              <h2 className="font-semibold text-slate-900">
                Accomplishment Report Preferences
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Save your default report signatory information.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">
              Default Approver Name
              <input
                type="text"
                value={form.default_approver_name}
                onChange={(event) =>
                  handleChange(
                    "default_approver_name",
                    event.target.value
                  )
                }
                placeholder="Enter approver name"
                maxLength={150}
                className={inputClass}
                disabled={isSaving}
              />
            </label>

            <label className="text-sm font-medium text-slate-700">
              Default Approver Position
              <input
                type="text"
                value={form.default_approver_position}
                onChange={(event) =>
                  handleChange(
                    "default_approver_position",
                    event.target.value
                  )
                }
                placeholder="Enter approver position"
                maxLength={150}
                className={inputClass}
                disabled={isSaving}
              />
            </label>
          </div>

          <div className="mt-5 rounded-lg bg-blue-50 p-4 text-sm text-blue-700">
            These preferences store your default signatory
            details. They do not represent actual report approval.
          </div>
        </section>

        {/* Form Actions */}
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={handleReset}
            disabled={isSaving}
            className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw size={17} />
            Reset
          </button>

          <button
            type="submit"
            disabled={isSaving}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <Save size={18} />
            )}

            {isSaving ? "Saving Changes..." : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}