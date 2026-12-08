(() => {
  "use strict";

  function createPart2Master(D, getState, saveState, helpers) {
    const { esc, shuffle, showToast } = helpers;
    const ic = (path, cls = "ic-sm", w = 15) =>
      `<img class="${cls}" width="${w}" height="${w}" src="assets/${path}" alt="" />`;

    const p2 = {
      sub: "practice", // practice | exam | tf | plc
      unitIdx: 0,
      showBilingual: false,
      pinPassage: false,
      activeEvidence: null, // { unitId, qNum, sentence }
      userAns: {},
      tfPick: {},
      hintOpen: {},
      revOpen: {},
      expOpen: {},
      graded: {}, // { qKey: { score, matched, missing, note } }
      unitChecked: {},

      // Exam 3.0đ unlimited (14 passages: 9 units + 5 mock exams)
      examIdx: 0,
      examUser: {},
      examTf: {},
      examGraded: {},
      examChecked: false,
      examTimerSec: 25 * 60,
      examTimerRunning: false,
      examTimerId: null,

      // True/False rapid drill
      tfItems: [],
      tfIdx: 0,
      tfUserChoice: "",
      tfUserReason: "",
      tfChecked: false,
      tfScore: 0,

      // PLC Matrix
      plcQuizMode: false,
      plcAnswers: {},
    };

    function gradeAnswer(q, userText, tfChoice) {
      const txt = (userText || "").trim();
      const low = txt.toLowerCase();
      const rks = q.rubricKeywords || [];
      const matched = rks.filter((k) => low.includes(k.toLowerCase()));
      const missing = rks.filter((k) => !low.includes(k.toLowerCase()));

      if (q.isTF) {
        const expected = q.tfValue || (q.answer.toUpperCase().startsWith("TRUE") ? "TRUE" : "FALSE");
        const picked = (tfChoice || (low.startsWith("true") ? "TRUE" : low.startsWith("false") ? "FALSE" : "")).toUpperCase();
        if (!picked) {
          return { score: 0, matched, missing, note: "Chưa chọn TRUE hoặc FALSE." };
        }
        if (picked !== expected) {
          return { score: 0, matched, missing, note: `Chọn sai (${picked}). Đáp án đúng là ${expected}.` };
        }
        if (txt.length < 15 && matched.length === 0) {
          return { score: 0.25, matched, missing, note: `Đúng ${expected} (+0.25đ), nhưng THIẾU câu giải thích trích từ bài (-0.25đ).` };
        }
        if (matched.length >= 1 || txt.length >= 25) {
          return { score: 0.5, matched, missing, note: `Đúng ${expected} + có dẫn chứng chuẩn (+0.50đ)!` };
        }
        return { score: 0.25, matched, missing, note: `Đúng ${expected}, nên chép thêm nguyên câu dẫn chứng để đủ 0.50đ.` };
      }

      if (!txt) return { score: 0, matched, missing, note: "Chưa nhập câu trả lời." };
      const ratio = rks.length ? matched.length / rks.length : 0;
      if (ratio >= 0.6 || matched.length >= 2) {
        return { score: 0.5, matched, missing, note: "Đủ từ khóa ăn trọn 0.50đ!" };
      }
      if (ratio > 0 || txt.length >= 20) {
        return { score: 0.25, matched, missing, note: "Có ý đúng (+0.25đ), bổ sung thêm từ khóa còn thiếu để đạt 0.50đ." };
      }
      return { score: 0, matched, missing, note: "Chưa trúng từ khóa chính. Bấm 'Gợi ý & Bôi vàng' để dò lại." };
    }

    function buildAllExamPool() {
      const pool = D.part2.readingUnits.map((u) => ({
        id: u.id,
        title: u.title,
        passage: u.passage,
        passageVi: u.passageVi || "",
        questions: u.questions,
      }));
      D.mockExams.forEach((m) => {
        pool.push({
          id: `mock-${m.id}`,
          title: `${m.title} (${m.subtitle})`,
          passage: m.part2.passage,
          passageVi: "",
          questions: m.part2.questions.map((q) => ({
            ...q,
            easyAnswer: q.answer,
            rubricKeywords: q.answer
              .toLowerCase()
              .replace(/[^a-z0-9\s-]/g, " ")
              .split(/\s+/)
              .filter((w) => w.length > 3)
              .slice(0, 4),
          })),
        });
      });
      return pool;
    }

    function initTfDrill() {
      const list = [];
      D.part2.readingUnits.forEach((u) => {
        u.questions.forEach((q) => {
          if (q.isTF) list.push({ unitTitle: u.title, passage: u.passage, q });
        });
      });
      p2.tfItems = shuffle(list);
      p2.tfIdx = 0;
      p2.tfUserChoice = "";
      p2.tfUserReason = "";
      p2.tfChecked = false;
      p2.tfScore = 0;
    }

    function renderTopBar() {
      const s = getState();
      const totalQ = D.part2.readingUnits.reduce((a, u) => a + u.questions.length, 0);
      const doneQ = Object.keys(s.readingDone || {}).filter((k) => s.readingDone[k]).length;
      const pills = D.part2.readingUnits
        .map((u, idx) => {
          const uDone = u.questions.filter((q) => s.readingDone[`${u.id}-q${q.num}`]).length;
          const pct = Math.round((uDone / u.questions.length) * 100);
          const cls = pct >= 80 ? "unit-pill high" : pct > 0 ? "unit-pill mid" : "unit-pill low";
          const label = u.title.split(":")[0].replace("UNIT ", "U");
          return `<button type="button" class="${cls} ${p2.unitIdx === idx && p2.sub === "practice" ? "selected" : ""}" data-p2-unit="${idx}">${esc(label)} · ${uDone}/${u.questions.length}</button>`;
        })
        .join("");

      return `
        <div class="p1-master-bar">
          <div class="p1-stat-chips">
            <span class="badge">9 bài · ${totalQ} câu</span>
            <span class="badge badge-done">Đã nắm: ${doneQ} / ${totalQ}</span>
          </div>
          <div class="p1-heatmap">${pills}</div>
        </div>
      `;
    }

    function renderPassageWithHighlight(unit) {
      const ev = p2.activeEvidence && p2.activeEvidence.unitId === unit.id ? p2.activeEvidence.sentence : "";
      if (ev && unit.passage.includes(ev)) {
        const idx = unit.passage.indexOf(ev);
        return (
          esc(unit.passage.slice(0, idx)) +
          `<mark class="evidence-hl">${esc(ev)}</mark>` +
          esc(unit.passage.slice(idx + ev.length))
        );
      }
      return esc(unit.passage);
    }

    function renderPracticeMode() {
      const s = getState();
      const unit = D.part2.readingUnits[p2.unitIdx] || D.part2.readingUnits[0];
      let unitTotal = 0;
      unit.questions.forEach((q) => {
        const g = p2.graded[`${unit.id}-q${q.num}`];
        if (g) unitTotal += g.score;
      });
      const maxUnitScore = Math.round(unit.questions.length * 0.5 * 100) / 100;

      return `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
          <h2 style="margin:0;font-size:1.15rem;">${esc(unit.title)}</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm ${p2.pinPassage ? "btn-primary" : ""}" id="p2-pin-passage" title="Ghim bài đọc khi cuộn"><img class="ic-sm" width="15" height="15" src="assets/ui/pin.png" alt="" />Ghim</button>
            <button type="button" class="btn btn-sm ${p2.showBilingual ? "btn-primary" : ""}" id="p2-toggle-bilingual" title="Hiện/ẩn bản dịch tiếng Việt">${ic("actions/translate.png", "ic-sm", 15)}Dịch</button>
          </div>
        </div>

        ${
          p2.activeEvidence && p2.activeEvidence.unitId === unit.id
            ? `<div class="alert alert-warn" style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <span>${ic("actions/search.png", "ic-sm", 15)}Đang bôi vàng dẫn chứng trong bài cho <strong>Question ${p2.activeEvidence.qNum}</strong></span>
                <button type="button" class="btn btn-sm" id="p2-clear-ev">Tắt bôi vàng</button>
              </div>`
            : ""
        }

        <div class="passage-box ${p2.pinPassage ? "pinned" : ""}" id="p2-passage-box">${renderPassageWithHighlight(unit)}</div>
        <img class="editorial-divider" width="240" height="18" src="assets/frames/divider.png" alt="" />

        ${
          p2.showBilingual && unit.passageVi
            ? `<div class="bilingual-box"><strong>${ic("actions/translate.png", "ic-sm", 15)}Bản dịch dễ hiểu toàn bài đọc:</strong><br/>${esc(unit.passageVi)}</div>`
            : ""
        }

        ${unit.questions
          .map((q) => {
            const qKey = `${unit.id}-q${q.num}`;
            const hinted = !!p2.hintOpen[qKey];
            const revealed = !!p2.revOpen[qKey];
            const explained = !!p2.expOpen[qKey];
            const done = !!s.readingDone[qKey];
            const userVal = p2.userAns[qKey] || "";
            const tfVal = p2.tfPick[qKey] || "";
            const g = p2.graded[qKey];

            return `
              <div class="q-block">
                <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;margin-bottom:8px;">
                  <div><strong>Question ${q.num}${q.isTF ? " (True / False → Explain)" : ""}:</strong> ${esc(q.prompt)}</div>
                  <button type="button" class="btn btn-sm ${done ? "btn-done" : ""}" data-p2-done="${qKey}">
                    ${done ? `${ic("actions/check.png", "ic-sm", 15)}Đã nắm` : "Đánh dấu"}
                  </button>
                </div>

                ${
                  q.isTF
                    ? `<div style="display:flex;gap:8px;margin-bottom:8px;">
                        <button type="button" class="btn btn-sm ${tfVal === "TRUE" ? "btn-primary" : ""}" data-p2-tf="${qKey}" data-val="TRUE">TRUE</button>
                        <button type="button" class="btn btn-sm ${tfVal === "FALSE" ? "btn-primary" : ""}" data-p2-tf="${qKey}" data-val="FALSE">FALSE</button>
                        <span style="font-size:0.8rem;color:var(--ink-secondary);align-self:center;">Chọn TRUE/FALSE rồi chép câu chứng minh vào ô dưới:</span>
                      </div>`
                    : ""
                }

                <textarea class="textarea" rows="2" data-p2-ans="${qKey}" placeholder="Cắt-dán hoặc gõ câu trả lời từ đoạn văn bên trên...">${esc(userVal)}</textarea>

                <div style="margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                  <button type="button" class="btn btn-sm ${hinted ? "btn-primary" : ""}" data-p2-hint="${qKey}">${hinted ? "Ẩn gợi ý" : `${ic("actions/search.png", "ic-sm", 15)}Gợi ý`}</button>
                  <button type="button" class="btn btn-sm ${g ? "btn-primary" : ""}" data-p2-grade="${qKey}">${g ? "Ẩn chấm" : "Chấm (0.5đ)"}</button>
                  <button type="button" class="btn btn-sm ${revealed ? "btn-done" : ""}" data-p2-rev="${qKey}">${revealed ? "Ẩn đáp án" : `${ic("actions/check.png", "ic-sm", 15)}Đáp án`}</button>
                  <button type="button" class="btn btn-sm ${explained ? "btn-primary" : ""}" data-p2-exp="${qKey}">${explained ? "Ẩn giải thích" : "Giải thích"}</button>
                </div>

                ${
                  g
                    ? `<div class="grader-box ${g.score === 0.5 ? "done" : g.score > 0 ? "warn" : "err"}">
                        <div><strong>Điểm câu này: ${g.score.toFixed(2)} / 0.50đ</strong> — ${esc(g.note)}</div>
                        ${g.matched.length ? `<div style="margin-top:4px;font-size:0.82rem;">${ic("actions/check.png", "ic-sm", 15)}Từ khóa đạt: ${g.matched.map((k) => `<span class="badge badge-done">${esc(k)}</span>`).join(" ")}</div>` : ""}
                        ${g.missing.length ? `<div style="margin-top:4px;font-size:0.82rem;">Từ khóa gợi ý thêm: ${g.missing.map((k) => `<span class="badge">${esc(k)}</span>`).join(" ")}</div>` : ""}
                      </div>`
                    : ""
                }

                ${
                  hinted
                    ? `<div class="hint-box">
                        <div><strong>Từ khóa cần dò:</strong> ${(q.keywords || []).map((k) => `<span class="kw-pill">${esc(k)}</span>`).join(" ")}</div>
                        <div style="margin-top:6px;"><strong>Khuôn cắt-dán:</strong> <code>${esc(q.formulaTip || "")}</code></div>
                        <div style="margin-top:6px;font-size:0.86rem;"><strong>Câu dẫn chứng (đã bôi vàng ở trên):</strong> <em>"${esc(q.evidence)}"</em></div>
                      </div>`
                    : ""
                }

                ${
                  revealed
                    ? `<div class="answer-reveal">
                        <div><strong>Đáp án (theo bài đọc):</strong><br/>${esc(q.easyAnswer)}</div>
                        ${q.easyAnswer !== q.answer ? `<div style="margin-top:6px;font-size:0.84rem;color:var(--ink-secondary);"><strong>Tham khảo Cambridge:</strong> ${esc(q.answer)}</div>` : ""}
                      </div>`
                    : ""
                }

                ${
                  explained
                    ? `<div class="explain-box"><strong>${ic("actions/book.png", "ic-sm", 15)}Phân tích &amp; Giải thích đơn giản:</strong><br/>${esc(q.explainVi)}</div>`
                    : ""
                }
              </div>
            `;
          })
          .join("")}

        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px;">
          <button type="button" class="btn btn-primary" id="p2-grade-unit">🎯 Chấm toàn bài đọc này (${maxUnitScore.toFixed(2)}đ)</button>
          ${p2.unitChecked[unit.id] ? `<span class="badge badge-done" style="font-size:0.95rem;">Tổng điểm bài này: ${unitTotal.toFixed(2)} / ${maxUnitScore.toFixed(2)}đ</span>` : ""}
        </div>
      `;
    }

    function renderExamMode() {
      const pool = buildAllExamPool();
      const ex = pool[p2.examIdx % pool.length];
      const m = Math.floor(p2.examTimerSec / 60);
      const sec = p2.examTimerSec % 60;
      const clock = `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
      let total = 0;
      ex.questions.forEach((q) => {
        const g = p2.examGraded[q.num];
        if (g) total += g.score;
      });

      return `
        <div class="exam-timer-bar">
          <div><strong>Thi Thử Part II (${esc(ex.title)})</strong> · <span class="badge">Kho ${pool.length} bài đọc (∞)</span></div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <span class="timer-clock" id="p2-exam-clock">${clock}</span>
            <button type="button" class="btn btn-sm" id="p2-ex-timer">${p2.examTimerRunning ? "Tạm dừng" : "Bấm giờ 25p"}</button>
            <button type="button" class="btn btn-sm btn-primary" id="p2-ex-next">${ic("actions/shuffle.png", "ic-sm", 15)}Đổi bài đọc khác</button>
          </div>
        </div>
        <div class="passage-box">${esc(ex.passage)}</div>
        ${ex.questions
          .map((q) => {
            const g = p2.examGraded[q.num];
            const tfVal = p2.examTf[q.num] || "";
            return `
              <div class="q-block">
                <div style="margin-bottom:6px;"><strong>Question ${q.num}:</strong> ${esc(q.prompt)}</div>
                ${
                  q.isTF
                    ? `<div style="display:flex;gap:8px;margin-bottom:6px;">
                        <button type="button" class="btn btn-sm ${tfVal === "TRUE" ? "btn-primary" : ""}" data-p2-ex-tf="${q.num}" data-val="TRUE">TRUE</button>
                        <button type="button" class="btn btn-sm ${tfVal === "FALSE" ? "btn-primary" : ""}" data-p2-ex-tf="${q.num}" data-val="FALSE">FALSE</button>
                      </div>`
                    : ""
                }
                <textarea class="textarea" rows="2" data-p2-ex-ans="${q.num}" placeholder="Nhập câu trả lời...">${esc(p2.examUser[q.num] || "")}</textarea>
                ${
                  g
                    ? `<div class="grader-box ${g.score === 0.5 ? "done" : g.score > 0 ? "warn" : "err"}">
                        <strong>${g.score.toFixed(2)} / 0.50đ</strong> — ${esc(g.note)}
                        <div style="margin-top:4px;"><strong>Đáp án Cắt-Dán:</strong> ${esc(q.easyAnswer || q.answer)}</div>
                      </div>`
                    : ""
                }
              </div>
            `;
          })
          .join("")}
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="p2-ex-check">Chấm điểm Part II</button>
          ${p2.examChecked ? `<span class="badge badge-done" style="font-size:0.95rem;">Kết quả: ${total.toFixed(2)} / ${(ex.questions.length * 0.5).toFixed(2)}đ</span>` : ""}
        </div>
      `;
    }

    function renderTfMode() {
      if (!p2.tfItems.length) initTfDrill();
      if (p2.tfIdx >= p2.tfItems.length) {
        return `
          <div class="card" style="text-align:center;">
            <h3 style="margin-top:0;">Hoàn thành Luyện Bẫy True / False → Explain!</h3>
            <p style="font-size:1.3rem;font-weight:700;color:var(--accent);">${p2.tfScore.toFixed(2)} / ${(p2.tfItems.length * 0.5).toFixed(2)}đ</p>
            <button type="button" class="btn btn-primary" id="p2-tf-restart">Luyện lại vòng mới</button>
          </div>
        `;
      }
      const item = p2.tfItems[p2.tfIdx];
      const q = item.q;
      const g = p2.tfChecked ? gradeAnswer(q, p2.tfUserReason, p2.tfUserChoice) : null;

      return `
        <div style="max-width:780px;margin:0 auto;">
          <div style="display:flex;justify-content:space-between;margin-bottom:10px;">
            <span class="badge">Câu T/F ${p2.tfIdx + 1} / ${p2.tfItems.length} · ${esc(item.unitTitle.split(":")[0])}</span>
            <span class="badge badge-done">Điểm tích lũy: ${p2.tfScore.toFixed(2)}đ</span>
          </div>
          <div class="passage-box">${esc(item.passage)}</div>
          <div class="q-block">
            <p style="font-weight:700;margin-top:0;">True or False? Explain: ${esc(q.prompt)}</p>
            <div style="display:flex;gap:8px;margin-bottom:8px;">
              <button type="button" class="btn btn-sm ${p2.tfUserChoice === "TRUE" ? "btn-primary" : ""}" data-p2-tfd-pick="TRUE" ${p2.tfChecked ? "disabled" : ""}>TRUE</button>
              <button type="button" class="btn btn-sm ${p2.tfUserChoice === "FALSE" ? "btn-primary" : ""}" data-p2-tfd-pick="FALSE" ${p2.tfChecked ? "disabled" : ""}>FALSE</button>
            </div>
            <textarea class="textarea" rows="2" id="p2-tfd-reason" placeholder="Chép nguyên câu chứng minh trong đoạn văn trên..." ${p2.tfChecked ? "disabled" : ""}>${esc(p2.tfUserReason)}</textarea>
            <div style="margin-top:10px;display:flex;gap:8px;">
              <button type="button" class="btn btn-primary" id="p2-tfd-check" ${p2.tfChecked ? "disabled" : ""}>Kiểm tra (+0.50đ)</button>
              ${p2.tfChecked ? `<button type="button" class="btn" id="p2-tfd-next">Câu tiếp theo →</button>` : ""}
            </div>
            ${
              g
                ? `<div class="grader-box ${g.score === 0.5 ? "done" : g.score > 0 ? "warn" : "err"}">
                    <strong>${g.score.toFixed(2)} / 0.50đ</strong> — ${esc(g.note)}
                    <div style="margin-top:6px;"><strong>${ic("actions/star.png", "ic-sm", 15)}Đáp án Cắt-Dán chuẩn:</strong> ${esc(q.easyAnswer)}</div>
                    <div style="margin-top:4px;font-size:0.85rem;">${esc(q.explainVi)}</div>
                  </div>`
                : ""
            }
          </div>
        </div>
      `;
    }

    function renderPlcMode() {
      return `
        <h3 style="margin-top:0;">5 Khuôn Cắt-Dán Từ Bài Đọc (Không cần tự viết ngữ pháp)</h3>
        <div class="table-wrap" style="margin-bottom:18px;">
          <table>
            <thead><tr><th style="width:24%;">Dạng câu hỏi</th><th>Khuôn trả lời cố định</th></tr></thead>
            <tbody>
              ${D.part2.cutPasteFormulas
                .map((f) => `<tr><td><strong>${esc(f.type)}</strong></td><td><code>${esc(f.template)}</code></td></tr>`)
                .join("")}
            </tbody>
          </table>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3 style="margin:0;">Ma trận 16 ô Product Life Cycle</h3>
          <button type="button" class="btn btn-sm ${p2.plcQuizMode ? "btn-primary" : ""}" id="p2-plc-toggle">
            ${p2.plcQuizMode ? "Đang ở chế độ Tự kiểm tra" : "Chuyển sang Tự kiểm tra"}
          </button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Giai đoạn</th><th>Sales</th><th>Costs</th><th>Prices</th><th>Promotion</th></tr></thead>
            <tbody>
              ${D.part2.plcMatrix
                .map((row, idx) => {
                  if (!p2.plcQuizMode) {
                    return `<tr><td><strong>${esc(row.stage)}</strong></td><td>${esc(row.sales)}</td><td>${esc(row.costs)}</td><td>${esc(row.prices)}</td><td>${esc(row.promotion)}</td></tr>`;
                  }
                  return `<tr><td><strong>${esc(row.stage)}</strong></td>${["sales", "costs", "prices", "promotion"]
                    .map((col) => {
                      const key = `${idx}-${col}`;
                      const rev = !!p2.plcAnswers[key];
                      return `<td><button type="button" class="btn btn-sm" data-p2-plc="${key}">${rev ? esc(row[col]) : "Bấm để xem"}</button></td>`;
                    })
                    .join("")}</tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    function render() {
      let body = "";
      if (p2.sub === "practice") body = renderPracticeMode();
      else if (p2.sub === "exam") body = renderExamMode();
      else if (p2.sub === "tf") body = renderTfMode();
      else if (p2.sub === "plc") body = renderPlcMode();

      return `
        <div class="section-header">
          <div class="section-title-wrap">
            <img class="spot-hero" width="74" height="56" src="assets/spots/reading.png" alt="" />
            <h1 class="section-title">Part II · Reading (3.0đ)</h1>
          </div>
        </div>
        ${renderTopBar()}
        <div class="card">
          <div class="sub-tabs">
            <button type="button" class="sub-tab ${p2.sub === "practice" ? "active" : ""}" data-p2sub="practice">${ic("nav/part2.png", "ic-sm", 15)}9 Bài đọc</button>
            <button type="button" class="sub-tab ${p2.sub === "exam" ? "active" : ""}" data-p2sub="exam">${ic("nav/mock.png", "ic-sm", 15)}Thi thử</button>
            <button type="button" class="sub-tab ${p2.sub === "tf" ? "active" : ""}" data-p2sub="tf">${ic("themes/true_false.png", "ic-sm", 15)}True / False</button>
            <button type="button" class="sub-tab ${p2.sub === "plc" ? "active" : ""}" data-p2sub="plc">${ic("themes/plc_matrix.png", "ic-sm", 15)}Khuôn &amp; PLC</button>
          </div>
          ${body}
        </div>
      `;
    }

    function handleClick(t, reRender) {
      if (t.matches("[data-p2sub]")) {
        p2.sub = t.dataset.p2sub;
        reRender();
        return true;
      }
      if (t.matches("[data-p2-unit]")) {
        p2.sub = "practice";
        p2.unitIdx = Number(t.dataset.p2Unit);
        p2.activeEvidence = null;
        reRender();
        return true;
      }
      if (t.id === "p2-pin-passage") {
        p2.pinPassage = !p2.pinPassage;
        reRender();
        return true;
      }
      if (t.id === "p2-toggle-bilingual") {
        p2.showBilingual = !p2.showBilingual;
        reRender();
        return true;
      }
      if (t.id === "p2-clear-ev") {
        p2.activeEvidence = null;
        reRender();
        return true;
      }
      if (t.matches("[data-p2-tf]")) {
        p2.tfPick[t.dataset.p2Tf] = t.dataset.val;
        reRender();
        return true;
      }
      if (t.matches("[data-p2-hint]")) {
        const k = t.dataset.p2Hint;
        const next = !p2.hintOpen[k];
        p2.hintOpen[k] = next;
        const unit = D.part2.readingUnits[p2.unitIdx];
        const qNum = Number(k.split("-q")[1]);
        const qObj = unit?.questions.find((q) => q.num === qNum);
        if (next && unit && qObj?.evidence) {
          p2.activeEvidence = { unitId: unit.id, qNum, sentence: qObj.evidence };
        } else if (!next && p2.activeEvidence?.qNum === qNum) {
          p2.activeEvidence = null;
        }
        reRender();
        if (next) document.getElementById("p2-passage-box")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return true;
      }
      if (t.matches("[data-p2-rev]")) {
        const k = t.dataset.p2Rev;
        p2.revOpen[k] = !p2.revOpen[k];
        reRender();
        return true;
      }
      if (t.matches("[data-p2-exp]")) {
        const k = t.dataset.p2Exp;
        p2.expOpen[k] = !p2.expOpen[k];
        reRender();
        return true;
      }
      if (t.matches("[data-p2-done]")) {
        const k = t.dataset.p2Done;
        const s = getState();
        s.readingDone[k] = !s.readingDone[k];
        saveState();
        reRender();
        return true;
      }
      if (t.matches("[data-p2-grade]")) {
        const k = t.dataset.p2Grade;
        if (p2.graded[k]) {
          delete p2.graded[k];
          reRender();
          return true;
        }
        const unit = D.part2.readingUnits[p2.unitIdx];
        const qNum = Number(k.split("-q")[1]);
        const qObj = unit?.questions.find((q) => q.num === qNum);
        if (qObj) {
          const res = gradeAnswer(qObj, p2.userAns[k], p2.tfPick[k]);
          p2.graded[k] = res;
          if (res.score === 0.5) {
            getState().readingDone[k] = true;
            saveState();
          }
          reRender();
        }
        return true;
      }
      if (t.id === "p2-grade-unit") {
        const unit = D.part2.readingUnits[p2.unitIdx];
        unit.questions.forEach((q) => {
          const k = `${unit.id}-q${q.num}`;
          const res = gradeAnswer(q, p2.userAns[k], p2.tfPick[k]);
          p2.graded[k] = res;
          if (res.score === 0.5) getState().readingDone[k] = true;
        });
        p2.unitChecked[unit.id] = true;
        saveState();
        reRender();
        return true;
      }

      // Exam Mode
      if (t.id === "p2-ex-next") {
        const pool = buildAllExamPool();
        p2.examIdx = (p2.examIdx + 1) % pool.length;
        p2.examUser = {};
        p2.examTf = {};
        p2.examGraded = {};
        p2.examChecked = false;
        p2.examTimerSec = 25 * 60;
        clearInterval(p2.examTimerId);
        p2.examTimerRunning = false;
        reRender();
        return true;
      }
      if (t.id === "p2-ex-timer") {
        if (p2.examTimerRunning) {
          clearInterval(p2.examTimerId);
          p2.examTimerRunning = false;
        } else {
          p2.examTimerRunning = true;
          p2.examTimerId = setInterval(() => {
            if (p2.examTimerSec > 0) {
              p2.examTimerSec--;
              const el = document.getElementById("p2-exam-clock");
              if (el) {
                const m = Math.floor(p2.examTimerSec / 60);
                const s = p2.examTimerSec % 60;
                el.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
              }
            } else {
              clearInterval(p2.examTimerId);
              p2.examTimerRunning = false;
              showToast("Hết 25 phút làm Part II!");
            }
          }, 1000);
        }
        reRender();
        return true;
      }
      if (t.matches("[data-p2-ex-tf]")) {
        p2.examTf[Number(t.dataset.p2ExTf)] = t.dataset.val;
        reRender();
        return true;
      }
      if (t.id === "p2-ex-check") {
        const pool = buildAllExamPool();
        const ex = pool[p2.examIdx % pool.length];
        ex.questions.forEach((q) => {
          p2.examGraded[q.num] = gradeAnswer(q, p2.examUser[q.num], p2.examTf[q.num]);
        });
        p2.examChecked = true;
        clearInterval(p2.examTimerId);
        p2.examTimerRunning = false;
        reRender();
        return true;
      }

      // True/False Drill
      if (t.matches("[data-p2-tfd-pick]")) {
        p2.tfUserChoice = t.dataset.p2TfdPick;
        reRender();
        return true;
      }
      if (t.id === "p2-tfd-check") {
        const item = p2.tfItems[p2.tfIdx];
        const res = gradeAnswer(item.q, p2.tfUserReason, p2.tfUserChoice);
        p2.tfScore += res.score;
        p2.tfChecked = true;
        reRender();
        return true;
      }
      if (t.id === "p2-tfd-next") {
        p2.tfIdx++;
        p2.tfUserChoice = "";
        p2.tfUserReason = "";
        p2.tfChecked = false;
        reRender();
        return true;
      }
      if (t.id === "p2-tf-restart") {
        initTfDrill();
        reRender();
        return true;
      }

      // PLC
      if (t.id === "p2-plc-toggle") {
        p2.plcQuizMode = !p2.plcQuizMode;
        p2.plcAnswers = {};
        reRender();
        return true;
      }
      if (t.matches("[data-p2-plc]")) {
        const k = t.dataset.p2Plc;
        p2.plcAnswers[k] = !p2.plcAnswers[k];
        reRender();
        return true;
      }

      return false;
    }

    function handleInput(t) {
      if (t.matches("[data-p2-ans]")) {
        p2.userAns[t.dataset.p2Ans] = t.value;
        return true;
      }
      if (t.matches("[data-p2-ex-ans]")) {
        p2.examUser[Number(t.dataset.p2ExAns)] = t.value;
        return true;
      }
      if (t.id === "p2-tfd-reason") {
        p2.tfUserReason = t.value;
        return true;
      }
      return false;
    }

    return { render, handleClick, handleInput };
  }

  window.Part2Master = { create: createPart2Master };
})();
