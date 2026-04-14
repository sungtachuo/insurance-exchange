// public/app.js — InsurHub 前端邏輯 (v2)

// ── 狀態 ─────────────────────────────────────────────────
const state = {
  currentFile:    null,   // { file, arrayBuffer, base64 }
  currentHash:    null,
  currentResult:  null,   // Gemini 辨識結果
  sessionUploaded: 0,
  rejectedFiles:  new Map(), // hash → { name, reason }
};

// ── DOM ──────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

const companyInput  = $("company-name");
const monthInput    = $("perf-month");
const unitSelect    = $("amount-unit");
const fileInput     = $("file-input");
const uploadZone    = $("upload-zone");
const warnBanner    = $("warn-banner");
const warnItems     = $("warn-items");
const previewBox    = $("preview-container");
const previewImg    = $("preview-img");
const analyzeBtn    = $("analyze-btn");
const btnText       = $("btn-text");
const statusBar     = $("status-bar");
const statusDot     = $("status-dot");
const statusText    = $("status-text");
const resultIdle    = $("result-idle");
const resultSuccess = $("result-success");
const resultError   = $("result-error");
const resultSaved   = $("result-saved");
const saveBtn       = $("save-btn");
const downloadBtn   = $("download-btn");
const dlBtnText     = $("dl-btn-text");
const rejectedList  = $("rejected-list");
const sessionCount  = $("session-count");
const rejectedCount = $("rejected-count");
const confirmModal  = $("confirm-modal");
const modalCancel   = $("modal-cancel");
const modalConfirm  = $("modal-confirm");
const modalConfirmText = $("modal-confirm-text");

// ── 驗證輔助 ─────────────────────────────────────────────

/** 三個下拉選單都已選取才算完整 */
function getMissingFields() {
  const missing = [];
  if (!companyInput.value) missing.push("保險公司");
  if (!monthInput.value)   missing.push("業績月份");
  if (!unitSelect.value)   missing.push("金額單位");
  return missing;
}

/** 標紅/清除 invalid 樣式 */
function validateField(el, isOk) {
  el.classList.toggle("invalid", !isOk);
}

// 三個 select 統一監聽 change
[companyInput, monthInput, unitSelect].forEach(sel => {
  sel.addEventListener("change", () => {
    validateField(sel, !!sel.value);
    updateAnalyzeBtn();
  });
});

/** 更新「開始辨識」按鈕的啟用狀態 */
function updateAnalyzeBtn() {
  const ready = state.currentFile && getMissingFields().length === 0;
  analyzeBtn.disabled = !ready;
  if (ready) {
    btnText.textContent = "開始 AI 辨識";
  } else if (!state.currentFile) {
    btnText.textContent = "請先填寫資訊並選擇圖片";
  } else {
    btnText.textContent = "請完成必填欄位後辨識";
  }
}

// ── 工具函式 ─────────────────────────────────────────────

async function sha256(buffer) {
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2,"0")).join("");
}

