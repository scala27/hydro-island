/**
 * 治水雲庫 V3.1 — 身分狀態同步與生命週期資料載入模組（對接 WraV3Auth 零信任架構）
 */

function openAdminModal() {
  if (window.WraV3Auth && typeof window.WraV3Auth.showLoginWall === "function") {
    window.WraV3Auth.showLoginWall("");
  }
}

function closeAdminModal() {
  document.getElementById("modalAdmin")?.classList.add("hidden");
}

function switchLoginRole() {}
function submitV2Login() { openAdminModal(); }
function submitAdminLogin() { openAdminModal(); }
function submitBranchLogin() { openAdminModal(); }

function logoutV2Role() {
  if (window.WraV3Auth && typeof window.WraV3Auth.logout === "function") {
    window.WraV3Auth.logout("");
    return;
  }
  if (window.WraIdbCache?.clearAuthCache) window.WraIdbCache.clearAuthCache();
  v2AuthState = { role: "guest", v3Role: "guest", passcode: "", branch: "", label: "未登入" };
  adminPasscode = "";
  branchSession = { branch: "", passcode: "" };
  syncV2AuthUI();
}

function logoutAdmin() { logoutV2Role(); }
function logoutBranch() { logoutV2Role(); }

function syncV2UserAdminButton(isAdmin) {
  const authBox = document.getElementById("v2HeaderAuthBox");
  if (!authBox) return;
  let btn = document.getElementById("btnOpenV3UserAdmin");
  if (!btn && isAdmin) {
    btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnOpenV3UserAdmin";
    btn.textContent = "帳號管理";
    btn.className = "hidden md:inline-block px-2.5 py-1 rounded bg-[#4c735b] hover:bg-[#d96b43] text-white border border-white/25 text-[11px] font-bold whitespace-nowrap transition";
    btn.onclick = () => {
      const modal = window.WraV3UserAdminModal || window.WraV3UserAdmin;
      if (modal && typeof modal.open === "function") modal.open();
    };
    const quickBtn = document.getElementById("btnQuickLoginTrigger");
    authBox.insertBefore(btn, quickBtn || null);
  }
  if (btn) {
    btn.classList.toggle("hidden", !isAdmin);
    if (isAdmin) btn.classList.add("md:inline-block");
  }
}

function syncV2AuthUI() {
  const isLoggedIn = Boolean(window.WraV3Auth && window.WraV3Auth.isLoggedIn());
  const v3User = isLoggedIn ? window.WraV3Auth.getUser() : null;
  const v3Role = v3User ? v3User.role : "guest";
  const isSystemAdmin = typeof canEditApproval === "function" ? canEditApproval() : (v3Role === "admin");

  syncV2UserAdminButton(isLoggedIn && v3Role === "admin");

  document.getElementById("menuAdminLogin")?.classList.toggle("hidden", isLoggedIn);
  document.getElementById("menuRoleLogout")?.classList.toggle("hidden", !isLoggedIn);
  document.getElementById("menuImportExcel")?.classList.toggle("hidden", !isSystemAdmin);
  document.getElementById("adminIndicatorDot")?.classList.toggle("hidden", !isLoggedIn);

  const lblLogout = document.getElementById("lblRoleLogoutText");
  if (lblLogout && isLoggedIn) {
    lblLogout.textContent = `${v2AuthState.label} (登出)`;
  }

  const quickBtn = document.getElementById("btnQuickLoginTrigger");
  if (quickBtn) {
    if (isLoggedIn) {
      quickBtn.textContent = "登出";
      quickBtn.onclick = () => logoutV2Role();
    } else {
      quickBtn.textContent = "身分登入";
      quickBtn.onclick = () => openAdminModal();
    }
  }

  const badge = document.getElementById("v2AuthStatusBadge");
  if (badge) {
    const safeLabel = typeof escapeHtmlAttr === "function"
      ? escapeHtmlAttr(v2AuthState.label || "")
      : String(v2AuthState.label || "");
    if (!isLoggedIn) {
      badge.textContent = "未登入";
    } else if (v3Role === "admin") {
      badge.innerHTML = `<span class="px-2 py-0.5 rounded bg-[#d96b43] text-white whitespace-nowrap">${safeLabel}</span>`;
    } else if (v3Role === "budget" || v3Role === "progress" || v3Role === "ecology" || v3Role === "master_viewer") {
      badge.innerHTML = `<span class="px-2 py-0.5 rounded bg-[#4c735b] text-white border border-white/25 whitespace-nowrap">${safeLabel}</span>`;
    } else if (v3Role === "branch_progress" || v3Role === "branch_ecology") {
      badge.innerHTML = `<span class="px-2 py-0.5 rounded bg-white/90 text-[#273b2f] border border-[#b9ccb0] whitespace-nowrap">${safeLabel}</span>`;
    } else {
      badge.innerHTML = `<span class="px-2 py-0.5 rounded bg-white/85 text-[#273b2f] border border-[#b9ccb0] whitespace-nowrap">${safeLabel}</span>`;
    }
  }

  if (window.WraV3Auth && typeof window.WraV3Auth.applyRoleVisibility === "function") {
    window.WraV3Auth.applyRoleVisibility();
  }

  if (!isLoggedIn) return;
  if (window.WraV3Auth.hasPage("approval") && typeof renderApprovalView === "function") renderApprovalView();
  if (window.WraV3Auth.hasPage("progress") && typeof renderProgressView === "function" && currentMainTab === "progress") {
    renderProgressView();
  }
  if (window.WraV3Auth.hasPage("budget") && typeof renderBudgetView === "function" && currentMainTab === "budget") {
    renderBudgetView();
  }
  if (window.WraV3Auth.hasPage("ecology") && typeof renderEcologicalView === "function" && currentMainTab === "ecology") {
    renderEcologicalView();
  }
  if (window.WraV3Auth.hasPage("master") && typeof renderDetailTable === "function" && currentMainTab === "history") {
    renderDetailTable();
  }
}

