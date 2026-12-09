(() => {
  "use strict";

  const D = window.TAKD_DATA;
  if (!D) {
    document.getElementById("app-main").innerHTML =
      '<div class="card alert alert-error">Không nạp được dữ liệu bài học. Vui lòng tải lại trang.</div>';
    return;
  }

  const STORAGE_KEY = "takd_oolong_v1";
  const DEFAULT_STATE = {
    tab: "dashboard",
    prefs: {
      theme: "milk-tea",
      font: "sans",
      layout: "medium",
      density: "normal",
      stickyHeader: true,
      fontSize: 16.5,
      warmth: 10,
    },
    vocabMastered: {},       // { id: true }
    srs: {},                 // { id: { right, wrong, box, dueAt } }
    part1Stats: { attempts: 0, totalAnswered: 0, totalCorrect: 0, streak: 0, bestStreak: 0, history: [] },
    wrongBank: [],           // [{ id, kind, prompt, answer, hint }]
    readingDone: {},         // { "r-1-q1": true }
    mockHistory: [],         // [{ examId, title, part1, part2, part3, total, date }]
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_STATE),
        ...parsed,
        prefs: { ...DEFAULT_STATE.prefs, ...(parsed.prefs || {}) },
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  let state = loadState();
  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    updateGlobalProgress();
  }

  // Transient UI state (not persisted)
  const ui = {
    vocabMode: "table", // table | flashcard | quiz
    vocabUnit: "all",
    vocabQuery: "",
    vocabOnlyUnmastered: false,
    showConfusable: false,
    fcIndex: 0,
    fcFlipped: false,
    quizItems: [],
    quizIndex: 0,
    quizSelected: null,
    quizScore: 0,
    part3Sub: "cv", // cv | cover | email | drill
    slotPosIdx: 0,
    slotCustomPos: "",
    slotCompany: "Highland Coffee Co., Ltd.",
    slotSkills: "",
    slotRecipient: "",
    slotEmailType: "inquiry",
    drillType: "cv",
    drillText: "",
    mockIdx: 0,
    mockTimerSec: 75 * 60,
    mockTimerRunning: false,
    mockInterval: null,
    mockP1Mu: {},
    mockP1B: {},
    mockP1Checked: false,
    mockP2User: {},
    mockP2Reveal: {},
    mockP2SelfScore: {},
    mockP3Text: "",
    mockP3Result: null,
  };

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const ic = (path, cls = "ic", w = 18) =>
    `<img class="${cls}" width="${w}" height="${w}" src="assets/${path}" alt="" />`;

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.hidden = true;
    }, 2400);
  }

  function speakEn(text) {
    if (!("speechSynthesis" in window)) {
      showToast("Trình duyệt không hỗ trợ đọc giọng nói.");
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = 0.92;
    window.speechSynthesis.speak(u);
  }

  function addWrongItem(item) {
    if (!state.wrongBank.some((x) => x.id === item.id)) {
      state.wrongBank.push(item);
      saveState();
    }
  }

  function removeWrongItem(id) {
    state.wrongBank = state.wrongBank.filter((x) => x.id !== id);
    saveState();
  }

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const LAYOUT_LABELS = { compact: "Nhỏ", medium: "Vừa", wide: "Lớn", full: "Toàn màn" };
  const LAYOUT_ORDER = ["compact", "medium", "wide", "full"];

  function applyPrefs() {
    const { theme, font, layout = "medium", density = "normal", stickyHeader = true, fontSize, warmth } = state.prefs;
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("data-font", font);
    document.documentElement.setAttribute("data-layout", layout);
    document.documentElement.setAttribute("data-density", density);
    document.documentElement.setAttribute("data-sticky-header", stickyHeader ? "on" : "off");
    document.documentElement.style.setProperty("--base-size", `${fontSize}px`);

    const stickyBtn = document.getElementById("btn-sticky-toggle");
    if (stickyBtn) {
      stickyBtn.classList.toggle("active", !!stickyHeader);
      stickyBtn.title = stickyHeader
        ? "Đang ghim thanh menu (bấm để thả trôi khi lướt xuống)"
        : "Đang thả trôi thanh menu (bấm để ghim lại)";
    }
    const veil = document.getElementById("warmth-veil");
    veil.style.background = `rgba(228, 162, 68, ${(warmth / 100) * 0.45})`;

    const chillBtn = document.getElementById("btn-chill-toggle");
    if (chillBtn) {
      chillBtn.classList.toggle("active", density === "chill");
      chillBtn.innerHTML = `${ic("actions/compact.png", "ic-sm", 15)}${density === "chill" ? "Đang gọn" : "Gọn"}`;
    }

    document.getElementById("font-size-val").textContent = `${fontSize}px`;
    document.getElementById("range-font-size").value = fontSize;
    document.getElementById("warmth-val").textContent = `${warmth}%`;
    document.getElementById("range-warmth").value = warmth;

    const cycleBtn = document.getElementById("btn-layout-cycle");
    if (cycleBtn) cycleBtn.innerHTML = `${ic("actions/expand.png", "ic-sm", 15)}${LAYOUT_LABELS[layout] || "Vừa"}`;

    document.querySelectorAll("#theme-grid .theme-chip").forEach((b) => {
      b.classList.toggle("active", b.dataset.themeVal === theme);
    });
    document.querySelectorAll("#font-seg .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.fontVal === font);
    });
    document.querySelectorAll("#layout-seg .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.layoutVal === layout);
    });
  }

  function updateGlobalProgress() {
    const totalVocab = D.vocab.length;
    const mastered = Object.keys(state.vocabMastered).filter((k) => state.vocabMastered[k]).length;
    const totalRead = D.part2.readingUnits.reduce((acc, u) => acc + u.questions.length, 0);
    const doneRead = Object.keys(state.readingDone).filter((k) => state.readingDone[k]).length;
    const mockBest = state.mockHistory.length
      ? Math.max(...state.mockHistory.map((m) => m.total))
      : 0;

    const pct = Math.min(
      100,
      Math.round(((mastered / totalVocab) * 45 + (doneRead / totalRead) * 35 + (mockBest / 10) * 20))
    );
    document.getElementById("progress-pill-text").textContent = `${pct}% sẵn sàng`;
  }

  function switchTab(tab) {
    state.tab = tab;
    saveState();
    document.querySelectorAll("#main-tabs .nav-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tab);
    });
    render();
  }

  // =========================================================================
  // 1. DASHBOARD
  // =========================================================================
  function renderDashboard() {
    const mastered = Object.keys(state.vocabMastered).filter((k) => state.vocabMastered[k]).length;
    const totalRead = D.part2.readingUnits.reduce((acc, u) => acc + u.questions.length, 0);
    const doneRead = Object.keys(state.readingDone).filter((k) => state.readingDone[k]).length;
    const bestMock = state.mockHistory.length
      ? Math.max(...state.mockHistory.map((m) => m.total)).toFixed(2)
      : "—";

    const priorityUnits = [
      { u: "Unit 12", name: "Marketing (Trọng tâm số 1)", tag: "30% cụm Marketing" },
      { u: "Unit 11 & 13", name: "Products & Advertising", tag: "Cụm Marketing" },
      { u: "Unit 5", name: "Recruitment (Nền tảng 80% Writing CV)", tag: "Ưu tiên số 2" },
      { u: "Unit 1 & 4", name: "Management & Cultures", tag: "Quản trị" },
      { u: "Unit 7, 8, 9, 10", name: "Sectors, Production, Logistics, Quality", tag: "Sản xuất & TQM" },
    ];

    return `
      <div class="section-header">
        <div class="section-title-wrap">
          <img class="spot-hero" width="74" height="56" src="assets/spots/desk.png" alt="" />
          <h1 class="section-title">Ôn Thi Tiếng Anh Kinh Doanh</h1>
        </div>
        <button type="button" class="btn btn-primary" data-go="mock">${ic("nav/mock.png")}Đề Thi Thử 75p →</button>
      </div>

      <div class="grid-4" style="margin-bottom:16px;">
        <div class="stat-card">
          <div class="stat-label">${ic("nav/vocab.png", "ic-sm", 15)}Từ vựng đã thuộc</div>
          <div class="stat-value">${mastered} / ${D.vocab.length}</div>
          <div class="stat-hint">Từ khóa bắt nhanh 2 giây</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">${ic("nav/part2.png", "ic-sm", 15)}Reading đã nắm</div>
          <div class="stat-value">${doneRead} / ${totalRead}</div>
          <div class="stat-hint">9 bài đọc phủ đủ 10 Units</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">${ic("ui/trophy.png", "ic-sm", 15)}Điểm thi thử cao nhất</div>
          <div class="stat-value">${bestMock}${bestMock !== "—" ? "đ" : ""}</div>
          <div class="stat-hint">${state.mockHistory.length} lượt đã chấm</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">${ic("nav/wrong.png", "ic-sm", 15)}Kho câu hay sai</div>
          <div class="stat-value">${state.wrongBank.length}</div>
          <div class="stat-hint"><button type="button" class="btn btn-sm" id="btn-go-wrong">Ôn lại câu sai</button></div>
        </div>
      </div>

      <img class="editorial-divider" width="240" height="18" src="assets/frames/divider.png" alt="" />

      <div class="grid-2">
        <div class="card card-ornate">
          <img class="card-corner-tr" width="32" height="32" src="assets/frames/corner.png" alt="" />
          <h2 style="margin-top:0;font-size:1.1rem;">Cấu trúc đề thi chuẩn 75 phút (10.0 điểm)</h2>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Phần thi</th><th>Điểm</th><th>Dạng bài &amp; Chiến lược</th></tr></thead>
              <tbody>
                <tr>
                  <td><strong>Part I · Vocabulary</strong></td>
                  <td><span class="badge">3.0đ</span></td>
                  <td>Match-up + Fill-in-gaps / ABCD. Học theo cột <em>Từ khóa bắt nhanh 2 giây</em>.</td>
                </tr>
                <tr>
                  <td><strong>Part II · Reading</strong></td>
                  <td><span class="badge">3.0đ</span></td>
                  <td>5 câu đọc hiểu + 1 câu <em>True / False → Explain</em> trích nguyên văn bài đọc.</td>
                </tr>
                <tr>
                  <td><strong>Part III · Writing</strong></td>
                  <td><span class="badge">4.0đ</span></td>
                  <td><strong>80% viết CV</strong> (Unit 5), 20% Cover Letter / Business Email. Chấm theo từng 0.25đ.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" data-go="vocab">Học Từ vựng 2 giây</button>
            <button type="button" class="btn btn-sm" data-go="part1">Luyện 70 câu Part I</button>
            <button type="button" class="btn btn-sm" data-go="part2">Luyện Reading</button>
            <button type="button" class="btn btn-sm" data-go="part3">Writing Studio</button>
          </div>
        </div>

        <div class="card">
          <h2 style="margin-top:0;font-size:1.1rem;">4 Quy tắc quan trọng khi làm bài</h2>
          <div class="alert alert-error" style="margin-bottom:10px;">
            <strong>1. Ẩn danh tuyệt đối:</strong> Chỉ dùng <code>Nguyen Van A</code>, ngày sinh <code>15th September 2005</code>, SĐT <code>09XX XXX XXX</code>. Tuyệt đối không ghi tên thật / MSSV thật.
          </div>
          <div class="alert alert-warn" style="margin-bottom:10px;">
            <strong>2. Cấm chữ "Introduction" trong CV:</strong> Mở đầu thẳng bằng <code>CURRICULUM VITAE</code> → <code>PERSONAL DETAILS</code> → <code>OBJECTIVES</code>.
          </div>
          <div class="alert alert-done" style="margin-bottom:10px;">
            <strong>3. Cặp chào – kết (0.50đ):</strong> <code>Dear Sir or Madam,</code> ↔ <code>Yours faithfully,</code> · <code>Dear Mr./Ms. Tên,</code> ↔ <code>Yours sincerely,</code>.
          </div>
          <div class="alert">
            <strong>4. Thứ tự ưu tiên ôn:</strong>
            ${priorityUnits.map((p) => `<div style="margin-top:4px;">• <strong>${p.u}:</strong> ${p.name} <span class="badge">${p.tag}</span></div>`).join("")}
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 2. VOCABULARY & FLASHCARD
  // =========================================================================
  function getFilteredVocab() {
    return D.vocab.filter((v) => {
      if (ui.vocabUnit === "marketing" && v.group !== "marketing") return false;
      else if (ui.vocabUnit !== "all" && ui.vocabUnit !== "marketing" && String(v.unit) !== ui.vocabUnit)
        return false;
      if (ui.vocabOnlyUnmastered && state.vocabMastered[v.id]) return false;
      if (ui.vocabQuery) {
        const q = ui.vocabQuery.toLowerCase();
        return (
          v.term.toLowerCase().includes(q) ||
          v.vi.toLowerCase().includes(q) ||
          v.keyword.toLowerCase().includes(q) ||
          v.definition.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }

  function startVocabQuiz() {
    const pool = D.vocab.filter((v) => v.keyword !== "collocation");
    const chosen = shuffle(pool).slice(0, 10);
    ui.quizItems = chosen.map((target) => {
      const distractors = shuffle(pool.filter((x) => x.id !== target.id)).slice(0, 3);
      const options = shuffle([target, ...distractors]);
      return { target, options };
    });
    ui.quizIndex = 0;
    ui.quizSelected = null;
    ui.quizScore = 0;
  }

  function renderVocab() {
    const list = getFilteredVocab();
    const units = [12, 11, 13, 5, 1, 4, 7, 8, 9, 10];

    let bodyHtml = "";
    if (ui.vocabMode === "table") {
      bodyHtml = `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th style="width:18%;">Thuật ngữ</th>
                <th style="width:16%;">Nghĩa Việt</th>
                <th style="width:20%;">Từ khóa 2 giây</th>
                <th>Định nghĩa chuẩn sách</th>
                <th style="width:110px;">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              ${list
                .map((v) => {
                  const done = !!state.vocabMastered[v.id];
                  return `
                    <tr>
                      <td>
                        <strong>${esc(v.term)}</strong><br/>
                        <span class="badge">${ic(`units/u${v.unit}.png`, "ic-sm", 15)}Unit ${v.unit}</span>
                      </td>
                      <td>${esc(v.vi)}</td>
                      <td><span class="kw-pill">${esc(v.keyword)}</span></td>
                      <td>${esc(v.definition)}</td>
                      <td>
                        <div style="display:flex;flex-direction:column;gap:5px;">
                          <button type="button" class="btn btn-sm ${done ? "btn-done" : ""}" data-toggle-vocab="${esc(v.id)}">
                            ${done ? `${ic("actions/check.png", "ic-sm", 15)}Đã thuộc` : "Đánh dấu"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    } else if (ui.vocabMode === "flashcard") {
      if (!list.length) {
        bodyHtml = `<div class="card alert">Không có từ vựng nào khớp bộ lọc hiện tại.</div>`;
      } else {
        if (ui.fcIndex >= list.length) ui.fcIndex = 0;
        const cur = list[ui.fcIndex];
        const done = !!state.vocabMastered[cur.id];
        bodyHtml = `
          <div class="flashcard-wrap">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <span class="badge">${ic(`units/u${cur.unit}.png`, "ic-sm", 15)}Thẻ ${ui.fcIndex + 1} / ${list.length} · Unit ${cur.unit}</span>
              <span style="font-size:0.82rem;color:var(--ink-secondary);">Bấm vào thẻ hoặc nhấn <code>Space</code> để lật</span>
            </div>
            <div class="flashcard" id="flashcard-box">
              ${
                !ui.fcFlipped
                  ? `
                    <div class="badge">Mặt trước — Thuật ngữ</div>
                    <div class="flashcard-term">${esc(cur.term)}</div>
                  `
                  : `
                    <div class="badge badge-done">Mặt sau — Nghĩa &amp; Từ khóa 2 giây</div>
                    <div class="flashcard-vi">${esc(cur.vi)}</div>
                    <div style="margin-bottom:10px;"><span class="kw-pill">${esc(cur.keyword)}</span></div>
                    <div class="flashcard-def">${esc(cur.definition)}</div>
                  `
              }
            </div>
            <div style="display:flex;justify-content:space-between;gap:10px;margin-top:14px;flex-wrap:wrap;">
              <button type="button" class="btn" id="fc-prev">← Trước</button>
              <button type="button" class="btn ${done ? "btn-done" : "btn-primary"}" data-toggle-vocab="${esc(cur.id)}">
                ${done ? "✓ Đã thuộc từ này" : "Đánh dấu đã thuộc"}
              </button>
              <button type="button" class="btn" id="fc-next">Tiếp →</button>
            </div>
          </div>
        `;
      }
    } else if (ui.vocabMode === "quiz") {
      if (!ui.quizItems.length) startVocabQuiz();
      if (ui.quizIndex >= ui.quizItems.length) {
        bodyHtml = `
          <div class="card" style="text-align:center;">
            <h3 style="margin-top:0;">Hoàn thành lượt luyện bắt từ khóa 2 giây!</h3>
            <p style="font-size:1.3rem;font-weight:700;color:var(--accent);">${ui.quizScore} / ${ui.quizItems.length} câu đúng</p>
            <button type="button" class="btn btn-primary" id="btn-restart-vquiz">Làm bộ 10 câu mới</button>
          </div>
        `;
      } else {
        const q = ui.quizItems[ui.quizIndex];
        bodyHtml = `
          <div class="card" style="max-width:700px;margin:0 auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <span class="badge">Câu ${ui.quizIndex + 1} / ${ui.quizItems.length} · Unit ${q.target.unit}</span>
              <span class="badge badge-done">Đúng: ${ui.quizScore}</span>
            </div>
            <p style="font-size:1.05rem;font-weight:600;color:var(--ink-heading);">${esc(q.target.definition)}</p>
            <div class="option-list">
              ${q.options
                .map((opt) => {
                  let cls = "option-btn";
                  if (ui.quizSelected) {
                    if (opt.id === q.target.id) cls += " correct";
                    else if (opt.id === ui.quizSelected) cls += " wrong";
                  }
                  return `<button type="button" class="${cls}" data-vquiz-pick="${esc(opt.id)}" ${ui.quizSelected ? "disabled" : ""}><strong>${esc(opt.term)}</strong> — ${esc(opt.vi)}</button>`;
                })
                .join("")}
            </div>
            ${
              ui.quizSelected
                ? `
                  <div class="alert ${ui.quizSelected === q.target.id ? "alert-done" : "alert-error"}" style="margin-top:12px;">
                    Từ khóa 2 giây: <span class="kw-pill">${esc(q.target.keyword)}</span>
                  </div>
                  <div style="margin-top:12px;text-align:right;">
                    <button type="button" class="btn btn-primary" id="btn-next-vquiz">Câu tiếp theo →</button>
                  </div>
                `
                : ""
            }
          </div>
        `;
      }
    }

    return `
      <div class="section-header">
        <div>
          <h1 class="section-title">Sổ Tay Từ Vựng (${D.vocab.length} thuật ngữ)</h1>
        </div>
        <button type="button" class="btn" id="btn-toggle-confusable">${ui.showConfusable ? "Ẩn" : "Xem"} 10 cặp từ dễ nhầm</button>
      </div>

      ${
        ui.showConfusable
          ? `
            <div class="card" style="margin-bottom:16px;">
              <h3 style="margin-top:0;">10 Cặp Từ Dễ Nhầm</h3>
              <div class="table-wrap">
                <table>
                  <thead><tr><th>#</th><th>Cặp từ</th><th>Từ khóa bên trái</th><th>Từ khóa bên phải</th></tr></thead>
                  <tbody>
                    ${D.confusablePairs
                      .map(
                        (p) => `<tr><td>${p.id}</td><td><strong>${esc(p.pair)}</strong></td><td><span class="kw-pill">${esc(p.leftHint)}</span></td><td><span class="kw-pill">${esc(p.rightHint)}</span></td></tr>`
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>
            </div>
          `
          : ""
      }

      <div class="card">
        <div class="sub-tabs">
          <button type="button" class="sub-tab ${ui.vocabMode === "table" ? "active" : ""}" data-vmode="table">${ic("actions/book.png", "ic-sm", 15)}Sổ tay 2 giây</button>
          <button type="button" class="sub-tab ${ui.vocabMode === "flashcard" ? "active" : ""}" data-vmode="flashcard">${ic("themes/flashcard.png", "ic-sm", 15)}Flashcard lật thẻ</button>
          <button type="button" class="sub-tab ${ui.vocabMode === "quiz" ? "active" : ""}" data-vmode="quiz">${ic("actions/shuffle.png", "ic-sm", 15)}Luyện bắt từ khóa</button>
        </div>

        ${
          ui.vocabMode !== "quiz"
            ? `
              <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:14px;align-items:center;">
                <select class="select" id="vocab-unit-filter" style="max-width:260px;">
                  <option value="all" ${ui.vocabUnit === "all" ? "selected" : ""}>Tất cả 10 Units (${D.vocab.length})</option>
                  <option value="marketing" ${ui.vocabUnit === "marketing" ? "selected" : ""}>Cụm Marketing (Unit 11, 12, 13)</option>
                  ${units
                    .map(
                      (u) => `<option value="${u}" ${ui.vocabUnit === String(u) ? "selected" : ""}>Unit ${u}</option>`
                    )
                    .join("")}
                </select>
                <input type="search" class="input" id="vocab-search" placeholder="Tìm thuật ngữ, nghĩa Việt hoặc từ khóa..." value="${esc(ui.vocabQuery)}" style="max-width:300px;" />
                <label style="display:flex;align-items:center;gap:6px;font-size:0.86rem;cursor:pointer;">
                  <input type="checkbox" id="vocab-unmastered" ${ui.vocabOnlyUnmastered ? "checked" : ""} />
                  Chỉ hiện từ chưa thuộc
                </label>
              </div>
            `
            : ""
        }

        ${bodyHtml}
      </div>
    `;
  }

  // (Part I Master Engine is loaded from part1-engine.js)

  // (Part II Master Engine is loaded from part2-engine.js)

  // =========================================================================
  // 5. PART III: WRITING STUDIO & RUBRIC CHECKER (4.0Đ)
  // =========================================================================
  function buildSlotPreview() {
    const posPreset = D.writing.positions[ui.slotPosIdx] || D.writing.positions[0];
    const position = ui.slotCustomPos.trim() || posPreset.position;
    const skills = ui.slotSkills.trim() || posPreset.skills;
    const company = ui.slotCompany.trim() || "ABC Company";
    const recipient = ui.slotRecipient.trim();
    const signOff = recipient ? "Yours sincerely," : "Yours faithfully,";

    if (ui.part3Sub === "cv") {
      return D.writing.cvTemplate
        .replaceAll("[POSITION]", position)
        .replaceAll("[2_KY_NANG_TU_DE]", skills);
    }
    if (ui.part3Sub === "cover") {
      return D.writing.coverTemplate
        .replace("[SIR_OR_MADAM / MR_MS_TEN_NGUOI_NHAN]", recipient || "Sir or Madam")
        .replaceAll("[POSITION]", position)
        .replaceAll("[COMPANY]", company)
        .replaceAll("[2_KY_NANG_TU_DE]", skills)
        .replace(
          "[CHON_1: Yours faithfully (neu Dear Sir or Madam) / Yours sincerely (neu Dear Mr/Ms Ten)],",
          signOff
        );
    }
    const em = D.writing.emailTypes.find((e) => e.id === ui.slotEmailType) || D.writing.emailTypes[0];
    return D.writing.emailTemplate
      .replace("[CHU_DE_TU_DE_BAI]", em.subject)
      .replace("[SIR_OR_MADAM / MR_MS_TEN_NGUOI_NHAN]", recipient || "Sir or Madam")
      .replace("[CHON_1_TRONG_6_CUM_BEN_DUOI]:", em.phrase)
      .replace("[Y_1_CHEP_TU_DE_BAI]", "Wholesale price list for 1,000 units")
      .replace("[Y_2_CHEP_TU_DE_BAI]", "Estimated delivery lead time to Buon Ma Thuot")
      .replace("[Y_3_CHEP_TU_DE_BAI]", "Standard payment terms and warranty conditions")
      .replace(
        "[CHON_1: Yours faithfully (neu Dear Sir or Madam) / Yours sincerely (neu Dear Mr/Ms Ten)],",
        signOff
      );
  }

  function gradeWritingText(text, type) {
    const t = text || "";
    const low = t.toLowerCase();
    const issues = [];
    const passed = [];
    let score = 0;

    // Anti-disqualification checks
    const hasLeak = /\b2\d{7}\b|\b0[35789]\d{8}\b/.test(t);
    if (hasLeak) {
      issues.push("NGUY HIỂM (0đ rọc phách): Phát hiện thông tin cá nhân thật! Phải đổi sang Nguyen Van A.");
    } else if (low.includes("nguyen van a")) {
      passed.push("✓ Dùng đúng hồ sơ ẩn danh Nguyen Van A");
    } else {
      issues.push("Thiếu tên ẩn danh Nguyen Van A.");
    }

    if (type === "cv") {
      if (/\bintroduction\b/i.test(t)) {
        issues.push("CẤM KỴ (-0.25đ+): Phát hiện chữ 'Introduction' trong CV! Hãy xóa ngay.");
      } else {
        passed.push("✓ Không dính bẫy chữ 'Introduction'");
        score += 0.25;
      }

      const checks = [
        { label: "CURRICULUM VITAE + PERSONAL DETAILS", pts: 0.5, ok: low.includes("curriculum vitae") && low.includes("personal details") && low.includes("nationality") },
        { label: "OBJECTIVES (Short-term, Long-term, Role model)", pts: 0.75, ok: low.includes("objectives") && low.includes("short-term") && low.includes("long-term") && low.includes("role model") },
        { label: "EDUCATION / QUALIFICATIONS (Tay Nguyen University)", pts: 0.5, ok: (low.includes("education") || low.includes("qualifications")) && low.includes("tay nguyen university") },
        { label: "WORK EXPERIENCES + số liệu (110% / 50+)", pts: 0.75, ok: low.includes("work experience") && (low.includes("110%") || low.includes("50+")) },
        { label: "SOFT SKILLS & HOBBIES tách riêng", pts: 0.5, ok: low.includes("soft skills") && low.includes("hobbies") },
        { label: "REFERENCES (2 người tham chiếu)", pts: 0.5, ok: low.includes("references") && low.includes("tran thi b") && low.includes("le van c") },
        { label: "Độ dài & Từ khóa tiếng Anh chuẩn", pts: 0.25, ok: t.trim().length >= 450 },
      ];
      checks.forEach((c) => {
        if (c.ok) {
          score += c.pts;
          passed.push(`✓ ${c.label} (+${c.pts.toFixed(2)}đ)`);
        } else {
          issues.push(`Thiếu hoặc chưa chuẩn: ${c.label} (-${c.pts.toFixed(2)}đ)`);
        }
      });
    } else {
      const hasSirMadam = low.includes("dear sir or madam");
      const hasNamed = /dear\s+(mr\.|ms\.|mrs\.)/i.test(t);
      const hasFaithfully = low.includes("yours faithfully");
      const hasSincerely = low.includes("yours sincerely");

      let pairOk = false;
      if (hasSirMadam && hasFaithfully) pairOk = true;
      else if (hasNamed && hasSincerely) pairOk = true;

      if (pairOk) {
        score += 1.0;
        passed.push("✓ Đúng cặp chào–kết chuẩn Anh–Anh (+1.00đ)");
      } else {
        issues.push("Sai/thiếu cặp chào–kết: Dear Sir or Madam ↔ Yours faithfully | Dear Mr./Ms. ↔ Yours sincerely (-1.00đ)");
      }

      if (type === "cover_letter") {
        if (low.includes("re:")) { score += 0.5; passed.push("✓ Có dòng Re: (+0.50đ)"); }
        else issues.push("Thiếu dòng Re: Application for... (-0.50đ)");
        if (low.includes("applying") || low.includes("apply")) { score += 0.75; passed.push("✓ Nêu rõ vị trí ứng tuyển (+0.75đ)"); }
        else issues.push("Thiếu câu nêu vị trí ứng tuyển (-0.75đ)");
        if (low.includes("tay nguyen university")) { score += 0.75; passed.push("✓ Nêu nền tảng học vấn ĐHTN (+0.75đ)"); }
        else issues.push("Thiếu thông tin sinh viên ĐHTN (-0.75đ)");
        if (low.includes("enc:")) { score += 0.5; passed.push("✓ Có Enc: Curriculum Vitae (+0.50đ)"); }
        else issues.push("Thiếu dòng Enc: Curriculum Vitae (-0.50đ)");
        if (low.includes("interview")) { score += 0.5; passed.push("✓ Có lời đề nghị phỏng vấn (+0.50đ)"); }
        else issues.push("Thiếu câu mong muốn phỏng vấn (-0.50đ)");
      } else {
        if (low.includes("subject:")) { score += 0.75; passed.push("✓ Có dòng Subject: rõ ràng (+0.75đ)"); }
        else issues.push("Thiếu dòng Subject: (-0.75đ)");
        if (low.includes("i am writing to")) { score += 0.75; passed.push("✓ Có câu mở đầu mục đích (+0.75đ)"); }
        else issues.push("Thiếu câu mở đầu 'I am writing to...' (-0.75đ)");
        if (t.includes("-") || t.includes("•")) { score += 0.75; passed.push("✓ Có gạch đầu dòng 3 ý rõ ràng (+0.75đ)"); }
        else issues.push("Nên tách 3 ý bằng gạch đầu dòng (-0.75đ)");
        if (low.includes("look forward")) { score += 0.75; passed.push("✓ Có câu kết lịch sự (+0.75đ)"); }
        else issues.push("Thiếu câu kết 'I look forward to...' (-0.75đ)");
      }
    }

    if (hasLeak) score = 0;
    return { score: Math.min(4.0, Math.round(score * 100) / 100), passed, issues };
  }

  function renderPart3() {
    const preview = buildSlotPreview();
    let body = "";

    if (ui.part3Sub !== "drill") {
      body = `
        <div class="grid-2">
          <div>
            <h3 style="margin-top:0;">Điền nhanh 4 ô trống theo đề thi</h3>
            ${
              ui.part3Sub === "cv"
                ? `
                  <label style="font-size:0.84rem;font-weight:600;">Chọn nhanh vị trí hay ra thi:</label>
                  <select class="select" id="slot-pos-select" style="margin:6px 0 12px;">
                    ${D.writing.positions
                      .map((p, i) => `<option value="${i}" ${ui.slotPosIdx === i ? "selected" : ""}>${esc(p.position)}</option>`)
                      .join("")}
                  </select>
                `
                : ""
            }
            ${
              ui.part3Sub === "email"
                ? `
                  <label style="font-size:0.84rem;font-weight:600;">Chọn dạng Business Email (6 dạng):</label>
                  <select class="select" id="slot-email-select" style="margin:6px 0 12px;">
                    ${D.writing.emailTypes
                      .map((e) => `<option value="${e.id}" ${ui.slotEmailType === e.id ? "selected" : ""}>${esc(e.label)}</option>`)
                      .join("")}
                  </select>
                `
                : ""
            }
            <label style="font-size:0.84rem;font-weight:600;">[POSITION] (tùy chỉnh nếu đề khác):</label>
            <input type="text" class="input" id="slot-custom-pos" placeholder="VD: Sales Executive" value="${esc(ui.slotCustomPos)}" style="margin:6px 0 12px;" />

            <label style="font-size:0.84rem;font-weight:600;">[2_KY_NANG_TU_DE]:</label>
            <input type="text" class="input" id="slot-skills" placeholder="VD: communication and negotiation" value="${esc(ui.slotSkills)}" style="margin:6px 0 12px;" />

            ${
              ui.part3Sub !== "cv"
                ? `
                  <label style="font-size:0.84rem;font-weight:600;">[COMPANY]:</label>
                  <input type="text" class="input" id="slot-company" value="${esc(ui.slotCompany)}" style="margin:6px 0 12px;" />
                  <label style="font-size:0.84rem;font-weight:600;">Tên người nhận (để trống nếu đề không cho):</label>
                  <input type="text" class="input" id="slot-recipient" placeholder="VD: Mr. Tran Nam (trống -> Sir or Madam)" value="${esc(ui.slotRecipient)}" style="margin:6px 0 12px;" />
                `
                : ""
            }

            <div class="alert alert-done" style="margin-top:8px;">
              <strong>6 từ bắt buộc đúng chính tả:</strong><br/>
              <code>CURRICULUM VITAE</code> · <code>OBJECTIVES</code> · <code>QUALIFICATIONS</code> · <code>EXPERIENCES</code> · <code>INTERESTS</code> · <code>REFERENCES</code>
            </div>
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <h3 style="margin:0;">Bài mẫu chuẩn (Sẵn sàng học thuộc)</h3>
              <button type="button" class="btn btn-sm btn-primary" id="btn-copy-writing">${ic("actions/copy.png", "ic-sm", 15)}Sao chép</button>
            </div>
            <div class="mono-preview">${esc(preview)}</div>
          </div>
        </div>
      `;
    } else {
      const res = ui.drillText.trim() ? gradeWritingText(ui.drillText, ui.drillType) : null;
      body = `
        <div class="grid-2">
          <div>
            <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;">
              <strong>Loại bài luyện tự viết:</strong>
              <select class="select" id="drill-type" style="max-width:220px;">
                <option value="cv" ${ui.drillType === "cv" ? "selected" : ""}>Curriculum Vitae (CV)</option>
                <option value="cover_letter" ${ui.drillType === "cover_letter" ? "selected" : ""}>Cover Letter</option>
                <option value="email" ${ui.drillType === "email" ? "selected" : ""}>Business Email</option>
              </select>
            </div>
            <textarea class="textarea" id="drill-textarea" rows="18" placeholder="Tự gõ lại bài CV / Cover Letter / Email từ trí nhớ để máy chấm theo Rubric 0.25đ...">${esc(ui.drillText)}</textarea>
          </div>
          <div>
            <h3 style="margin-top:0;">Kết quả chấm Rubric 0.25đ tự động</h3>
            ${
              !res
                ? `<div class="alert">Bắt đầu gõ bài bên trái — hệ thống sẽ tự động kiểm tra lỗi rọc phách, lỗi ghi chữ <code>Introduction</code>, cặp chào–kết và từng mục điểm.</div>`
                : `
                  <div class="stat-card" style="margin-bottom:12px;">
                    <div class="stat-label">Điểm ước tính Part III</div>
                    <div class="stat-value">${res.score.toFixed(2)} / 4.00đ</div>
                  </div>
                  ${res.issues.length ? `<div class="alert alert-error" style="margin-bottom:10px;">${res.issues.map((x) => `<div>• ${esc(x)}</div>`).join("")}</div>` : ""}
                  ${res.passed.length ? `<div class="alert alert-done">${res.passed.map((x) => `<div>${esc(x)}</div>`).join("")}</div>` : ""}
                `
            }
          </div>
        </div>
      `;
    }

    return `
      <div class="section-header">
        <div class="section-title-wrap">
          <img class="spot-hero" width="74" height="56" src="assets/spots/writing.png" alt="" />
          <h1 class="section-title">Part III · Writing (4.0đ)</h1>
        </div>
      </div>

      <div class="card">
        <div class="sub-tabs">
          <button type="button" class="sub-tab ${ui.part3Sub === "cv" ? "active" : ""}" data-p3sub="cv">${ic("themes/cv.png", "ic-sm", 15)}CV Siêu Chung (80%)</button>
          <button type="button" class="sub-tab ${ui.part3Sub === "cover" ? "active" : ""}" data-p3sub="cover">${ic("themes/cover_letter.png", "ic-sm", 15)}Cover Letter</button>
          <button type="button" class="sub-tab ${ui.part3Sub === "email" ? "active" : ""}" data-p3sub="email">${ic("themes/email.png", "ic-sm", 15)}Business Email (6 dạng)</button>
          <button type="button" class="sub-tab ${ui.part3Sub === "drill" ? "active" : ""}" data-p3sub="drill">${ic("nav/part3.png", "ic-sm", 15)}Luyện tự viết &amp; Chấm điểm</button>
        </div>
        ${body}
      </div>
    `;
  }

  // =========================================================================
  // 6. MOCK EXAMS (5 ĐỀ THI THỬ 75 PHÚT)
  // =========================================================================
  function formatClock(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function renderMock() {
    const exam = D.mockExams[ui.mockIdx] || D.mockExams[0];
    const muLetters = exam.part1.matchup.definitions.map((d) => d.letter);

    let p1Score = 0;
    if (ui.mockP1Checked) {
      exam.part1.matchup.items.forEach((it) => {
        if (ui.mockP1Mu[it.num] === it.answer) p1Score += 0.3;
      });
      if (exam.part1.partBType === "gaps") {
        exam.part1.gapItems.forEach((it) => {
          if ((ui.mockP1B[it.num] || "").trim().toLowerCase() === it.answer.toLowerCase()) p1Score += 0.3;
        });
      } else {
        exam.part1.abcdItems.forEach((it) => {
          if (ui.mockP1B[it.num] === it.answer) p1Score += 0.3;
        });
      }
      p1Score = Math.round(p1Score * 100) / 100;
    }

    const p2Score = Object.values(ui.mockP2SelfScore).reduce((a, b) => a + (b ? 0.5 : 0), 0);
    const p3Score = ui.mockP3Result ? ui.mockP3Result.score : 0;
    const totalScore = Math.round((p1Score + p2Score + p3Score) * 100) / 100;

    return `
      <div class="section-header">
        <div class="section-title-wrap">
          <img class="spot-hero" width="74" height="56" src="assets/spots/exam.png" alt="" />
          <h1 class="section-title">5 Đề Thi Thử (75 phút · 10.0đ)</h1>
        </div>
      </div>

      <div class="sub-tabs">
        ${D.mockExams
          .map(
            (e, i) => `<button type="button" class="sub-tab ${ui.mockIdx === i ? "active" : ""}" data-mock-idx="${i}">${esc(e.title)}</button>`
          )
          .join("")}
      </div>

      <div class="exam-timer-bar">
        <div>
          <strong>${esc(exam.title)}</strong> — <span style="color:var(--ink-secondary);">${esc(exam.subtitle)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:10px;">
          <span class="timer-clock" id="mock-clock">${formatClock(ui.mockTimerSec)}</span>
          <button type="button" class="btn btn-sm btn-primary" id="btn-timer-toggle">${ui.mockTimerRunning ? "Tạm dừng" : "Bắt đầu bấm giờ"}</button>
          <button type="button" class="btn btn-sm" id="btn-timer-reset">Đặt lại 75:00</button>
        </div>
      </div>

      <!-- PART I -->
      <div class="card">
        <h2 style="margin-top:0;font-size:1.15rem;">PART I: VOCABULARY (3.0 điểm)</h2>
        <h4>A. Match the terms (1–5) with the definitions (A–E) (1.5đ)</h4>
        <div class="table-wrap" style="margin-bottom:14px;">
          <table>
            <thead><tr><th>Term</th><th style="width:100px;">Chọn</th><th>Definition</th></tr></thead>
            <tbody>
              ${exam.part1.matchup.items
                .map((it, idx) => {
                  const def = exam.part1.matchup.definitions[idx];
                  const val = ui.mockP1Mu[it.num] || "";
                  const ok = ui.mockP1Checked && val === it.answer;
                  const bad = ui.mockP1Checked && val !== it.answer;
                  return `
                    <tr>
                      <td><strong>${it.num}. ${esc(it.term)}</strong></td>
                      <td>
                        <select class="select" data-m-mu="${it.num}" ${ui.mockP1Checked ? "disabled" : ""}>
                          <option value="">--</option>
                          ${muLetters.map((l) => `<option value="${l}" ${val === l ? "selected" : ""}>${l}</option>`).join("")}
                        </select>
                        ${ok ? '<span class="badge badge-done">Đúng</span>' : ""}
                        ${bad ? `<span class="badge badge-error">${it.answer}</span>` : ""}
                      </td>
                      <td><strong>${esc(def.letter)}.</strong> ${esc(def.text)}</td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>

        <h4>B. ${exam.part1.partBType === "gaps" ? "Complete the sentences using the Word Box (1.5đ)" : "Choose the best answer A, B, C, or D (1.5đ)"}</h4>
        ${
          exam.part1.partBType === "gaps"
            ? `
              <div class="alert" style="margin-bottom:10px;">Word Box: ${exam.part1.wordBox.map((w) => `<code>${esc(w)}</code>`).join(" · ")}</div>
              ${exam.part1.gapItems
                .map((it) => {
                  const val = ui.mockP1B[it.num] || "";
                  const ok = ui.mockP1Checked && val.trim().toLowerCase() === it.answer.toLowerCase();
                  const bad = ui.mockP1Checked && !ok;
                  return `
                    <div class="q-block">
                      <div><strong>${it.num}.</strong> ${esc(it.prompt)}</div>
                      <div style="display:flex;gap:8px;align-items:center;margin-top:6px;">
                        <input type="text" class="input" style="max-width:240px;" data-m-gap="${it.num}" value="${esc(val)}" ${ui.mockP1Checked ? "disabled" : ""} />
                        ${ok ? `<span class="badge badge-done">${ic("actions/check.png", "ic-sm", 15)}Đúng</span>` : ""}
                        ${bad ? `<span class="badge badge-error">Đáp án: ${esc(it.answer)}</span>` : ""}
                      </div>
                    </div>
                  `;
                })
                .join("")}
            `
            : exam.part1.abcdItems
                .map((it) => {
                  const picked = ui.mockP1B[it.num];
                  return `
                    <div class="q-block">
                      <div><strong>Câu ${it.num}:</strong> ${esc(it.question)}</div>
                      <div class="option-list" style="grid-template-columns:repeat(2,minmax(0,1fr));">
                        ${Object.entries(it.options)
                          .map(([k, txt]) => {
                            let cls = "option-btn";
                            if (ui.mockP1Checked) {
                              if (k === it.answer) cls += " correct";
                              else if (k === picked) cls += " wrong";
                            } else if (picked === k) cls += " selected";
                            return `<button type="button" class="${cls}" data-m-abcd="${it.num}" data-m-opt="${k}" ${ui.mockP1Checked ? "disabled" : ""}><strong>${k}.</strong> ${esc(txt)}</button>`;
                          })
                          .join("")}
                      </div>
                    </div>
                  `;
                })
                .join("")
        }
        <div style="display:flex;gap:10px;align-items:center;">
          <button type="button" class="btn btn-primary" id="btn-m-check-p1">Chấm điểm Part I</button>
          ${ui.mockP1Checked ? `<span class="badge badge-done">Điểm Part I: ${p1Score.toFixed(2)} / 3.00đ</span>` : ""}
        </div>
      </div>

      <!-- PART II -->
      <div class="card">
        <h2 style="margin-top:0;font-size:1.15rem;">PART II: READING COMPREHENSION (3.0 điểm)</h2>
        <div class="passage-box">${esc(exam.part2.passage)}</div>
        ${exam.part2.questions
          .map((q) => {
            const rev = !!ui.mockP2Reveal[q.num];
            const selfOk = !!ui.mockP2SelfScore[q.num];
            return `
              <div class="q-block">
                <div style="margin-bottom:6px;"><strong>${q.num}.</strong> ${esc(q.prompt)}</div>
                <textarea class="textarea" rows="2" data-m-p2="${q.num}" placeholder="Nhập câu trả lời...">${esc(ui.mockP2User[q.num] || "")}</textarea>
                <div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-sm" data-m-p2rev="${q.num}">${rev ? "Ẩn đáp án" : "Xem đáp án"}</button>
                  <button type="button" class="btn btn-sm ${selfOk ? "btn-done" : ""}" data-m-p2ok="${q.num}">${selfOk ? `${ic("actions/check.png", "ic-sm", 15)}Tự chấm +0.5đ` : "Chấm đúng (+0.5đ)"}</button>
                </div>
                ${rev ? `<div class="answer-reveal"><strong>Đáp án:</strong> ${esc(q.answer)}</div>` : ""}
              </div>
            `;
          })
          .join("")}
        <div class="badge badge-done">Điểm Part II tự chấm: ${p2Score.toFixed(2)} / 3.00đ</div>
      </div>

      <!-- PART III -->
      <div class="card">
        <h2 style="margin-top:0;font-size:1.15rem;">PART III: WRITING (4.0 điểm)</h2>
        <div class="alert" style="margin-bottom:12px;"><strong>Đề bài:</strong> ${esc(exam.part3.prompt)}</div>
        <textarea class="textarea" id="m-p3-text" rows="14" placeholder="Viết bài Writing theo đúng khung ẩn danh Nguyen Van A...">${esc(ui.mockP3Text)}</textarea>
        <div style="margin-top:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="btn-m-grade-p3">Chấm Rubric Part III</button>
          <button type="button" class="btn btn-done" id="btn-m-save-exam">Lưu kết quả Đề thi (${totalScore.toFixed(2)} / 10.0đ)</button>
        </div>
        ${
          ui.mockP3Result
            ? `
              <div style="margin-top:12px;">
                <div class="badge badge-done" style="margin-bottom:8px;">Điểm Part III: ${ui.mockP3Result.score.toFixed(2)} / 4.00đ</div>
                ${ui.mockP3Result.issues.length ? `<div class="alert alert-error" style="margin-bottom:8px;">${ui.mockP3Result.issues.map((x) => `<div>• ${esc(x)}</div>`).join("")}</div>` : ""}
                <div class="alert alert-done">${ui.mockP3Result.passed.map((x) => `<div>${esc(x)}</div>`).join("")}</div>
              </div>
            `
            : ""
        }
        <div class="alert" style="margin-top:12px;font-size:0.85rem;"><strong>Gợi ý đáp án Đề 0${exam.num}:</strong> ${esc(exam.part3.rubric)}</div>
      </div>
    `;
  }

  const part1Master = window.Part1Master.create(
    D,
    () => state,
    saveState,
    { esc, shuffle, speakEn, addWrongItem, removeWrongItem, showToast }
  );

  const part2Master = window.Part2Master.create(
    D,
    () => state,
    saveState,
    { esc, shuffle, showToast }
  );

  function renderPart1() {
    return part1Master.render();
  }

  function renderPart2() {
    return part2Master.render();
  }

  // =========================================================================
  // RENDER & EVENT DELEGATION
  // =========================================================================
  let lastRenderedTab = null;
  function render() {
    const sameTab = lastRenderedTab === state.tab;
    const prevY = sameTab ? window.scrollY : 0;
    const main = document.getElementById("app-main");
    if (state.tab === "dashboard") main.innerHTML = renderDashboard();
    else if (state.tab === "vocab") main.innerHTML = renderVocab();
    else if (state.tab === "part1") main.innerHTML = renderPart1();
    else if (state.tab === "part2") main.innerHTML = renderPart2();
    else if (state.tab === "part3") main.innerHTML = renderPart3();
    else if (state.tab === "mock") main.innerHTML = renderMock();
    lastRenderedTab = state.tab;
    if (sameTab && Math.abs(window.scrollY - prevY) > 2) {
      window.scrollTo({ top: prevY, behavior: "instant" });
    }
  }

  document.addEventListener("click", (e) => {
    const t = e.target.closest("button, .flashcard");
    if (!t) return;
    if (t.matches(".option-btn, .word-chip") && (window.getSelection()?.toString().trim().length || 0) >= 2) return;

    if (t.matches("[data-tab]")) {
      switchTab(t.dataset.tab);
      return;
    }
    if (t.matches("[data-go]")) {
      switchTab(t.dataset.go);
      return;
    }
    if (t.id === "btn-go-wrong") {
      part1Master.openWrongTab();
      switchTab("part1");
      return;
    }
    if (state.tab === "part1" && part1Master.handleClick(t, render)) return;
    if (state.tab === "part2" && part2Master.handleClick(t, render)) return;

    // Appearance popover
    if (t.id === "btn-appearance") {
      const pop = document.getElementById("appearance-popover");
      const next = !pop.hidden;
      pop.hidden = next;
      t.setAttribute("aria-expanded", String(!next));
      return;
    }
    if (t.matches("[data-theme-val]")) {
      state.prefs.theme = t.dataset.themeVal;
      applyPrefs();
      saveState();
      return;
    }
    if (t.matches("[data-font-val]")) {
      state.prefs.font = t.dataset.fontVal;
      applyPrefs();
      saveState();
      return;
    }
    if (t.matches("[data-layout-val]")) {
      state.prefs.layout = t.dataset.layoutVal;
      applyPrefs();
      saveState();
      return;
    }
    if (t.id === "btn-layout-cycle") {
      const cur = state.prefs.layout || "medium";
      const next = LAYOUT_ORDER[(LAYOUT_ORDER.indexOf(cur) + 1) % LAYOUT_ORDER.length];
      state.prefs.layout = next;
      applyPrefs();
      saveState();
      showToast(`Bố cục màn hình: ${LAYOUT_LABELS[next]}`);
      return;
    }
    if (t.id === "btn-sticky-toggle") {
      state.prefs.stickyHeader = state.prefs.stickyHeader === false;
      applyPrefs();
      saveState();
      showToast(state.prefs.stickyHeader ? "Đã ghim thanh menu" : "Đã thả trôi thanh menu");
      return;
    }
    if (t.id === "btn-chill-toggle") {
      state.prefs.density = state.prefs.density === "chill" ? "normal" : "chill";
      applyPrefs();
      saveState();
      showToast(state.prefs.density === "chill" ? "Đã bật chế độ Gọn" : "Đã trở về chế độ Chuẩn");
      return;
    }
    if (t.id === "btn-font-dec") {
      state.prefs.fontSize = Math.max(14, state.prefs.fontSize - 0.5);
      applyPrefs();
      saveState();
      return;
    }
    if (t.id === "btn-font-inc") {
      state.prefs.fontSize = Math.min(21, state.prefs.fontSize + 0.5);
      applyPrefs();
      saveState();
      return;
    }
    if (t.id === "btn-reset-progress") {
      if (confirm("Đặt lại toàn bộ tiến độ học tập?")) {
        localStorage.removeItem(STORAGE_KEY);
        state = structuredClone(DEFAULT_STATE);
        applyPrefs();
        updateGlobalProgress();
        render();
        showToast("Đã đặt lại tiến độ.");
      }
      return;
    }

    // Vocab
    if (t.matches("[data-toggle-vocab]")) {
      const id = t.dataset.toggleVocab;
      state.vocabMastered[id] = !state.vocabMastered[id];
      saveState();
      render();
      return;
    }
    if (t.id === "btn-toggle-confusable") {
      ui.showConfusable = !ui.showConfusable;
      render();
      return;
    }
    if (t.matches("[data-vmode]")) {
      ui.vocabMode = t.dataset.vmode;
      if (ui.vocabMode === "quiz" && !ui.quizItems.length) startVocabQuiz();
      render();
      return;
    }
    if (t.id === "flashcard-box") {
      ui.fcFlipped = !ui.fcFlipped;
      render();
      return;
    }
    if (t.id === "fc-prev") {
      const len = getFilteredVocab().length || 1;
      ui.fcIndex = (ui.fcIndex - 1 + len) % len;
      ui.fcFlipped = false;
      render();
      return;
    }
    if (t.id === "fc-next") {
      const len = getFilteredVocab().length || 1;
      ui.fcIndex = (ui.fcIndex + 1) % len;
      ui.fcFlipped = false;
      render();
      return;
    }
    if (t.matches("[data-vquiz-pick]")) {
      const q = ui.quizItems[ui.quizIndex];
      ui.quizSelected = t.dataset.vquizPick;
      if (ui.quizSelected === q.target.id) {
        ui.quizScore++;
        state.vocabMastered[q.target.id] = true;
        saveState();
      } else {
        addWrongItem({
          id: `vq-${q.target.id}`,
          kind: "Từ vựng 2 giây",
          prompt: q.target.definition,
          answer: `${q.target.term} (${q.target.vi})`,
          hint: q.target.keyword,
        });
      }
      render();
      return;
    }
    if (t.id === "btn-next-vquiz") {
      ui.quizIndex++;
      ui.quizSelected = null;
      render();
      return;
    }
    if (t.id === "btn-restart-vquiz") {
      startVocabQuiz();
      render();
      return;
    }

    // Part III
    if (t.matches("[data-p3sub]")) {
      ui.part3Sub = t.dataset.p3sub;
      render();
      return;
    }
    if (t.id === "btn-copy-writing") {
      navigator.clipboard.writeText(buildSlotPreview()).then(() => {
        showToast("Đã sao chép bài mẫu!");
      });
      return;
    }

    // Mock
    if (t.matches("[data-mock-idx]")) {
      ui.mockIdx = Number(t.dataset.mockIdx);
      ui.mockP1Mu = {};
      ui.mockP1B = {};
      ui.mockP1Checked = false;
      ui.mockP2User = {};
      ui.mockP2Reveal = {};
      ui.mockP2SelfScore = {};
      ui.mockP3Text = "";
      ui.mockP3Result = null;
      render();
      return;
    }
    if (t.id === "btn-timer-toggle") {
      if (ui.mockTimerRunning) {
        clearInterval(ui.mockInterval);
        ui.mockTimerRunning = false;
      } else {
        ui.mockTimerRunning = true;
        ui.mockInterval = setInterval(() => {
          if (ui.mockTimerSec > 0) {
            ui.mockTimerSec--;
            const el = document.getElementById("mock-clock");
            if (el) el.textContent = formatClock(ui.mockTimerSec);
          } else {
            clearInterval(ui.mockInterval);
            ui.mockTimerRunning = false;
            showToast("Hết giờ làm bài 75 phút!");
          }
        }, 1000);
      }
      render();
      return;
    }
    if (t.id === "btn-timer-reset") {
      clearInterval(ui.mockInterval);
      ui.mockTimerRunning = false;
      ui.mockTimerSec = 75 * 60;
      render();
      return;
    }
    if (t.id === "btn-m-check-p1") {
      ui.mockP1Checked = true;
      render();
      return;
    }
    if (t.matches("[data-m-abcd]")) {
      ui.mockP1B[Number(t.dataset.mAbcd)] = t.dataset.mOpt;
      render();
      return;
    }
    if (t.matches("[data-m-p2rev]")) {
      const n = Number(t.dataset.mP2rev);
      ui.mockP2Reveal[n] = !ui.mockP2Reveal[n];
      render();
      return;
    }
    if (t.matches("[data-m-p2ok]")) {
      const n = Number(t.dataset.mP2ok);
      ui.mockP2SelfScore[n] = !ui.mockP2SelfScore[n];
      render();
      return;
    }
    if (t.id === "btn-m-grade-p3") {
      const exam = D.mockExams[ui.mockIdx];
      ui.mockP3Result = gradeWritingText(ui.mockP3Text, exam.part3.type);
      render();
      return;
    }
    if (t.id === "btn-m-save-exam") {
      const exam = D.mockExams[ui.mockIdx];
      let p1 = 0;
      if (ui.mockP1Checked) {
        exam.part1.matchup.items.forEach((it) => {
          if (ui.mockP1Mu[it.num] === it.answer) p1 += 0.3;
        });
        if (exam.part1.partBType === "gaps") {
          exam.part1.gapItems.forEach((it) => {
            if ((ui.mockP1B[it.num] || "").trim().toLowerCase() === it.answer.toLowerCase()) p1 += 0.3;
          });
        } else {
          exam.part1.abcdItems.forEach((it) => {
            if (ui.mockP1B[it.num] === it.answer) p1 += 0.3;
          });
        }
      }
      const p2 = Object.values(ui.mockP2SelfScore).reduce((a, b) => a + (b ? 0.5 : 0), 0);
      const p3 = ui.mockP3Result ? ui.mockP3Result.score : 0;
      const total = Math.round((p1 + p2 + p3) * 100) / 100;
      state.mockHistory.push({
        examId: exam.id,
        title: exam.title,
        part1: Math.round(p1 * 100) / 100,
        part2: p2,
        part3: p3,
        total,
        date: new Date().toISOString().slice(0, 10),
      });
      saveState();
      showToast(`Đã lưu kết quả ${exam.title}: ${total.toFixed(2)} / 10.0đ`);
      return;
    }
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (state.tab === "part1" && part1Master.handleChange(t, render)) return;
    if (t.id === "vocab-unit-filter") {
      ui.vocabUnit = t.value;
      ui.fcIndex = 0;
      render();
    } else if (t.id === "vocab-unmastered") {
      ui.vocabOnlyUnmastered = t.checked;
      ui.fcIndex = 0;
      render();
    } else if (t.matches("[data-m-mu]")) {
      ui.mockP1Mu[Number(t.dataset.mMu)] = t.value;
    } else if (t.id === "slot-pos-select") {
      ui.slotPosIdx = Number(t.value);
      render();
    } else if (t.id === "slot-email-select") {
      ui.slotEmailType = t.value;
      render();
    } else if (t.id === "drill-type") {
      ui.drillType = t.value;
      render();
    }
  });

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (state.tab === "part1" && part1Master.handleInput(t)) return;
    if (state.tab === "part2" && part2Master.handleInput(t)) return;
    if (t.id === "range-font-size") {
      state.prefs.fontSize = Number(t.value);
      applyPrefs();
      saveState();
    } else if (t.id === "range-warmth") {
      state.prefs.warmth = Number(t.value);
      applyPrefs();
      saveState();
    } else if (t.id === "vocab-search") {
      ui.vocabQuery = t.value;
      ui.fcIndex = 0;
      render();
      const inp = document.getElementById("vocab-search");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    } else if (t.id === "slot-custom-pos") {
      ui.slotCustomPos = t.value;
      document.querySelector(".mono-preview").textContent = buildSlotPreview();
    } else if (t.id === "slot-skills") {
      ui.slotSkills = t.value;
      document.querySelector(".mono-preview").textContent = buildSlotPreview();
    } else if (t.id === "slot-company") {
      ui.slotCompany = t.value;
      document.querySelector(".mono-preview").textContent = buildSlotPreview();
    } else if (t.id === "slot-recipient") {
      ui.slotRecipient = t.value;
      document.querySelector(".mono-preview").textContent = buildSlotPreview();
    } else if (t.id === "drill-textarea") {
      ui.drillText = t.value;
      const box = t.closest(".grid-2").children[1];
      const res = ui.drillText.trim() ? gradeWritingText(ui.drillText, ui.drillType) : null;
      if (box && res) {
        box.innerHTML = `
          <h3 style="margin-top:0;">Kết quả chấm Rubric 0.25đ tự động</h3>
          <div class="stat-card" style="margin-bottom:12px;">
            <div class="stat-label">Điểm ước tính Part III</div>
            <div class="stat-value">${res.score.toFixed(2)} / 4.00đ</div>
          </div>
          ${res.issues.length ? `<div class="alert alert-error" style="margin-bottom:10px;">${res.issues.map((x) => `<div>• ${esc(x)}</div>`).join("")}</div>` : ""}
          ${res.passed.length ? `<div class="alert alert-done">${res.passed.map((x) => `<div>${esc(x)}</div>`).join("")}</div>` : ""}
        `;
      }
    } else if (t.matches("[data-m-gap]")) {
      ui.mockP1B[Number(t.dataset.mGap)] = t.value;
    } else if (t.matches("[data-m-p2]")) {
      ui.mockP2User[Number(t.dataset.mP2)] = t.value;
    } else if (t.id === "m-p3-text") {
      ui.mockP3Text = t.value;
    }
  });

  document.addEventListener("keydown", (e) => {
    if (state.tab === "part1" && part1Master.handleKeydown(e, render)) return;
    if (state.tab === "vocab" && ui.vocabMode === "flashcard" && document.activeElement.tagName !== "INPUT") {
      if (e.code === "Space") {
        e.preventDefault();
        ui.fcFlipped = !ui.fcFlipped;
        render();
      } else if (e.code === "ArrowRight") {
        const len = getFilteredVocab().length || 1;
        ui.fcIndex = (ui.fcIndex + 1) % len;
        ui.fcFlipped = false;
        render();
      } else if (e.code === "ArrowLeft") {
        const len = getFilteredVocab().length || 1;
        ui.fcIndex = (ui.fcIndex - 1 + len) % len;
        ui.fcFlipped = false;
        render();
      }
    }
  });

  // Close popover when clicking outside
  document.addEventListener("click", (e) => {
    const pop = document.getElementById("appearance-popover");
    const btn = document.getElementById("btn-appearance");
    if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) {
      pop.hidden = true;
      btn.setAttribute("aria-expanded", "false");
    }
  });

  applyPrefs();
  updateGlobalProgress();
  switchTab(state.tab);
})();
