  const EPG_REFRESH_DEFAULT_HINT = "Triggers Jellyfin Guide refresh (admins) and reloads EPG listings.";

  function renderActivityPill() {
    const pill = rootEl?.querySelector("#lf-activity-pill");
    if (!pill) return;
    const textEl = pill.querySelector(".lf-activity-text");
    const active = Array.from(state.activities.values());
    if (active.length > 0) {
      const primary = active[0];
      const suffix = active.length > 1 ? ` (+${active.length - 1})` : "";
      pill.hidden = false;
      pill.className = "lf-activity-pill running";
      if (textEl) textEl.textContent = `${primary.text}${suffix}`;
      pill.title = active.map((a) => a.detail || a.text).join(" · ");
      let stopBtn = pill.querySelector(".lf-activity-stop");
      if (state.activities.has("epg-grid")) {
        if (!stopBtn) {
          stopBtn = document.createElement("button");
          stopBtn.type = "button";
          stopBtn.className = "lf-activity-stop";
          stopBtn.textContent = "Stop";
          stopBtn.style.cssText = "margin-left:6px;padding:1px 6px;border-radius:4px;border:1px solid #ef4444;background:rgba(239,68,68,0.18);color:#ef4444;font-size:0.68rem;font-weight:700;cursor:pointer;line-height:1.3;";
          stopBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            state.epgAutoLoading = false;
            state.epgGridRequestId++;
            clearActivity("epg-grid");
          });
          pill.append(stopBtn);
        }
      } else {
        stopBtn?.remove();
      }
      return;
    }
    pill.querySelector(".lf-activity-stop")?.remove();
    if (state.activityFlash.text) {
      pill.hidden = false;
      pill.className = `lf-activity-pill${state.activityFlash.tone ? ` ${state.activityFlash.tone}` : ""}`;
      if (textEl) textEl.textContent = state.activityFlash.text;
      pill.title = state.activityFlash.detail || state.activityFlash.text;
      return;
    }
    pill.hidden = true;
    pill.className = "lf-activity-pill";
    if (textEl) textEl.textContent = "";
    pill.title = "";
  }

  function setActivity(id, text, detail = text) {
    if (state.activityFlash.timer) {
      window.clearTimeout(state.activityFlash.timer);
      state.activityFlash.timer = null;
    }
    state.activityFlash.text = "";
    state.activityFlash.detail = "";
    state.activityFlash.tone = "";
    state.activities.set(id, { text, detail });
    renderActivityPill();
  }

  function clearActivity(id, doneText = "", tone = "ok", autoHideMs = 4000, doneDetail = doneText) {
    state.activities.delete(id);
    if (state.activityFlash.timer) {
      window.clearTimeout(state.activityFlash.timer);
      state.activityFlash.timer = null;
    }
    if (state.activities.size === 0 && doneText) {
      state.activityFlash.text = doneText;
      state.activityFlash.detail = doneDetail || doneText;
      state.activityFlash.tone = tone;
      if (autoHideMs > 0) {
        state.activityFlash.timer = window.setTimeout(() => {
          state.activityFlash.text = "";
          state.activityFlash.detail = "";
          state.activityFlash.tone = "";
          state.activityFlash.timer = null;
          renderActivityPill();
        }, autoHideMs);
      }
    }
    renderActivityPill();
  }

  function renderEpgRefreshUi() {
    const r = state.epgRefresh;
    const btn = settingsModalEl?.querySelector("#lf-set-refresh-epg");
    const statusEl = settingsModalEl?.querySelector("#lf-set-refresh-epg-status");
    if (btn) btn.disabled = Boolean(r.running);
    if (statusEl) {
      statusEl.className = r.tone ? `lf-settings-status ${r.tone}` : "lf-settings-status";
      statusEl.textContent = r.statusText || EPG_REFRESH_DEFAULT_HINT;
    }
  }

  function setEpgRefreshState({ running, pillText, statusText, tone = "", autoHideMs = 0 }) {
    const r = state.epgRefresh;
    if (typeof running === "boolean") r.running = running;
    if (statusText !== undefined) r.statusText = statusText;
    r.tone = tone;
    renderEpgRefreshUi();
    if (r.running) {
      setActivity("epg-refresh", pillText || "EPG…", statusText || pillText || "Refreshing EPG…");
    } else {
      clearActivity("epg-refresh", pillText || "", tone, autoHideMs, statusText || pillText || "");
    }
  }

  async function pollGuideTaskUntilDone(taskId) {
    // Poll until RefreshGuide finishes (up to 15 minutes safety ceiling)
    const deadline = Date.now() + 900000;
    let consecutiveErrors = 0;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const cur = await apiJson(`ScheduledTasks/${encodeURIComponent(taskId)}`);
        consecutiveErrors = 0;
        if (!cur || cur.State !== "Running") {
          return true;
        }
        const pct = Number.isFinite(cur.CurrentProgressPercentage)
          ? Math.round(cur.CurrentProgressPercentage)
          : null;
        setEpgRefreshState({
          running: true,
          pillText: pct !== null ? `EPG ${pct}%` : "EPG…",
          statusText: pct !== null ? `Refreshing Jellyfin guide (${pct}%)…` : "Refreshing Jellyfin guide…",
        });
      } catch {
        consecutiveErrors += 1;
        if (consecutiveErrors >= 5) return false;
      }
    }
    return false;
  }

  async function reloadVisibleEpgViews() {
    try {
      const res = await apiJson("JellyLive/refresh-epg", { method: "POST" });
      if (res && typeof res.programCount === "number") {
        state.hasFallbackEpg = res.programCount > 0;
      }
    } catch {
      /* ignore */
    }
    const reloadTasks = [];
    if (state.activeTab === TAB_EPG) {
      reloadTasks.push(renderEpgGrid(state.epgLimit, true));
    }
    if (state.selectedChannelId) {
      const ch = state.channels.find((c) => c.Id === state.selectedChannelId);
      if (ch) reloadTasks.push(loadChannelEpg(ch));
    }
    if (reloadTasks.length) {
      await Promise.allSettled(reloadTasks);
    }
  }

  async function watchRunningGuideTaskIfAny() {
    if (state.epgRefresh.running) return;
    try {
      const me = await apiJson("Users/Me");
      if (!me?.Policy?.IsAdministrator) return;
      const tasks = await apiJson("ScheduledTasks");
      const guideTask = Array.isArray(tasks)
        ? tasks.find((t) => t?.Key === "RefreshGuide" || normalizeName(t?.Name) === "refresh guide")
        : null;
      if (!guideTask?.Id || guideTask.State !== "Running") return;

      const pct = Number.isFinite(guideTask.CurrentProgressPercentage)
        ? Math.round(guideTask.CurrentProgressPercentage)
        : null;
      setEpgRefreshState({
        running: true,
        pillText: pct !== null ? `EPG ${pct}%` : "EPG…",
        statusText: pct !== null ? `Refreshing Jellyfin guide (${pct}%)…` : "Refreshing Jellyfin guide…",
      });
      const finished = await pollGuideTaskUntilDone(guideTask.Id);
      setEpgRefreshState({
        running: true,
        pillText: "EPG reload…",
        statusText: "Reloading EPG listings…",
      });
      await reloadVisibleEpgViews();
      setEpgRefreshState({
        running: false,
        pillText: finished ? "EPG updated" : "EPG running",
        statusText: finished
          ? "Jellyfin guide and EPG listings updated."
          : "Jellyfin guide refresh is still running on the server - listings refreshed.",
        tone: "ok",
        autoHideMs: 4500,
      });
    } catch {
      /* ignore */
    }
  }

  async function refreshEpgNow() {
    if (state.epgRefresh.running) return;

    setEpgRefreshState({
      running: true,
      pillText: "EPG…",
      statusText: "Starting EPG refresh…",
      tone: "",
    });
    let triggeredGuideTask = false;
    let guideFinished = false;

    try {
      // 1. If current user is an admin, trigger Jellyfin's built-in Refresh Guide scheduled task
      let isAdmin = false;
      try {
        const me = await apiJson("Users/Me");
        isAdmin = Boolean(me?.Policy?.IsAdministrator);
      } catch {
        isAdmin = false;
      }

      if (isAdmin) {
        try {
          const tasks = await apiJson("ScheduledTasks");
          const guideTask = Array.isArray(tasks)
            ? tasks.find((t) => t?.Key === "RefreshGuide" || normalizeName(t?.Name) === "refresh guide")
            : null;
          if (guideTask?.Id) {
            if (guideTask.State !== "Running") {
              await apiJson(`ScheduledTasks/Running/${encodeURIComponent(guideTask.Id)}`, { method: "POST" });
            }
            triggeredGuideTask = true;
            setEpgRefreshState({
              running: true,
              pillText: "EPG 0%",
              statusText: "Refreshing Jellyfin guide…",
            });
            guideFinished = await pollGuideTaskUntilDone(guideTask.Id);
          }
        } catch {
          // Non-fatal: continue with fallback XMLTV refresh and UI reload
        }
      }

      // 2. Refresh JellyLive fallback XMLTV cache & reload currently visible EPG views
      setEpgRefreshState({
        running: true,
        pillText: "EPG reload…",
        statusText: "Reloading EPG listings…",
      });
      await reloadVisibleEpgViews();

      if (triggeredGuideTask && !guideFinished) {
        setEpgRefreshState({
          running: false,
          pillText: "EPG running",
          statusText: "Jellyfin guide refresh is still running on the server - listings refreshed.",
          tone: "ok",
          autoHideMs: 6000,
        });
      } else if (triggeredGuideTask) {
        setEpgRefreshState({
          running: false,
          pillText: "EPG updated",
          statusText: "Jellyfin guide and EPG listings updated.",
          tone: "ok",
          autoHideMs: 4500,
        });
      } else {
        setEpgRefreshState({
          running: false,
          pillText: "EPG updated",
          statusText: "EPG listings reloaded.",
          tone: "ok",
          autoHideMs: 4500,
        });
      }
    } catch (err) {
      setEpgRefreshState({
        running: false,
        pillText: "EPG failed",
        statusText: `EPG refresh failed: ${err?.message || "unknown error"}`,
        tone: "err",
        autoHideMs: 6000,
      });
    }
  }
