/**
 * 治水雲庫 V2 — ② 工程進度管考視圖渲染模組
 * 負責月報簽認列、篩選工具列與 10 欄精簡管考列表
 */

function buildProgressSignoffBannerHtml(ctx) {
  const {
    isBranchUser, isHq, myBranchKey, monthLabel, deadlineDay,
    reminderDay, overdueDay, isAutoEnabled, pendingCnt,
    signedBranchSet, activeBranches, curMonth
  } = ctx;

  if (isBranchUser) {
    const mySignRecord = (v2ProgressSignoffs || []).find(
      s => String(s.roc_month).trim() === curMonth && v2NormBranch(s.branch_key) === myBranchKey
    );
    const signTag = mySignRecord
      ? `<span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">本月已簽認完成（${escapeHtmlAttr(mySignRecord.signed_at || "")}）</span>`
      : `<span class="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">本月尚未簽認</span>`;

    return `
      <div class="bg-[#FAF3E0] border border-[#005F99]/25 rounded-md px-3 py-2 mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-2 py-0.5 rounded bg-[#005F99] text-white font-bold">${v2DisplayBranch(myBranchKey)}</span>
          <span class="font-bold text-[#1D3557]">${monthLabel}填報期限：每月 ${deadlineDay} 日</span>
          <span class="text-[#1D3557]/80">｜待補期程或本月未更新：<strong class="text-[#005F99] tabular-nums">${pendingCnt}</strong> 件</span>
          ${signTag}
        </div>
        <div class="flex items-center gap-2">
          <button type="button" onclick="quickFilterProgressAlert('PENDING')" class="px-2.5 py-1 rounded bg-white hover:bg-[#005F99] text-[#005F99] hover:text-white border border-[#005F99]/35 font-bold transition">篩選待處理（${pendingCnt} 件）</button>
          <button type="button" onclick="submitBranchMonthSignoff()" class="tab-primary-btn px-3 py-1 rounded font-bold">確認完成本月填報</button>
        </div>
      </div>`;
  }

  const signedCount = activeBranches.filter(b => signedBranchSet.has(b)).length;
  const unsignedNames = activeBranches.filter(b => !signedBranchSet.has(b)).map(b => v2DisplayBranch(b));
  const schedCls = isAutoEnabled
    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
    : "bg-slate-200 text-slate-600 border-slate-300";
  const schedText = isAutoEnabled
    ? `排程：${reminderDay} 日提醒 / ${deadlineDay} 日截止 / ${overdueDay} 日稽催`
    : "自動排程已暫停";

  return `
    <div class="bg-[#FAF3E0] border border-[#005F99]/25 rounded-md px-3 py-2 mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div class="flex flex-wrap items-center gap-2">
        <span class="px-2 py-0.5 rounded bg-[#005F99] text-white font-bold">${monthLabel}月報管考</span>
        <span class="font-bold text-[#1D3557]">簽認進度：<strong class="text-[#005F99] tabular-nums">${signedCount} / ${activeBranches.length}</strong> 分署已完成</span>
        <span class="px-2 py-0.5 rounded ${schedCls} border text-[11px]">${schedText}</span>
        ${unsignedNames.length
          ? `<span class="text-[11px] text-[#1D3557]/75">（未簽認：${escapeHtmlAttr(unsignedNames.join("、"))}）</span>`
          : `<span class="text-[11px] text-emerald-700 font-bold">（全數分署皆已完成本月簽認）</span>`
        }
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <button type="button" onclick="copyLineProgressReminder()" class="px-2.5 py-1 rounded bg-white hover:bg-[#005F99] text-[#1D3557] hover:text-white border border-[#005F99]/30 font-bold transition">複製本月 LINE 催報摘要</button>
        ${isHq ? `
          <button type="button" onclick="triggerSendProgressEmail('reminder')" class="px-2.5 py-1 rounded bg-[#005F99] hover:bg-[#004A78] text-white font-bold transition">寄發提醒信</button>
          <button type="button" onclick="triggerSendProgressEmail('overdue')" class="px-2.5 py-1 rounded bg-[#ED6D35] hover:bg-[#D65A24] text-white font-bold transition">寄發逾期稽催</button>
          <button type="button" onclick="openBranchContactsModal()" class="px-2.5 py-1 rounded bg-white hover:bg-[#FAF3E0] text-[#1D3557] border border-[#1D3557]/25 font-bold transition">通報排程與窗口設定</button>
        ` : ""}
      </div>
    </div>`;
}

