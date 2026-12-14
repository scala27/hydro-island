/**
 * 治水雲庫 V3.1 — 系統管理員專屬「帳號與密碼管理」前端彈窗模組
 * 掛載於 window.WraV3UserAdmin
 */
(function () {
  "use strict";

  const ROLE_LABELS = {
    admin: "系統管理(河海2科)",
    progress: "科內進度管考",
    budget: "科內經費登載",
    ecology: "科內生態檢核",
    master_viewer: "科內全生命週期檢視",
    branch_progress: "分署進度填報",
    branch_ecology: "分署生態填報"
  };

  const ROLE_SORT_ORDER = {
    admin: 1,
    progress: 2,
    budget: 3,
    ecology: 4,
    master_viewer: 5,
    branch_progress: 6,
    branch_ecology: 7
  };

  const BRANCH_OPTIONS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "水規分署"];
  let _cachedUsers = [];

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatCleanTime(raw) {
    if (!raw) return "-";
    const s = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/.test(s)) return s;
    const d = new Date(s);
    if (isNaN(d.getTime())) return s.replace(/\s*GMT.*$/, "");
    const pad = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function isAdminUser() {
    const u = window.WraV3Auth && window.WraV3Auth.getUser ? window.WraV3Auth.getUser() : null;
    return Boolean(u && u.role === "admin");
  }

  function branchDisplayName(bKey) {
    if (!bKey) return "-";
    return bKey === "水規分署" ? "水利規劃分署" : `第${bKey}河川分署`;
  }

  function getBranchSortIndex(bKey) {
    const idx = BRANCH_OPTIONS.indexOf(String(bKey || "").trim());
    return idx === -1 ? 99 : idx;
  }

  function ensureModalDom() {
    if (document.getElementById("modalV3UserAdmin")) return;
    const roleOpts = Object.keys(ROLE_LABELS).map(k => `<option value="${k}">${ROLE_LABELS[k]}</option>`).join("");
    const brOpts = BRANCH_OPTIONS.map(b => `<option value="${b}">${branchDisplayName(b)}</option>`).join("");

    const wrap = document.createElement("div");
    wrap.innerHTML = `
      <div id="modalV3UserAdmin" class="hidden fixed inset-0 bg-[#273b2f]/45 backdrop-blur-[2px] flex items-center justify-center z-[95] p-3 md:p-5">
        <div class="bg-[#fafbf6] rounded-2xl shadow-2xl border border-[#d5e1cb] w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden text-xs text-[#273b2f]">
          <div class="relative bg-gradient-to-r from-[#eef3e8] via-[#dfead6] to-[#d2e2c6] text-[#273b2f] px-5 py-3.5 border-b border-[#cbd8c0] flex items-center justify-between overflow-hidden">
            <div class="flex items-center gap-2.5 flex-wrap z-10">
              <span class="font-extrabold text-base tracking-tight">系統帳號與密碼管理</span>
              <span class="px-2 py-0.5 rounded bg-[#d96b43] text-white text-[10px] font-bold whitespace-nowrap">系統管理專屬</span>
            </div>
            <svg class="w-32 h-16 absolute right-12 -top-1 opacity-25 pointer-events-none" viewBox="0 0 140 80" fill="none">
              <path d="M120 10C90 14 68 32 58 60C82 54 106 38 120 10Z" fill="#7fa384"/>
              <path d="M92 4C72 16 62 34 62 56C78 44 90 26 92 4Z" fill="#9ab89c"/>
            </svg>
            <button type="button" onclick="window.WraV3UserAdmin.close()" class="z-10 text-[#4c735b] hover:bg-[#4c735b]/10 rounded-lg text-sm font-bold px-2.5 py-1 transition">✕</button>
          </div>

          <div id="v3UsrModalBody" class="p-4 overflow-y-auto space-y-3.5 flex-1">
            <!-- 新增 / 編輯表單區 -->
            <div id="v3UsrFormCard" class="bg-white border border-[#dce4d3] rounded-xl p-4 space-y-2.5 shadow-xs transition-all duration-300">
              <div class="flex items-center justify-between border-b border-[#edf2e7] pb-2">
                <span id="v3UsrFormTitle" class="font-bold text-sm text-[#395946]">新增系統帳號</span>
                <button type="button" onclick="window.WraV3UserAdmin.resetForm()" class="text-[11px] text-[#4c735b] hover:text-[#d96b43] font-bold underline">切換為新增模式</button>
              </div>
              <input type="hidden" id="v3UsrMode" value="create" />
              <div class="grid grid-cols-1 md:grid-cols-5 gap-2.5">
                <div>
                  <label class="block font-bold text-[#395946] mb-1">系統帳號</label>
                  <input id="v3UsrName" type="text" placeholder="英數字 3~32 碼" class="w-full border border-[#b9ccb0] rounded-lg px-2.5 py-1.5 bg-[#fcfdf9] font-mono" />
                </div>
                <div>
                  <label class="block font-bold text-[#395946] mb-1">權限角色</label>
                  <select id="v3UsrRole" onchange="window.WraV3UserAdmin.onRoleChange()" class="w-full border border-[#b9ccb0] rounded-lg px-2.5 py-1.5 bg-[#fcfdf9]">${roleOpts}</select>
                </div>
                <div id="v3UsrBranchWrap" class="hidden">
                  <label class="block font-bold text-[#395946] mb-1">所屬分署</label>
                  <select id="v3UsrBranch" class="w-full border border-[#b9ccb0] rounded-lg px-2.5 py-1.5 bg-[#fcfdf9]">${brOpts}</select>
                </div>
                <div>
                  <label class="block font-bold text-[#395946] mb-1">顯示名稱</label>
                  <input id="v3UsrLabel" type="text" placeholder="如：第一河川分署(進度)" class="w-full border border-[#b9ccb0] rounded-lg px-2.5 py-1.5 bg-[#fcfdf9]" />
                </div>
                <div id="v3UsrPwdWrap">
                  <label class="block font-bold text-[#395946] mb-1">初始密碼 (至少6碼)</label>
                  <input id="v3UsrPwd" type="password" placeholder="請輸入初始密碼" class="w-full border border-[#b9ccb0] rounded-lg px-2.5 py-1.5 bg-[#fcfdf9]" />
                </div>
                <div id="v3UsrStatusWrap" class="hidden">
                  <label class="block font-bold text-[#395946] mb-1">帳號狀態</label>
                  <select id="v3UsrStatus" class="w-full border border-[#b9ccb0] rounded-lg px-2.5 py-1.5 bg-[#fcfdf9] font-bold">
                    <option value="active">啟用中 (active)</option>
                    <option value="disabled">已停用 (disabled)</option>
                  </select>
                </div>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span class="text-[11px] text-[#6c7f73]">修改角色、狀態或重設密碼後，該帳號既有登入 Token 將立即失效。</span>
                <button type="button" id="btnV3SaveUser" onclick="window.WraV3UserAdmin.saveUser()" class="px-4 py-1.5 rounded-lg bg-[#d96b43] hover:bg-[#c35933] text-white font-bold shadow-xs transition">儲存帳號設定</button>
              </div>
            </div>

            <!-- 篩選與帳號列表 -->
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <input id="txtV3UsrSearch" type="text" oninput="window.WraV3UserAdmin.renderTable()" placeholder="搜尋帳號 / 名稱 / 分署" class="border border-[#b9ccb0] rounded-lg px-2.5 py-1.5 bg-white w-56" />
                <select id="selV3UsrRoleFilter" onchange="window.WraV3UserAdmin.renderTable()" class="border border-[#b9ccb0] rounded-lg px-2.5 py-1.5 bg-white">
                  <option value="ALL">全部角色</option>${roleOpts}
                </select>
              </div>
              <span id="lblV3UsrCount" class="text-[11px] text-[#53685b] font-bold whitespace-nowrap">共 0 組帳號</span>
            </div>

            <div class="overflow-x-auto bg-white border border-[#dce4d3] rounded-xl">
              <table class="w-full text-left border-collapse text-xs">
                <thead class="bg-[#e7eee0] text-[#273b2f] border-b-2 border-[#d5e1cb]">
                  <tr>
                    <th class="px-3 py-2.5 whitespace-nowrap">系統帳號</th>
                    <th class="px-3 py-2.5 whitespace-nowrap">權限角色</th>
                    <th class="px-3 py-2.5 whitespace-nowrap">所屬分署</th>
                    <th class="px-3 py-2.5 whitespace-nowrap">顯示名稱</th>
                    <th class="px-3 py-2.5 text-center whitespace-nowrap">狀態</th>
                    <th class="px-3 py-2.5 text-center whitespace-nowrap">最後更新</th>
                    <th class="px-3 py-2.5 text-center whitespace-nowrap">操作</th>
                  </tr>
                </thead>
                <tbody id="tbodyV3Users" class="divide-y divide-[#edf2e7]"></tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap.firstElementChild);
  }

  function onRoleChange() {
    const role = document.getElementById("v3UsrRole")?.value || "admin";
    const needsBr = role === "branch_progress" || role === "branch_ecology";
    document.getElementById("v3UsrBranchWrap")?.classList.toggle("hidden", !needsBr);
  }

  function resetForm() {
    document.getElementById("v3UsrMode").value = "create";
    document.getElementById("v3UsrFormTitle").textContent = "新增系統帳號";
    const nameEl = document.getElementById("v3UsrName");
    if (nameEl) { nameEl.value = ""; nameEl.disabled = false; }
    document.getElementById("v3UsrRole").value = "branch_progress";
    document.getElementById("v3UsrBranch").value = "一";
    document.getElementById("v3UsrLabel").value = "";
    document.getElementById("v3UsrPwd").value = "";
    document.getElementById("v3UsrStatus").value = "active";
    document.getElementById("v3UsrPwdWrap")?.classList.remove("hidden");
    document.getElementById("v3UsrStatusWrap")?.classList.add("hidden");
    onRoleChange();
  }

  function editUser(username) {
    ensureModalDom();
    const target = String(username || "").trim();
    const u = _cachedUsers.find(x => String(x.username || "").trim() === target);
    if (!u) return;

    document.getElementById("v3UsrMode").value = "edit";
    const titleEl = document.getElementById("v3UsrFormTitle");
    if (titleEl) titleEl.textContent = `編輯帳號：${u.username}`;

    const nameEl = document.getElementById("v3UsrName");
    if (nameEl) { nameEl.value = u.username; nameEl.disabled = true; }

    const roleEl = document.getElementById("v3UsrRole");
    if (roleEl) roleEl.value = u.role || "admin";

    const brEl = document.getElementById("v3UsrBranch");
    if (brEl && u.branch) brEl.value = u.branch;

    const labelEl = document.getElementById("v3UsrLabel");
    if (labelEl) labelEl.value = u.label || "";

    const stEl = document.getElementById("v3UsrStatus");
    if (stEl) stEl.value = u.status === "disabled" ? "disabled" : "active";

    document.getElementById("v3UsrPwdWrap")?.classList.add("hidden");
    document.getElementById("v3UsrStatusWrap")?.classList.remove("hidden");
    onRoleChange();

    const bodyEl = document.getElementById("v3UsrModalBody");
    if (bodyEl) bodyEl.scrollTo({ top: 0, behavior: "smooth" });
    const cardEl = document.getElementById("v3UsrFormCard");
    if (cardEl) {
      cardEl.classList.add("ring-2", "ring-[#d96b43]");
      setTimeout(() => cardEl.classList.remove("ring-2", "ring-[#d96b43]"), 900);
    }
    if (labelEl) labelEl.focus();
  }

  async function saveUser() {
    if (!isAdminUser()) return;
    const mode = document.getElementById("v3UsrMode").value;
    const username = document.getElementById("v3UsrName").value.trim();
    const role = document.getElementById("v3UsrRole").value;
    const branch = document.getElementById("v3UsrBranch").value;
    const label = document.getElementById("v3UsrLabel").value.trim();
    const password = document.getElementById("v3UsrPwd").value.trim();
    const status = document.getElementById("v3UsrStatus").value;

    if (!username) return alert("請輸入系統帳號");
    if (mode === "create" && password.length < 6) return alert("初始密碼長度至少需 6 碼");

    const btn = document.getElementById("btnV3SaveUser");
    if (btn) { btn.disabled = true; btn.textContent = "儲存中..."; }
    try {
      const res = await window.fetchGasWithRetry(GAS_API_URL, {
        method: "POST",
        body: JSON.stringify({
          action: "v3_admin_save_user",
          user: { username, role, branch, label, password, status }
        })
      }, 3);
      const json = await res.json();
      if (json.status === "success") {
        alert(json.message || "儲存成功");
        resetForm();
        await fetchUsers();
      } else {
        alert(json.message || "儲存失敗");
      }
    } catch (err) {
      alert("連線失敗：" + err.message);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "儲存帳號設定"; }
    }
  }

  async function promptResetPassword(username) {
    if (!isAdminUser()) return;
    const newPwd = window.prompt(`請輸入帳號「${username}」的新密碼（至少 6 碼）：`);
    if (newPwd === null) return;
    const cleanPwd = String(newPwd).trim();
    if (cleanPwd.length < 6) return alert("新密碼長度至少需 6 碼");

    try {
      const res = await window.fetchGasWithRetry(GAS_API_URL, {
        method: "POST",
        body: JSON.stringify({
          action: "v3_admin_reset_password",
          username,
          new_password: cleanPwd
        })
      }, 3);
      const json = await res.json();
      if (json.status === "success") {
        alert(json.message || "密碼已重設");
        await fetchUsers();
      } else {
        alert(json.message || "重設密碼失敗");
      }
    } catch (err) {
      alert("連線失敗：" + err.message);
    }
  }

  function renderTable() {
    const tbody = document.getElementById("tbodyV3Users");
    if (!tbody) return;
    const kw = (document.getElementById("txtV3UsrSearch")?.value || "").trim().toLowerCase();
    const rFilter = document.getElementById("selV3UsrRoleFilter")?.value || "ALL";

    const list = _cachedUsers
      .filter(u => {
        if (rFilter !== "ALL" && u.role !== rFilter) return false;
        if (kw) {
          const hay = `${u.username} ${u.label} ${branchDisplayName(u.branch)} ${ROLE_LABELS[u.role] || ""}`.toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ra = ROLE_SORT_ORDER[a.role] || 99;
        const rb = ROLE_SORT_ORDER[b.role] || 99;
        if (ra !== rb) return ra - rb;
        const ba = getBranchSortIndex(a.branch);
        const bb = getBranchSortIndex(b.branch);
        if (ba !== bb) return ba - bb;
        return String(a.username || "").localeCompare(String(b.username || ""));
      });

    const cntEl = document.getElementById("lblV3UsrCount");
    if (cntEl) cntEl.textContent = `顯示 ${list.length} / 共 ${_cachedUsers.length} 組帳號`;

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-[#7a8d81]">查無符合條件之帳號</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map((u, idx) => {
      const isDisabled = u.status === "disabled";
      const badge = isDisabled
        ? `<span class="inline-block px-2.5 py-0.5 rounded-full bg-[#fdeae6] text-[#b53d28] border border-[#f4c1b7] font-bold text-[11px] whitespace-nowrap">已停用</span>`
        : `<span class="inline-block px-2.5 py-0.5 rounded-full bg-[#e3f1e8] text-[#2b6a48] border border-[#bfe0cc] font-bold text-[11px] whitespace-nowrap">啟用中</span>`;
      return `
        <tr class="${idx % 2 === 0 ? "bg-[#fafbf6]" : "bg-white"} hover:bg-[#f4f7f0]">
          <td class="px-3 py-2.5 font-mono font-bold text-[#273b2f] whitespace-nowrap">${esc(u.username)}</td>
          <td class="px-3 py-2.5 font-bold text-[#395946] whitespace-nowrap">${esc(ROLE_LABELS[u.role] || u.role)}</td>
          <td class="px-3 py-2.5 whitespace-nowrap">${esc(branchDisplayName(u.branch))}</td>
          <td class="px-3 py-2.5 whitespace-nowrap">${esc(u.label)}</td>
          <td class="px-3 py-2.5 text-center whitespace-nowrap">${badge}</td>
          <td class="px-3 py-2.5 text-center font-mono text-[11px] text-[#53685b] whitespace-nowrap">${esc(formatCleanTime(u.updated_at))}</td>
          <td class="px-3 py-2.5 text-center whitespace-nowrap space-x-1">
            <button type="button" onclick="window.WraV3UserAdmin.editUser('${esc(u.username)}')" class="px-2.5 py-1 rounded-md bg-[#f4f7f0] hover:bg-[#e7eee0] text-[#273b2f] border border-[#c5d3bc] font-bold text-[11px] whitespace-nowrap">編輯</button>
            <button type="button" onclick="window.WraV3UserAdmin.promptResetPassword('${esc(u.username)}')" class="px-2.5 py-1 rounded-md bg-[#fdf3e1] hover:bg-[#d96b43] text-[#8c5811] hover:text-white border border-[#ebd09e] font-bold text-[11px] whitespace-nowrap transition">重設密碼</button>
          </td>
        </tr>
      `;
    }).join("");
  }

  async function fetchUsers() {
    const tbody = document.getElementById("tbodyV3Users");
    if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-[#53685b]">載入帳號清單中...</td></tr>`;
    try {
      const res = await window.fetchGasWithRetry(GAS_API_URL, {
        method: "POST",
        body: JSON.stringify({ action: "v3_admin_list_users" })
      }, 3);
      const json = await res.json();
      if (json.status === "success") {
        _cachedUsers = Array.isArray(json.users) ? json.users : [];
        renderTable();
      } else {
        alert(json.message || "讀取帳號失敗");
      }
    } catch (err) {
      alert("連線失敗：" + err.message);
    }
  }

  async function open() {
    if (!isAdminUser()) return alert("僅「系統管理」身分可開啟帳號管理");
    ensureModalDom();
    resetForm();
    document.getElementById("modalV3UserAdmin").classList.remove("hidden");
    await fetchUsers();
  }

  function close() {
    document.getElementById("modalV3UserAdmin")?.classList.add("hidden");
  }

  window.WraV3UserAdmin = {
    open,
    close,
    onRoleChange,
    resetForm,
    editUser,
    saveUser,
    promptResetPassword,
    renderTable
  };
})();