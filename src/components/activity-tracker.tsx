import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { trackActivity } from "@/lib/activity";

export function ActivityTracker() {
  const { user, loading } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const lastVisit = useRef("");

  useEffect(() => {
    if (loading) return;
    if (!user) {
      lastVisit.current = "";
      return;
    }
    const visitKey = `${user.id}:${pathname}`;
    if (lastVisit.current === visitKey) return;
    lastVisit.current = visitKey;
    void trackActivity(user.id, "page_view", pathname);
  }, [loading, pathname, user]);

  return null;
}
