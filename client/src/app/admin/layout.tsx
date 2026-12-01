"use client";

import { ReactNode, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useDispatch } from "react-redux";
import { AppDispatch } from "@/redux/store";
import { logout } from "@/redux/slices/auth/authSlice";
import { useAppSelector } from "@/redux/hooks";
import { isAdminRole } from "@/utils/authRole";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import dynamic from "next/dynamic";
import { LogOut } from "lucide-react";
import { useChatEnabled, useChatUnread } from "@/hooks/useChatAdmin";
import { UnreadBadge } from "@/components/admin/chat/UnreadBadge";

// Dynamically import AppSidebar to prevent SSR
const AppSidebar = dynamic(
  () => import("@/components/shadcn-space/blocks/sidebar-06/app-sidebar").then(mod => ({ default: mod.AppSidebar })),
  { 
    ssr: false,
    loading: () => <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
  }
);

export default function AdminLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { user } = useAppSelector((state) => state.auth);
  const [mounted, setMounted] = useState(false);
  // On a phone the sidebar is hidden behind the menu button, so the unread total of the chat is shown on that button too.
  const chatOn = useChatEnabled() === "open" && Boolean(user) && isAdminRole(user?.role);
  const chatUnread = useChatUnread(chatOn).unread;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    // Only run redirects after component is mounted
    if (!mounted) return;

    // Check if user is logged in
    if (!user) {
      router.replace("/login");
      return;
    }

    // Redirect if not admin
    if (!isAdminRole(user.role)) {
      router.replace("/");
      return;
    }
  }, [user, router, mounted]);

  const handleLogout = () => {
    dispatch(logout());
    router.push("/login");
  };

  // Show loading state while checking authentication or not mounted
  if (!mounted || !user || !isAdminRole(user.role)) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
      </div>
    );
  }

  return (
    <SidebarProvider className="p-4 bg-muted min-h-screen" style={{ "--sidebar-width": "272px" } as React.CSSProperties}>
      <AppSidebar />
      <div className="flex flex-1 flex-col gap-4 min-w-0 overflow-hidden">
        {/* Modern Admin Header */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-background px-4 shadow-sm w-full">
          <div className="flex items-center gap-3">
            <span className="relative inline-flex">
              <SidebarTrigger className="h-9 w-9 cursor-pointer rounded-lg bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-600" />
              <span className="pointer-events-none absolute -top-2.5 left-[55%] md:hidden">
                <UnreadBadge count={chatUnread} />
              </span>
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold leading-tight text-slate-900">Admin Panel</h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block">Welcome, {user.name}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
          >
            <LogOut className="h-4 w-4" /> Logout
          </button>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 rounded-xl bg-background p-2 sm:p-4 shadow-sm overflow-x-hidden overflow-y-auto w-full">
          {children}
        </main>
      </div>
    </SidebarProvider>
  );
}
