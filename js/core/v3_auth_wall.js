/**
 * 治水雲庫 V3.1 — 全站硬性登入牆（《水岸快活島》融合資料庫雲朵版）、純記憶體 Session 與 RBAC 權限控制
 * 掛載於 window.WraV3Auth
 */
(function () {
  "use strict";

  const PAGE_TAB_MAP = {
    proposed: { tabKey: "proposed", btnId: "mainTabProposed", viewId: "viewProposed" },
    approval: { tabKey: "approval", btnId: "mainTabApproval", viewId: "viewApproval" },
    progress: { tabKey: "progress", btnId: "mainTabProgress", viewId: "viewProgress" },
    budget: { tabKey: "budget", btnId: "mainTabBudget", viewId: "viewBudget" },
    ecology: { tabKey: "ecology", btnId: "mainTabEcology", viewId: "viewEcology" },
    master: { tabKey: "history", btnId: "mainTabHistory", viewId: "viewHistory" }
  };

  const FULL_LIFECYCLE_PAGES = ["proposed", "approval", "progress", "budget", "ecology", "master"];

  let _token = "";
  let _user = null;
  let _isHandling401 = false;

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function mapCompatRole(v3Role) {
    if (v3Role === "branch_progress" || v3Role === "branch_ecology") return "branch";
    return v3Role || "guest";
  }

  function getToken() { return _token; }
  function getUser() { return _user; }
  function isLoggedIn() { return Boolean(_token && _user); }

  function hasPage(pageKey) {
    if (!_user || !Array.isArray(_user.pages)) return false;
    return _user.pages.includes(pageKey);
  }

  function canAccessTab(tabKey) {
    return hasPage(tabKey === "history" ? "master" : tabKey);
  }

  function getDefaultTab() {
    if (!_user || !Array.isArray(_user.pages) || !_user.pages.length) return "approval";
    if (_user.pages.includes("approval")) return "approval";
    const first = _user.pages[0];
    return first === "master" ? "history" : first;
  }

  function clearAllClientMemory() {
    _token = "";
    _user = null;
    if (window.WraIdbCache && typeof window.WraIdbCache.clearAuthCache === "function") {
      window.WraIdbCache.clearAuthCache();
    }
    if (typeof allRecords !== "undefined") allRecords = [];
    if (typeof filteredRecords !== "undefined") filteredRecords = [];
    if (typeof deduplicatedRecords !== "undefined") deduplicatedRecords = [];
    if (typeof v2ActiveCases !== "undefined") v2ActiveCases = [];
    if (typeof v2BudgetMap !== "undefined") v2BudgetMap = {};
    if (typeof v2ApprovalProgressMap !== "undefined") v2ApprovalProgressMap = {};
    if (typeof v2ApprovalLedgerMap !== "undefined") v2ApprovalLedgerMap = {};
    if (typeof v2LifecycleLoaded !== "undefined") v2LifecycleLoaded = false;
    if (typeof v2AuthState !== "undefined") {
      v2AuthState = { role: "guest", v3Role: "guest", username: "", passcode: "", branch: "", label: "未登入", pages: [], canSeeConcern: false };
    }
    if (typeof adminPasscode !== "undefined") adminPasscode = "";
    if (typeof branchSession !== "undefined") branchSession = { branch: "", passcode: "" };
  }

  function setAppShellVisible(visible) {
    const mainEl = document.querySelector("main");
    if (mainEl) mainEl.classList.toggle("hidden", !visible);
  }

  function applyRoleVisibility() {
    const pages = (_user && Array.isArray(_user.pages)) ? _user.pages : [];
    Object.keys(PAGE_TAB_MAP).forEach((pageKey) => {
      const cfg = PAGE_TAB_MAP[pageKey];
      const allowed = pages.includes(pageKey);
      const btn = document.getElementById(cfg.btnId);
      const view = document.getElementById(cfg.viewId);
      if (btn) btn.classList.toggle("hidden", !allowed);
      if (view && !allowed) view.classList.add("hidden");
    });

    const canSeeConcern = Boolean(_user && _user.canSeeConcern);
    const chkConcern = document.getElementById("chkOnlyConcern");
    if (chkConcern) {
      if (!canSeeConcern) chkConcern.checked = false;
      chkConcern.disabled = !canSeeConcern;
      const lbl = chkConcern.closest("label");
      if (lbl) lbl.classList.toggle("hidden", !canSeeConcern);
    }
  }

  function injectLoginWallAssets() {
    if (!document.getElementById("v3IslandFontLink")) {
      const link = document.createElement("link");
      link.id = "v3IslandFontLink";
      link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=Mochiy+Pop+One&display=swap";
      document.head.appendChild(link);
    }
    if (!document.getElementById("v3LoginWallStyles")) {
      const style = document.createElement("style");
      style.id = "v3LoginWallStyles";
      style.textContent = `
        #v3LoginWall { background: linear-gradient(145deg, #F9F9F5 0%, #EDF1E6 52%, #D7E1CC 100%); }
        #v3LoginWall .v3-btn-sage { background: #4A7256; transition: all 0.22s ease; }
        #v3LoginWall .v3-btn-sage:hover:not(:disabled) { background: #3B5D45; transform: translateY(-1px); box-shadow: 0 8px 20px -4px rgba(74, 114, 86, 0.42); }
        @keyframes v3WaveSlow { 0% { transform: translateX(0); } 100% { transform: translateX(-50%); } }
        @keyframes v3WaveFast { 0% { transform: translateX(-50%); } 100% { transform: translateX(0); } }
        @keyframes v3TideBob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
        @keyframes v3BubbleRise { 0% { transform: translateY(0) scale(0.8); opacity: 0; } 25% { opacity: 0.75; } 80% { opacity: 0.55; } 100% { transform: translateY(-220px) scale(1.15); opacity: 0; } }
        @keyframes v3CanopyPulse { 0%, 100% { opacity: 0.35; transform: scale(1); } 50% { opacity: 0.72; transform: scale(1.08); } }
        @keyframes v3LogoBob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3.5px); } }
        @keyframes v3CloudHover { 0%, 100% { transform: translateX(0); } 50% { transform: translateX(6px); } }
        @keyframes v3FlagWave { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(4.5deg); } }
        @keyframes v3LeafSway { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(5deg); } }
        #v3LoginWall .v3-wave-slow { animation: v3WaveSlow 18s linear infinite; }
        #v3LoginWall .v3-wave-fast { animation: v3WaveFast 13s linear infinite; }
        #v3LoginWall .v3-tide-bob { animation: v3TideBob 5.5s ease-in-out infinite; }
        #v3LoginWall .v3-canopy { animation: v3CanopyPulse 6s ease-in-out infinite; }
        #v3LoginWall .v3-b1 { animation: v3BubbleRise 7s ease-in infinite; }
        #v3LoginWall .v3-b2 { animation: v3BubbleRise 9s ease-in 2s infinite; }
        #v3LoginWall .v3-b3 { animation: v3BubbleRise 8s ease-in 4.2s infinite; }
        #v3LoginWall .v3-b4 { animation: v3BubbleRise 10s ease-in 1.3s infinite; }
        #v3LoginWall .v3-b5 { animation: v3BubbleRise 7.5s ease-in 3.5s infinite; }
        #v3LoginWall .v3-logo-bob { animation: v3LogoBob 4.2s ease-in-out infinite; }
        #v3LoginWall .v3-logo-cloud { animation: v3CloudHover 5.5s ease-in-out infinite; }
        #v3LoginWall .v3-logo-flag { transform-origin: 314px 26px; animation: v3FlagWave 3s ease-in-out infinite; }
        #v3LoginWall .v3-logo-leaf { transform-origin: 50px 72px; animation: v3LeafSway 3.6s ease-in-out infinite; }
      `;
      document.head.appendChild(style);
    }
  }

  function buildIslandWordmarkSvg() {
    return `
      <svg class="v3-logo-bob w-full max-w-[366px] h-[108px]" viewBox="0 0 398 114" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="v3IslandTurf" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#DCE7D2"/><stop offset="100%" stop-color="#B3C9A6"/>
          </linearGradient>
          <linearGradient id="v3StreamRipple" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#8AB2A8" stop-opacity="0.2"/><stop offset="50%" stop-color="#4A7256" stop-opacity="0.48"/><stop offset="100%" stop-color="#8AB2A8" stop-opacity="0.2"/>
          </linearGradient>
        </defs>
        <g class="v3-logo-cloud">
          <path d="M74,22 H106 C112,22 116,18 116,13 C116,8.5 112.5,5 108,4.6 C106,1.5 102,0 97.5,0 C91.5,0 86.5,3.8 85,9 C83.5,8.3 81.8,8 80,8 C74.5,8 70,12.2 70,17.5 C70,20.2 71.8,22 74,22 Z" fill="#E6EDE0"/>
          <path d="M234,18 H258 C262,18 265,15 265,11.5 C265,8.2 262.5,5.6 259,5.3 C257.5,3 254.5,1.8 251,1.8 C246.5,1.8 243,4.6 242,8.5 C241,8 239.8,7.8 238.5,7.8 C234.5,7.8 231,11 231,15 C231,16.8 232.2,18 234,18 Z" fill="#EEF3E9"/>
        </g>
        <path d="M12,83 C12,73 68,68 198,68 C328,68 370,73 370,83 C370,88 326,92 198,92 C70,92 12,88 12,83 Z" fill="url(#v3IslandTurf)"/>
        <g transform="translate(14, 37) scale(0.62)">
          <ellipse cx="23" cy="11" rx="18" ry="6.5" fill="#DCE7D2" stroke="#3B5D45" stroke-width="3.2"/>
          <path d="M5 11v34c0 3.2 6.8 5.8 15.8 6.4" fill="#F7FAF3" stroke="#3B5D45" stroke-width="3.2" stroke-linecap="round"/>
          <path d="M41 11v18.5" stroke="#3B5D45" stroke-width="3.2" stroke-linecap="round"/>
          <path d="M5 22.5c0 3.6 8.1 6.5 18 6.5s18-2.9 18-6.5" stroke="#3B5D45" stroke-width="3" stroke-linecap="round"/>
          <path d="M5 34c0 2.9 5.3 5.4 12.8 6.2" stroke="#3B5D45" stroke-width="3" stroke-linecap="round"/>
          <circle cx="11" cy="17" r="1.6" fill="#4A7256"/><circle cx="11" cy="28.5" r="1.6" fill="#4A7256"/><circle cx="11" cy="40" r="1.6" fill="#4A7256"/>
          <path d="M23.5 57h25.5c5.5 0 10-4.3 10-9.6 0-4.9-3.8-9-8.7-9.5-1.3-6.2-6.8-10.9-13.5-10.9-6.6 0-12.1 4.6-13.5 10.7-5 .5-8.8 4.7-8.8 9.8 0 5.3 4.3 9.5 9 9.5z" fill="#EEF4E8" stroke="#3B5D45" stroke-width="3.2" stroke-linejoin="round"/>
        </g>
        <g transform="translate(52, 50) scale(0.88)">
          <rect x="6" y="10" width="13" height="12" rx="2" fill="#F2E8D5" stroke="#5E7A62" stroke-width="1.5"/>
          <path d="M2,11 L12.5,2.5 L23,11 Z" fill="#E28258"/>
          <rect x="10.5" y="15" width="4" height="7" rx="1" fill="#5E7A62"/>
        </g>
        <g class="v3-logo-leaf">
          <path d="M50,74 C42,64 34,64 32,70 C37,73 44,74 50,74 Z" fill="#6D9773"/>
          <path d="M51,74 C55,61 63,59 66,65 C62,70 56,73 51,74 Z" fill="#4A7256"/>
        </g>
        <g font-family="'Mochiy Pop One', 'Noto Sans TC', sans-serif" font-size="31" text-anchor="middle">
          <g transform="translate(106, 62) rotate(-5)">
            <text x="2" y="3" fill="#8EA887" stroke="#8EA887" stroke-width="7" stroke-linejoin="round">水</text>
            <text x="0" y="0" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="7.5" stroke-linejoin="round">水</text>
            <text x="0" y="0" fill="#3B7A8C" stroke="#244B57" stroke-width="2" stroke-linejoin="round" paint-order="stroke">水</text>
          </g>
          <g transform="translate(152, 59) rotate(3.5)">
            <text x="2" y="3" fill="#8EA887" stroke="#8EA887" stroke-width="7" stroke-linejoin="round">岸</text>
            <text x="0" y="0" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="7.5" stroke-linejoin="round">岸</text>
            <text x="0" y="0" fill="#4A7256" stroke="#294432" stroke-width="2" stroke-linejoin="round" paint-order="stroke">岸</text>
          </g>
          <g transform="translate(199, 62) rotate(-4)">
            <text x="2" y="3" fill="#8EA887" stroke="#8EA887" stroke-width="7" stroke-linejoin="round">快</text>
            <text x="0" y="0" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="7.5" stroke-linejoin="round">快</text>
            <text x="0" y="0" fill="#DF784C" stroke="#7A361A" stroke-width="2" stroke-linejoin="round" paint-order="stroke">快</text>
          </g>
          <g transform="translate(246, 59) rotate(4)">
            <text x="2" y="3" fill="#8EA887" stroke="#8EA887" stroke-width="7" stroke-linejoin="round">活</text>
            <text x="0" y="0" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="7.5" stroke-linejoin="round">活</text>
            <text x="0" y="0" fill="#4A7256" stroke="#294432" stroke-width="2" stroke-linejoin="round" paint-order="stroke">活</text>
          </g>
          <g transform="translate(292, 62) rotate(-3)">
            <text x="2" y="3" fill="#8EA887" stroke="#8EA887" stroke-width="7" stroke-linejoin="round">島</text>
            <text x="0" y="0" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="7.5" stroke-linejoin="round">島</text>
            <text x="0" y="0" fill="#3B6E52" stroke="#224230" stroke-width="2" stroke-linejoin="round" paint-order="stroke">島</text>
          </g>
        </g>
        <path d="M199,14 L201,19 L206,21 L201,23 L199,28 L197,23 L192,21 L197,19 Z" fill="#E89B54"/>
        <g class="v3-logo-flag">
          <line x1="314" y1="28" x2="314" y2="8" stroke="#3B5D45" stroke-width="2.4" stroke-linecap="round"/>
          <path d="M314,8 L374,8 C377,8 379,10 379,13 L379,21 C379,24 377,26 374,26 L314,26 Z" fill="#E28258"/>
          <text x="346" y="20.5" text-anchor="middle" font-family="'Inter', sans-serif" font-weight="800" font-size="11" fill="#FFFFFF" letter-spacing="0.5">v3.0</text>
        </g>
        <path d="M16,98 Q106,91 196,98 T372,98" stroke="url(#hdrStreamRipple)" stroke-width="3" stroke-linecap="round" fill="none"/>
        <path d="M62,106 Q130,101 198,106 T334,106" stroke="#639FAB" stroke-opacity="0.38" stroke-width="2" stroke-linecap="round" fill="none"/>
      </svg>
    `;
  }

  function ensureLoginWallDom() {
    let wall = document.getElementById("v3LoginWall");
    if (wall) return wall;
    injectLoginWallAssets();
    wall = document.createElement("div");
    wall.id = "v3LoginWall";
    wall.className = "fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-hidden";
    wall.innerHTML = `
      <div class="pointer-events-none absolute inset-0 overflow-hidden">
        <div class="v3-canopy absolute -top-24 left-1/3 w-[440px] h-[440px] rounded-full bg-[#FFFDF7] blur-3xl"></div>
        <div class="v3-b1 absolute bottom-24 left-[16%] w-3.5 h-3.5 rounded-full bg-white/80 border border-[#84A57D]/40"></div>
        <div class="v3-b2 absolute bottom-20 left-[32%] w-2.5 h-2.5 rounded-full bg-[#FAFDF7] border border-[#6E9267]/40"></div>
        <div class="v3-b3 absolute bottom-28 right-[28%] w-4 h-4 rounded-full bg-white/75 border border-[#84A57D]/35"></div>
        <div class="v3-b4 absolute bottom-16 right-[15%] w-3 h-3 rounded-full bg-white/85 border border-[#6E9267]/40"></div>
        <div class="v3-b5 absolute bottom-24 left-[58%] w-2.5 h-2.5 rounded-full bg-white/80"></div>
        <svg class="absolute bottom-0 left-0 w-full h-[46vh] min-h-[260px]" viewBox="0 0 1440 360" preserveAspectRatio="none">
          <path d="M0,185 C260,95 540,245 840,160 C1100,88 1280,175 1440,138 L1440,360 L0,360 Z" fill="#96B08D" fill-opacity="0.22"/>
          <path d="M0,225 C340,285 620,155 960,218 C1190,260 1330,205 1440,220 L1440,360 L0,360 Z" fill="#77966E" fill-opacity="0.24"/>
        </svg>
        <div class="v3-tide-bob absolute bottom-0 left-0 w-full h-[26vh] min-h-[165px] overflow-hidden">
          <svg class="v3-wave-slow w-[200%] h-full block" viewBox="0 0 2880 200" preserveAspectRatio="none">
            <path d="M0,85 Q360,35 720,85 T1440,85 T2160,85 T2880,85 L2880,200 L0,200 Z" fill="#5D8255" fill-opacity="0.22"/>
            <path d="M0,105 Q360,145 720,105 T1440,105 T2160,105 T2880,105" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-opacity="0.45"/>
          </svg>
        </div>
        <div class="absolute bottom-0 left-0 w-full h-[20vh] min-h-[130px] overflow-hidden">
          <svg class="v3-wave-fast w-[200%] h-full block" viewBox="0 0 2880 180" preserveAspectRatio="none">
            <path d="M0,75 Q360,125 720,75 T1440,75 T2160,75 T2880,75 L2880,180 L0,180 Z" fill="#4A7256" fill-opacity="0.24"/>
            <path d="M0,98 Q360,60 720,98 T1440,98 T2160,98 T2880,98" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-opacity="0.35"/>
          </svg>
        </div>
      </div>

      <div class="relative z-10 w-full max-w-[415px] bg-white/95 backdrop-blur-xs rounded-2xl shadow-xl border border-[#DCE3D3] overflow-hidden px-7 pt-4 pb-6">
        <div class="w-full flex items-center justify-center mb-2">${buildIslandWordmarkSvg()}</div>
        <div class="rounded-xl px-3.5 py-2.5 text-xs font-medium mb-4 flex items-start gap-2 bg-[#F4F7F1] border border-[#CBD8C0] text-[#36533E]">
          <span class="text-sm leading-none mt-0.5">☕</span>
          <span class="leading-relaxed">深呼吸，先喝口咖啡再面對數字——資料填完就能準時下班去！</span>
        </div>
        <form id="v3LoginForm" class="space-y-3.5">
          <div>
            <label for="v3LoginUser" class="block text-xs font-bold text-slate-700 mb-1">我是誰（系統帳號）</label>
            <input id="v3LoginUser" type="text" autocomplete="username" required placeholder="請輸入單位帳號（如 admin）"
              class="w-full px-3.5 py-2.5 text-sm bg-[#F8F8F4] border border-[#CBD8C0] rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4A7256]/40 transition" />
          </div>
          <div>
            <label for="v3LoginPass" class="block text-xs font-bold text-slate-700 mb-1">芝麻開門（登入密碼）</label>
            <input id="v3LoginPass" type="password" autocomplete="current-password" required placeholder="請輸入密碼"
              class="w-full px-3.5 py-2.5 text-sm bg-[#F8F8F4] border border-[#CBD8C0] rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4A7256]/40 transition" />
          </div>
          <div id="v3LoginError" class="hidden text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2"></div>
          <button id="v3LoginSubmitBtn" type="submit" class="v3-btn-sage w-full py-3 rounded-xl text-white text-sm font-bold shadow-md cursor-pointer mt-1">
            ✨ 能量滿格・開始填報
          </button>
        </form>
        <div class="mt-5 pt-3.5 border-t border-slate-100 text-center space-y-1">
          <p class="text-[11px] font-medium text-[#3F6249]">🍀 今日運勢：宜速戰速決填報進度，忌把工作留到月底最後一天。</p>
          <p class="text-[10px] text-slate-400">系統 v3.0・純記憶體安全連線（關閉分頁自動登出）</p>
        </div>
      </div>
    `;
    document.body.appendChild(wall);
    wall.querySelector("#v3LoginForm").addEventListener("submit", onLoginSubmit);
    return wall;
  }

  function showLoginWall(errMsg) {
    setAppShellVisible(false);
    const wall = ensureLoginWallDom();
    wall.classList.remove("hidden");
    const errEl = document.getElementById("v3LoginError");
    if (errEl) {
      errEl.textContent = errMsg || "";
      errEl.classList.toggle("hidden", !errMsg);
    }
    const pwdEl = document.getElementById("v3LoginPass");
    if (pwdEl) pwdEl.value = "";
    setTimeout(() => document.getElementById("v3LoginUser")?.focus(), 40);
  }

  function hideLoginWall() {
    document.getElementById("v3LoginWall")?.classList.add("hidden");
    setAppShellVisible(true);
  }

  async function onLoginSubmit(e) {
    e.preventDefault();
    const userEl = document.getElementById("v3LoginUser");
    const passEl = document.getElementById("v3LoginPass");
    const errEl = document.getElementById("v3LoginError");
    const btn = document.getElementById("v3LoginSubmitBtn");
    const username = (userEl?.value || "").trim();
    const password = (passEl?.value || "").trim();
    if (!username || !password) return;

    if (errEl) errEl.classList.add("hidden");
    if (btn) { btn.disabled = true; btn.textContent = "能量充能中..."; }

    try {
      const fetcher = typeof fetchGasWithRetry === "function" ? fetchGasWithRetry : fetch;
      const res = await fetcher(GAS_API_URL, {
        method: "POST",
        body: JSON.stringify({ action: "v3_login", username, password })
      });
      const json = await res.json();
      if (json.status !== "success" || !json.token || !json.user) {
        if (errEl) {
          errEl.textContent = json.message || "登入失敗，請檢查帳號密碼";
          errEl.classList.remove("hidden");
        }
        return;
      }

      _token = String(json.token);
      _user = json.user;
      if (_user.role === "master_viewer") {
        _user.pages = FULL_LIFECYCLE_PAGES.slice();
      }
      _isHandling401 = false;
      const compatRole = mapCompatRole(_user.role);

      if (typeof v2AuthState !== "undefined") {
        v2AuthState = {
          role: compatRole, v3Role: _user.role, username: _user.username, passcode: "V3_TOKEN",
          branch: _user.branch || "", label: _user.label || _user.username,
          pages: _user.pages || [], canSeeConcern: Boolean(_user.canSeeConcern)
        };
      }
      if (typeof adminPasscode !== "undefined") {
        adminPasscode = (_user.role === "admin" || _user.role === "budget") ? "V3_TOKEN" : "";
      }
      if (typeof branchSession !== "undefined") {
        branchSession = compatRole === "branch" ? { branch: _user.branch || "", passcode: "V3_TOKEN" } : { branch: "", passcode: "" };
      }

      if (passEl) passEl.value = "";
      applyRoleVisibility();
      hideLoginWall();
      if (typeof syncV2AuthUI === "function") syncV2AuthUI();

      const targetTab = getDefaultTab();
      if (typeof switchMainTab === "function") switchMainTab(targetTab);
      if (typeof reloadAllV2Data === "function") await reloadAllV2Data(false);
    } catch (err) {
      if (errEl) {
        errEl.textContent = "伺服器連線失敗：" + err.message;
        errEl.classList.remove("hidden");
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "✨ 能量滿格・開始填報"; }
    }
  }

  async function logout(reasonMsg) {
    const oldToken = _token;
    clearAllClientMemory();
    if (oldToken && typeof GAS_API_URL !== "undefined" && GAS_API_URL) {
      try {
        const fetcher = typeof fetchGasWithRetry === "function" ? fetchGasWithRetry : fetch;
        fetcher(GAS_API_URL, {
          method: "POST",
          body: JSON.stringify({ action: "v3_logout", token: oldToken })
        }).catch(() => {});
      } catch (_) {}
    }
    if (typeof syncV2AuthUI === "function") syncV2AuthUI();
    showLoginWall(reasonMsg || "");
  }

  function handleUnauthorized(msg) {
    if (_isHandling401 || !isLoggedIn()) return;
    _isHandling401 = true;
    clearAllClientMemory();
    if (typeof syncV2AuthUI === "function") syncV2AuthUI();
    showLoginWall(msg || "登入逾時或權限已變更，請重新登入");
  }

  function init() {
    clearAllClientMemory();
    if (typeof syncV2AuthUI === "function") syncV2AuthUI();
    showLoginWall("");
  }

  window.WraV3Auth = {
    init, getToken, getUser, isLoggedIn, hasPage, canAccessTab, getDefaultTab,
    applyRoleVisibility, showLoginWall, logout, handleUnauthorized, escapeHtml
  };
})();