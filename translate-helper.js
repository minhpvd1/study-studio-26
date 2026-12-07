(() => {
  "use strict";

  const CACHE_KEY = "takd_vi_cache_v1";
  let cache = {};
  try {
    cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}") || {};
  } catch {
    cache = {};
  }

  function saveCache() {
    try {
      const keys = Object.keys(cache);
      if (keys.length > 600) {
        keys.slice(0, keys.length - 500).forEach((k) => delete cache[k]);
      }
      localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    } catch {
      // Ignore quota errors
    }
  }

  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function lookupGlossary(rawText) {
    const D = window.TAKD_DATA;
    if (!D || !D.vocab) return null;
    const norm = rawText.trim().toLowerCase().replace(/^[0-9a-d]+\.\s*/i, "");
    if (!norm) return null;
    for (const v of D.vocab) {
      if (v.term.toLowerCase() === norm || v.definition.toLowerCase() === norm) {
        return {
          vi: `${v.vi} — ${v.definition}`,
          keyword: v.keyword && v.keyword !== "collocation" ? v.keyword : "",
        };
      }
    }
    return null;
  }

  async function translateChunk(text) {
    const key = text.trim();
    if (!key) return "";
    if (cache[key]) return cache[key];

    try {
      const url =
        "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=" +
        encodeURIComponent(key);
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && Array.isArray(data[0])) {
          const translated = data[0].map((seg) => (seg && seg[0] ? seg[0] : "")).join("").trim();
          if (translated) {
            cache[key] = translated;
            saveCache();
            return translated;
          }
        }
      }
    } catch {
      // Fall through
    }

    try {
      const url2 =
        "https://api.mymemory.translated.net/get?q=" +
        encodeURIComponent(key.slice(0, 480)) +
        "&langpair=en|vi";
      const res2 = await fetch(url2);
      if (res2.ok) {
        const data2 = await res2.json();
        const txt = data2?.responseData?.translatedText;
        if (txt) {
          cache[key] = txt;
          saveCache();
          return txt;
        }
      }
    } catch {
      // Ignore
    }

    return "";
  }

  async function translateText(text) {
    const clean = text.trim().replace(/\s+/g, " ");
    if (!clean) return { vi: "", glossary: null };

    const glossary = lookupGlossary(clean);
    if (cache[clean]) {
      return { vi: cache[clean], glossary };
    }

    if (clean.length <= 450) {
      const vi = await translateChunk(clean);
      return { vi: vi || (glossary ? glossary.vi : ""), glossary };
    }

    const sentences = clean.match(/[^.!?]+[.!?]*/g) || [clean];
    const chunks = [];
    let buf = "";
    for (const s of sentences) {
      if ((buf + " " + s).trim().length > 420 && buf) {
        chunks.push(buf.trim());
        buf = s;
      } else {
        buf = (buf + " " + s).trim();
      }
    }
    if (buf) chunks.push(buf.trim());

    const parts = await Promise.all(chunks.map((c) => translateChunk(c)));
    const combined = parts.filter(Boolean).join(" ");
    if (combined) {
      cache[clean] = combined;
      saveCache();
    }
    return { vi: combined || (glossary ? glossary.vi : ""), glossary };
  }

  function speakText(text) {
    if (!("speechSynthesis" in window) || !text) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = 0.92;
    window.speechSynthesis.speak(u);
  }

  const selPop = document.createElement("div");
  selPop.className = "vi-sel-popover";
  selPop.hidden = true;
  document.body.appendChild(selPop);

  let lastSelText = "";
  let selTimer = null;

  document.addEventListener("mouseup", (e) => {
    if (e.target.closest(".vi-sel-popover, input, textarea, select, button")) return;
    clearTimeout(selTimer);
    selTimer = setTimeout(async () => {
      const selObj = window.getSelection();
      const txt = selObj ? selObj.toString().trim() : "";
      if (txt.length < 2 || txt.length > 1500 || !selObj.rangeCount) {
        selPop.hidden = true;
        return;
      }
      const range = selObj.getRangeAt(0);
      const container = range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
      if (!container || !container.closest("#app-main")) {
        selPop.hidden = true;
        return;
      }

      const rect = range.getBoundingClientRect();
      lastSelText = txt;
      selPop.style.top = `${Math.max(12, rect.bottom + window.scrollY + 8)}px`;
      selPop.style.left = `${Math.min(window.innerWidth - 365, Math.max(12, rect.left + window.scrollX))}px`;
      selPop.innerHTML = `
        <div class="vi-trans-head">
          <span>🇻🇳 Dịch tự động</span>
          <div class="vi-trans-actions">
            <button type="button" class="vi-mini-btn" id="vi-pop-speak">🔊 Nghe</button>
            <button type="button" class="vi-mini-btn" id="vi-pop-close">×</button>
          </div>
        </div>
        <div class="vi-trans-body">Đang dịch...</div>
      `;
      selPop.hidden = false;

      const body = selPop.querySelector(".vi-trans-body");
      const { vi, glossary } = await translateText(txt);
      if (lastSelText !== txt) return; // Selection changed while fetching
      if (!vi && !glossary) {
        body.innerHTML = `<span style="color:var(--error);">Chưa dịch được (kiểm tra kết nối mạng).</span>`;
        return;
      }
      let html = "";
      if (vi) html += `<div>${esc(vi)}</div>`;
      if (glossary && glossary.keyword) {
        html += `<div style="margin-top:4px;font-size:0.82rem;">Từ khóa 2 giây: <span class="kw-pill">${esc(glossary.keyword)}</span></div>`;
      }
      body.innerHTML = html;
    }, 45);
  });

  document.addEventListener("click", (e) => {
    if (e.target.id === "vi-pop-close") {
      selPop.hidden = true;
      return;
    }
    if (e.target.id === "vi-pop-speak") {
      speakText(lastSelText);
      return;
    }
    if (!selPop.hidden && !selPop.contains(e.target)) {
      const txt = window.getSelection()?.toString().trim() || "";
      if (txt.length < 2) selPop.hidden = true;
    }
  });
})();