function renderProgressView() {
  const container = document.getElementById("viewProgress");
  if (!container) return;

  ensureV2ProgressModals();
  if (typeof syncProgressNavBadge === "function") syncProgressNavBadge();

  const prev = getProgressFilters();
  const isHq = isProgressHeadquartersAdmin();
  const isBranchUser = v2AuthState.role === "branch" && Boolean(v2AuthState.branch);
  const myBranchKey = isBranchUser ? v2NormBranch(v2AuthState.branch) : "";
  const allEng = getAllPureEngActiveCases();
  const scopedEng = isBranchUser ? allEng.filter(c => v2NormBranch(c["分署"]) === myBranchKey) : allEng;
  const todayStr = getTodayIsoDateStr();
  const curMonth = getProgressCurrentRocMonth();
  const mParts = curMonth.split("-");
  const monthLabel = mParts.length === 2 ? `${mParts[0]} 年 ${parseInt(mParts[1], 10)} 月` : curMonth;
  const pendingCnt = scopedEng.filter(c => checkCasePendingIssues(c, todayStr, curMonth).length > 0).length;
  const signedBranchSet = new Set(
    (v2ProgressSignoffs || []).filter(s => String(s.roc_month).trim() === curMonth).map(s => v2NormBranch(s.branch_key))
  );
  const activeBranches = V2_BRANCH_KEYS.filter(b => allEng.some(c => v2NormBranch(c["分署"]) === b));

  const bannerHtml = buildProgressSignoffBannerHtml({
    isBranchUser, isHq, myBranchKey, monthLabel, curMonth, pendingCnt, signedBranchSet, activeBranches,
    deadlineDay: parseInt(v2ProgressSettings.deadline_day, 10) || 5,
    reminderDay: parseInt(v2ProgressSettings.reminder_day, 10) || 1,
    overdueDay: parseInt(v2ProgressSettings.overdue_day, 10) || 6,
    isAutoEnabled: String(v2ProgressSettings.auto_enabled) === "1"
  });

  const allClosedEng = getAllPureEngClosedCases();
  const closedEng = isBranchUser ? allClosedEng.filter(c => v2NormBranch(c["分署"]) === myBranchKey) : allClosedEng;
  const years = getProgressYearsForScope(prev.scope);
  const branchSelectDisabled = isBranchUser ? "disabled" : "";
  const effectiveBranchVal = isBranchUser ? myBranchKey : prev.branch;
  const isClosedScope = prev.scope === "CLOSED";
  const alertSelectDisabled = isClosedScope ? "disabled" : "";
  const validStages = ["ALL", "未發包", "已決標待開工", "施工中"];
  const validAlerts = ["ALL", "PENDING", "NO_PLAN_DATE"];

  container.innerHTML = `
    ${bannerHtml}
    <div class="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
      <div class="flex flex-wrap items-center gap-2">
        <select id="selProgScope" onchange="onProgressScopeChange()" class="border border-[#1D3557]/20 rounded px-2 py-1 bg-white text-[#1D3557] font-bold">
          <option value="ACTIVE">執行管考中（預設）</option>
          <option value="CLOSED">已結案歷史工程（${closedEng.length.toLocaleString()} 件）</option>
        </select>
        <select id="selProgYear" onchange="renderProgressTableBody()" class="border border-[#1D3557]/20 rounded px-2 py-1 bg-white text-[#1D3557]">
          <option value="ALL">全部年度</option>
          ${years.map(y => `<option value="${y}">${y} 年</option>`).join("")}
        </select>
        <select id="selProgBranch" onchange="renderProgressTableBody()" ${branchSelectDisabled} class="border border-[#1D3557]/20 rounded px-2 py-1 bg-white text-[#1D3557] disabled:bg-slate-100">
          <option value="ALL">全部分署</option>
          ${V2_BRANCH_KEYS.map(b => `<option value="${b}">${v2DisplayBranch(b)}</option>`).join("")}
        </select>
        <select id="selProgStage" onchange="renderProgressTableBody()" class="border border-[#1D3557]/20 rounded px-2 py-1 bg-white text-[#1D3557]">
          <option value="ALL">全部執行狀態</option>
          <option value="未發包">未發包</option>
          <option value="已決標待開工">已決標待開工</option>
          <option value="施工中">施工中</option>
        </select>
        <select id="selProgAlert" onchange="renderProgressTableBody()" ${alertSelectDisabled} class="border border-[#1D3557]/20 rounded px-2 py-1 bg-white text-[#1D3557] disabled:bg-slate-100">
          <option value="ALL">全部預警篩選</option>
          <option value="PENDING">待補期程或本月未更新</option>
          <option value="NO_PLAN_DATE">尚未填預定決標或完工日</option>
        </select>
        <input id="txtProgKeyword" type="text" oninput="renderProgressTableBody()" placeholder="案名 / 工程編號 / PCC 案號" class="border border-[#1D3557]/20 rounded px-2 py-1 bg-white w-48" />
      </div>
      <div class="flex items-center gap-2.5">
        <span id="lblProgRowCount" class="font-bold text-[#1D3557] tabular-nums whitespace-nowrap">共 0 件</span>
        <button type="button" onclick="exportProgressExcel()" class="tab-primary-btn px-3 py-1 rounded font-bold whitespace-nowrap">匯出進度管考表</button>
      </div>
    </div>

    <div class="prog-table-wrap">
      <table class="prog-table" style="min-width:1060px;">
        <colgroup>
          <col style="width:48px;" />
          <col style="width:68px;" />
          <col style="width:158px;" />
          <col />
          <col style="width:100px;" />
          <col style="width:114px;" />
          <col style="width:114px;" />
          <col style="width:114px;" />
          <col style="width:114px;" />
          <col style="width:68px;" />
        </colgroup>
        <thead class="sticky top-0 z-10">
          <tr>
            <th>年度</th>
            <th>分署</th>
            <th>工程編號</th>
            <th class="text-left">案件名稱</th>
            <th>執行狀態</th>
            <th>決標日<br><span class="text-[10px] font-normal opacity-80">預定／實際</span></th>
            <th>開工日<br><span class="text-[10px] font-normal opacity-80">預定／實際</span></th>
            <th>完工日<br><span class="text-[10px] font-normal opacity-80">預定／實際</span></th>
            <th>更新狀態</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody id="tbodyProgress"></tbody>
      </table>
    </div>`;

  if (document.getElementById("selProgScope")) document.getElementById("selProgScope").value = prev.scope;
  if (document.getElementById("selProgYear") && (prev.year === "ALL" || years.includes(prev.year))) {
    document.getElementById("selProgYear").value = prev.year;
  }
  if (document.getElementById("selProgBranch")) document.getElementById("selProgBranch").value = effectiveBranchVal;
  if (document.getElementById("selProgStage")) {
    document.getElementById("selProgStage").value = validStages.includes(prev.stage) ? prev.stage : "ALL";
  }
  const alertSel = document.getElementById("selProgAlert");
  if (alertSel) {
    alertSel.disabled = isClosedScope;
    alertSel.value = (!isClosedScope && validAlerts.includes(prev.alert)) ? prev.alert : "ALL";
  }
  if (document.getElementById("txtProgKeyword")) document.getElementById("txtProgKeyword").value = prev.kw;
  renderProgressTableBody();
}