function toBase64(buffer) {
  let bin = "";
  new Uint8Array(buffer).forEach(b => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

function formatPremium(val, currency) {
  const n = parseFloat(String(val).replace(/,/g, ""));
  if (isNaN(n)) return val;
  return (currency === "USD" ? "USD " : "NT$ ") + n.toLocaleString("zh-TW");
}

function escapeHtml(s) {
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}

function showResult(panel) {
  [resultIdle, resultSuccess, resultError, resultSaved].forEach(p => p.style.display = "none");
  if (panel) panel.style.display = "block";
}

/** 圖片內容無效（Gemini 判斷）→ 顯示拒絕訊息 */
function showImageRejected(reason) {
  showResult(resultError);
  $("r-error-msg").textContent = reason;
  $("r-error-hint").textContent = "此圖檔已被標記，本次作業期間不可重複上傳，請換一張清晰的截圖。";
  $("r-error-hint").style.display = "block";
}

/** 伺服器／網路錯誤 → 顯示錯誤但允許重試 */
function showServerError(message) {
  showResult(resultError);
  $("r-error-msg").textContent = "⚠️ " + message;
  $("r-error-hint").textContent = "這是伺服器暫時性錯誤，圖檔未被標記，請點「重試辨識」再試一次。";
  $("r-error-hint").style.display = "block";
}

function setStatus(type, msg) {
  statusBar.style.display = "flex";
  statusDot.className = "status-dot " + type;
  statusText.textContent = msg;
}

// ── 選取圖片 ─────────────────────────────────────────────

fileInput.addEventListener("change", e => { if (e.target.files[0]) processFile(e.target.files[0]); });

uploadZone.addEventListener("dragover", e => { e.preventDefault(); uploadZone.classList.add("drag-over"); });
uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("drag-over"));
uploadZone.addEventListener("drop", e => {
  e.preventDefault();
  uploadZone.classList.remove("drag-over");
  const file = e.dataTransfer.files[0];
  if (file) processFile(file);
});

async function processFile(file) {
  if (!["image/png","image/jpeg","image/webp","image/gif"].includes(file.type)) {
    alert("不支援的格式，請上傳 PNG、JPG 或 WEBP 圖片。");
    return;
  }

  const buffer = await file.arrayBuffer();
  const hash   = await sha256(buffer);

  // 已在拒絕清單
  if (state.rejectedFiles.has(hash)) {
    const { reason } = state.rejectedFiles.get(hash);
    showResult(resultError);
    $("r-error-msg").textContent = `此圖檔已被拒絕過：${reason}`;
    setStatus("error", "此圖檔在拒絕清單中");
    return;
  }

  // 預覽
  previewImg.src = URL.createObjectURL(file);
  previewBox.style.display = "block";

  state.currentFile  = { file, arrayBuffer: buffer, base64: toBase64(buffer) };
  state.currentHash  = hash;
  state.currentResult = null;

  // 檢查欄位是否已填 → 顯示警告
  const missing = getMissingFields();
  if (missing.length > 0) {
    warnBanner.classList.add("show");
    warnItems.textContent = "尚未填寫：" + missing.join("、");
  } else {
    warnBanner.classList.remove("show");
  }

  showResult(null);
  statusBar.style.display = "none";
  updateAnalyzeBtn();
}

// ── 辨識 ─────────────────────────────────────────────────

analyzeBtn.addEventListener("click", analyzeImage);

async function analyzeImage() {
  // 最後一道欄位防呆
  const missing = getMissingFields();
  if (missing.length > 0) {
    warnBanner.classList.add("show");
    warnItems.textContent = "尚未填寫：" + missing.join("、");
    // 標紅缺漏欄位
    validateField(companyInput, !!companyInput.value);
    validateField(monthInput,   !!monthInput.value);
    validateField(unitSelect,   !!unitSelect.value);
    return;
  }

  warnBanner.classList.remove("show");
  analyzeBtn.disabled = true;
  btnText.innerHTML = '<span class="spinner"></span> 辨識中…';
  setStatus("processing", "正在呼叫 AI 辨識圖片…");
  showResult(null);

  try {
    const res  = await fetch("/api/analyze-image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imageBase64: state.currentFile.base64,
        mimeType:    state.currentFile.file.type,
        fileName:    state.currentFile.file.name,
        fileHash:    state.currentHash,
      }),
    });

    // 伺服器錯誤（網路/API失敗）→ 允許重試，不加入拒絕清單
    if (!res.ok) {
      let errMsg = "伺服器錯誤，請稍後再試";
      try { errMsg = (await res.json()).error || errMsg; } catch(_) {}
      throw new Error(errMsg);
    }

    const data = await res.json();

    if (data.isValid) {
      // ── 辨識成功 ──────────────────────────
      state.currentResult = data;
      $("r-product").textContent  = data.productName || "—";
      $("r-term").textContent     = data.paymentTerm || "—";
      $("r-premium").textContent  = formatPremium(data.premium, data.currency);
      $("r-currency").textContent = data.currency || "TWD";
      showResult(resultSuccess);
      setStatus("success", "辨識完成，請確認資料後儲存");
      analyzeBtn.disabled = false;
      btnText.textContent = "重新辨識";
    } else {
      // ── 圖片內容無效 → 加入拒絕清單 ───────
      const reason = data.invalidReason || "無法識別保險商品資訊";
      state.rejectedFiles.set(state.currentHash, { name: state.currentFile.file.name, reason });
      renderRejectedList();
      showImageRejected(reason);
      setStatus("error", "圖片辨識失敗，已加入拒絕清單");
      analyzeBtn.disabled = true;
      btnText.textContent = "圖檔已被拒絕";
    }
  } catch (err) {
    // ── 網路/伺服器錯誤 → 允許重試，不標記圖檔 ──
    setStatus("error", "錯誤：" + err.message);
    showServerError(err.message);
    analyzeBtn.disabled = false;
    btnText.textContent = "重試辨識";
  }
}

