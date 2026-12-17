"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  History,
  LayoutDashboard,
  FileText,
  ListTodo,
  Users,
  Search,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  LogOut,
  RefreshCw,
  UserRound,
  UserPlus,
  Pencil,
  X,
} from "lucide-react";

import axios from "axios";
import { SESSION_INVALIDATED_EVENT } from "@/lib/api";

import { useAuth } from "@/context/AuthContext";
import {
  taskService,
  type Task,
  type TaskStatus,
  type TaskPriority,
  type PaginationMeta,
  type TaskCreate,
} from "@/services/taskService";

import { userService, type TeamMember } from "@/services/userService";

import TaskDescriptionFields, {
  validateTaskDescriptions,
  normalizeTaskDescriptions,
} from "@/components/tasks/TaskDescriptionFields";

import TaskKanbanBoard from "@/components/tasks/kanban/TaskKanbanBoard";
import TaskViewToggle, { type TaskViewMode } from "@/components/tasks/TaskViewToggle";
import TaskAttachments from "@/components/tasks/attachments/TaskAttachments";
import PendingTaskAttachments from "@/components/tasks/attachments/PendingTaskAttachments";

import { usePendingTaskAttachments } from "@/hooks/usePendingTaskAttachments";

import { taskAttachmentService } from "@/services/taskAttachmentService";

import {
  getAttachmentErrorMessage,
  validateAttachmentFile,
} from "@/lib/attachmentUtils";


const PAGE_SIZE = 10;
const BOARD_PAGE_SIZE = 100;

type TaskFormData = Omit<
  TaskCreate,
  "description" | "descriptions"
> & {
  descriptions: string[];
};

function createEmptyTaskForm(): TaskFormData {
  return {
    title: "",
    descriptions: [],
    status: "TODO",
    priority: "MEDIUM",
    due_date: null,
    assignee_id: null,
  };
}

function getTaskDescriptions(task: Task): string[] {
  if (Array.isArray(task.descriptions)) {
    return [...task.descriptions];
  }

  return task.description !== null &&
    task.description !== undefined
    ? [task.description]
    : [];
}

function formatLocalDateTime(
  value: string | null | undefined
): string {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const localDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60000
  );

  return localDate.toISOString().slice(0, 16);
}

