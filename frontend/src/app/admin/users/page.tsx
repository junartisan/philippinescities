"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Eye, Search, Users } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import { AdminUserDialog } from "@/components/admin-user-dialog";
import {
  Alert,
  Avatar,
  buttonClass,
  EmptyState,
  inputClass,
  PageLoader,
  selectClass,
} from "@/components/ui";
import { userRoles } from "@/lib/roles";
import { cn, formatDate } from "@/lib/utils";
import type { Role, User } from "@/lib/types";

const roleOptions: Role[] = ["user", "owner", "editor", "supervisor", "admin"];

const roleLabels: Record<Role, string> = {
  user: "User",
  owner: "Business owner",
  contributor: "Contributor",
  editor: "Editor",
  supervisor: "Supervisor",
  admin: "Administrator",
};

type UserSort = "newest" | "oldest" | "name_asc" | "name_desc" | "email_asc";
type RoleFilter = "all" | "owner" | "editor" | "supervisor" | "admin" | "subscribed";

const sortTabs: Array<{ value: UserSort; label: string }> = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "name_asc", label: "Name A–Z" },
  { value: "name_desc", label: "Name Z–A" },
  { value: "email_asc", label: "Email A–Z" },
];

const roleTabs: Array<{ value: RoleFilter; label: string }> = [
  { value: "all", label: "All users" },
  { value: "owner", label: "Business owners" },
  { value: "subscribed", label: "Subscribers" },
  { value: "editor", label: "Editors" },
  { value: "supervisor", label: "Supervisors" },
  { value: "admin", label: "Administrators" },
];

export default function AdminUsersPage() {
  const { user: currentUser, updateUser } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [sort, setSort] = useState<UserSort>("newest");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [profileUser, setProfileUser] = useState<User | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (appliedSearch) params.set("search", appliedSearch);
      if (sort) params.set("sort", sort);
      if (roleFilter === "subscribed") {
        params.set("subscribed", "true");
      } else if (roleFilter !== "all") {
        params.set("role", roleFilter);
      }
      const query = params.toString();
      const data = await api<User[]>(
        `/api/admin/users${query ? `?${query}` : ""}`,
      );
      setUsers(data);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, sort, roleFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedSearch(search.trim());
  }

  async function changeRoles(target: User, nextRoles: Role[]) {
    if (nextRoles.length === 0) {
      setError("Each user must have at least one role.");
      return;
    }
    setBusyId(target.id);
    setNotice("");
    try {
      const updated = await api<User>(`/api/admin/users/${target.id}/role`, {
        method: "PATCH",
        body: { roles: nextRoles },
      });
      setUsers((previous) =>
        previous.map((user) => (user.id === updated.id ? updated : user)),
      );
      if (currentUser?.id === updated.id) {
        updateUser(updated);
      }
      const labels = userRoles(updated)
        .map((role) => roleLabels[role])
        .join(", ");
      setNotice(`${updated.full_name}: ${labels}.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  function toggleRole(target: User, role: Role, checked: boolean) {
    const selected = userRoles(target);
    const nextRoles = checked
      ? Array.from(new Set([...selected, role]))
      : selected.filter((current) => current !== role);
    void changeRoles(target, nextRoles);
  }

  function handleProfileUpdated(updated: User) {
    setUsers((previous) =>
      previous.map((user) => (user.id === updated.id ? updated : user)),
    );
    setProfileUser(updated);
    if (currentUser?.id === updated.id) {
      updateUser(updated);
    }
    setNotice(`${updated.full_name} updated.`);
    setError("");
  }

  function handleProfileDeleted(userId: number) {
    const deleted = profileUser;
    setUsers((previous) => previous.filter((user) => user.id !== userId));
    setProfileUser(null);
    setNotice(`${deleted?.full_name ?? "User"} deleted.`);
    setError("");
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Users</h2>
        <p className="mt-1 text-sm text-slate-500">
          Tick every role that applies: User, Business owner, Editor, Supervisor,
          or Administrator. You cannot change your own roles.
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {roleTabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setRoleFilter(tab.value)}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-medium transition-colors",
                roleFilter === tab.value
                  ? "bg-emerald-700 text-white"
                  : "bg-white text-slate-600 ring-1 ring-inset ring-stone-200 hover:text-slate-900",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {sortTabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setSort(tab.value)}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-medium transition-colors",
                sort === tab.value
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-600 ring-1 ring-inset ring-stone-200 hover:text-slate-900",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className={cn(inputClass, "pl-9")}
            placeholder="Search by name or email"
          />
        </div>
        <button type="submit" className={buttonClass("secondary")}>
          Search
        </button>
      </form>

      {error ? <Alert>{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {loading ? (
        <PageLoader label="Loading users…" />
      ) : users.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No users found"
          description="Try a different search term."
        />
      ) : (
        <ul className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white shadow-sm">
          {users.map((user) => {
            const isSelf = currentUser?.id === user.id;
            return (
              <li
                key={user.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={user.full_name} seed={user.id} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {user.full_name}
                      {isSelf ? (
                        <span className="ml-2 text-xs font-normal text-emerald-700">
                          You
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {user.email} · Joined {formatDate(user.created_at)}
                    </p>
                  </div>
                </div>
                <div className="sm:text-right">
                  <span className="text-xs text-slate-400">Roles</span>
                  <div className="mt-2 flex flex-wrap gap-2 sm:justify-end">
                    {roleOptions.map((role) => {
                      const checked = userRoles(user).includes(role);
                      return (
                        <label
                          key={role}
                          className={cn(
                            "inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition",
                            checked
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                              : "border-stone-200 bg-white text-slate-600 hover:border-stone-300",
                            isSelf || busyId === user.id
                              ? "cursor-not-allowed opacity-60"
                              : "",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isSelf || busyId === user.id}
                            onChange={(event) =>
                              toggleRole(user, role, event.target.checked)
                            }
                            className="h-3.5 w-3.5 accent-emerald-600"
                          />
                          {roleLabels[role]}
                        </label>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileUser(user);
                      setError("");
                    }}
                    className={buttonClass("secondary", "sm", "mt-3")}
                  >
                    <Eye className="h-4 w-4" />
                    View profile
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {profileUser ? (
        <AdminUserDialog
          key={profileUser.id}
          user={profileUser}
          isSelf={currentUser?.id === profileUser.id}
          onClose={() => setProfileUser(null)}
          onUpdated={handleProfileUpdated}
          onDeleted={handleProfileDeleted}
        />
      ) : null}
    </div>
  );
}
