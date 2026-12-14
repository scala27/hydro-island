/**
 * 治水雲庫 V3.0 — 純記憶體（RAM）快取與零信任 GAS Fetch 攔截引擎
 * 掛載於 window.WraIdbCache（相容舊呼叫介面）與 window.fetchGasWithRetry
 */
(function () {
  "use strict";

  const LEGACY_DB_NAME = "WraCloudV2Cache";
  const RETRY_DELAYS_MS = [1200, 2500];
  const CORE_SHEET_KEYS = [
    "cases_approved",
    "cases_progress",
    "budget_entries",
    "cases_budget",
    "ecological_cases",
    "projects_master"
  ];

  // 啟動時主動銷毀舊版 V2 IndexedDB，確保終端硬碟零殘留
  if (typeof indexedDB !== "undefined" && typeof indexedDB.deleteDatabase === "function") {
    try { indexedDB.deleteDatabase(LEGACY_DB_NAME); } catch (_) {}
  }

  // 純記憶體快取（關閉分頁或登出立即完全銷毀）
  const memStore = new Map();

  function getAuthMode() {
    const u = window.WraV3Auth && window.WraV3Auth.getUser ? window.WraV3Auth.getUser() : null;
    return u ? `${u.role}_${u.branch || "all"}` : "guest";
  }

  function buildCacheKey(authMode, sheetKey) {
    return `${String(authMode || "guest")}__${String(sheetKey || "").trim()}`;
  }

  async function getCachedSheet(authMode, sheetKey, remoteVersion) {
    if (remoteVersion === undefined || remoteVersion === null || String(remoteVersion).trim() === "") {
      return null;
    }
    const rec = memStore.get(buildCacheKey(authMode, sheetKey));
    if (rec && String(rec.version) === String(remoteVersion) && rec.data !== undefined) {
      return rec.data;
    }
    return null;
  }

  async function setCachedSheet(authMode, sheetKey, version, data) {
    if (version === undefined || version === null || String(version).trim() === "") return false;
    memStore.set(buildCacheKey(authMode, sheetKey), {
      version: String(version),
      data,
      updatedAt: Date.now()
    });
    return true;
  }

  async function updateCachedSheetData(sheetKey, data) {
    const key = buildCacheKey(getAuthMode(), sheetKey);
    const prev = memStore.get(key);
    const ver = (prev && prev.version) ? String(prev.version) : `local_${Date.now()}`;
    memStore.set(key, { version: ver, data, updatedAt: Date.now() });
    return true;
  }

  async function clearAuthCache() {
    memStore.clear();
    return true;
  }

  function buildV3AuthorizedRequest(url, options) {
    const next = Object.assign({}, options || {});
    const method = String(next.method || "GET").toUpperCase();
    const token = window.WraV3Auth && window.WraV3Auth.getToken ? window.WraV3Auth.getToken() : "";
    let finalUrl = typeof url === "string" ? url : (url && url.url ? url.url : "");
    let reqAction = "";

    if (method === "GET") {
      // 將所有對 GAS 的 GET 查詢轉為 POST Body 夾帶 Token，避免 Token 暴露在網址列
      let parsedAction = "v3_get_master";
      let extraParams = {};
      try {
        const u = new URL(finalUrl, window.location.href);
        const pAction = u.searchParams.get("action");
        const pType = u.searchParams.get("type");
        if (pAction) parsedAction = pAction;
        else if (pType === "lifecycle") parsedAction = "v3_get_lifecycle";
        else if (pType === "proposed") parsedAction = "v2_get_proposed";
        else if (pType === "versions") parsedAction = "v2_get_data_versions";
        u.searchParams.forEach((v, k) => {
          if (k !== "action" && k !== "type" && k !== "token") extraParams[k] = v;
        });
      } catch (_) {}
      reqAction = parsedAction;
      finalUrl = GAS_API_URL;
      next.method = "POST";
      next.headers = { "Content-Type": "text/plain;charset=utf-8" };
      next.body = JSON.stringify(Object.assign({ action: parsedAction, token }, extraParams));
      return { url: finalUrl, options: next, action: reqAction };
    }

    // POST 請求：自動夾帶 Token 並套用免預檢 Content-Type
    if (next.headers) {
      const cleanHeaders = {};
      const entries = next.headers instanceof Headers
        ? Array.from(next.headers.entries())
        : Object.entries(next.headers);
      entries.forEach(([k, v]) => {
        if (k.toLowerCase() === "content-type" && String(v || "").toLowerCase().includes("application/json")) {
          cleanHeaders[k] = "text/plain;charset=utf-8";
        } else {
          cleanHeaders[k] = v;
        }
      });
      next.headers = cleanHeaders;
    } else {
      next.headers = { "Content-Type": "text/plain;charset=utf-8" };
    }

    if (typeof next.body === "string") {
      try {
        const bodyObj = JSON.parse(next.body);
        reqAction = String(bodyObj.action || "");
        if (reqAction !== "v3_login" && !bodyObj.token && token) {
          bodyObj.token = token;
        }
        next.body = JSON.stringify(bodyObj);
      } catch (_) {}
    }

    return { url: finalUrl, options: next, action: reqAction };
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isRetryableError(err) {
    if (!err) return false;
    const msg = String(err.message || "");
    return err instanceof TypeError || /failed to fetch|network|load failed|fetch/i.test(msg);
  }

  const nativeFetch = typeof window.fetch === "function" ? window.fetch.bind(window) : null;

  async function fetchGasWithRetry(url, options, maxRetries = 3) {
    const built = buildV3AuthorizedRequest(url, options);
    const attempts = Math.max(1, Number(maxRetries) || 3);
    let lastErr = null;
    for (let i = 0; i < attempts; i++) {
      try {
        const res = await nativeFetch(built.url, built.options);
        if (built.action !== "v3_login" && built.action !== "v3_logout") {
          res.clone().json().then((j) => {
            if (j && j.status === "error" && Number(j.code) === 401 && window.WraV3Auth) {
              window.WraV3Auth.handleUnauthorized(j.message);
            }
          }).catch(() => {});
        }
        return res;
      } catch (err) {
        lastErr = err;
        const canRetry = i < attempts - 1 && isRetryableError(err);
        if (!canRetry) throw err;
        const delay = RETRY_DELAYS_MS[i] || RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1];
        await sleep(delay);
      }
    }
    throw lastErr || new Error("Failed to fetch");
  }

  function triggerBackgroundSync(scope = "lifecycle") {
    if (!window.WraV3Auth || !window.WraV3Auth.isLoggedIn()) return;
    setTimeout(() => {
      Promise.resolve()
        .then(() => {
          if (scope === "all" && typeof reloadAllV2Data === "function") return reloadAllV2Data(false);
          if (scope === "master" && typeof loadAllData === "function") return loadAllData(false, null);
          if (typeof loadV2LifecycleData === "function") return loadV2LifecycleData(false, null);
          return null;
        })
        .catch(() => {});
    }, 60);
  }

  if (nativeFetch) {
    window.fetch = function (input, init) {
      const urlStr = typeof input === "string" ? input : (input && input.url ? input.url : "");
      if (typeof GAS_API_URL !== "undefined" && GAS_API_URL && urlStr.startsWith(GAS_API_URL)) {
        return fetchGasWithRetry(input, init, 3);
      }
      return nativeFetch(input, init);
    };
  }

  async function fetchRemoteVersions() {
    if (typeof GAS_API_URL === "undefined" || !GAS_API_URL) return null;
    if (!window.WraV3Auth || !window.WraV3Auth.isLoggedIn()) return null;
    try {
      const res = await fetchGasWithRetry(GAS_API_URL, {
        method: "POST",
        body: JSON.stringify({ action: "v2_get_data_versions" })
      }, 3);
      if (!res.ok) return null;
      const json = await res.json();
      if (!json || json.status !== "success") return null;
      const raw = (json.versions && typeof json.versions === "object") ? json.versions : json;
      const out = {};
      let found = 0;
      CORE_SHEET_KEYS.forEach((k) => {
        if (raw[k] !== undefined && raw[k] !== null && String(raw[k]).trim() !== "") {
          out[k] = String(raw[k]).trim();
          found++;
        }
      });
      return found > 0 ? out : null;
    } catch (_) {
      return null;
    }
  }

  function buildLifecycleCompositeVersion(versions) {
    if (!versions || typeof versions !== "object") return "";
    const keys = ["cases_approved", "cases_progress", "budget_entries", "cases_budget", "ecological_cases"];
    const parts = keys.map((k) => String(versions[k] || "").trim());
    return parts.every(Boolean) ? parts.join("|") : "";
  }

  window.fetchGasWithRetry = fetchGasWithRetry;
  window.WraIdbCache = {
    DB_NAME: "RAM_ONLY_V3",
    STORE_NAME: "ram_store",
    CORE_SHEET_KEYS,
    getAuthMode,
    getCachedSheet,
    setCachedSheet,
    updateCachedSheetData,
    clearAuthCache,
    fetchRemoteVersions,
    buildLifecycleCompositeVersion,
    triggerBackgroundSync
  };
})();