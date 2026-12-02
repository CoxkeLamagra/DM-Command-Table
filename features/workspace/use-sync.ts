"use client";
import { ApiError } from "@/features/shared/api";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getCampaign,
  CLIENT_INSTANCE_ID,
  pendingMutationCount,
} from "../shared/api";
import { createLiveUpdates, supportsLiveUpdates } from "./live-updates";

type MutationDetail = { campaignId: string | null; source: "local" | "remote" };

/** Polling interval used only while the live update stream is unavailable. */
export const FALLBACK_POLL_MS = 8_000;

export function useSync(
  campaignId: string | undefined,
  revision: number | undefined,
) {
  const [online, setOnline] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [updatesAvailable, setUpdatesAvailable] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [generation, setGeneration] = useState(0);
  const checking = useRef(false);
  const activeCampaign = useRef(campaignId);
  // The revision this tab is showing, and the newest one the server reported.
  const knownRevision = useRef(revision ?? 0);
  const serverRevision = useRef(revision ?? 0);
  // Revision refreshes that follow a save from this tab and have not
  // returned yet. While any is open, a newer server revision may be our own.
  const localRefreshes = useRef(0);
  const streaming = useRef(false);
  const retryEvaluation = useRef<number | undefined>(undefined);

  useEffect(() => {
    activeCampaign.current = campaignId;
    knownRevision.current = revision ?? 0;
    serverRevision.current = revision ?? 0;
    const timer = window.setTimeout(() => {
      setUpdatesAvailable(false);
      setConflict(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [campaignId, revision]);

  /** Shows the update banner once a newer revision is known not to be ours. */
  const evaluate = useCallback(() => {
    const run = () => {
      window.clearTimeout(retryEvaluation.current);
      if (serverRevision.current <= knownRevision.current) return;
      if (localRefreshes.current > 0 || pendingMutationCount() > 0) {
        // A save from this tab is still answering; look again shortly.
        retryEvaluation.current = window.setTimeout(run, 1_000);
        return;
      }
      setUpdatesAvailable(true);
    };
    run();
  }, []);

  const noteServerRevision = useCallback(
    (value: number) => {
      serverRevision.current = Math.max(serverRevision.current, value);
      evaluate();
    },
    [evaluate],
  );

  const checkRevision = useCallback(async () => {
    if (
      !campaignId ||
      !navigator.onLine ||
      document.visibilityState !== "visible" ||
      checking.current
    )
      return;
    checking.current = true;
    try {
      const campaign = await getCampaign(campaignId);
      if (activeCampaign.current !== campaignId) return;
      setOnline(true);
      setAccessError(null);
      noteServerRevision(campaign.revision);
    } catch (error) {
      if (activeCampaign.current === campaignId) {
        if (
          error instanceof ApiError &&
          [401, 403, 404].includes(error.status)
        ) {
          setOnline(true);
          setAccessError(
            error.status === 401
              ? "Your login session has expired. Sign in again."
              : "Campaign access is no longer available.",
          );
        } else setOnline(false);
      }
    } finally {
      checking.current = false;
    }
  }, [campaignId, noteServerRevision]);

  useEffect(() => {
    const live =
      campaignId && supportsLiveUpdates()
        ? createLiveUpdates({
            campaignId,
            onRevision(value) {
              if (activeCampaign.current !== campaignId) return;
              setOnline(true);
              setAccessError(null);
              noteServerRevision(value);
            },
            onStreaming(value) {
              streaming.current = value;
              // Catch anything missed while the stream was down.
              if (!value) void checkRevision();
            },
            onRevoked() {
              void checkRevision();
            },
          })
        : undefined;
    // Hidden tabs release their connection: browsers allow only six per
    // server over plain HTTP/1.1, shared by every tab.
    const syncLive = () => {
      if (navigator.onLine && document.visibilityState === "visible")
        live?.start();
      else live?.stop();
    };
    const onlineListener = () => {
      setOnline(true);
      syncLive();
      void checkRevision();
    };
    const offlineListener = () => {
      setOnline(false);
      syncLive();
    };
    const connectivity = (event: Event) =>
      setOnline(
        Boolean((event as CustomEvent<{ online: boolean }>).detail.online),
      );
    const mutation = (event: Event) => {
      const detail = (event as CustomEvent<MutationDetail>).detail;
      if (detail.campaignId !== campaignId) return;
      if (detail.source === "remote") {
        setUpdatesAvailable(true);
        void checkRevision();
      } else {
        localRefreshes.current++;
        void (async () => {
          try {
            const campaign = await getCampaign(campaignId);
            if (activeCampaign.current === campaignId) {
              knownRevision.current = Math.max(
                knownRevision.current,
                campaign.revision,
              );
              serverRevision.current = Math.max(
                serverRevision.current,
                campaign.revision,
              );
            }
          } catch {
            setOnline(false);
          } finally {
            localRefreshes.current--;
            evaluate();
          }
        })();
      }
    };
    const conflictListener = () => {
      setConflict(true);
      setUpdatesAvailable(true);
    };
    window.addEventListener("online", onlineListener);
    window.addEventListener("offline", offlineListener);
    window.addEventListener("workspace:connectivity", connectivity);
    window.addEventListener("workspace:mutation", mutation);
    window.addEventListener("workspace:conflict", conflictListener);
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel("dm-command-table");
      channel.onmessage = (event) => {
        if (event.data?.clientInstanceId !== CLIENT_INSTANCE_ID)
          window.dispatchEvent(
            new CustomEvent("workspace:mutation", { detail: event.data }),
          );
      };
    } catch {
      /* the live stream and polling remain active */
    }
    syncLive();
    // Fallback: poll only while the live stream is not connected.
    const timer = window.setInterval(() => {
      if (!streaming.current) void checkRevision();
    }, FALLBACK_POLL_MS);
    const visibility = () => {
      syncLive();
      if (document.visibilityState === "visible") void checkRevision();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("online", onlineListener);
      window.removeEventListener("offline", offlineListener);
      window.removeEventListener("workspace:connectivity", connectivity);
      window.removeEventListener("workspace:mutation", mutation);
      window.removeEventListener("workspace:conflict", conflictListener);
      document.removeEventListener("visibilitychange", visibility);
      window.clearInterval(timer);
      window.clearTimeout(retryEvaluation.current);
      live?.stop();
      streaming.current = false;
      channel?.close();
    };
  }, [campaignId, checkRevision, evaluate, noteServerRevision]);

  const reloadLatest = useCallback(async () => {
    if (campaignId) {
      const campaign = await getCampaign(campaignId);
      knownRevision.current = campaign.revision;
      serverRevision.current = campaign.revision;
    }
    setUpdatesAvailable(false);
    setConflict(false);
    setGeneration((value) => value + 1);
  }, [campaignId]);

  return {
    accessError,
    online,
    updatesAvailable,
    conflict,
    generation,
    reloadLatest,
  };
}