function formatDualDateCell(planDate, actDate, todayStr) {
  const p = String(planDate || "").trim();
  const a = String(actDate || "").trim();
  const isOverduePlan = Boolean(p && p < todayStr && !a);
  const pHtml = p
    ? `<div class="font-mono ${isOverduePlan ? "text-rose-600 font-bold" : "text-[#1D3557]/70"}">預：${escapeHtmlAttr(p)}</div>`
    : `<div class="font-mono text-slate-400">預：-</div>`;
  const aHtml = a
    ? `<div class="font-mono font-bold text-[#005F99]">實：${escapeHtmlAttr(a)}</div>`
    : `<div class="font-mono text-slate-400">實：-</div>`;
  return `${pHtml}${aHtml}`;
}

function renderProgressTableBody() {
  const tbody = document.getElementById("tbodyProgress");
  if (!tbody) return;
  const rows = getFilteredProgressRows();
  const countEl = document.getElementById("lblProgRowCount");
  if (countEl) countEl.textContent = `共 ${rows.length.toLocaleString()} 件`;

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="10" class="py-8 text-center text-slate-400">無符合條件的工程管考案件</td></tr>`;
    return;
  }

  const todayStr = getTodayIsoDateStr();
  const curMonth = getProgressCurrentRocMonth();

  tbody.innerHTML = rows.map(c => {
    const derivedSt = deriveClientProgressStage(c);
    const isClosedCase = String(c.lifecycle_stage || "").trim() !== "執行管考中" || isProgressCompletedCase(c);
    const issues = isClosedCase ? [] : checkCasePendingIssues(c, todayStr, curMonth);
    const overdueIssues = issues.filter(i => i.startsWith("逾"));
    const missingIssues = issues.filter(i => !i.startsWith("逾") && i !== "本月未更新");
    const isUpdatedThisMonth = String(c["最後更新月份"] || "").trim() === curMonth;
    const canEdit = canEditSingleProgressCase(c);
    const pccId = String(c["pcc_tender_id"] || "").trim();
    const engCode = String(c["工程編號"] || "-").trim();
    const locMeta = [c["縣市"], c["溪別"]].filter(Boolean).join("・") || "-";

    let updateCellHtml = "";
    if (isClosedCase) {
      updateCellHtml = `<span class="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-300 text-[10px] font-bold">${escapeHtmlAttr(String(c.lifecycle_stage || "已結案").trim())}</span>`;
    } else {
      const monthBadge = isUpdatedThisMonth
        ? `<span class="inline-block px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">本月已更</span>`
        : `<span class="inline-block px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">待更新</span>`;
      const warnTag = overdueIssues.length
        ? `<div><span class="prog-overdue-tag" title="${escapeHtmlAttr(issues.join("、"))}">${escapeHtmlAttr(overdueIssues[0])}${overdueIssues.length > 1 ? ` (+${overdueIssues.length - 1})` : ""}</span></div>`
        : (missingIssues.length
            ? `<div class="text-[10px] text-rose-600 font-medium mt-0.5 truncate" title="${escapeHtmlAttr(issues.join("、"))}">${escapeHtmlAttr(missingIssues[0])}${missingIssues.length > 1 ? ` (+${missingIssues.length - 1})` : ""}</div>`
            : "");
      updateCellHtml = `${monthBadge}${warnTag}`;
    }

    return `
      <tr>
        <td class="text-center font-bold text-[#1D3557] tabular-nums whitespace-nowrap">${escapeHtmlAttr(c["核定年度"])}</td>
        <td class="text-center font-bold whitespace-nowrap">${v2DisplayBranch(c["分署"])}</td>
        <td class="text-center font-mono text-[11px]">
          <div class="truncate" title="${escapeHtmlAttr(engCode)}">${escapeHtmlAttr(engCode)}</div>
          ${pccId ? `<div class="text-[10px] text-[#005F99] truncate" title="PCC：${escapeHtmlAttr(pccId)}">PCC:${escapeHtmlAttr(pccId)}</div>` : ""}
        </td>
        <td class="prog-name-cell text-left">
          <div class="font-bold text-[#1D3557] leading-snug break-words" title="${escapeHtmlAttr(c["案件名稱"])}">${escapeHtmlAttr(c["案件名稱"])}</div>
          <div class="text-[10px] text-[#1D3557]/60 truncate tabular-nums">${escapeHtmlAttr(locMeta)}｜核定 ${formatIntThousand(c["核定經費_千元"])} 千元</div>
        </td>
        <td class="text-center whitespace-nowrap">${getProgressStageBadgeHtml(derivedSt)}</td>
        <td class="prog-date-cell">${formatDualDateCell(c["預定決標日"], c["實際決標日"], todayStr)}</td>
        <td class="prog-date-cell">${formatDualDateCell(c["預定開工日"], c["實際開工日"], todayStr)}</td>
        <td class="prog-date-cell">${formatDualDateCell(c["預定完工日"], c["實際完工日"], todayStr)}</td>
        <td class="text-center">${updateCellHtml}</td>
        <td class="text-center whitespace-nowrap">
          <button type="button" onclick="openProgressEditModal('${escapeHtmlAttr(c.case_uid)}')" class="prog-action-btn${canEdit ? " is-editable" : ""}">${canEdit ? "填報" : "檢視"}</button>
        </td>
      </tr>`;
  }).join("");
}
