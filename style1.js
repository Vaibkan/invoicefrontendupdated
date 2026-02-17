document.addEventListener('DOMContentLoaded', () => {
  // ---------------- FORCE LOGOUT ON REFRESH ----------------
  localStorage.removeItem("currentUser");
  localStorage.removeItem("token");

  const apiUrl = "https://6kl77b9h06.execute-api.ap-southeast-2.amazonaws.com/prod/upload";
  const resultsApiUrl = "https://ydnig2qfq2.execute-api.ap-southeast-2.amazonaws.com/results";
  const LOGIN_API = "https://9gyrocprv5.execute-api.ap-southeast-2.amazonaws.com/login";
  const SIGNUP_API = "https://gsq9rae8vh.execute-api.ap-southeast-2.amazonaws.com/signup";

  let files = [];
  let results = [];
  let uploading = new Set();
  let summaryPollTimer = null;
  const SUMMARY_POLL_INTERVAL_MS = 8000;
  const SUMMARY_POLL_MAX_MS = 3 * 60 * 1000;
  let summaryPollStartedAt = null;

  // ---------------- LOGIN ----------------
  const loginOverlay = document.getElementById("loginOverlay");
  const usernameInput = document.getElementById("usernameInput");
  const passwordInput = document.getElementById("passwordInput");
  const loginBtn = document.getElementById("loginBtn");
  const loginError = document.getElementById("loginError");
  const loginTitle = document.getElementById("loginTitle");
  const toggleAuth = document.getElementById("toggleAuth");
  const logoutBtn = document.getElementById("logoutBtn");
  const userInfo = document.getElementById("userInfo");
  const userName = userInfo ? userInfo.querySelector(".user-name") : null;
  const notification = document.getElementById("notification");

  let currentUser = null; // start fresh every reload

  // ---------------- UTILITY FUNCTIONS ----------------
  function showNotification(msg, type = "success") {
    if (!notification) return;
    notification.textContent = msg;
    notification.className = `notification ${type} show`;
    setTimeout(() => notification.classList.remove("show"), 3000);
  }

  function showLogin() {
    document.body.classList.add("login-overlay-visible");
    if (loginOverlay) loginOverlay.style.display = "flex";
    if (logoutBtn) logoutBtn.style.display = "none";
    if (userInfo) userInfo.style.display = "none";
  }

  function hideLogin() {
    document.body.classList.remove("login-overlay-visible");
    if (loginOverlay) loginOverlay.style.display = "none";
    if (logoutBtn) logoutBtn.style.display = "flex";
    if (userInfo) {
      userInfo.style.display = "flex";
      if (currentUser && userName) userName.textContent = currentUser;
    }
  }

  function escapeHtml(text) {
    if (text == null) return "";
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  function formatInvoice(parsed) {
    if (!parsed || typeof parsed !== "object") return "No data";
    const lines = [];
    if (parsed.documentType) lines.push("Type: " + parsed.documentType);
    if (parsed.dates) {
      if (parsed.dates.issueDate) lines.push("Issue Date: " + parsed.dates.issueDate);
      if (parsed.dates.dueDate) lines.push("Due Date: " + parsed.dates.dueDate);
    }
    if (parsed.parties) {
      if (parsed.parties.sender) lines.push("Sender: " + parsed.parties.sender);
      if (parsed.parties.recipient) lines.push("Recipient: " + parsed.parties.recipient);
    }
    if (parsed.financials) {
      if (parsed.financials.subtotal) lines.push("Subtotal: " + (parsed.financials.currency || "") + " " + parsed.financials.subtotal);
      if (parsed.financials.tax) lines.push("Tax: " + (parsed.financials.currency || "") + " " + parsed.financials.tax);
      if (parsed.financials.total) lines.push("Total: " + (parsed.financials.currency || "") + " " + parsed.financials.total);
    }
    if (parsed.lineItems && parsed.lineItems.length) {
      lines.push("Line Items:");
      parsed.lineItems.forEach((item, i) => {
        lines.push("  " + (i + 1) + ". " + item.description + " - " + item.quantity + " x " + item.unitPrice + " = " + item.amount);
      });
    }
    if (parsed.summary) lines.push("Summary: " + parsed.summary);
    return lines.join("\n");
  }

  // ---------------- INITIAL LOGIN CHECK ----------------
  showLogin(); // always show login overlay on page load

  // ---------------- LOGIN / SIGNUP ----------------
  let isLogin = true;
  if (loginBtn) loginBtn.addEventListener("click", async () => {
    const username = usernameInput.value.trim();
    const password = passwordInput.value.trim();
    if (!username || !password) {
      if (loginError) {
        loginError.classList.add("show");
        loginError.textContent = "Please enter username and password";
      }
      return;
    }

    const endpoint = isLogin ? LOGIN_API : SIGNUP_API;
    loginBtn.classList.add("is-loading");
    loginBtn.disabled = true;
    if (loginError) {
      loginError.classList.remove("show");
      loginError.textContent = "";
    }

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      let data;
      try {
        data = await res.json();
      } catch (parseErr) {
        if (loginError) {
          loginError.classList.add("show");
          loginError.textContent = res.status >= 500
            ? "Server is temporarily unavailable. Try again later."
            : "Invalid response from server.";
        }
        return;
      }

      if (res.ok) {
        currentUser = data.userId || username;
        localStorage.setItem("currentUser", currentUser);
        localStorage.setItem("token", data.token || "");

        hideLogin();
        if (loginError) loginError.classList.remove("show");
        showNotification(`Welcome ${currentUser}!`);

        usernameInput.value = "";
        passwordInput.value = "";

        resetState();
        await loadUserResults();
      } else {
        if (loginError) {
          loginError.classList.add("show");
          loginError.textContent = data.error || "Invalid credentials";
        }
      }
    } catch (err) {
      console.error(err);
      if (loginError) {
        loginError.classList.add("show");
        const isNetwork = err.name === "TypeError" && (err.message || "").includes("fetch");
        loginError.textContent = isNetwork
          ? "Network error. Check your connection or try again later."
          : "Something went wrong. Please try again.";
      }
      showNotification("Error", "error");
    } finally {
      loginBtn.classList.remove("is-loading");
      loginBtn.disabled = false;
    }
  });

  // Toggle login/signup
  function switchAuthMode() {
    isLogin = !isLogin;
    if (loginBtn) loginBtn.textContent = isLogin ? "Sign In" : "Sign Up";
    if (loginTitle) loginTitle.textContent = isLogin ? "Welcome Back" : "Create Account";
    if (toggleAuth) {
      toggleAuth.innerHTML = isLogin
        ? `Don't have an account? <span>Sign Up</span>`
        : `Already have an account? <span>Sign In</span>`;
    }
    if (loginError) {
      loginError.classList.remove("show");
      loginError.textContent = "";
    }
    usernameInput.value = "";
    passwordInput.value = "";
  }
  if (toggleAuth) {
    toggleAuth.addEventListener("click", switchAuthMode);
    toggleAuth.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        switchAuthMode();
      }
    });
  }

  // Demo mode: skip login to try the app (e.g. when login API returns 401)
  const demoModeEl = document.getElementById("demoMode");
  if (demoModeEl) {
    demoModeEl.addEventListener("click", () => {
      currentUser = "demo";
      hideLogin();
      showNotification("Demo mode — try Insights with sample data");
      resetState();
    });
    demoModeEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); demoModeEl.click(); }
    });
  }

  // ---------------- LOGOUT ----------------
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      localStorage.removeItem("currentUser");
      localStorage.removeItem("token");
      currentUser = null;
      showLogin();
      resetState();
      showNotification("Logged out successfully");
    });
  }

  // ---------------- OCR FILE UPLOAD ----------------
  const uploadArea = document.getElementById("uploadArea");
  const fileInput = document.getElementById("fileInput");
  const fileList = document.getElementById("fileList");
  const clearBtn = document.getElementById("clearBtn");
  const resultsContainer = document.getElementById("resultsContainer");
  const fetchResultsBtn = document.getElementById("fetchResultsBtn");
  const clearResultsBtn = document.getElementById("clearResultsBtn");

  function requireLogin() {
    if (!currentUser) {
      showNotification("Please login first", "error");
      showLogin();
      return false;
    }
    return true;
  }

  function getFileIcon(name) {
    const ext = name.split(".").pop().toLowerCase();
    if (["png","jpg","jpeg","gif","bmp","webp","tif","tiff"].includes(ext)) return "🖼️";
    if (ext === "pdf") return "📄";
    return "📎";
  }

  function resetState() {
    files = [];
    results = [];
    uploading.clear();
    renderFiles();
    renderResults();
  }

  function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  }

  function renderFiles() {
    if (!fileList) return;
    if (files.length === 0) {
      fileList.innerHTML = "";
      return;
    }
    fileList.innerHTML = files.map((f) => {
      const isUploading = uploading.has(f.name);
      const fileSize = f.size ? formatFileSize(f.size) : "";
      const statusClass = isUploading ? "status-uploading" : "status-pending";
      const statusText = isUploading ? "Uploading..." : "Pending";
      const safeName = escapeHtml(f.name);
      return `<div class="file-item">
        <div class="file-info">
          <div class="file-icon">${getFileIcon(f.name)}</div>
          <div class="file-details">
            <div class="file-name">${safeName}</div>
            ${fileSize ? `<div class="file-size">${escapeHtml(fileSize)}</div>` : ""}
          </div>
        </div>
        <div class="file-status">
          <span class="status-badge ${statusClass}">${statusText}</span>
        </div>
      </div>`;
    }).join("");
  }

  function renderResults() {
  if (!resultsContainer) return;

  if (!results.length) {
    resultsContainer.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📄</div>
        <h3>No results yet</h3>
        <p>Upload files or load previous results.</p>
      </div>`;
    return;
  }

  resultsContainer.innerHTML = results.map(r => `
    <div class="result-item">
      <div class="result-header">
        <div class="result-title">
          <span>📎</span>
          <strong>${escapeHtml(r.fileName)}</strong>
        </div>
      </div>
      <pre class="result-content">${escapeHtml(r.summary)}</pre>
    </div>
  `).join("");
}

  function addFiles(newFiles) {
    if (!newFiles.length) return;
    files.push(...newFiles);
    renderFiles();
    autoUpload();
  }

  async function autoUpload() {
    const pending = files.filter(f => !uploading.has(f.name) && !results.some(r => r.fileName===f.name));
    for (const f of pending) uploadFile(f);
  }

  const PLACEHOLDER_SUMMARY = "Uploaded successfully. OCR processing in progress...";

  async function fetchAndMergeResults() {
    if (!currentUser) return;
    try {
      const res = await fetch(`${resultsApiUrl}?userId=${encodeURIComponent(currentUser)}`);
      if (!res.ok) return;
      const data = await res.json();
      const items = data.items || [];

      const apiProcessed = items.map(item => {
        let parsedSummary = item.summary;
        if (typeof parsedSummary === "string") {
          try { parsedSummary = JSON.parse(parsedSummary); } catch {}
        }
        const rawName = item.filename || item.fileName || "Unknown";
        const shortName = rawName.split("/").pop();
        return {
          fileName: shortName,
          summary: formatInvoice(parsedSummary),
          parsed: parsedSummary && typeof parsedSummary === "object" ? parsedSummary : null
        };
      });

      const inProgress = results.filter(r => r.summary === PLACEHOLDER_SUMMARY);
      const apiFileNames = new Set(apiProcessed.map(r => r.fileName));
      const stillPending = inProgress.filter(r => !apiFileNames.has(r.fileName));

      results = [...apiProcessed, ...stillPending];
      renderResults();
      renderInsights();

      const newlyReady = apiProcessed.filter(r => inProgress.some(p => p.fileName === r.fileName));
      if (newlyReady.length) {
        newlyReady.forEach(r => showNotification(`Summary ready: ${r.fileName}`));
      }
    } catch (err) {
      console.error("Poll results:", err);
    }
  }

  function startSummaryPolling() {
    if (summaryPollTimer) return;
    summaryPollStartedAt = Date.now();
    summaryPollTimer = setInterval(() => {
      if (Date.now() - summaryPollStartedAt > SUMMARY_POLL_MAX_MS) {
        clearInterval(summaryPollTimer);
        summaryPollTimer = null;
        return;
      }
      const hasPlaceholder = results.some(r => r.summary === PLACEHOLDER_SUMMARY);
      if (!hasPlaceholder) {
        clearInterval(summaryPollTimer);
        summaryPollTimer = null;
        return;
      }
      fetchAndMergeResults();
    }, SUMMARY_POLL_INTERVAL_MS);
  }

  async function uploadFile(file) {
    if (!requireLogin()) return;
    uploading.add(file.name);
    renderFiles();

    try {
      const res = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName:file.name, fileType:file.type, userId:currentUser })
      });
      const data = await res.json();
      if (!data.uploadUrl) throw new Error("No upload URL");

      await fetch(data.uploadUrl, { method:"PUT", headers:{"Content-Type":file.type}, body:file });

      results.push({ fileName:file.name, summary:PLACEHOLDER_SUMMARY });
      showNotification(`Uploaded ${file.name} — summary will appear when ready`);
      startSummaryPolling();
    } catch(err) {
      console.error(err);
      showNotification(`Upload failed: ${file.name}`, "error");
    }

    uploading.delete(file.name);
    renderFiles();
    renderResults();
  }

  async function loadUserResults() {
  if (!currentUser) return;

  if (summaryPollTimer) {
    clearInterval(summaryPollTimer);
    summaryPollTimer = null;
  }

  try {
    const res = await fetch(`${resultsApiUrl}?userId=${encodeURIComponent(currentUser)}`);
    if (!res.ok) throw new Error("Failed to fetch results");

    const data = await res.json();
    const items = data.items || [];

    results = items.map(item => {
      // Parse summary field if JSON string
      let parsedSummary = item.summary;
      if (typeof parsedSummary === "string") {
        try { parsedSummary = JSON.parse(parsedSummary); } catch {}
      }

      const rawName = item.filename || item.fileName || "Unknown";
      const shortName = rawName.split("/").pop();

      return {
        fileName: shortName,
        summary: formatInvoice(parsedSummary),
        parsed: parsedSummary && typeof parsedSummary === "object" ? parsedSummary : null
      };
    });

    renderResults();
    renderInsights();
    showNotification("Results loaded successfully");

  } catch (err) {
    console.error(err);
    showNotification("Failed to load user results", "error");
  }
}

  // ---------------- INSIGHTS (bulk invoice visualizations) ----------------
  const documentsPanel = document.getElementById("documentsPanel");
  const insightsPanel = document.getElementById("insightsPanel");
  const insightsEmpty = document.getElementById("insightsEmpty");
  const insightsContent = document.getElementById("insightsContent");

  function getParsedInvoices() {
    return results.filter(r => r.parsed && r.parsed.financials && typeof r.parsed.financials.total === "number");
  }

  function buildInsightsData() {
    const invoices = getParsedInvoices();
    const bySender = {};
    const byRecipient = {};
    const byDate = {};
    const lineItemAmounts = {};
    let totalAmount = 0;
    const currencies = {};

    invoices.forEach((r, idx) => {
      const p = r.parsed;
      const total = p.financials.total;
      const currency = (p.financials.currency || "USD").trim();
      currencies[currency] = (currencies[currency] || 0) + total;

      const sender = (p.parties && p.parties.sender) ? String(p.parties.sender).trim() : "Unknown";
      const recipient = (p.parties && p.parties.recipient) ? String(p.parties.recipient).trim() : "Unknown";
      const issueDate = (p.dates && p.dates.issueDate) ? p.dates.issueDate : null;

      totalAmount += total;
      bySender[sender] = (bySender[sender] || 0) + total;
      byRecipient[recipient] = (byRecipient[recipient] || 0) + total;
      if (issueDate) {
        byDate[issueDate] = (byDate[issueDate] || 0) + total;
      }

      if (p.lineItems && Array.isArray(p.lineItems)) {
        p.lineItems.forEach(item => {
          const desc = (item.description || "Unnamed").trim();
          const key = desc.length > 40 ? desc.slice(0, 37) + "…" : desc;
          const amt = typeof item.amount === "number" ? item.amount : 0;
          lineItemAmounts[key] = (lineItemAmounts[key] || 0) + amt;
        });
      }
    });

    const sortByValue = (obj) =>
      Object.entries(obj).sort((a, b) => b[1] - a[1]);

    return {
      invoiceCount: invoices.length,
      totalAmount,
      currencies,
      bySender: sortByValue(bySender),
      byRecipient: sortByValue(byRecipient),
      byDate: sortByValue(byDate),
      lineItemAmounts: sortByValue(lineItemAmounts).slice(0, 15)
    };
  }

  let insightsCharts = [];

  function destroyInsightsCharts() {
    insightsCharts.forEach(c => { if (c) c.destroy(); });
    insightsCharts = [];
  }

  const chartColors = [
    "rgba(99, 102, 241, 0.8)",
    "rgba(16, 185, 129, 0.8)",
    "rgba(245, 158, 11, 0.8)",
    "rgba(239, 68, 68, 0.8)",
    "rgba(59, 130, 246, 0.8)",
    "rgba(139, 92, 246, 0.8)",
    "rgba(236, 72, 153, 0.8)",
    "rgba(20, 184, 166, 0.8)"
  ];

  function renderInsights() {
    if (!insightsEmpty || !insightsContent) return;

    const data = buildInsightsData();
    const hasData = data.invoiceCount > 0;

    if (!hasData) {
      insightsEmpty.style.display = "block";
      insightsContent.style.display = "none";
      destroyInsightsCharts();
      return;
    }

    insightsEmpty.style.display = "none";
    insightsContent.style.display = "block";

    const kpiEl = document.getElementById("insightsKpis");
    if (kpiEl) {
      const formatMoney = (n) => {
        if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
        if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
        return Number(n).toLocaleString();
      };
      kpiEl.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-label">Invoices</div>
          <div class="kpi-value">${data.invoiceCount}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total amount</div>
          <div class="kpi-value">${data.totalAmount.toLocaleString()}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Avg per invoice</div>
          <div class="kpi-value">${data.invoiceCount ? Math.round(data.totalAmount / data.invoiceCount).toLocaleString() : "0"}</div>
        </div>
      `;
    }

    destroyInsightsCharts();

    const c1 = document.getElementById("chartBySender");
    if (c1 && data.bySender.length) {
      insightsCharts.push(new Chart(c1, {
        type: "bar",
        data: {
          labels: data.bySender.map(([l]) => l),
          datasets: [{ label: "Total", data: data.bySender.map(([, v]) => v), backgroundColor: chartColors }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: { beginAtZero: true },
            x: { ticks: { maxRotation: 45, minRotation: 0 } }
          }
        }
      }));
    }

    const c2 = document.getElementById("chartByRecipient");
    if (c2 && data.byRecipient.length) {
      insightsCharts.push(new Chart(c2, {
        type: "bar",
        data: {
          labels: data.byRecipient.map(([l]) => l),
          datasets: [{ label: "Total", data: data.byRecipient.map(([, v]) => v), backgroundColor: chartColors }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: { beginAtZero: true },
            x: { ticks: { maxRotation: 45, minRotation: 0 } }
          }
        }
      }));
    }

    const c3 = document.getElementById("chartByDate");
    if (c3 && data.byDate.length) {
      const sorted = [...data.byDate].sort((a, b) => a[0].localeCompare(b[0]));
      insightsCharts.push(new Chart(c3, {
        type: "bar",
        data: {
          labels: sorted.map(([d]) => d),
          datasets: [{ label: "Amount", data: sorted.map(([, v]) => v), backgroundColor: chartColors[0] }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: { beginAtZero: true },
            x: { ticks: { maxRotation: 45 } }
          }
        }
      }));
    }

    const c4 = document.getElementById("chartLineItems");
    if (c4 && data.lineItemAmounts.length) {
      insightsCharts.push(new Chart(c4, {
        type: "bar",
        data: {
          labels: data.lineItemAmounts.map(([l]) => l),
          datasets: [{ label: "Amount", data: data.lineItemAmounts.map(([, v]) => v), backgroundColor: chartColors }]
        },
        options: {
          indexAxis: "y",
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { beginAtZero: true },
            y: { ticks: { font: { size: 11 } } }
          }
        }
      }));
    }
  }

  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-tab");
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
      btn.classList.add("active");
      if (tab === "documents" && documentsPanel) documentsPanel.classList.add("active");
      if (tab === "insights") {
        if (insightsPanel) insightsPanel.classList.add("active");
        renderInsights();
      }
    });
  });

  if (fetchResultsBtn) fetchResultsBtn.addEventListener("click", async () => { await loadUserResults(); });
  if (clearResultsBtn) clearResultsBtn.addEventListener("click", () => {
    results = [];
    renderResults();
    renderInsights();
  });

  // Sample invoice data (same structure as your API) so you can view Insights without the API
  const SAMPLE_INVOICE = {
    documentType: "invoice",
    confidence: 1,
    parties: { sender: "CNC METAL FABRICATION INC.", recipient: "NORTH YORK" },
    dates: { issueDate: "2023-09-14", dueDate: null },
    financials: { currency: "USD", subtotal: null, tax: null, total: 3608 },
    lineItems: [
      { description: "Nozzle 300-461 Large for 200ml", quantity: 2, unitPrice: 1, amount: 2 },
      { description: "Aviox 77702 054569 BAC707", quantity: 8, unitPrice: 618, amount: 4944 },
      { description: "3931 Yellow Sheeting 2\" x 50yd", quantity: 3, unitPrice: 43, amount: 129 },
      { description: "3M 06084 Perfect-it - 473ml", quantity: 9, unitPrice: 8, amount: 72 },
      { description: "3M 5 Way + Penetrant Pump 6oz.", quantity: 3, unitPrice: 6, amount: 18 }
    ],
    summary: "This is an invoice from CNC METAL FABRICATION INC. to NORTH YORK for various metal fabrication supplies."
  };

  const loadSampleDataBtn = document.getElementById("loadSampleDataBtn");
  if (loadSampleDataBtn) {
    loadSampleDataBtn.addEventListener("click", () => {
      results = [
        { fileName: "sample-invoice-1.pdf", summary: formatInvoice(SAMPLE_INVOICE), parsed: SAMPLE_INVOICE }
      ];
      renderResults();
      renderInsights();
      showNotification("Sample data loaded — check Insights");
    });
  }

  if (clearBtn) clearBtn.addEventListener("click", () => { files = []; uploading.clear(); renderFiles(); });

  if (uploadArea && fileInput) {
    uploadArea.onclick = () => fileInput.click();
    uploadArea.ondragover = (e) => { e.preventDefault(); uploadArea.classList.add("dragover"); };
    uploadArea.ondragleave = () => uploadArea.classList.remove("dragover");
    uploadArea.ondrop = (e) => {
      e.preventDefault();
      uploadArea.classList.remove("dragover");
      addFiles(Array.from(e.dataTransfer.files || []));
    };
    fileInput.onchange = (e) => addFiles(Array.from(e.target.files || []));
  }

  renderFiles();
  renderResults();
});
