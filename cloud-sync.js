"use strict";

(() => {
  const SUPABASE_URL = "https://fvzcufehwpvpgzbdqgqj.supabase.co";
  const PUBLISHABLE_KEY = "sb_publishable_HXSUtfm8FXjWhbbFoES8WA_QquYmWOO";
  const WORKER_URL = SUPABASE_URL + "/functions/v1/yshmall-worker";

  function parseError(payload, fallback) {
    return payload?.msg || payload?.message || payload?.error_description ||
      payload?.error || fallback || "Não foi possível conectar à nuvem.";
  }

  async function responseJson(response) {
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(parseError(body, "A nuvem respondeu com HTTP " + response.status + "."));
    return body;
  }

  async function getSession(create = true) {
    const stored = await chrome.storage.local.get({ yshmallCloudAuth: null });
    let session = stored.yshmallCloudAuth;

    if (session?.access_token && Number(session.expires_at || 0) > Date.now() + 60_000) return session;

    if (session?.refresh_token) {
      const refreshResponse = await fetch(SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        headers: { apikey: PUBLISHABLE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: session.refresh_token })
      });
      if (refreshResponse.ok) {
        const refreshed = await refreshResponse.json();
        session = { ...refreshed, expires_at: Date.now() + Number(refreshed.expires_in || 3600) * 1000 };
        await chrome.storage.local.set({ yshmallCloudAuth: session, cloudUserId: session.user?.id || null });
        return session;
      }
      await chrome.storage.local.remove("yshmallCloudAuth");
      session = null;
    }

    if (!create) throw new Error("A extensão ainda não está conectada à conta em nuvem.");

    const signup = await fetch(SUPABASE_URL + "/auth/v1/signup", {
      method: "POST",
      headers: { apikey: PUBLISHABLE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ data: { app: "yshmall-messages" } })
    });
    if (!signup.ok) {
      const err = await signup.json().catch(() => ({}));
      const message = parseError(err, "Não foi possível criar uma sessão em nuvem.");
      if (/anonymous|disabled|not enabled|signups not allowed/i.test(message)) {
        throw new Error("A autenticação anônima ainda não está ativada no Supabase. Ative Anonymous Sign-Ins em Authentication → Sign In / Providers.");
      }
      throw new Error(message);
    }
    const created = await signup.json();
    if (!created.access_token || !created.refresh_token || !created.user?.id) {
      throw new Error("O Supabase não devolveu uma sessão anônima válida.");
    }
    session = { ...created, expires_at: Date.now() + Number(created.expires_in || 3600) * 1000 };
    await chrome.storage.local.set({ yshmallCloudAuth: session, cloudUserId: created.user.id });
    return session;
  }

  async function rest(path, options = {}, session = null) {
    const active = session || await getSession();
    const headers = new Headers(options.headers || {});
    headers.set("apikey", PUBLISHABLE_KEY);
    headers.set("Authorization", "Bearer " + active.access_token);
    if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    headers.set("Cache-Control", "no-store");
    const response = await fetch(SUPABASE_URL + "/rest/v1/" + path, { ...options, headers });
    if (response.status === 204) return null;
    return responseJson(response);
  }

  async function upsert(table, rows, session) {
    if (!rows.length) return [];
    return await rest(table + "?on_conflict=owner_id,client_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(rows)
    }, session);
  }

  function timeZone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Fortaleza"; }
    catch { return "America/Fortaleza"; }
  }

  async function syncAll() {
    const session = await getSession();
    const ownerId = session.user.id;
    const saved = await chrome.storage.local.get({ dailySchedules: [], messageGroups: [], cloudExecutionEnabled: false });
    const zone = timeZone();

    await rest("user_automation_settings?on_conflict=owner_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        owner_id: ownerId,
        cloud_execution_enabled: saved.cloudExecutionEnabled === true,
        time_zone: zone,
        updated_at: new Date().toISOString()
      })
    }, session);

    await upsert("message_groups", saved.messageGroups.map(group => ({
      owner_id: ownerId,
      client_id: String(group.id),
      name: String(group.name || "Grupo").slice(0, 80)
    })), session);

    const remoteGroups = await rest("message_groups?select=id,client_id&owner_id=eq." +
      encodeURIComponent(ownerId), {}, session);
    const groupIds = new Map((remoteGroups || []).map(group => [group.client_id, group.id]));

    await upsert("scheduled_messages", saved.dailySchedules.map(schedule => ({
      owner_id: ownerId,
      client_id: String(schedule.id),
      name: String(schedule.name || "Mensagem").slice(0, 120),
      chat_url: String(schedule.chatUrl || ""),
      message_text: String(schedule.messageText || ""),
      daily_time: String(schedule.time || "09:00") + ":00",
      time_zone: zone,
      enabled: schedule.enabled !== false,
      include_datetime: schedule.includeDateTime === true,
      datetime_format: ["br", "br_simple", "iso"].includes(schedule.dateTimeFormat) ? schedule.dateTimeFormat : "br"
    })), session);

    const remoteSchedules = await rest("scheduled_messages?select=id,client_id&owner_id=eq." +
      encodeURIComponent(ownerId), {}, session);
    const scheduleIds = new Map((remoteSchedules || []).map(schedule => [schedule.client_id, schedule.id]));

    await rest("message_group_members?owner_id=eq." + encodeURIComponent(ownerId), {
      method: "DELETE",
      headers: { Prefer: "return=minimal" }
    }, session);

    const memberships = [];
    for (const schedule of saved.dailySchedules) {
      const messageId = scheduleIds.get(String(schedule.id));
      for (const groupClientId of Array.isArray(schedule.groupIds) ? schedule.groupIds : []) {
        const groupId = groupIds.get(String(groupClientId));
        if (messageId && groupId) memberships.push({ owner_id: ownerId, group_id: groupId, message_id: messageId });
      }
    }
    if (memberships.length) {
      await rest("message_group_members", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify(memberships)
      }, session);
    }

    await chrome.storage.local.set({
      cloudUserId: ownerId,
      cloudLastSyncAt: Date.now(),
      cloudLastSyncError: ""
    });
    return { status: "synced", schedules: saved.dailySchedules.length, groups: saved.messageGroups.length };
  }

  async function deleteSchedule(clientId) {
    const session = await getSession();
    const owner = encodeURIComponent(session.user.id);
    return await rest("scheduled_messages?owner_id=eq." + owner + "&client_id=eq." + encodeURIComponent(clientId), {
      method: "DELETE",
      headers: { Prefer: "return=minimal" }
    }, session);
  }

  async function deleteGroup(clientId) {
    const session = await getSession();
    const owner = encodeURIComponent(session.user.id);
    const rows = await rest("message_groups?select=id&owner_id=eq." + owner +
      "&client_id=eq." + encodeURIComponent(clientId), {}, session);
    if (rows?.[0]?.id) {
      await rest("message_group_members?owner_id=eq." + owner + "&group_id=eq." +
        encodeURIComponent(rows[0].id), { method: "DELETE" }, session);
      await rest("message_groups?owner_id=eq." + owner + "&id=eq." +
        encodeURIComponent(rows[0].id), { method: "DELETE" }, session);
    }
  }

  async function executeGroup(clientId) {
    const session = await getSession();
    const rows = await rest("message_groups?select=id&owner_id=eq." +
      encodeURIComponent(session.user.id) + "&client_id=eq." + encodeURIComponent(clientId), {}, session);
    if (!rows?.[0]?.id) throw new Error("Grupo não encontrado na nuvem. Sincronize novamente.");
    return await rest("rpc/enqueue_message_group", {
      method: "POST",
      body: JSON.stringify({ p_group_id: rows[0].id })
    }, session);
  }

  async function connectDucksSession() {
    const session = await getSession();
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs.find(item => {
      try {
        const url = new URL(item.url);
        return ["duckapps.com.br", "app.duckapps.com.br"].includes(url.hostname) &&
          /^\/chat\/[^/]+\/?$/.test(url.pathname);
      } catch { return false; }
    });
    if (!tab?.id) throw new Error("Abra uma conversa do Ducks já autenticada e selecione essa aba antes de conectar.");

    const originData = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => ({
        origin: location.origin,
        localStorage: Object.keys(localStorage).map(name => ({ name, value: localStorage.getItem(name) })),
        sessionStorage: Object.keys(sessionStorage).map(name => ({ name, value: sessionStorage.getItem(name) }))
      })
    });
    const pageStorage = originData?.[0]?.result;
    if (!pageStorage || !["https://duckapps.com.br", "https://app.duckapps.com.br"].includes(pageStorage.origin)) {
      throw new Error("Não consegui ler o estado da aba do Ducks.");
    }

    const cookies = await chrome.cookies.getAll({ domain: "duckapps.com.br" });
    const safeCookies = cookies.filter(cookie =>
      typeof cookie.domain === "string" && /(^|\.)duckapps\.com\.br$/.test(cookie.domain)
    ).map(cookie => ({
      name: cookie.name,
      value: cookie.value,
      domain: cookie.domain,
      path: cookie.path || "/",
      expires: cookie.session ? -1 : Number(cookie.expirationDate || -1),
      httpOnly: Boolean(cookie.httpOnly),
      secure: Boolean(cookie.secure),
      sameSite: cookie.sameSite === "no_restriction" ? "None" :
        cookie.sameSite === "strict" ? "Strict" : "Lax"
    }));

    if (!safeCookies.length) throw new Error("Não encontrei cookies de sessão do Ducks nessa aba. Entre na conta e tente novamente.");

    const storageState = {
      cookies: safeCookies,
      origins: [{
        origin: pageStorage.origin,
        localStorage: pageStorage.localStorage,
        sessionStorage: pageStorage.sessionStorage
      }]
    };

    const response = await fetch(WORKER_URL + "/store-session", {
      method: "POST",
      headers: {
        apikey: PUBLISHABLE_KEY,
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      },
      body: JSON.stringify({ storageState })
    });
    await responseJson(response);
    await chrome.storage.local.set({ duckSessionConnectedAt: Date.now() });
    return { status: "connected" };
  }

  async function setExecutionEnabled(enabled) {
    if (enabled) {
      const state = await chrome.storage.local.get({ duckSessionConnectedAt: null });
      if (!state.duckSessionConnectedAt) throw new Error("Conecte primeiro a sessão autenticada do Ducks à nuvem.");
      await syncAll();
    }
    const session = await getSession();
    await rest("user_automation_settings?on_conflict=owner_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        owner_id: session.user.id,
        cloud_execution_enabled: enabled === true,
        time_zone: timeZone(),
        updated_at: new Date().toISOString()
      })
    }, session);
    await chrome.storage.local.set({ cloudExecutionEnabled: enabled === true });
    return await getStatus();
  }

  async function getStatus() {
    const saved = await chrome.storage.local.get({
      yshmallCloudAuth: null,
      cloudUserId: null,
      cloudLastSyncAt: null,
      cloudLastSyncError: "",
      cloudExecutionEnabled: false,
      duckSessionConnectedAt: null
    });
    let authenticated = false;
    try { authenticated = Boolean((await getSession(false))?.user?.id); } catch { /* disconnected */ }
    return {
      authenticated,
      userId: authenticated ? saved.cloudUserId : null,
      lastSyncAt: saved.cloudLastSyncAt,
      lastSyncError: saved.cloudLastSyncError,
      enabled: saved.cloudExecutionEnabled === true,
      ducksConnected: Boolean(saved.duckSessionConnectedAt)
    };
  }

  globalThis.YshmallCloudSync = {
    getSession, syncAll, deleteSchedule, deleteGroup, executeGroup,
    connectDucksSession, setExecutionEnabled, getStatus
  };
})();