// ── 儲存（先開 Modal 確認）────────────────────────────────

saveBtn.addEventListener("click", openConfirmModal);

function openConfirmModal() {
  if (!state.currentResult) return;

  // 填入 modal 資料
  $("m-company").textContent  = companyInput.value.trim();
  $("m-month").textContent    = monthInput.value.trim();
  $("m-unit").textContent     = unitSelect.value;
  $("m-product").textContent  = state.currentResult.productName || "—";
  $("m-term").textContent     = state.currentResult.paymentTerm || "—";
  $("m-premium").textContent  = formatPremium(state.currentResult.premium, state.currentResult.currency);
  $("m-currency").textContent = state.currentResult.currency || "TWD";

  confirmModal.classList.add("show");
}

modalCancel.addEventListener("click", () => confirmModal.classList.remove("show"));

// 點 overlay 背景關閉
confirmModal.addEventListener("click", e => {
  if (e.target === confirmModal) confirmModal.classList.remove("show");
});

modalConfirm.addEventListener("click", saveToNotion);

async function saveToNotion() {
  modalConfirm.disabled = true;
  modalConfirmText.innerHTML = '<span class="spinner"></span> 儲存中…';
  setStatus("processing", "正在寫入 Notion 資料庫…");

  try {
    const res = await fetch("/api/save-to-notion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productName:  state.currentResult.productName,
        paymentTerm:  state.currentResult.paymentTerm,
        premium:      state.currentResult.premium,
        currency:     state.currentResult.currency,
        companyName:  companyInput.value.trim(),
        perfMonth:    monthInput.value.trim(),
        amountUnit:   unitSelect.value,
        fileHash:     state.currentHash,
      }),
    });

    const data = await res.json();
    confirmModal.classList.remove("show");

    if (res.status === 409) {
      showResult(resultSaved);
      setStatus("success", "此圖片已上傳過");
      return;
    }
    if (!res.ok) throw new Error(data.error || "儲存失敗");

    state.sessionUploaded++;
    sessionCount.textContent = state.sessionUploaded;
    showResult(resultSaved);
    setStatus("success", "資料已成功儲存至 Notion");

    // 重置上傳區
    resetUpload();
  } catch (err) {
    setStatus("error", "儲存失敗：" + err.message);
  } finally {
    modalConfirm.disabled = false;
    modalConfirmText.textContent = "確認送出";
  }
}

function resetUpload() {
  state.currentFile   = null;
  state.currentHash   = null;
  state.currentResult = null;
  fileInput.value     = "";
  previewBox.style.display = "none";
  warnBanner.classList.remove("show");
  statusBar.style.display = "none";
  updateAnalyzeBtn();
}

// ── 下載 Excel ───────────────────────────────────────────

downloadBtn.addEventListener("click", downloadExcel);

async function downloadExcel() {
  downloadBtn.disabled = true;
  dlBtnText.innerHTML = '<span class="spinner"></span> 匯出中…';

  try {
    const res = await fetch("/api/download-data");
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || "下載失敗");
    }

    const blob = await res.blob();
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    const dateStr = new Date().toLocaleDateString("zh-TW").replace(/\//g,"");
    a.href     = url;
    a.download = `保險商品資料庫_${dateStr}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (err) {
    alert("下載失敗：" + err.message);
  } finally {
    downloadBtn.disabled = false;
    dlBtnText.textContent = "下載完整資料庫（Excel）";
  }
}

// ── 拒絕清單渲染 ─────────────────────────────────────────

function renderRejectedList() {
  if (state.rejectedFiles.size === 0) {
    rejectedList.innerHTML = '<li><span class="rejected-empty">目前無拒絕紀錄</span></li>';
    return;
  }
  rejectedList.innerHTML = "";
  state.rejectedFiles.forEach(({ name, reason }) => {
    const li = document.createElement("li");
    li.className = "rejected-item";
    li.innerHTML = `
      <div class="rejected-dot"></div>
      <div class="rejected-info">
        <div class="rejected-name">${escapeHtml(name)}</div>
        <div class="rejected-reason">${escapeHtml(reason)}</div>
      </div>`;
    rejectedList.appendChild(li);
  });
  rejectedCount.textContent = state.rejectedFiles.size;
}