export default function TasksPage() {
  const router = useRouter();
  const { user, isLoading, isAuthenticated, logout } = useAuth();

  const [viewMode, setViewMode] = useState<TaskViewMode>("list");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [isMoving, setIsMoving] = useState(false);
  const movingRef = useRef(false);
  const [moveError, setMoveError] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");

  const [isLoadingTasks, setIsLoadingTasks] = useState(true);
  const [error, setError] = useState("");

  function loadTasks() {
    setRefreshVersion((current) => current + 1);
  }

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        if (localStorage.getItem("taskflow-task-view") === "kanban") {
          setViewMode("kanban");
        }
      } catch { /* Storage may be unavailable. */ }
    });
    return () => { cancelled = true; };
  }, []);

  function changeView(view: TaskViewMode) {
    setViewMode(view);
    setPage(1);
    try { localStorage.setItem("taskflow-task-view", view); } catch { /* Optional preference. */ }
  }

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const pendingAttachments = usePendingTaskAttachments();

  const creatingTaskRef = useRef(false);
  const createControllerRef = useRef<AbortController | null>(null);
  const createSessionRef = useRef<string | null>(null);
  const [createUncertain, setCreateUncertain] = useState(false);

  useEffect(() => {
    const abort = () => createControllerRef.current?.abort();
    const onStorage = (event: StorageEvent) => {
      if (event.key === "access_token" || event.key === null) abort();
    };
    window.addEventListener(SESSION_INVALIDATED_EVENT, abort);
    window.addEventListener("storage", onStorage);
    return () => {
      abort();
      window.removeEventListener(SESSION_INVALIDATED_EVENT, abort);
      window.removeEventListener("storage", onStorage);
    };
  }, [user?.id, isAuthenticated]);

  const [createdTaskId, setCreatedTaskId] =
    useState<string | null>(null);

  const [createUploadProgress, setCreateUploadProgress] =
    useState<{
      current: number;
      total: number;
      fileName: string;
      progress: number;
    } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [createError, setCreateError] = useState("");

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editError, setEditError] = useState("");
  const [isAttachmentBusy, setIsAttachmentBusy] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);

  const [editFormData, setEditFormData] =
    useState<TaskFormData>(createEmptyTaskForm);

  const [originalAssignment, setOriginalAssignment] = useState<{ creator: string; assignee: string | null } | null>(null);

  const [originalDescriptions, setOriginalDescriptions] =
    useState<string[]>([]);

  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);

  const [formData, setFormData] =
    useState<TaskFormData>(createEmptyTaskForm);

  useEffect(() => {
    if (isAuthenticated && user?.role === "ADMIN") {
      userService
        .getUsers()
        .then(setTeamMembers)
        .catch(() => {
          setError("Unable to load team members.");
        });
    }
  }, [isAuthenticated, user]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/");
    }
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    if (!isAuthenticated) return;

    let cancelled = false;

    async function fetchTasks() {
      try {
        setIsLoadingTasks(true);
        setError("");

        const result = await taskService.getTasks({
          page,
          limit: viewMode === "kanban" ? BOARD_PAGE_SIZE : PAGE_SIZE,
          search: search.trim() || undefined,
          status: (statusFilter || undefined) as TaskStatus | undefined,
          priority: (priorityFilter || undefined) as TaskPriority | undefined,
          assignee_id: (assigneeFilter || undefined) as string | undefined,
        });

        if (!cancelled) {
          if (page > Math.max(1, result.meta.total_pages)) {
            setPage(Math.max(1, result.meta.total_pages));
            return;
          }
          setTasks(result.tasks);
          setMeta(result.meta);
        }
      } catch {
        if (!cancelled) {
          setError("Unable to retrieve tasks. Please try again.");
        }
      } finally {
        if (!cancelled) {
          setIsLoadingTasks(false);
        }
      }
    }

    void fetchTasks();

    return () => {
      cancelled = true;
    };
  }, [
    isAuthenticated,
    page,
    search,
    statusFilter,
    priorityFilter,
    assigneeFilter,
    viewMode,
    refreshVersion,
  ]);

  function handleLogout() {
    createControllerRef.current?.abort();
    pendingAttachments.setLocked(false);
    pendingAttachments.clearAttachments();
    createSessionRef.current = null;
    setIsCreateOpen(false);
    setFormData(createEmptyTaskForm());
    logout();
    router.replace("/");
  }



  async function handleCreateTask(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (
      isSaving ||
      creatingTaskRef.current ||
      createdTaskId ||
      createUncertain ||
      !isAuthenticated ||
      !user
    ) {
      return;
    }

    setCreateError("");

    const validationError = validateTaskDescriptions(
      formData.descriptions
    );

    if (validationError) {
      setCreateError(validationError);
      return;
    }

    if (formData.title.trim().length < 3) {
      setCreateError(
        "Task title must contain at least 3 characters."
      );
      return;
    }

    const token = createSessionRef.current;
    if (!token || localStorage.getItem("access_token") !== token) {
      setCreateError("Session changed. Close this dialog and sign in again.");
      return;
    }
    const controller = new AbortController();
    createControllerRef.current = controller;
    const sessionActive = () => !controller.signal.aborted &&
      localStorage.getItem("access_token") === token;
    const ensureSession = () => {
      if (!sessionActive()) throw new Error("Session changed or request cancelled.");
    };
    creatingTaskRef.current = true;
    pendingAttachments.setLocked(true);
    setIsSaving(true);

    const selectedFiles =
      pendingAttachments.getSnapshot();

    let savedTaskId: string | null = null;

    const completedIds: string[] = [];

    try {
      const payload: TaskCreate = {
        ...formData,
        title: formData.title.trim(),
        descriptions: normalizeTaskDescriptions(
          formData.descriptions
        ),
      };

      // Create the task first.
      const createdTask =
        await taskService.createTask(payload, { signal: controller.signal });

      ensureSession();

      savedTaskId = createdTask.id;

      setCreatedTaskId(createdTask.id);

      // Upload selected attachments.
      if (selectedFiles.length > 0) {
        const result =
          await taskAttachmentService.getAttachments(
            createdTask.id, { signal: controller.signal }
          );
        ensureSession();

        let workingMeta = { ...result.meta };

        for (
          let index = 0;
          index < selectedFiles.length;
          index++
        ) {
          ensureSession();
          const attachment = selectedFiles[index];

          const fileValidationError =
            validateAttachmentFile(
              attachment.file,
              workingMeta
            );

          if (fileValidationError) {
            throw new Error(
              `${attachment.file.name}: ${fileValidationError}`
            );
          }

          if (
            attachment.caption.length >
            workingMeta.max_caption_length
          ) {
            throw new Error(
              `${attachment.file.name}: Caption exceeds the server limit.`
            );
          }

          setCreateUploadProgress({
            current: index + 1,
            total: selectedFiles.length,
            fileName: attachment.file.name,
            progress: 0,
          });

          const uploadedAttachment =
            await taskAttachmentService.uploadAttachment(
              createdTask.id,
              {
                file: attachment.file,
                caption: attachment.caption,
              },
              {
                signal: controller.signal,
                onProgress: (progress) => {
                  if (!sessionActive()) return;
                  setCreateUploadProgress({
                    current: index + 1,
                    total: selectedFiles.length,
                    fileName: attachment.file.name,
                    progress,
                  });
                },
              }
            );

          ensureSession();
          completedIds.push(attachment.id);

          workingMeta = {
            ...workingMeta,
            total: workingMeta.total + 1,
            total_size:
              workingMeta.total_size +
              uploadedAttachment.file_size,
          };
        }
      }

      // Task and attachments successfully saved.
      pendingAttachments.setLocked(false);
      pendingAttachments.clearAttachments();

      setCreatedTaskId(null);
      setCreateUploadProgress(null);
      setFormData(createEmptyTaskForm());
      setIsCreateOpen(false);
      setPage(1);

      loadTasks();
    } catch (error) {
      if (!sessionActive()) {
        pendingAttachments.setLocked(false);
        pendingAttachments.clearAttachments();
        setFormData(createEmptyTaskForm());
        setIsCreateOpen(false);
        return;
      }
      if (savedTaskId) {
        // The task already exists. Never create it again
        // just because an attachment upload failed.
        pendingAttachments.setLocked(false);

        for (const id of completedIds) {
          pendingAttachments.removeAttachment(id);
        }

        const message =
          error instanceof Error &&
            error.name !== "AxiosError"
            ? error.message
            : await getAttachmentErrorMessage(error);

        if (!sessionActive()) return;
        setCreateError(
          `Task created successfully. ` +
          `${completedIds.length} of ${selectedFiles.length} ` +
          `attachment uploads confirmed. ${message} ` +
          `Close this dialog and open the saved task ` +
          `to verify its attachments before uploading again.`
        );

        setPage(1);
        loadTasks();
      } else {
        const rejected = axios.isAxiosError(error) &&
          [400, 403, 422].includes(error.response?.status ?? 0);
        setCreateUncertain(!rejected);
        setCreateError(rejected
          ? await getAttachmentErrorMessage(error)
          : "Task creation could not be confirmed. Close this dialog and check the task list before creating another task.");

        loadTasks();
      }
    } finally {
      createControllerRef.current = null;
      pendingAttachments.setLocked(false);
      creatingTaskRef.current = false;
      setCreateUploadProgress(null);
      setIsSaving(false);
    }
  }


  function closeCreateDialog() {
    if (isSaving || creatingTaskRef.current) return;
    if ((createdTaskId || createUncertain) && !window.confirm(
      "Check the task list and saved attachments before trying again. Closing discards remaining selected files. Continue?"
    )) return;
    createSessionRef.current = null;
    setCreateUncertain(false);

    pendingAttachments.setLocked(false);
    pendingAttachments.clearAttachments();

    setCreatedTaskId(null);
    setCreateUploadProgress(null);
    setCreateError("");
    setFormData(createEmptyTaskForm());
    setIsCreateOpen(false);
  }

  function openEditDialog(task: Task) {
    if (!isAuthenticated || !user || !canEditTask(task) || isSaving || ((isAttachmentBusy || isEditOpen) && editingUserId === user.id) || isCreateOpen || movingRef.current) return;
    setIsAttachmentBusy(false);
    setEditingUserId(user.id);
    const descriptions = getTaskDescriptions(task);

    setEditingTaskId(task.id);
    setOriginalAssignment({ creator: task.created_by, assignee: task.assignee_id });
    setEditError("");

    setOriginalDescriptions([...descriptions]);

    setEditFormData({
      title: task.title,
      descriptions: [...descriptions],
      status: task.status,
      priority: task.priority,
      due_date: task.due_date,
      assignee_id: task.assignee_id,
    });

    setIsEditOpen(true);
  }


  function resetEditDialog() {
    setIsEditOpen(false);
    setEditingTaskId(null);
    setEditingUserId(null);
    setOriginalAssignment(null);
    setOriginalDescriptions([]);
    setEditFormData(createEmptyTaskForm());
    setEditError("");
    setIsAttachmentBusy(false);
  }

  function closeEditDialog() {
      if (isSaving || isAttachmentBusy) return;

      resetEditDialog();
      loadTasks();
  }

  async function handleUpdateTask(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!editingTaskId || isSaving || isAttachmentBusy || !isAuthenticated || !user || editingUserId !== user.id || !editingTask || !canEditTask(editingTask)) return;

    setEditError("");

    const descriptionsChanged =
      editFormData.descriptions.length !==
      originalDescriptions.length ||
      editFormData.descriptions.some(
        (description, index) =>
          description !== originalDescriptions[index]
      );

    if (descriptionsChanged) {
      const validationError = validateTaskDescriptions(
        editFormData.descriptions
      );

      if (validationError) {
        setEditError(validationError);
        return;
      }
    }

    try {
      setIsSaving(true);

      const payload: Partial<TaskCreate> = {
        title: editFormData.title.trim(),
        status: editFormData.status,
        priority: editFormData.priority,
        due_date: editFormData.due_date,
      };

      if (canChangeEditAssignment && editFormData.assignee_id !== originalAssignment?.assignee) {
        payload.assignee_id = editFormData.assignee_id;
      }

      if (descriptionsChanged) {
        payload.descriptions = normalizeTaskDescriptions(
          editFormData.descriptions
        );
      }

      await taskService.updateTask(
        editingTaskId,
        payload
      );

      resetEditDialog();

      loadTasks();
    } catch {
      setEditError(
        "Unable to update task. Please check your permissions and input."
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(id: string) {
    const confirmed = window.confirm(
      "Are you sure you want to delete this task?",
    );

    if (!confirmed) return;

    try {
      await taskService.deleteTask(id);
      loadTasks();
    } catch {
      setError("Unable to delete task. Please try again.");
    }
  }

  function canEditTask(task: Task) {
    return !!user && (user.role === "ADMIN" || task.created_by === user.id || task.assignee_id === user.id);
  }

  function canDeleteTask() {
    return user?.role === "ADMIN";
  }

  function openCreateDialog(status: TaskStatus = "TODO") {
    if (!isAuthenticated || !user || isSaving || creatingTaskRef.current || isCreateOpen || isEditOpen || isAttachmentBusy || movingRef.current) return;
    pendingAttachments.setLocked(false);
    pendingAttachments.clearAttachments();
    setCreatedTaskId(null);
    setCreateUploadProgress(null);
    createSessionRef.current = localStorage.getItem("access_token");
    if (!createSessionRef.current) return;
    setCreateUncertain(false);
    setFormData({ ...createEmptyTaskForm(), status, assignee_id: user?.id ?? null });
    setCreateError("");
    setIsCreateOpen(true);
  }

  function canAssignToMe(task: Task) {
    return !!user && task.assignee_id === null &&
      (user.role === "ADMIN" || task.created_by === user.id);
  }

  async function handleAssignToMe(taskId: string) {
    const task = tasks.find((item) => item.id === taskId);
    if (!user || !task || !canAssignToMe(task) || movingRef.current || isLoadingTasks || isSaving || isCreateOpen || isEditOpen) return;

    movingRef.current = true;
    setIsMoving(true);
    setMoveError("");
    try {
      const updated = await taskService.updateTask(taskId, { assignee_id: user.id });
      setTasks((current) => current.flatMap((item) =>
        item.id !== taskId ? [item] :
          assigneeFilter && updated.assignee_id !== assigneeFilter ? [] : [updated]
      ));
    } catch {
      setMoveError("Unable to confirm assignment. Refreshing tasks from the server.");
    } finally {
      loadTasks();
      movingRef.current = false;
      setIsMoving(false);
    }
  }

  async function handleStatusChange(taskId: string, status: TaskStatus) {
    const task = tasks.find((item) => item.id === taskId);
    if (!task || !canEditTask(task) || task.status === status || movingRef.current || isLoadingTasks) return;
    movingRef.current = true;
    setIsMoving(true);
    setMoveError("");
    try {
      const updated = await taskService.updateTask(taskId, { status });
      setTasks((current) => current.flatMap((item) => item.id !== taskId ? [item] : statusFilter && updated.status !== statusFilter ? [] : [updated]));
    } catch {
      setMoveError("Unable to confirm the status update. Refreshing tasks from the server.");
    } finally {
      loadTasks();
      movingRef.current = false;
      setIsMoving(false);
    }
  }

  if (isLoading || !isAuthenticated || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Loading tasks...</p>
      </div>
    );
  }

  const canChangeEditAssignment = !!user && !!originalAssignment && (
    user.role === "ADMIN" || (
      originalAssignment.creator === user.id &&
      (originalAssignment.assignee === null || originalAssignment.assignee === user.id)
    )
  );

  function getAssigneeName(task: Task): string | undefined {
    if (!task.assignee_id) return undefined;
    if (task.assignee_id === user?.id) return user.full_name;
    return teamMembers.find((member) => member.id === task.assignee_id)?.full_name;
  }

  const totalPages = meta?.total_pages ?? 0;

  const editingTask = editingTaskId && editingUserId === user.id
    ? tasks.find((task) => task.id === editingTaskId) ?? null
    : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 [color-scheme:light]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-slate-200 bg-white p-6 lg:block">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-blue-600 p-2 text-white">
            <ListTodo size={22} />
          </div>
          <span className="text-xl font-bold text-slate-900">TaskFlow</span>
        </div>

        <nav className="mt-12 space-y-2">
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-slate-600 transition hover:bg-slate-50 hover:text-blue-700"
          >
            <LayoutDashboard size={19} />
            Dashboard
          </button>

          <button
            type="button"
            onClick={() => router.push("/tasks")}
            className="flex w-full items-center gap-3 rounded-lg bg-blue-50 px-4 py-3 font-medium text-blue-700"
          >
            <ListTodo size={19} />
            Tasks
          </button>

          <button
            type="button"
            onClick={() => router.push("/reports/accomplishments")}
            className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-slate-600 transition hover:bg-slate-50 hover:text-blue-700"
          >
            <FileText size={19} />
            Accomplishment Reports
          </button>
          <button
            type="button"
            onClick={() => router.push("/reports/history")}
            className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-slate-600 transition hover:bg-slate-50 hover:text-blue-700"
          >
            <History size={19} />
            Report History
          </button>

          {user.role === "ADMIN" && (
            <button
              type="button"
              onClick={() => router.push("/users")}
              className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-slate-600 transition hover:bg-slate-50 hover:text-blue-700"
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
          className="absolute bottom-6 left-6 flex items-center gap-3 text-sm font-medium text-slate-500 transition hover:text-red-600"
        >
          <LogOut size={19} />
          Sign out
        </button>
      </aside>

      <main className="p-6 lg:ml-64 lg:p-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">Workspace / Tasks</p>
            <h1 className="mt-2 text-3xl font-bold text-slate-900">Tasks</h1>
            <p className="mt-2 text-sm text-slate-500">
              Manage and track your team&apos;s work.
            </p>
          </div>

          <div className="flex gap-3">
            <button
              disabled={isMoving}
              onClick={() => openCreateDialog()}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <Plus size={18} />
              Add Task
            </button>

            <button
              onClick={() => router.push("/dashboard")}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Back to Dashboard
            </button>
          </div>
        </header>

        <section className="mt-8 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row">
            <div className="relative flex-1">
              <Search
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                disabled={isMoving}
                aria-label="Search tasks"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Search tasks..."
                className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 bg-white text-slate-800 placeholder:text-slate-500"
              />
            </div>

            <select
              disabled={isMoving}
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm outline-none focus:border-blue-500 bg-white text-slate-800 focus:ring-2 focus:ring-blue-100"
            >
              <option value="">All Statuses</option>
              <option value="TODO">To Do</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
            </select>

            <select
              disabled={isMoving}
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(event) => {
                setPriorityFilter(event.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm outline-none focus:border-blue-500 bg-white text-slate-800 focus:ring-2 focus:ring-blue-100"
            >
              <option value="">All Priorities</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
            </select>

            {user.role === "ADMIN" && (
              <select
                disabled={isMoving}
                aria-label="Filter by assignee"
                value={assigneeFilter}
                onChange={(event) => {
                  setAssigneeFilter(event.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm outline-none focus:border-blue-500 bg-white text-slate-800 focus:ring-2 focus:ring-blue-100"
              >
                <option value="">All Assignees</option>
                {teamMembers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.full_name}
                  </option>
                ))}
              </select>
            )}

            <button
              disabled={isMoving}
              onClick={loadTasks}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white text-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw size={16} />
              Refresh
            </button>
          </div>

          {error && (
            <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <TaskViewToggle value={viewMode} onChange={changeView} disabled={isMoving || isSaving} />
            {viewMode === "kanban" && <p className="text-xs text-slate-600">Board statistics and columns show the current page only.</p>}
          </div>
          {moveError && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{moveError}</p>}
          {viewMode === "kanban" ? (
            <div className="mt-6">
              {isLoadingTasks ? <p className="py-12 text-center text-sm text-slate-500">Loading board...</p> : (
                <TaskKanbanBoard tasks={tasks} disabled={isMoving || isSaving} canEditTask={canEditTask} canDeleteTask={canDeleteTask} canAssignToMe={canAssignToMe} onAssignToMe={handleAssignToMe} getAssigneeName={getAssigneeName} onEdit={openEditDialog} onDelete={handleDelete} onAddTask={openCreateDialog} onStatusChange={handleStatusChange} />
              )}
            </div>
          ) : (
            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[750px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="px-4 py-3 font-semibold">Task</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Priority</th>
                    <th className="px-4 py-3 font-semibold">Due Date</th>
                    <th className="px-4 py-3 font-semibold">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {isLoadingTasks ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-12 text-center text-slate-500"
                      >
                        Loading tasks...
                      </td>
                    </tr>
                  ) : tasks.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-12 text-center text-slate-500"
                      >
                        No tasks found.
                      </td>
                    </tr>
                  ) : (
                    tasks.map((task) => (
                      <tr
                        key={task.id}
                        className="border-b border-slate-100 hover:bg-slate-50"
                      >

                        <td className="px-4 py-4 align-top">
                          <p className="font-medium text-slate-900">
                            {task.title}
                          </p>
                          <p className="mt-1 text-xs text-slate-600">Assignee: {getAssigneeName(task) ?? (task.assignee_id ? "Assigned" : "Unassigned")}</p>

                          {getTaskDescriptions(task).some(
                            (description) => description.trim().length > 0
                          ) ? (
                            <div className="mt-2 max-w-md">
                              <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-4 pr-2 text-xs text-slate-500">
                                {getTaskDescriptions(task)
                                  .filter(
                                    (description) =>
                                      description.trim().length > 0
                                  )
                                  .map((description, index) => (
                                    <li
                                      key={index}
                                      className="whitespace-pre-wrap break-words leading-relaxed"
                                    >
                                      {description}
                                    </li>
                                  ))}
                              </ul>

                              <p className="mt-2 text-xs font-medium text-slate-400">
                                {
                                  getTaskDescriptions(task).filter(
                                    (description) =>
                                      description.trim().length > 0
                                  ).length
                                }{" "}
                                {getTaskDescriptions(task).filter(
                                  (description) =>
                                    description.trim().length > 0
                                ).length === 1
                                  ? "description"
                                  : "descriptions"}
                              </p>
                            </div>
                          ) : (
                            <p className="mt-1 text-xs text-slate-400">
                              No description
                            </p>
                          )}
                        </td>


                        <td className="px-4 py-4">
                          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
                            {task.status.replace("_", " ")}
                          </span>
                        </td>

                        <td className="px-4 py-4">
                          <span className="text-sm text-slate-700">
                            {task.priority}
                          </span>
                        </td>

                        <td className="px-4 py-4 text-slate-600">
                          {task.due_date
                            ? new Date(task.due_date).toLocaleDateString()
                            : "No due date"}
                        </td>

                        <td className="px-4 py-4">
                          <div className="flex flex-wrap items-center gap-2">
                          {canAssignToMe(task) && (
                            <button
                              type="button"
                              disabled={isMoving || isSaving || isLoadingTasks}
                              onClick={() => handleAssignToMe(task.id)}
                              aria-label={`Assign ${task.title} to me`}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-2 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                            >
                              <UserPlus size={15} />
                              Assign to Me
                            </button>
                          )}
                          {(user.role === "ADMIN" ||
                            task.created_by === user.id ||
                            task.assignee_id === user.id) && (
                              <button
                                type="button"
                                disabled={isMoving || isSaving}
                                onClick={() => openEditDialog(task)}
                                title="Edit task"
                                aria-label="Edit task"
                                className="rounded-lg p-2 text-slate-600 hover:bg-blue-50 hover:text-blue-600"
                              >
                                <Pencil size={17} />
                              </button>
                            )}
                          {user.role === "ADMIN" && (
                            <button
                              type="button"
                              disabled={isMoving || isSaving}
                              onClick={() => handleDelete(task.id)}
                              title="Delete task"
                              aria-label="Delete task"
                              className="rounded-lg p-2 text-slate-600 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 size={17} />
                            </button>
                          )}
                          {!canEditTask(task) && (
                            <span className="text-xs text-slate-500">
                              View only
                            </span>
                          )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
            <p className="text-sm text-slate-500">
              Showing {tasks.length} of {meta?.total ?? 0} matching tasks
            </p>

            <div className="flex items-center gap-3">
              <button
                disabled={page <= 1 || isLoadingTasks || isMoving}
                onClick={() => setPage((current) => current - 1)}
                className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={18} />
              </button>

              <span className="text-sm text-slate-600">
                Page {page} of {Math.max(1, totalPages)}
              </span>

              <button
                disabled={
                  page >= totalPages || isLoadingTasks || isMoving || totalPages === 0
                }
                onClick={() => setPage((current) => current + 1)}
                className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        </section>

        {isCreateOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
              <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-6 py-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Create New Task
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Add a task to your team&apos;s workspace.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isSaving}
                  onClick={closeCreateDialog}
                  aria-label="Close create task dialog"
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                >
                  <X size={22} />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
                <form id="create-task-form" onSubmit={handleCreateTask}>
                  <fieldset disabled={isSaving || !!createdTaskId || createUncertain} className="min-w-0 space-y-4">
                <div>
                  <label htmlFor="create-task-title" className="mb-1 block text-sm font-medium text-slate-700">Task Title *</label>
                  <input id="create-task-title" placeholder="Enter task title" required minLength={3} maxLength={200} value={formData.title} onChange={(event) => setFormData((current) => ({ ...current, title: event.target.value }))} className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                </div>
                <TaskDescriptionFields
                  descriptions={formData.descriptions}
                  onChange={(descriptions) =>
                    setFormData((current) => ({
                      ...current,
                      descriptions,
                    }))
                  }
                  disabled={isSaving}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-sm font-medium text-slate-700">
                      Status
                    </label>
                    <select
                      value={formData.status}
                      onChange={(event) =>
                        setFormData({
                          ...formData,
                          status: event.target.value as TaskStatus,
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white text-slate-800 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    >
                      <option value="TODO">To Do</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="COMPLETED">Completed</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium text-slate-700">
                      Priority
                    </label>
                    <select
                      value={formData.priority}
                      onChange={(event) =>
                        setFormData({
                          ...formData,
                          priority: event.target.value as TaskPriority,
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white text-slate-800 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    >
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Due Date
                  </label>
                  <input
                    type="datetime-local"
                    value={formatLocalDateTime(formData.due_date)}
                    onChange={(event) =>
                      setFormData({
                        ...formData,
                        due_date: event.target.value
                          ? new Date(event.target.value).toISOString()
                          : null,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white text-slate-800 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label htmlFor="create-assignee" className="mb-1 block text-sm font-medium text-slate-700">Assign To</label>
                  <select
                    id="create-assignee"
                    disabled={isSaving}
                    value={formData.assignee_id ?? ""}
                    onChange={(event) => setFormData((current) => ({ ...current, assignee_id: event.target.value || null }))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-800 disabled:bg-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="">Unassigned</option>
                    <option value={user.id}>{user.full_name} (Me)</option>
                    {user.role === "ADMIN" && teamMembers.filter((member) => member.is_active && member.id !== user.id).map((member) => (
                      <option key={member.id} value={member.id}>{member.full_name} ({member.role})</option>
                    ))}
                  </select>
                </div>

                  </fieldset>
                </form>
                <div className="mt-6">
                  <PendingTaskAttachments
                    attachments={pendingAttachments.attachments}
                    meta={pendingAttachments.meta}
                    error={pendingAttachments.error}
                    disabled={isSaving || !!createdTaskId || createUncertain}
                    onFilesSelected={pendingAttachments.addFiles}
                    onRemove={pendingAttachments.removeAttachment}
                    onUpdateCaption={pendingAttachments.updateCaption}
                    onClearError={pendingAttachments.clearError}
                  />
                </div>
                {createUploadProgress && (
                  <div role="status" className="mt-4 space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
                    <p className="font-semibold">Uploading attachments ({createUploadProgress.current} / {createUploadProgress.total})</p>
                    <p className="break-all">{createUploadProgress.fileName}</p>
                    <progress className="w-full" max={100} value={createUploadProgress.progress} aria-label="Attachment upload progress" />
                    <p className="text-right text-xs">{createUploadProgress.progress}%</p>
                  </div>
                )}
                {createError && (
                  <div role="alert" className={`mt-4 whitespace-pre-wrap break-words rounded-lg p-3 text-sm ${createdTaskId ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700"}`}>
                    {createError}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-slate-200 bg-white px-6 py-4">
                <button type="button" disabled={isSaving} onClick={closeCreateDialog} className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                  {createdTaskId || createUncertain ? "Close" : "Cancel"}
                </button>
                {(!createdTaskId || isSaving) && !createUncertain && (
                  <button type="submit" form="create-task-form" disabled={isSaving || !!createdTaskId || createUncertain || formData.title.trim().length < 3} className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">
                    {isSaving ? (createdTaskId ? "Uploading attachments..." : "Creating...") : "Create Task"}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {isEditOpen && editingUserId === user.id && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
              <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-6 py-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Edit Task
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Update the task details.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isSaving || isAttachmentBusy}
                  onClick={closeEditDialog}
                  aria-label="Close edit task dialog"
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                >
                  <X size={22} />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
                <form id="edit-task-form" onSubmit={handleUpdateTask} className="space-y-4">
                  <div>
                    <label className="mb-1 block text-sm font-medium text-slate-700">
                      Task Title *
                    </label>
                    <input
                      required
                      minLength={3}
                      maxLength={200}
                      value={editFormData.title}
                      onChange={(event) =>
                        setEditFormData({
                          ...editFormData,
                          title: event.target.value,
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white text-slate-800 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>

                  <TaskDescriptionFields
                    descriptions={editFormData.descriptions}
                    onChange={(descriptions) =>
                      setEditFormData((current) => ({
                        ...current,
                        descriptions,
                      }))
                    }
                    disabled={isSaving}
                  />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm font-medium text-slate-700">
                        Status
                      </label>
                      <select
                        value={editFormData.status}
                        onChange={(event) =>
                          setEditFormData({
                            ...editFormData,
                            status: event.target.value as TaskStatus,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white text-slate-800 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      >
                        <option value="TODO">To Do</option>
                        <option value="IN_PROGRESS">In Progress</option>
                        <option value="COMPLETED">Completed</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-sm font-medium text-slate-700">
                        Priority
                      </label>
                      <select
                        value={editFormData.priority}
                        onChange={(event) =>
                          setEditFormData({
                            ...editFormData,
                            priority: event.target.value as TaskPriority,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white text-slate-800 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      >
                        <option value="LOW">Low</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HIGH">High</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium text-slate-700">
                      Due Date
                    </label>
                    <input
                      type="datetime-local"
                      value={formatLocalDateTime(editFormData.due_date)}
                      onChange={(event) =>
                        setEditFormData({
                          ...editFormData,
                          due_date: event.target.value
                            ? new Date(event.target.value).toISOString()
                            : null,
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white text-slate-800 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-assignee" className="mb-1 block text-sm font-medium text-slate-700">Assign To</label>
                    <select
                      id="edit-assignee"
                      disabled={isSaving || !canChangeEditAssignment}
                      value={editFormData.assignee_id ?? ""}
                      onChange={(event) => setEditFormData((current) => ({ ...current, assignee_id: event.target.value || null }))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-800 disabled:bg-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    >
                      <option value="">Unassigned</option>
                      <option value={user.id}>{user.full_name} (Me)</option>
                      {user.role === "ADMIN" && teamMembers.filter((member) => member.is_active && member.id !== user.id).map((member) => (
                        <option key={member.id} value={member.id}>{member.full_name} ({member.role})</option>
                      ))}
                      {editFormData.assignee_id && editFormData.assignee_id !== user.id && !(user.role === "ADMIN" && teamMembers.some((member) => member.is_active && member.id === editFormData.assignee_id)) && (
                        <option value={editFormData.assignee_id}>{teamMembers.find((member) => member.id === editFormData.assignee_id)?.full_name ?? "Assigned user"}</option>
                      )}
                    </select>
                  </div>

                  {editError && (
                    <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                      {editError}
                    </p>
                  )}

                </form>

                {editingTask && canEditTask(editingTask) ? (
                  <div className="mt-6">
                    <TaskAttachments
                      key={`${user.id}:${editingTask.id}`}
                      task={editingTask}
                      currentUser={user}
                      disabled={isSaving}
                      onBusyChange={setIsAttachmentBusy}
                    />
                  </div>
                ) : (
                  <p role="status" className="mt-6 rounded-lg bg-slate-100 p-3 text-sm text-slate-600">
                    Task access or availability has changed. Close this dialog and refresh the task list.
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-slate-200 bg-white px-6 py-4">
                <button
                  type="button"
                  disabled={isSaving || isAttachmentBusy}
                  onClick={closeEditDialog}
                  className="rounded-lg border border-slate-200 bg-white text-slate-700 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  form="edit-task-form"
                  disabled={isSaving || isAttachmentBusy || !editingTask || !canEditTask(editingTask) || editFormData.title.trim().length < 3}
                  className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {isSaving ? "Saving..." : isAttachmentBusy ? "Attachment operation in progress..." : "Save Changes"}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}