async function loadV2LifecycleData(forceNotify, prefetchedVersions) {
  if (!window.WraV3Auth || !window.WraV3Auth.isLoggedIn()) return;
  const canAnyLifecycle = ["approval", "progress", "budget", "ecology"].some(p => window.WraV3Auth.hasPage(p));
  if (!canAnyLifecycle) return;

  ensureV2ApprovalModals();
  const container = document.getElementById("viewApproval");
  if (container && !v2LifecycleLoaded && window.WraV3Auth.hasPage("approval")) {
    container.innerHTML = `<div class="py-10 text-center text-xs text-[#273b2f]/65">載入中...</div>`;
  }
  try {
    const idb = window.WraIdbCache;
    const authMode = idb ? idb.getAuthMode() : "guest";
    const versions = (!forceNotify && prefetchedVersions !== undefined)
      ? prefetchedVersions
      : (!forceNotify && idb ? await idb.fetchRemoteVersions() : null);
    const metaVer = idb ? idb.buildLifecycleCompositeVersion(versions) : "";
    let json = null;

    if (!forceNotify && idb && metaVer) {
      const [cAppr, cProg, cEntries, cBud, cEco, cMeta] = await Promise.all([
        idb.getCachedSheet(authMode, "cases_approved", versions.cases_approved),
        idb.getCachedSheet(authMode, "cases_progress", versions.cases_progress),
        idb.getCachedSheet(authMode, "budget_entries", versions.budget_entries),
        idb.getCachedSheet(authMode, "cases_budget", versions.cases_budget),
        idb.getCachedSheet(authMode, "ecological_cases", versions.ecological_cases),
        idb.getCachedSheet(authMode, "lifecycle_meta", metaVer)
      ]);
      if (cAppr && cProg && cEntries && cBud && cEco && cMeta) {
        json = Object.assign({ status: "success" }, cMeta, {
          active: cAppr, progress: cProg, budgetEntries: cEntries, budget: cBud, ecologicalCases: cEco
        });
      }
    }

    if (!json) {
      const fetcher = typeof fetchGasWithRetry === "function" ? fetchGasWithRetry : fetch;
      const res = await fetcher(`${GAS_API_URL}?type=lifecycle`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      json = await res.json();
      if (json.status !== "success") throw new Error(json.message || "讀取失敗");
      const vMap = versions || json.versions || {};
      const saveMetaVer = idb ? idb.buildLifecycleCompositeVersion(vMap) : "";
      if (idb && saveMetaVer) {
        const metaObj = {
          currentMonth: json.currentMonth || "", branchContacts: json.branchContacts || [],
          progressSignoffs: json.progressSignoffs || [], progressSettings: json.progressSettings || {},
          budgetPlanned: json.budgetPlanned || [], budgetCrossYear: json.budgetCrossYear || [],
          budgetAuditLogs: json.budgetAuditLogs || []
        };
        idb.setCachedSheet(authMode, "cases_approved", vMap.cases_approved, json.active || json.approved || []);
        idb.setCachedSheet(authMode, "cases_progress", vMap.cases_progress, json.progress || []);
        idb.setCachedSheet(authMode, "budget_entries", vMap.budget_entries, json.budgetEntries || []);
        idb.setCachedSheet(authMode, "cases_budget", vMap.cases_budget, json.budget || []);
        idb.setCachedSheet(authMode, "ecological_cases", vMap.ecological_cases, json.ecologicalCases || []);
        idb.setCachedSheet(authMode, "lifecycle_meta", saveMetaVer, metaObj);
      }
    }

    v2ActiveCases = json.active || json.approved || [];
    v2BudgetMap = {};
    (json.budget || []).forEach(b => { v2BudgetMap[b.case_uid] = b; });

    v2ApprovalProgressMap = {};
    (json.progress || []).forEach(p => {
      if (p.case_uid) v2ApprovalProgressMap[String(p.case_uid).trim()] = p;
    });

    v2ApprovalLedgerMap = {};
    (json.budgetEntries || []).forEach(e => {
      if (String(e.status || "").trim() === "VOID") return;
      const uid = String(e.case_uid || "").trim();
      if (!uid) return;
      if (!v2ApprovalLedgerMap[uid]) v2ApprovalLedgerMap[uid] = { hasEntries: false, isSettled: false };
      v2ApprovalLedgerMap[uid].hasEntries = true;
      if (String(e.entry_type || "").trim() === "SETTLEMENT") {
        v2ApprovalLedgerMap[uid].isSettled = true;
      }
    });

    v2CurrentMonth = json.currentMonth || "";
    v2LifecycleLoaded = true;

    if (typeof initV2ProgressData === "function") initV2ProgressData(json);
    if (typeof initV2BudgetData === "function") initV2BudgetData(json);
    if (typeof initV2EcologicalData === "function") initV2EcologicalData(json);

    const latestYr = getLatestApprovedYear();
    const currentYearActiveList = v2ActiveCases.filter(c =>
      c.lifecycle_stage !== "撤案" &&
      c.lifecycle_stage !== "已結案入庫" &&
      String(c["核定年度"]) === latestYr
    );
    const allActiveList = v2ActiveCases.filter(c => c.lifecycle_stage !== "撤案" && c.lifecycle_stage !== "已結案入庫");
    const pureEngCount = getYearPureEngStats(latestYr).xianqiCount;
    const ecoCount = (json.ecologicalCases || []).length;

    const navApproved = document.getElementById("navBadgeApproved");
    const navPureEng = document.getElementById("navBadgePureEng");
    const navBudget = document.getElementById("navBadgeBudget");
    const navEcology = document.getElementById("navBadgeEcology");
    const pCnt = document.getElementById("lblStage2ProgressCount");
    const bCnt = document.getElementById("lblStage2BudgetCount");

    if (navApproved) navApproved.textContent = currentYearActiveList.length;
    if (navPureEng) navPureEng.textContent = pureEngCount;
    if (navBudget) navBudget.textContent = allActiveList.length;
    if (navEcology) navEcology.textContent = ecoCount;
    if (pCnt) pCnt.textContent = pureEngCount;
    if (bCnt) bCnt.textContent = allActiveList.length;

    if (window.WraV3Auth.hasPage("approval")) renderApprovalView();
    if (window.WraV3Auth.hasPage("progress") && typeof renderProgressView === "function" && currentMainTab === "progress") {
      renderProgressView();
    }
    if (window.WraV3Auth.hasPage("budget") && typeof renderBudgetView === "function" && currentMainTab === "budget") {
      renderBudgetView();
    }
    if (window.WraV3Auth.hasPage("ecology") && typeof renderEcologicalView === "function" && currentMainTab === "ecology") {
      renderEcologicalView();
    }
    if (forceNotify) alert(`資料已更新（共 ${v2ActiveCases.length} 件）`);
  } catch (err) {
    if (container && window.WraV3Auth.hasPage("approval")) {
      container.innerHTML = `<div class="py-8 text-center text-xs text-rose-600">載入失敗：${escapeHtmlAttr(err.message)}</div>`;
    }
  }
}

function getYearPureEngStats(targetYear) {
  const yr = String((targetYear && targetYear !== "ALL") ? targetYear : (getLatestApprovedYear() || "")).trim();
  const pureEngList = (v2ActiveCases || []).filter(c => {
    const st = String(c.lifecycle_stage || "").trim();
    return st !== "撤案"
      && st !== "已結案入庫"
      && String(c["核定年度"] || "").trim() === yr
      && v2IsPureEngineering(c);
  });
  const activeCount = pureEngList.filter(c => String(c.lifecycle_stage || "").trim() !== "已結案").length;
  const closedCount = pureEngList.filter(c => String(c.lifecycle_stage || "").trim() === "已結案").length;
  const zengbanCount = pureEngList.filter(c => {
    if (typeof getProgressPhaseKey === "function") return getProgressPhaseKey(c) === "增辦";
    const phase = String(c?.["核定梯次"] || "先期").trim() || "先期";
    return phase === "增辦" || phase === "期中";
  }).length;
  const xianqiCount = pureEngList.length - zengbanCount;
  return { totalCount: pureEngList.length, activeCount, closedCount, xianqiCount, zengbanCount };
}