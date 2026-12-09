(() => {
  "use strict";

  const UNITS_ORDER = [12, 11, 13, 5, 1, 4, 7, 8, 9, 10];
  const BOX_INTERVALS_MS = [0, 10 * 60e3, 6 * 3600e3, 24 * 3600e3, 3 * 86400e3, 7 * 86400e3];
  const FLAGGED_BATCH_OPTIONS = [2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 0];

  function createPart1Master(D, getState, saveState, helpers) {
    const { esc, shuffle, speakEn, addWrongItem, removeWrongItem, showToast } = helpers;
    const ic = (path, cls = "ic-sm", w = 15) =>
      `<img class="${cls}" width="${w}" height="${w}" src="assets/${path}" alt="" />`;

    const p1 = {
      sub: "exam", // exam | matchup | gaps | abcd | duel | wrong
      showTopDash: false,
      scope: "all", // all | marketing | management | production | due | 12 | 11 | ...
      count: 10,
      difficulty: "standard", // standard | trap
      includeExtended: false, // false = chi lay tu cot loi trong sach (9 Units)

      // 1. Exam 3.0đ unlimited & Full 23-Exam Pack & Custom Designer
      examMode: "pack", // pack | custom | random
      examPackIdx: 0,
      examPackCache: null,
      examCustomCfg: {
        muCount: 5,
        partBType: "both", // gaps | abcd | both | none
        bCount: 6,
        bSource: "all", // all | official | trap | core | flagged
        units: [],
        difficulty: "standard",
        minutes: 15,
      },
      examCustomLoaded: false,
      examData: null,
      examMuAns: {},
      examBAns: {},
      examChecked: false,
      examTimerSec: 15 * 60,
      examTimerRunning: false,
      examTimerId: null,

      // 2. Match-up
      muMode: "smart", // smart | orig | gen | arena
      muOrigIdx: 0,
      muOrigShuffled: {},
      muOrigRoundState: {},
      muFlaggedData: null,
      muFlaggedBatches: [],
      muFlaggedBatchIdx: 0,
      muFlaggedChunkSize: 5,
      muListFilter: "all", // all | flagged | unflagged
      muListQuery: "",
      muGenData: null,
      muSmartData: null,
      muSmartFilter: "all", // all | wrong | flagged
      muLastSmartIds: [],
      muAnchor: false,
      muPreviewOpen: false,
      muAns: {},
      muChecked: false,
      muInstant: false,
      muGraded: {},
      muAnalyzed: {},
      arenaPairs: [],
      arenaTerms: [],
      arenaDefs: [],
      arenaPickTerm: null,
      arenaPickDef: null,
      arenaMatched: {},
      arenaWrongPair: null,
      arenaCombo: 0,
      arenaErrors: 0,
      arenaSec: 0,
      arenaTimerId: null,

      // 3. Gaps
      gapMode: "orig", // orig | gen
      gapOrigIdx: 0,
      gapGenData: null,
      gapAns: {},
      gapChecked: false,
      activeGapNum: null,

      // 4. ABCD
      abcdMode: "funnel120", // funnel120 | orig | gen
      abcdDir: "def2term", // def2term | term2def | kw2term
      abcdView: "list", // list | rapid
      abcdGenItems: [],
      abcdAns: {},
      abcdChecked: false,
      rapidIdx: 0,
      rapidPicked: null,
      rapidScore: 0,

      // 4b. Anti-Rote 120-Term Funnel (4 options)
      f120Filter: "all", // all | wrong | flagged
      f120Dir: "def2term", // def2term | term2def
      f120Anchor: true,
      f120Auto: true,
      f120AutoTimer: null,
      f120Cur: null,
      f120Picked: null,
      f120LastId: null,

      // 5. Trap Duel
      duelItems: [],
      duelIdx: 0,
      duelPicked: null,
      duelScore: 0,

      // 6. Typing
      typeItems: [],
      typeIdx: 0,
      typeInput: "",
      typeHintLen: 0,
      typeChecked: false,
      typeCorrect: false,
      typeScore: 0,
    };

    function ensureStats() {
      const s = getState();
      if (!s.srs) s.srs = {};
      if (!s.part1Stats) {
        s.part1Stats = { attempts: 0, totalAnswered: 0, totalCorrect: 0, streak: 0, bestStreak: 0, history: [] };
      }
      return s;
    }

    function recordTermResult(vocabId, isCorrect) {
      const s = ensureStats();
      const now = Date.now();
      const cur = s.srs[vocabId] || { right: 0, wrong: 0, box: 0, dueAt: 0 };
      if (isCorrect) {
        cur.right++;
        cur.box = Math.min(5, cur.box + 1);
        cur.dueAt = now + BOX_INTERVALS_MS[cur.box];
        s.part1Stats.totalCorrect++;
        s.part1Stats.streak++;
        if (s.part1Stats.streak > s.part1Stats.bestStreak) s.part1Stats.bestStreak = s.part1Stats.streak;
        if (cur.box >= 2) s.vocabMastered[vocabId] = true;
      } else {
        cur.wrong++;
        cur.box = Math.max(0, cur.box - 1);
        cur.dueAt = now + BOX_INTERVALS_MS[0];
        s.part1Stats.streak = 0;
      }
      s.part1Stats.totalAnswered++;
      s.srs[vocabId] = cur;
      saveState();
    }

    function recordGenericStat(isCorrect) {
      const s = ensureStats();
      s.part1Stats.totalAnswered++;
      if (isCorrect) {
        s.part1Stats.totalCorrect++;
        s.part1Stats.streak++;
        if (s.part1Stats.streak > s.part1Stats.bestStreak) s.part1Stats.bestStreak = s.part1Stats.streak;
      } else {
        s.part1Stats.streak = 0;
      }
      saveState();
    }

    function getScopedPool() {
      const s = ensureStats();
      const now = Date.now();
      let pool = D.vocab.filter((v) => v.keyword !== "collocation");
      if (!p1.includeExtended && p1.scope !== "10") {
        pool = pool.filter((v) => v.coreBook === true);
      }
      if (p1.scope === "marketing") pool = pool.filter((v) => v.group === "marketing");
      else if (p1.scope === "management") pool = pool.filter((v) => v.group === "management");
      else if (p1.scope === "production") pool = pool.filter((v) => v.group === "production");
      else if (p1.scope === "due") {
        const due = pool.filter((v) => {
          const rec = s.srs[v.id];
          return !rec || rec.box <= 1 || rec.dueAt <= now;
        });
        if (due.length >= 4) pool = due;
      } else if (/^\d+$/.test(p1.scope)) {
        const u = Number(p1.scope);
        const sub = pool.filter((v) => v.unit === u);
        if (sub.length) pool = sub;
      }
      return pool;
    }

    function pickTermsWeighted(n) {
      const pool = getScopedPool();
      if (p1.scope === "all" && n >= 5) {
        const mkt = shuffle(pool.filter((v) => v.group === "marketing"));
        const other = shuffle(pool.filter((v) => v.group !== "marketing"));
        const mktCount = Math.max(1, Math.round(n * 0.35));
        const picked = [...mkt.slice(0, mktCount), ...other.slice(0, n - mktCount)];
        if (picked.length < n) {
          const ids = new Set(picked.map((x) => x.id));
          picked.push(...shuffle(pool.filter((x) => !ids.has(x.id))).slice(0, n - picked.length));
        }
        return shuffle(picked).slice(0, n);
      }
      const res = [];
      while (res.length < n) {
        res.push(...shuffle(pool));
      }
      return res.slice(0, n);
    }

    function pickDistractors(target, allPool, count = 3) {
      const chosen = [];
      const usedIds = new Set([target.id]);
      if (p1.difficulty === "trap" && target.confusableWith?.length) {
        const trapPool = allPool.filter(
          (x) => !usedIds.has(x.id) && target.confusableWith.some((cw) => x.term.toLowerCase().includes(cw.toLowerCase()))
        );
        for (const tp of shuffle(trapPool)) {
          if (chosen.length < count) {
            chosen.push(tp);
            usedIds.add(tp.id);
          }
        }
      }
      const sameUnit = shuffle(allPool.filter((x) => !usedIds.has(x.id) && x.unit === target.unit));
      for (const su of sameUnit) {
        if (chosen.length < count) {
          chosen.push(su);
          usedIds.add(su.id);
        }
      }
      const rest = shuffle(allPool.filter((x) => !usedIds.has(x.id)));
      for (const r of rest) {
        if (chosen.length < count) {
          chosen.push(r);
          usedIds.add(r.id);
        }
      }
      return chosen;
    }

    // --- GENERATORS ---
    function generateExam30() {
      const terms = pickTermsWeighted(10);
      const muTerms = terms.slice(0, 5);
      const letters = ["A", "B", "C", "D", "E"];
      const shuffledDefs = shuffle(muTerms.map((t) => ({ id: t.id, text: t.definition })));
      const defMap = {};
      shuffledDefs.forEach((d, idx) => {
        defMap[d.id] = letters[idx];
      });
      const matchup = {
        items: muTerms.map((t, idx) => ({ num: idx + 1, term: t.term, vocabId: t.id, unit: t.unit, bookPage: t.bookPage, keyword: t.keyword, vi: t.vi, answer: defMap[t.id] })),
        definitions: shuffledDefs.map((d, idx) => ({ letter: letters[idx], text: d.text })),
      };

      const partBType = Math.random() < 0.5 ? "gaps" : "abcd";
      const bTerms = terms.slice(5, 10);
      let wordBox = [];
      let gapItems = [];
      let abcdItems = [];

      if (partBType === "gaps") {
        const extra = p1.difficulty === "trap" ? pickDistractors(bTerms[0], D.vocab, 2).map((x) => x.term) : [];
        wordBox = shuffle([...bTerms.map((t) => t.term), ...extra]);
        gapItems = bTerms.map((t, idx) => ({
          num: idx + 6,
          vocabId: t.id,
          prompt: t.clozePrompt,
          answer: t.term,
          keyword: t.keyword,
          vi: t.vi,
        }));
      } else {
        const allPool = D.vocab.filter((v) => v.keyword !== "collocation");
        abcdItems = bTerms.map((t, idx) => {
          const opts = shuffle([t, ...pickDistractors(t, allPool, 3)]);
          const optLetters = ["A", "B", "C", "D"];
          const options = {};
          let ans = "A";
          opts.forEach((o, i) => {
            options[optLetters[i]] = o.term;
            if (o.id === t.id) ans = optLetters[i];
          });
          return { num: idx + 6, vocabId: t.id, question: t.definition, options, answer: ans, keyword: t.keyword, vi: t.vi };
        });
      }

      p1.examData = { matchup, partBType, wordBox, gapItems, abcdItems };
      p1.examMuAns = {};
      p1.examBAns = {};
      p1.examChecked = false;
      p1.examTimerSec = 15 * 60;
      clearInterval(p1.examTimerId);
      p1.examTimerRunning = false;
    }

    function ensureExamPackState() {
      const s = getState();
      if (!s.exam30Pack || typeof s.exam30Pack !== "object") s.exam30Pack = {};
      return s.exam30Pack;
    }

    function buildFullExamPack() {
      if (Array.isArray(p1.examPackCache) && p1.examPackCache.length === 23) return p1.examPackCache;
      const unitRank = new Map(UNITS_ORDER.map((u, idx) => [u, idx]));
      const corePool = D.vocab
        .filter((v) => v.keyword !== "collocation")
        .slice()
        .sort((a, b) => (unitRank.get(a.unit) ?? 99) - (unitRank.get(b.unit) ?? 99) || String(a.id).localeCompare(String(b.id)));

      const officialGaps = D.part1.gapSets.flatMap((g) =>
        g.items.map((it) => ({ ...it, setWordBox: g.wordBox || [] }))
      );
      const officialAbcd = D.part1.abcdItems || [];
      const trapItems = D.part1.trapDuelItems || [];

      const pack = [];
      for (let i = 0; i < 23; i++) {
        const muTerms = corePool.slice(i * 5, i * 5 + 5);
        let tag = "";
        let partBType = "abcd";
        let rawBItems = [];

        if (i < 4) {
          tag = `Gaps gốc (${i * 5 + 1}–${i * 5 + 5}/20)`;
          partBType = "gaps";
          rawBItems = officialGaps.slice(i * 5, i * 5 + 5).map((it) => ({
            kind: "official-gap",
            prompt: it.prompt,
            answer: it.answer,
            setWordBox: it.setWordBox,
            keyword: "",
            vi: "",
          }));
        } else if (i < 8) {
          const off = (i - 4) * 5;
          tag = `ABCD gốc (${off + 1}–${off + 5}/24)`;
          partBType = "abcd";
          rawBItems = officialAbcd.slice(off, off + 5).map((it) => ({
            kind: "official-abcd",
            question: it.question,
            options: it.options,
            answer: it.answer,
            keyword: "",
            vi: "",
          }));
        } else if (i === 8) {
          tag = "ABCD gốc (21–24) + Bẫy 01";
          partBType = "abcd";
          const last4 = officialAbcd.slice(20, 24).map((it) => ({
            kind: "official-abcd",
            question: it.question,
            options: it.options,
            answer: it.answer,
            keyword: "",
            vi: "",
          }));
          rawBItems = [...last4, { kind: "trap", item: trapItems[0] }];
        } else if (i < 13) {
          const tOff = 1 + (i - 9) * 5;
          tag = `Cặp dễ nhầm (${tOff + 1}–${tOff + 5}/21)`;
          partBType = "abcd";
          rawBItems = trapItems.slice(tOff, tOff + 5).map((it) => ({ kind: "trap", item: it }));
        } else {
          const subIdx = i - 13;
          const bOffset = ((i + 11) % 23) * 5;
          const bTerms = corePool.slice(bOffset, bOffset + 5);
          if (subIdx % 2 === 0) {
            tag = `Tổng hợp Cloze · U${bTerms[0]?.unit || ""}`;
            partBType = "gaps";
            rawBItems = bTerms.map((t) => ({ kind: "core-gap", vocab: t }));
          } else {
            tag = `Tổng hợp ABCD · U${bTerms[0]?.unit || ""}`;
            partBType = "abcd";
            rawBItems = bTerms.map((t) => ({ kind: "core-abcd", vocab: t }));
          }
        }

        pack.push({
          idx: i,
          label: `Đề ${String(i + 1).padStart(2, "0")}`,
          tag,
          muTerms,
          partBType,
          rawBItems,
        });
      }
      p1.examPackCache = pack;
      return pack;
    }

    function loadPackExam(idx) {
      const pack = buildFullExamPack();
      const bp = pack[Math.max(0, Math.min(pack.length - 1, Number(idx) || 0))];
      p1.examPackIdx = bp.idx;

      const letters = ["A", "B", "C", "D", "E"];
      const shuffledDefs = shuffle(bp.muTerms.map((t) => ({ id: t.id, text: t.definition })));
      const defMap = {};
      shuffledDefs.forEach((d, i) => {
        defMap[d.id] = letters[i];
      });
      const matchup = {
        items: bp.muTerms.map((t, i) => ({
          num: i + 1,
          term: t.term,
          vocabId: t.id,
          unit: t.unit,
          bookPage: t.bookPage,
          keyword: t.keyword,
          vi: t.vi,
          answer: defMap[t.id],
        })),
        definitions: shuffledDefs.map((d, i) => ({ letter: letters[i], text: d.text })),
      };

      const allCore = D.vocab.filter((v) => v.keyword !== "collocation");
      let wordBox = [];
      let gapItems = [];
      let abcdItems = [];

      if (bp.partBType === "gaps") {
        if (bp.rawBItems[0] && bp.rawBItems[0].kind === "official-gap") {
          const ansList = bp.rawBItems.map((it) => it.answer);
          const extra = p1.difficulty === "trap"
            ? shuffle((bp.rawBItems[0].setWordBox || []).filter((w) => !ansList.includes(w))).slice(0, 2)
            : [];
          wordBox = shuffle([...ansList, ...extra]);
          gapItems = bp.rawBItems.map((it, i) => ({
            num: i + 6,
            vocabId: null,
            prompt: it.prompt,
            answer: it.answer,
            keyword: "",
            vi: "",
          }));
        } else {
          const bTerms = bp.rawBItems.map((it) => it.vocab);
          const extra = p1.difficulty === "trap" ? pickDistractors(bTerms[0], allCore, 2).map((x) => x.term) : [];
          wordBox = shuffle([...bTerms.map((t) => t.term), ...extra]);
          gapItems = bTerms.map((t, i) => ({
            num: i + 6,
            vocabId: t.id,
            prompt: t.clozePrompt,
            answer: t.term,
            keyword: t.keyword,
            vi: t.vi,
          }));
        }
      } else {
        const optLetters = ["A", "B", "C", "D"];
        abcdItems = bp.rawBItems.map((raw, i) => {
          if (raw.kind === "official-abcd") {
            const entries = shuffle(Object.entries(raw.options));
            const options = {};
            let ans = "A";
            entries.forEach(([origKey, text], kIdx) => {
              options[optLetters[kIdx]] = text;
              if (origKey === raw.answer) ans = optLetters[kIdx];
            });
            return {
              num: i + 6,
              vocabId: null,
              question: raw.question,
              options,
              answer: ans,
              keyword: "",
              vi: "",
            };
          }
          if (raw.kind === "trap") {
            const tr = raw.item;
            const usedLower = new Set(tr.options.map((x) => x.toLowerCase()));
            const extraNeed = Math.max(0, 4 - tr.options.length);
            const extraTerms = shuffle(allCore.filter((v) => !usedLower.has(v.term.toLowerCase())))
              .slice(0, extraNeed)
              .map((v) => v.term);
            const mixed = shuffle([...tr.options, ...extraTerms]).slice(0, 4);
            const options = {};
            let ans = "A";
            mixed.forEach((txt, kIdx) => {
              options[optLetters[kIdx]] = txt;
              if (txt === tr.answer) ans = optLetters[kIdx];
            });
            return {
              num: i + 6,
              vocabId: null,
              question: tr.prompt,
              options,
              answer: ans,
              keyword: tr.hint || "",
              vi: tr.pair || "",
            };
          }
          const t = raw.vocab;
          const opts = shuffle([t, ...pickDistractors(t, allCore, 3)]);
          const options = {};
          let ans = "A";
          opts.forEach((o, kIdx) => {
            options[optLetters[kIdx]] = o.term;
            if (o.id === t.id) ans = optLetters[kIdx];
          });
          return {
            num: i + 6,
            vocabId: t.id,
            question: t.definition,
            options,
            answer: ans,
            keyword: t.keyword,
            vi: t.vi,
          };
        });
      }

      p1.examData = { packIdx: bp.idx, packTag: bp.tag, matchup, partBType: bp.partBType, wordBox, gapItems, abcdItems };
      p1.examMuAns = {};
      p1.examBAns = {};
      p1.examChecked = false;
      p1.examTimerSec = 15 * 60;
      clearInterval(p1.examTimerId);
      p1.examTimerRunning = false;
    }

    function getCustomExamCfg() {
      if (!p1.examCustomLoaded) {
        const saved = getState().examCustomCfg;
        if (saved && typeof saved === "object") {
          p1.examCustomCfg = { ...p1.examCustomCfg, ...saved };
        }
        p1.examCustomLoaded = true;
      }
      return p1.examCustomCfg;
    }

    function saveCustomExamCfg() {
      getState().examCustomCfg = { ...p1.examCustomCfg };
      saveState();
    }

    function generateCustomExam() {
      const cfg = getCustomExamCfg();
      const allCore = D.vocab.filter((v) => v.keyword !== "collocation");
      const unitPool = Array.isArray(cfg.units) && cfg.units.length
        ? allCore.filter((v) => cfg.units.includes(v.unit))
        : allCore;
      const activePool = unitPool.length ? unitPool : allCore;
      const flaggedPool = getMuFunnelStats().flaggedList;
      const wrongIds = new Set((getState().wrongBank || []).map((w) => w.id));
      const flaggedOrWrong = activePool.filter(
        (v) => flaggedPool.some((f) => f.id === v.id) || wrongIds.has(`v-${v.id}`) || wrongIds.has(`f120-${v.id}`)
      );

      const pickN = (arr, n) => {
        if (!arr.length || n <= 0) return [];
        const out = [];
        while (out.length < n) out.push(...shuffle(arr));
        return out.slice(0, n);
      };

      const muPool = cfg.bSource === "flagged" && flaggedOrWrong.length >= 2 ? flaggedOrWrong : activePool;
      const muCount = Math.max(0, Math.min(15, Number(cfg.muCount) || 0));
      const muTerms = pickN(muPool, muCount);
      const letters = makeMatchupLetters(muTerms.length);
      const shuffledDefs = shuffle(muTerms.map((t, i) => ({ key: `${t.id}-${i}`, text: t.definition })));
      const defMap = {};
      shuffledDefs.forEach((d, idx) => {
        defMap[d.key] = letters[idx];
      });
      const matchup = {
        items: muTerms.map((t, idx) => ({
          num: idx + 1,
          term: t.term,
          vocabId: t.id,
          unit: t.unit,
          bookPage: t.bookPage,
          keyword: t.keyword,
          vi: t.vi,
          answer: defMap[`${t.id}-${idx}`],
        })),
        definitions: shuffledDefs.map((d, idx) => ({ letter: letters[idx], text: d.text })),
      };

      const bType = cfg.partBType || "both";
      const totalB = bType === "none" ? 0 : Math.max(0, Math.min(24, Number(cfg.bCount) || 0));
      let gapTarget = 0;
      let abcdTarget = 0;
      if (bType === "gaps") gapTarget = totalB;
      else if (bType === "abcd") abcdTarget = totalB;
      else if (bType === "both") {
        gapTarget = Math.ceil(totalB / 2);
        abcdTarget = totalB - gapTarget;
      }

      const officialGaps = D.part1.gapSets.flatMap((g) => g.items.map((it) => ({ ...it, setWordBox: g.wordBox || [] })));
      const officialAbcd = D.part1.abcdItems || [];
      const trapItems = D.part1.trapDuelItems || [];

      let gapItems = [];
      let wordBox = [];
      let nextNum = muTerms.length + 1;

      if (gapTarget > 0) {
        let rawGaps = [];
        if (cfg.bSource === "official") {
          rawGaps = pickN(officialGaps, gapTarget).map((it) => ({
            vocabId: null,
            prompt: it.prompt,
            answer: it.answer,
            keyword: "",
            vi: "",
          }));
        } else if (cfg.bSource === "core" || cfg.bSource === "flagged") {
          const src = cfg.bSource === "flagged" && flaggedOrWrong.length ? flaggedOrWrong : activePool;
          rawGaps = pickN(src, gapTarget).map((t) => ({
            vocabId: t.id,
            prompt: t.clozePrompt,
            answer: t.term,
            keyword: t.keyword,
            vi: t.vi,
          }));
        } else {
          const combinedGaps = [
            ...officialGaps.map((it) => ({ vocabId: null, prompt: it.prompt, answer: it.answer, keyword: "", vi: "" })),
            ...activePool.map((t) => ({ vocabId: t.id, prompt: t.clozePrompt, answer: t.term, keyword: t.keyword, vi: t.vi })),
          ];
          rawGaps = pickN(combinedGaps, gapTarget);
        }
        gapItems = rawGaps.map((it, idx) => ({ ...it, num: nextNum + idx }));
        nextNum += gapItems.length;
        const extra = cfg.difficulty === "trap" ? pickDistractors(activePool[0], allCore, 2).map((x) => x.term) : [];
        wordBox = shuffle([...gapItems.map((g) => g.answer), ...extra]);
      }

      let abcdItems = [];
      if (abcdTarget > 0) {
        const optLetters = ["A", "B", "C", "D"];
        const makeTrapAbcd = (tr) => {
          const usedLower = new Set(tr.options.map((x) => x.toLowerCase()));
          const extraNeed = Math.max(0, 4 - tr.options.length);
          const extraTerms = shuffle(allCore.filter((v) => !usedLower.has(v.term.toLowerCase())))
            .slice(0, extraNeed)
            .map((v) => v.term);
          const mixed = shuffle([...tr.options, ...extraTerms]).slice(0, 4);
          const options = {};
          let ans = "A";
          mixed.forEach((txt, kIdx) => {
            options[optLetters[kIdx]] = txt;
            if (txt === tr.answer) ans = optLetters[kIdx];
          });
          return { vocabId: null, question: tr.prompt, options, answer: ans, keyword: tr.hint || "", vi: tr.pair || "" };
        };
        const makeOfficialAbcd = (raw) => {
          const entries = shuffle(Object.entries(raw.options));
          const options = {};
          let ans = "A";
          entries.forEach(([origKey, text], kIdx) => {
            options[optLetters[kIdx]] = text;
            if (origKey === raw.answer) ans = optLetters[kIdx];
          });
          return { vocabId: null, question: raw.question, options, answer: ans, keyword: "", vi: "" };
        };
        const makeCoreAbcd = (t) => {
          const prevDiff = p1.difficulty;
          p1.difficulty = cfg.difficulty || "standard";
          const opts = shuffle([t, ...pickDistractors(t, allCore, 3)]);
          p1.difficulty = prevDiff;
          const options = {};
          let ans = "A";
          opts.forEach((o, kIdx) => {
            options[optLetters[kIdx]] = o.term;
            if (o.id === t.id) ans = optLetters[kIdx];
          });
          return { vocabId: t.id, question: t.definition, options, answer: ans, keyword: t.keyword, vi: t.vi };
        };

        let rawAbcd = [];
        if (cfg.bSource === "official") {
          rawAbcd = pickN(officialAbcd, abcdTarget).map(makeOfficialAbcd);
        } else if (cfg.bSource === "trap") {
          rawAbcd = pickN(trapItems, abcdTarget).map(makeTrapAbcd);
        } else if (cfg.bSource === "core" || cfg.bSource === "flagged") {
          const src = cfg.bSource === "flagged" && flaggedOrWrong.length ? flaggedOrWrong : activePool;
          rawAbcd = pickN(src, abcdTarget).map(makeCoreAbcd);
        } else {
          const combined = [
            ...officialAbcd.map((r) => () => makeOfficialAbcd(r)),
            ...trapItems.map((r) => () => makeTrapAbcd(r)),
            ...activePool.map((t) => () => makeCoreAbcd(t)),
          ];
          rawAbcd = pickN(combined, abcdTarget).map((fn) => fn());
        }
        abcdItems = rawAbcd.map((it, idx) => ({ ...it, num: nextNum + idx }));
      }

      const unitLabel = Array.isArray(cfg.units) && cfg.units.length ? `U${cfg.units.join(",")}` : "10 Units";
      const totalQ = matchup.items.length + gapItems.length + abcdItems.length;
      p1.examData = {
        isCustom: true,
        customTag: `${unitLabel} · ${totalQ} câu`,
        matchup,
        partBType: bType,
        wordBox,
        gapItems,
        abcdItems,
      };
      p1.examMuAns = {};
      p1.examBAns = {};
      p1.examChecked = false;
      p1.examTimerSec = (Number(cfg.minutes) || 0) * 60;
      clearInterval(p1.examTimerId);
      p1.examTimerRunning = false;
    }

    function getOrigBatchSize() {
      const raw = getState().muOrigBatch;
      if (raw === 0) return 0;
      const n = Number(raw);
      if (Number.isInteger(n) && n >= 2 && n <= 120) return n;
      return 0;
    }

    function setOrigBatchSize(val) {
      const s = getState();
      const n = Number(val);
      s.muOrigBatch = n === 0 ? 0 : Math.max(2, Math.min(120, n || 5));
      saveState();
    }

    function renderOrigBatchSelect(totalItems, selectId = "p1-mu-orig-batch") {
      const cur = getOrigBatchSize();
      const opts = FLAGGED_BATCH_OPTIONS.includes(cur)
        ? FLAGGED_BATCH_OPTIONS
        : [...FLAGGED_BATCH_OPTIONS.filter((x) => x !== 0), cur, 0].sort((a, b) => (a === 0 ? 1 : b === 0 ? -1 : a - b));
      return `
        <select class="select" id="${selectId}" aria-label="Số câu mỗi lần trong 12 bảng" style="width:auto;min-width:110px;padding:4px 10px;font-size:0.86rem;font-weight:600;">
          ${opts
            .map((opt) => {
              const label = opt === 0 ? `Tất cả (${totalItems} câu)` : `${opt} câu / lần`;
              return `<option value="${opt}" ${cur === opt ? "selected" : ""}>${label}</option>`;
            })
            .join("")}
        </select>
      `;
    }

    function buildOrigTableSet(idx, action = "keep") {
      const orig = D.part1.matchupSets[idx];
      if (!orig) return null;
      const defByLetter = new Map(orig.definitions.map((d) => [d.letter, d.text]));
      const batchSetting = getOrigBatchSize();
      const chunkSize = batchSetting === 0 ? orig.items.length : Math.max(2, batchSetting);
      let st = p1.muOrigRoundState[idx];

      if (!st || action === "shuffle" || st.chunkSize !== chunkSize) {
        const indices = orig.items.map((_, i) => i);
        const order = action === "shuffle" ? shuffle(indices) : indices;
        const batches = [];
        for (let i = 0; i < order.length; i += chunkSize) {
          batches.push(order.slice(i, i + chunkSize));
        }
        st = { batches, batchIdx: 0, chunkSize, data: null };
        p1.muOrigRoundState[idx] = st;
      } else if (action === "next") {
        if (st.batchIdx + 1 >= st.batches.length) {
          const order = shuffle(orig.items.map((_, i) => i));
          const batches = [];
          for (let i = 0; i < order.length; i += chunkSize) {
            batches.push(order.slice(i, i + chunkSize));
          }
          st.batches = batches;
          st.batchIdx = 0;
          showToast(`Đã ôn hết vòng ${orig.items.length} câu! Đã trộn vòng mới.`);
        } else {
          st.batchIdx += 1;
        }
      } else if (action === "prev") {
        st.batchIdx = Math.max(0, st.batchIdx - 1);
      }

      const activeIndices = st.batches[st.batchIdx] || [];
      const picked = activeIndices.map((i) => orig.items[i]).filter(Boolean);
      const letters = makeMatchupLetters(picked.length);
      const defs = shuffle(
        picked.map((it, i) => ({
          id: `${idx}-${i}`,
          text: defByLetter.get(it.answer) || "",
        }))
      );
      const map = {};
      defs.forEach((d, i) => {
        map[d.id] = letters[i];
      });

      st.data = {
        ...orig,
        roundIdx: st.batchIdx + 1,
        totalRounds: st.batches.length,
        totalItems: orig.items.length,
        items: picked.map((it, i) => ({
          ...it,
          num: i + 1,
          answer: map[`${idx}-${i}`] || it.answer,
        })),
        definitions: defs.map((d, i) => ({ letter: letters[i], text: d.text })),
      };
      return st.data;
    }

    function buildShuffledOrigSet(idx) {
      return buildOrigTableSet(idx, "shuffle");
    }

    function makeMatchupLetters(count) {
      const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      const out = [];
      for (let i = 0; i < count; i++) {
        if (i < 26) out.push(alpha[i]);
        else out.push(alpha[Math.floor(i / 26) - 1] + alpha[i % 26]);
      }
      return out;
    }

    function getFlaggedBatchSize() {
      const raw = getState().muFlaggedBatch;
      if (raw === 0) return 0;
      const n = Number(raw);
      if (Number.isInteger(n) && n >= 2 && n <= 120) return n;
      return 5;
    }

    function setFlaggedBatchSize(val) {
      const s = getState();
      const n = Number(val);
      s.muFlaggedBatch = n === 0 ? 0 : Math.max(2, Math.min(120, n || 5));
      saveState();
    }

    function renderFlaggedBatchSelect(totalFlagged, selectId = "p1-mu-flagged-batch") {
      const cur = getFlaggedBatchSize();
      const opts = FLAGGED_BATCH_OPTIONS.includes(cur)
        ? FLAGGED_BATCH_OPTIONS
        : [...FLAGGED_BATCH_OPTIONS.filter((x) => x !== 0), cur, 0].sort((a, b) => (a === 0 ? 1 : b === 0 ? -1 : a - b));
      return `
        <select class="select" id="${selectId}" aria-label="Số câu mỗi lần trong Bảng từ đã ghim" style="width:auto;min-width:110px;padding:4px 10px;font-size:0.86rem;font-weight:600;">
          ${opts
            .map((opt) => {
              const label = opt === 0 ? `Tất cả (${totalFlagged} từ)` : `${opt} câu / lần`;
              return `<option value="${opt}" ${cur === opt ? "selected" : ""}>${label}</option>`;
            })
            .join("")}
        </select>
      `;
    }

    function buildFlaggedOrigSet(action = "keep") {
      const flaggedList = getMuFunnelStats().flaggedList;
      if (!flaggedList.length) {
        p1.muFlaggedData = null;
        p1.muFlaggedBatches = [];
        p1.muFlaggedBatchIdx = 0;
        return null;
      }
      const byId = new Map(flaggedList.map((v) => [v.id, v]));
      const batchSetting = getFlaggedBatchSize();
      const chunkSize = batchSetting === 0 ? flaggedList.length : Math.max(2, batchSetting);

      if (
        action === "shuffle" ||
        !Array.isArray(p1.muFlaggedBatches) ||
        !p1.muFlaggedBatches.length ||
        p1.muFlaggedChunkSize !== chunkSize
      ) {
        const ids = shuffle(flaggedList).map((v) => v.id);
        p1.muFlaggedBatches = [];
        for (let i = 0; i < ids.length; i += chunkSize) {
          p1.muFlaggedBatches.push(ids.slice(i, i + chunkSize));
        }
        p1.muFlaggedChunkSize = chunkSize;
        p1.muFlaggedBatchIdx = 0;
      } else {
        const curIdx = Math.min(Math.max(0, p1.muFlaggedBatchIdx || 0), p1.muFlaggedBatches.length - 1);
        let targetNextOrder = curIdx;
        if (action === "next") targetNextOrder = curIdx + 1;
        else if (action === "prev") targetNextOrder = Math.max(0, curIdx - 1);

        const seen = new Set();
        const cleaned = [];
        let mappedIdx = 0;
        let wrapped = false;

        if (action === "next" && targetNextOrder >= p1.muFlaggedBatches.length) {
          const ids = shuffle(flaggedList).map((v) => v.id);
          for (let i = 0; i < ids.length; i += chunkSize) {
            cleaned.push(ids.slice(i, i + chunkSize));
          }
          mappedIdx = 0;
          wrapped = true;
        } else {
          p1.muFlaggedBatches.forEach((batch, idx) => {
            const valid = batch.filter((id) => byId.has(id) && !seen.has(id));
            valid.forEach((id) => seen.add(id));
            if (valid.length > 0) {
              if (idx < targetNextOrder) mappedIdx = cleaned.length + 1;
              else if (idx === targetNextOrder) mappedIdx = cleaned.length;
              cleaned.push(valid);
            }
          });
          const added = shuffle(flaggedList.filter((v) => !seen.has(v.id))).map((v) => v.id);
          for (const id of added) {
            if (cleaned.length && cleaned[cleaned.length - 1].length < chunkSize) {
              cleaned[cleaned.length - 1].push(id);
            } else {
              cleaned.push([id]);
            }
          }
          if (!cleaned.length) {
            const ids = shuffle(flaggedList).map((v) => v.id);
            for (let i = 0; i < ids.length; i += chunkSize) cleaned.push(ids.slice(i, i + chunkSize));
            mappedIdx = 0;
          } else if (mappedIdx >= cleaned.length) {
            const ids = shuffle(flaggedList).map((v) => v.id);
            cleaned.length = 0;
            for (let i = 0; i < ids.length; i += chunkSize) cleaned.push(ids.slice(i, i + chunkSize));
            mappedIdx = 0;
            wrapped = true;
          }
        }
        p1.muFlaggedBatches = cleaned;
        p1.muFlaggedBatchIdx = mappedIdx;
        if (wrapped) {
          showToast(`🎉 Đã ôn hết vòng ${flaggedList.length} từ đã ghim! Đã trộn vòng mới.`);
        }
      }

      const activeIds = p1.muFlaggedBatches[p1.muFlaggedBatchIdx] || [];
      const picked = shuffle(activeIds.map((id) => byId.get(id)).filter(Boolean));
      const letters = makeMatchupLetters(picked.length);
      const defs = shuffle(picked.map((t) => ({ id: t.id, text: t.definition })));
      const map = {};
      defs.forEach((d, i) => (map[d.id] = letters[i]));
      p1.muFlaggedData = {
        title: `📌 Bảng từ đã ghim (${picked.length}${flaggedList.length > picked.length ? "/" + flaggedList.length : ""} từ)`,
        roundIdx: p1.muFlaggedBatchIdx + 1,
        totalRounds: p1.muFlaggedBatches.length,
        totalFlagged: flaggedList.length,
        items: picked.map((t, i) => ({
          num: i + 1,
          term: t.term,
          vocabId: t.id,
          unit: t.unit,
          bookPage: t.bookPage,
          keyword: t.keyword,
          vi: t.vi,
          answer: map[t.id],
        })),
        definitions: defs.map((d, i) => ({ letter: letters[i], text: d.text })),
      };
      return p1.muFlaggedData;
    }

    function ensureMuMastery() {
      const s = getState();
      if (!s.muMastery) s.muMastery = {};
      return s.muMastery;
    }

    function recordMuMastery(vocabId, isCorrect) {
      if (!vocabId) return;
      const m = ensureMuMastery();
      const cur = m[vocabId] || { streak: 0, wrongs: 0, lastWrongAt: 0, flagged: false };
      if (isCorrect) {
        cur.streak = Math.min(2, (cur.streak || 0) + 1);
      } else {
        cur.streak = 0;
        cur.wrongs = (cur.wrongs || 0) + 1;
        cur.lastWrongAt = Date.now();
      }
      m[vocabId] = cur;
      saveState();
    }

    function resetMuRoundUi() {
      p1.muAns = {};
      p1.muChecked = false;
      p1.muGraded = {};
      p1.muAnalyzed = {};
      p1.muPreviewOpen = false;
    }

    function toggleMuFlag(vocabId) {
      if (!vocabId) return false;
      const m = ensureMuMastery();
      const cur = m[vocabId] || { streak: 0, wrongs: 0, lastWrongAt: 0, lastFlaggedAt: 0, flagged: false };
      const next = !cur.flagged;
      cur.flagged = next;
      if (next) {
        cur.streak = 0;
        cur.lastFlaggedAt = Date.now();
      }
      m[vocabId] = cur;
      saveState();
      return next;
    }

    function findConfusablePair(term) {
      if (!term) return null;
      const clean = String(term).toLowerCase().replace(/\([^)]*\)/g, "").trim();
      const stems = [clean, clean.replace(/s$/, "")].filter((s) => s.length >= 4);
      for (const cp of D.confusablePairs || []) {
        const pairLow = (cp.pair || "").toLowerCase();
        if (stems.some((st) => pairLow.includes(st))) return cp;
      }
      return null;
    }

    function getMuFunnelStats() {
      const m = ensureMuMastery();
      const allPool = D.vocab.filter((v) => v.keyword !== "collocation");
      const redList = [];
      const wrongList = [];
      const flaggedList = [];
      const yellowList = [];
      const unseenList = [];
      let green = 0;
      for (const v of allPool) {
        const st = m[v.id];
        const isFlagged = !!(st && st.flagged);
        const isWrong = !!(st && st.wrongs > 0 && st.streak === 0);
        if (isFlagged) flaggedList.push(v);
        if (isWrong) wrongList.push(v);

        if (isWrong) {
          redList.push(v);
        } else if (!st || (st.streak === 0 && st.wrongs === 0)) {
          unseenList.push(v);
        } else if (st.streak >= 2) {
          green++;
        } else if (st.streak === 1) {
          yellowList.push(v);
        } else {
          unseenList.push(v);
        }
      }
      return {
        total: allPool.length,
        green,
        yellow: yellowList.length,
        red: redList.length,
        wrongCount: wrongList.length,
        flaggedCount: flaggedList.length,
        unseen: unseenList.length,
        redList,
        wrongList,
        flaggedList,
        yellowList,
        unseenList,
        allPool,
      };
    }

    function ensureF120() {
      const s = getState();
      if (!s.abcdFunnel) s.abcdFunnel = {};
      return s.abcdFunnel;
    }

    function getF120Stats() {
      const allPool = getScopedPool();
      const fMap = ensureF120();
      const mMap = ensureMuMastery();
      let green = 0;
      const wrongList = [];
      const flaggedList = [];
      const unseenList = [];

      for (const v of allPool) {
        const st = fMap[v.id];
        const mst = mMap[v.id];
        const isFlagged = !!(mst && mst.flagged);
        const isWrong = !!(st && st.wrong);
        if (isFlagged) flaggedList.push(v);
        if (isWrong) wrongList.push(v);

        if (st && st.fwd && !isWrong) {
          green++;
        } else if (!isWrong) {
          unseenList.push(v);
        }
      }
      return {
        total: allPool.length,
        green,
        wrongCount: wrongList.length,
        flaggedCount: flaggedList.length,
        unseen: unseenList.length,
        wrongList,
        flaggedList,
        unseenList,
        allPool,
      };
    }

    function pickF120Distractors(target, pool) {
      const seen = new Set([target.id]);
      const picked = [];
      const cp = findConfusablePair(target.term);
      if (cp) {
        const tLow = target.term.toLowerCase();
        const partner = D.vocab.find(
          (v) =>
            !seen.has(v.id) &&
            (cp.pair.toLowerCase().includes(v.term.toLowerCase()) ||
              v.term.toLowerCase().includes(cp.pair.split("/")[0].trim().toLowerCase())) &&
            v.term.toLowerCase() !== tLow
        );
        if (partner) {
          seen.add(partner.id);
          picked.push(partner);
        }
      }
      const sameUnit = shuffle(pool.filter((v) => !seen.has(v.id) && v.unit === target.unit));
      for (const v of sameUnit) {
        if (picked.length >= 3) break;
        seen.add(v.id);
        picked.push(v);
      }
      if (picked.length < 3) {
        const fallback = shuffle(D.vocab.filter((v) => !seen.has(v.id)));
        for (const v of fallback) {
          if (picked.length >= 3) break;
          seen.add(v.id);
          picked.push(v);
        }
      }
      return picked.slice(0, 3);
    }

    function nextF120Question() {
      const fs = getF120Stats();
      let target = null;

      const pickFrom = (arr) => {
        if (!arr.length) return null;
        const filtered = arr.length > 1 ? arr.filter((x) => x.id !== p1.f120LastId) : arr;
        return shuffle(filtered)[0];
      };

      if (p1.f120Filter === "wrong" && fs.wrongList.length) {
        target = pickFrom(fs.wrongList);
      } else if (p1.f120Filter === "flagged" && fs.flaggedList.length) {
        target = pickFrom(fs.flaggedList);
      } else {
        if (p1.f120Filter !== "all") p1.f120Filter = "all";
        if (fs.wrongList.length) target = pickFrom(fs.wrongList);
        else if (fs.unseenList.length) target = pickFrom(fs.unseenList);
        else target = pickFrom(fs.allPool);
      }

      if (!target) {
        p1.f120Cur = null;
        return;
      }

      const distractors = pickF120Distractors(target, fs.allPool);
      const choices = shuffle([target, ...distractors]);
      const letters = ["A", "B", "C", "D"];
      const options = choices.map((v, i) => ({ letter: letters[i], vocab: v }));
      const answerLetter = options.find((o) => o.vocab.id === target.id).letter;

      p1.f120Cur = { vocab: target, dir: "fwd", options, answerLetter };
      p1.f120Picked = null;
      p1.f120LastId = target.id;
    }

    function recordF120Result(vocabId, dir, ok) {
      const fMap = ensureF120();
      fMap[vocabId] = ok ? { fwd: 1, rev: 1, wrong: 0 } : { fwd: 0, rev: 0, wrong: 1 };
      recordTermResult(vocabId, ok);
    }

    const ANCHOR_STOP = new Set([
      "that", "with", "from", "into", "more", "less", "than", "this",
      "have", "been", "they", "their", "your", "what", "when", "where",
      "which", "used", "make", "made", "such", "other", "some", "each",
      "only", "also", "very", "most", "many", "about", "over", "between",
    ]);

    function renderDefWithAnchor(defText, keyword, forceOn = false) {
      if ((!p1.muAnchor && !forceOn) || !keyword) return esc(defText);
      const rawPhrases = String(keyword)
        .split(/[/+,;()]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 3);
      if (!rawPhrases.length) return esc(defText);

      const lower = defText.toLowerCase();
      const intervals = [];

      function addMatches(term) {
        const needle = term.toLowerCase();
        if (!needle) return;
        let pos = 0;
        while (pos < lower.length) {
          const idx = lower.indexOf(needle, pos);
          if (idx === -1) break;
          intervals.push([idx, idx + needle.length]);
          pos = idx + needle.length;
        }
      }

      for (const ph of rawPhrases) {
        const before = intervals.length;
        addMatches(ph);
        if (intervals.length === before) {
          const words = ph.split(/\s+/).filter((w) => w.length >= 4 && !ANCHOR_STOP.has(w.toLowerCase()));
          for (const w of words) addMatches(w);
        }
      }

      if (!intervals.length) return esc(defText);
      intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const merged = [intervals[0]];
      for (let i = 1; i < intervals.length; i++) {
        const prev = merged[merged.length - 1];
        const cur = intervals[i];
        if (cur[0] <= prev[1]) prev[1] = Math.max(prev[1], cur[1]);
        else merged.push(cur);
      }

      let out = "";
      let cursor = 0;
      for (const [s, e] of merged) {
        if (s > cursor) out += esc(defText.slice(cursor, s));
        out += `<mark class="mu-anchor">${esc(defText.slice(s, e))}</mark>`;
        cursor = e;
      }
      if (cursor < defText.length) out += esc(defText.slice(cursor));
      return out;
    }

    function generateSmartMatchup() {
      const stats = getMuFunnelStats();
      const m = ensureMuMastery();
      const picked = [];
      const used = new Set();

      function pushItem(v) {
        if (picked.length >= 5 || used.has(v.id)) return;
        used.add(v.id);
        picked.push(v);
      }

      if (p1.muSmartFilter === "wrong" && stats.wrongList.length > 0) {
        for (const v of shuffle(stats.wrongList)) pushItem(v);
      } else if (p1.muSmartFilter === "flagged" && stats.flaggedList.length > 0) {
        for (const v of shuffle(stats.flaggedList)) pushItem(v);
      } else {
        p1.muSmartFilter = "all";
        const sortedRed = shuffle(stats.redList).sort((a, b) => {
          const ta = Math.max(m[a.id]?.lastWrongAt || 0, m[a.id]?.lastFlaggedAt || 0);
          const tb = Math.max(m[b.id]?.lastWrongAt || 0, m[b.id]?.lastFlaggedAt || 0);
          return tb - ta;
        });
        for (const v of sortedRed) pushItem(v);

        const lastSet = new Set(p1.muLastSmartIds || []);
        const freshYellow = shuffle(stats.yellowList.filter((v) => !lastSet.has(v.id)));
        const repeatYellow = shuffle(stats.yellowList.filter((v) => lastSet.has(v.id)));
        for (const v of [...freshYellow, ...repeatYellow]) pushItem(v);

        const unitRank = new Map(UNITS_ORDER.map((u, idx) => [u, idx]));
        const sortedUnseen = [...stats.unseenList].sort((a, b) => {
          const coreDiff = (b.coreBook ? 1 : 0) - (a.coreBook ? 1 : 0);
          if (coreDiff !== 0) return coreDiff;
          return (unitRank.get(a.unit) ?? 99) - (unitRank.get(b.unit) ?? 99);
        });
        for (const v of sortedUnseen) pushItem(v);

        if (picked.length < 5) {
          for (const v of shuffle(stats.allPool)) pushItem(v);
        }
      }

      const letters = ["A", "B", "C", "D", "E"].slice(0, picked.length);
      const defs = shuffle(picked.map((t) => ({ id: t.id, text: t.definition })));
      const map = {};
      defs.forEach((d, i) => (map[d.id] = letters[i]));

      const smartTitle =
        p1.muSmartFilter === "wrong"
          ? "Nhịp chỉ ôn câu sai"
          : p1.muSmartFilter === "flagged"
            ? "Nhịp chỉ ôn câu đã ghim"
            : "Nhịp 5 câu thông minh";

      p1.muSmartData = {
        title: smartTitle,
        items: picked.map((t, i) => ({
          num: i + 1,
          term: t.term,
          vocabId: t.id,
          unit: t.unit,
          bookPage: t.bookPage,
          keyword: t.keyword,
          vi: t.vi,
          answer: map[t.id],
        })),
        definitions: defs.map((d, i) => ({ letter: letters[i], text: d.text })),
      };
      p1.muLastSmartIds = picked.map((t) => t.id);
      resetMuRoundUi();
    }

    function getActiveMatchupData() {
      if (p1.muMode === "smart") {
        return p1.muSmartData;
      }
      if (p1.muMode === "orig") {
        if (p1.muOrigIdx === "flagged") {
          return p1.muFlaggedData || buildFlaggedOrigSet();
        }
        return (p1.muOrigRoundState[p1.muOrigIdx] && p1.muOrigRoundState[p1.muOrigIdx].data) || buildOrigTableSet(p1.muOrigIdx, "keep");
      }
      return p1.muGenData;
    }

    function generateMatchupTable() {
      const n = Math.min(15, Math.max(5, p1.count));
      const terms = pickTermsWeighted(n);
      const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
      const defs = shuffle(terms.map((t) => ({ id: t.id, text: t.definition })));
      const map = {};
      defs.forEach((d, i) => (map[d.id] = letters[i]));
      p1.muGenData = {
        items: terms.map((t, i) => ({ num: i + 1, term: t.term, vocabId: t.id, unit: t.unit, bookPage: t.bookPage, keyword: t.keyword, vi: t.vi, answer: map[t.id] })),
        definitions: defs.map((d, i) => ({ letter: letters[i], text: d.text })),
      };
      resetMuRoundUi();
    }

    function startArena() {
      clearInterval(p1.arenaTimerId);
      const n = Math.min(8, Math.max(5, p1.count === 5 ? 5 : 6));
      const pairs = pickTermsWeighted(n);
      p1.arenaPairs = pairs;
      p1.arenaTerms = shuffle(pairs.map((x) => ({ id: x.id, term: x.term, unit: x.unit, bookPage: x.bookPage })));
      p1.arenaDefs = shuffle(pairs.map((x) => ({ id: x.id, text: x.definition, kw: x.keyword })));
      p1.arenaPickTerm = null;
      p1.arenaPickDef = null;
      p1.arenaMatched = {};
      p1.arenaWrongPair = null;
      p1.arenaCombo = 0;
      p1.arenaErrors = 0;
      p1.arenaSec = 0;
      p1.arenaTimerId = setInterval(() => {
        if (Object.keys(p1.arenaMatched).length < p1.arenaPairs.length && getState().tab === "part1" && p1.sub === "matchup" && p1.muMode === "arena") {
          p1.arenaSec++;
          const el = document.getElementById("arena-clock");
          if (el) el.textContent = `${p1.arenaSec}s`;
        }
      }, 1000);
    }

    function generateGaps() {
      const terms = pickTermsWeighted(p1.count);
      const extra = p1.difficulty === "trap" ? pickDistractors(terms[0], D.vocab, 2).map((x) => x.term) : [];
      p1.gapGenData = {
        wordBox: shuffle([...terms.map((t) => t.term), ...extra]),
        items: terms.map((t, i) => ({ num: i + 1, vocabId: t.id, prompt: t.clozePrompt, answer: t.term, keyword: t.keyword, vi: t.vi })),
      };
      p1.gapAns = {};
      p1.gapChecked = false;
      p1.activeGapNum = null;
    }

    function generateAbcd() {
      const terms = pickTermsWeighted(p1.count);
      const allPool = D.vocab.filter((v) => v.keyword !== "collocation");
      p1.abcdGenItems = terms.map((t, i) => {
        const opts = shuffle([t, ...pickDistractors(t, allPool, 3)]);
        const letters = ["A", "B", "C", "D"];
        const options = {};
        let ans = "A";
        let question = t.definition;
        if (p1.abcdDir === "term2def") {
          question = `What is the definition of "${t.term}"?`;
          opts.forEach((o, idx) => {
            options[letters[idx]] = o.definition;
            if (o.id === t.id) ans = letters[idx];
          });
        } else if (p1.abcdDir === "kw2term") {
          question = `Từ khóa bắt nhanh 2 giây: "${t.keyword}" (${t.vi})`;
          opts.forEach((o, idx) => {
            options[letters[idx]] = o.term;
            if (o.id === t.id) ans = letters[idx];
          });
        } else {
          opts.forEach((o, idx) => {
            options[letters[idx]] = o.term;
            if (o.id === t.id) ans = letters[idx];
          });
        }
        return { num: i + 1, vocabId: t.id, question, options, answer: ans, keyword: t.keyword, vi: t.vi, term: t.term };
      });
      p1.abcdAns = {};
      p1.abcdChecked = false;
      p1.rapidIdx = 0;
      p1.rapidPicked = null;
      p1.rapidScore = 0;
    }

    function startDuel() {
      p1.duelItems = shuffle(D.part1.trapDuelItems);
      p1.duelIdx = 0;
      p1.duelPicked = null;
      p1.duelScore = 0;
    }

    function startTyping() {
      p1.typeItems = pickTermsWeighted(p1.count);
      p1.typeIdx = 0;
      p1.typeInput = "";
      p1.typeHintLen = 0;
      p1.typeChecked = false;
      p1.typeCorrect = false;
      p1.typeScore = 0;
    }

    // --- RENDERERS ---
    function renderTopDashboard() {
      const s = ensureStats();
      const st = s.part1Stats;
      const acc = st.totalAnswered ? Math.round((st.totalCorrect / st.totalAnswered) * 100) : 0;
      const now = Date.now();
      const dueCount = D.vocab.filter((v) => v.keyword !== "collocation" && (!s.srs[v.id] || s.srs[v.id].box <= 1 || s.srs[v.id].dueAt <= now)).length;

      const unitPills = UNITS_ORDER.map((u) => {
        const uTerms = D.vocab.filter((v) => v.unit === u && v.keyword !== "collocation");
        const mastered = uTerms.filter((v) => s.vocabMastered[v.id] || (s.srs[v.id] && s.srs[v.id].box >= 2)).length;
        const pct = uTerms.length ? Math.round((mastered / uTerms.length) * 100) : 0;
        const cls = pct >= 80 ? "unit-pill high" : pct >= 40 ? "unit-pill mid" : "unit-pill low";
        return `<button type="button" class="${cls} ${p1.scope === String(u) ? "selected" : ""}" data-p1-scope="${u}" title="Lọc theo Unit ${u}">U${u} · ${pct}%</button>`;
      }).join("");

      return `
        <div class="p1-master-bar">
          <div class="p1-stat-chips">
            <span class="badge badge-done">Chính xác: ${acc}% (${st.totalCorrect}/${st.totalAnswered})</span>
            <span class="streak-pill">${ic("actions/flame.png", "ic-sm", 15)}Chuỗi: ${st.streak} (Kỷ lục: ${st.bestStreak})</span>
            <span class="badge badge-warn">SM-2 cần ôn: ${dueCount}</span>
          </div>
          <div class="p1-heatmap">${unitPills}</div>
          <div class="p1-toolbar">
            <select class="select" id="p1-scope-sel" style="max-width:220px;">
              <option value="all" ${p1.scope === "all" ? "selected" : ""}>Tất cả 10 Units (Ưu tiên 30% MKT)</option>
              <option value="marketing" ${p1.scope === "marketing" ? "selected" : ""}>Cụm Marketing (U11, U12, U13)</option>
              <option value="management" ${p1.scope === "management" ? "selected" : ""}>Cụm Management (U1, U4, U5)</option>
              <option value="production" ${p1.scope === "production" ? "selected" : ""}>Cụm Production (U7–U10)</option>
              <option value="due" ${p1.scope === "due" ? "selected" : ""}>Chế độ SM-2 (Từ yếu &amp; đến hạn)</option>
              ${UNITS_ORDER.map((u) => `<option value="${u}" ${p1.scope === String(u) ? "selected" : ""}>Riêng Unit ${u}</option>`).join("")}
            </select>
            <select class="select" id="p1-count-sel" style="max-width:120px;">
              ${[5, 10, 15, 20].map((c) => `<option value="${c}" ${p1.count === c ? "selected" : ""}>${c} câu</option>`).join("")}
            </select>
            <select class="select" id="p1-diff-sel" style="max-width:165px;">
              <option value="standard" ${p1.difficulty === "standard" ? "selected" : ""}>Độ khó: Chuẩn sách</option>
              <option value="trap" ${p1.difficulty === "trap" ? "selected" : ""}>Độ khó: Nâng cao</option>
            </select>
            <button type="button" class="btn btn-sm ${!p1.includeExtended ? "btn-done" : ""}" id="p1-ext-toggle" title="Bật/tắt từ mở rộng ngoài bảng Match-up chính">
              ${!p1.includeExtended ? `${ic("actions/book.png", "ic-sm", 15)}Chỉ từ cốt lõi` : "+ Gồm từ mở rộng"}
            </button>
          </div>
        </div>
      `;
    }

    function renderExamMode() {
      if (p1.examMode === "pack") {
        if (!p1.examData || p1.examData.packIdx !== p1.examPackIdx) loadPackExam(p1.examPackIdx);
      } else if (p1.examMode === "custom") {
        if (!p1.examData || !p1.examData.isCustom) generateCustomExam();
      } else if (!p1.examData || typeof p1.examData.packIdx === "number" || p1.examData.isCustom) {
        generateExam30();
      }
      const ex = p1.examData;
      const letters = ex.matchup.definitions.map((d) => d.letter);
      const totalQ = ex.matchup.items.length + ex.gapItems.length + ex.abcdItems.length;
      let correctQ = 0;
      if (p1.examChecked) {
        ex.matchup.items.forEach((it) => {
          if (p1.examMuAns[it.num] === it.answer) correctQ++;
        });
        ex.gapItems.forEach((it) => {
          if ((p1.examBAns[it.num] || "").trim().toLowerCase() === it.answer.toLowerCase()) correctQ++;
        });
        ex.abcdItems.forEach((it) => {
          if (p1.examBAns[it.num] === it.answer) correctQ++;
        });
      }
      const total = totalQ > 0 ? Math.round((correctQ / totalQ) * 300) / 100 : 0;
      const m = Math.floor(p1.examTimerSec / 60);
      const sec = p1.examTimerSec % 60;
      const clockStr = `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
      const hist = ensureStats().part1Stats.history.slice(-5).reverse();

      const packSwitchBar = `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;align-items:center;">
          <button type="button" class="btn btn-sm ${p1.examMode === "pack" ? "btn-primary" : ""}" data-p1-exmode="pack">${ic("ui/list.png")}Bộ Full 23 Đề (100%)</button>
          <button type="button" class="btn btn-sm ${p1.examMode === "custom" ? "btn-primary" : ""}" data-p1-exmode="custom">${ic("actions/gear.png")}Tự thiết kế đề</button>
          <button type="button" class="btn btn-sm ${p1.examMode === "random" ? "btn-primary" : ""}" data-p1-exmode="random">${ic("actions/shuffle.png")}Đề ngẫu nhiên (∞)</button>
        </div>
      `;

      let packPanel = "";
      if (p1.examMode === "pack") {
        const pack = buildFullExamPack();
        const pkState = ensureExamPackState();
        let perfectCount = 0;
        let attemptedNotPerfect = 0;
        pack.forEach((_, idx) => {
          const st = pkState[idx];
          if (st && st.perfect) perfectCount++;
          else if (st && st.attempts > 0) attemptedNotPerfect++;
        });
        const pGreen = Math.round((perfectCount / pack.length) * 100);
        const pRed = Math.round((attemptedNotPerfect / pack.length) * 100);

        const examBtns = pack
          .map((bp) => {
            const st = pkState[bp.idx];
            const isActive = p1.examPackIdx === bp.idx;
            const isPerf = !!(st && st.perfect);
            const hasErr = !!(st && !st.perfect && st.attempts > 0);
            const cls = isActive ? "btn-primary" : isPerf ? "btn-done" : "";
            const numTxt = String(bp.idx + 1).padStart(2, "0");
            const mark = isPerf ? ic("actions/check.png", "ic-sm", 13) : hasErr ? `·${Number(st.best || 0).toFixed(1)}` : "";
            return `<button type="button" class="btn btn-sm ${cls}" data-p1-expack="${bp.idx}" title="${esc(bp.label + " · " + bp.tag)}">${numTxt}${mark}</button>`;
          })
          .join("");

        packPanel = `
          <div class="mu-funnel-card card-ornate">
            ${perfectCount === pack.length ? `<img class="card-corner-tr" width="32" height="32" src="assets/frames/corner.png" alt="" />` : ""}
            <div class="mu-funnel-top">
              <div>
                <strong>Bộ Full 23 Đề 3.0đ</strong>
                <span class="badge badge-done" style="margin-left:6px;">${perfectCount}/${pack.length} sạch 3.0đ</span>
                ${perfectCount === pack.length ? `<span class="badge badge-done" style="margin-left:4px;">${ic("ui/crown.png")}Sạch 100%!</span>` : ""}
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <button type="button" class="btn btn-sm btn-primary" id="p1-expack-next-unclean">${ic("actions/next.png")}Đề chưa sạch tiếp</button>
                <button type="button" class="btn btn-sm" id="p1-expack-retry">${ic("actions/reset.png")}Làm lại đề này</button>
                <button type="button" class="btn btn-sm" id="p1-expack-reset" title="Đặt lại tiến độ sạch 23 đề 3.0đ">${ic("actions/reset.png")}</button>
              </div>
            </div>
            <div class="mu-funnel-bar" aria-label="Tiến độ sạch 23 đề 3.0đ">
              <div class="mu-funnel-seg-green" style="width:${pGreen}%"></div>
              <div class="mu-funnel-seg-red" style="width:${pRed}%"></div>
            </div>
            <div class="mu-funnel-badges" style="margin-bottom:10px;">
              <span class="badge">Match-up: 115/115</span>
              <span class="badge">Gaps gốc: 20/20</span>
              <span class="badge">ABCD gốc: 24/24</span>
              <span class="badge">Bẫy: 21/21</span>
              <span class="badge badge-done">Tổng: 230 câu</span>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:5px;">${examBtns}</div>
          </div>
        `;
      } else if (p1.examMode === "custom") {
        const cfg = getCustomExamCfg();
        const selUnits = Array.isArray(cfg.units) ? cfg.units : [];
        packPanel = `
          <div class="mu-funnel-card">
            <div class="mu-funnel-top" style="margin-bottom:8px;">
              <strong>${ic("actions/gear.png")}Tự thiết kế đề theo ý anh</strong>
              <button type="button" class="btn btn-sm btn-primary" id="p1-excustom-build">${ic("actions/next.png")}Tạo đề theo thiết kế</button>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px;">
              <label style="font-size:0.82rem;font-weight:600;">Match-up:
                <select class="select" id="p1-excfg-mu" style="width:auto;margin-left:4px;">
                  ${[0, 5, 10, 15].map((n) => `<option value="${n}" ${Number(cfg.muCount) === n ? "selected" : ""}>${n === 0 ? "Không" : `${n} câu`}</option>`).join("")}
                </select>
              </label>
              <label style="font-size:0.82rem;font-weight:600;">Phần B:
                <select class="select" id="p1-excfg-btype" style="width:auto;margin-left:4px;">
                  <option value="both" ${cfg.partBType === "both" ? "selected" : ""}>Gaps + ABCD</option>
                  <option value="gaps" ${cfg.partBType === "gaps" ? "selected" : ""}>Chỉ Gaps</option>
                  <option value="abcd" ${cfg.partBType === "abcd" ? "selected" : ""}>Chỉ ABCD</option>
                  <option value="none" ${cfg.partBType === "none" ? "selected" : ""}>Không có</option>
                </select>
              </label>
              ${
                cfg.partBType !== "none"
                  ? `<label style="font-size:0.82rem;font-weight:600;">Số câu B:
                      <select class="select" id="p1-excfg-bcount" style="width:auto;margin-left:4px;">
                        ${[5, 6, 10, 15, 20].map((n) => `<option value="${n}" ${Number(cfg.bCount) === n ? "selected" : ""}>${n} câu</option>`).join("")}
                      </select>
                    </label>
                    <label style="font-size:0.82rem;font-weight:600;">Nguồn B:
                      <select class="select" id="p1-excfg-bsource" style="width:auto;margin-left:4px;">
                        <option value="all" ${cfg.bSource === "all" ? "selected" : ""}>Tất cả (Gốc + Bẫy + 115 từ)</option>
                        <option value="official" ${cfg.bSource === "official" ? "selected" : ""}>Chỉ gốc sách (20 Gaps / 24 ABCD)</option>
                        <option value="trap" ${cfg.bSource === "trap" ? "selected" : ""}>Chỉ Bẫy (21 cặp dễ nhầm)</option>
                        <option value="core" ${cfg.bSource === "core" ? "selected" : ""}>Sinh từ 115 thuật ngữ</option>
                        <option value="flagged" ${cfg.bSource === "flagged" ? "selected" : ""}>Từ đã ghim / hay sai</option>
                      </select>
                    </label>`
                  : ""
              }
              <label style="font-size:0.82rem;font-weight:600;">Độ khó:
                <select class="select" id="p1-excfg-diff" style="width:auto;margin-left:4px;">
                  <option value="standard" ${cfg.difficulty === "standard" ? "selected" : ""}>Chuẩn sách</option>
                  <option value="trap" ${cfg.difficulty === "trap" ? "selected" : ""}>Nâng cao</option>
                </select>
              </label>
              <label style="font-size:0.82rem;font-weight:600;">Giờ:
                <select class="select" id="p1-excfg-min" style="width:auto;margin-left:4px;">
                  ${[0, 10, 15, 20, 30].map((n) => `<option value="${n}" ${Number(cfg.minutes) === n ? "selected" : ""}>${n === 0 ? "Không giới hạn" : `${n} phút`}</option>`).join("")}
                </select>
              </label>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;">
              <button type="button" class="btn btn-sm ${selUnits.length === 0 ? "btn-primary" : ""}" data-p1-excfg-unit="all">Tất cả 10 Units</button>
              ${UNITS_ORDER.map((u) => `<button type="button" class="btn btn-sm ${selUnits.includes(u) ? "btn-primary" : ""}" data-p1-excfg-unit="${u}">U${u}</button>`).join("")}
            </div>
          </div>
        `;
      }

      const barTitle = p1.examMode === "pack"
        ? `Đề ${String(p1.examPackIdx + 1).padStart(2, "0")}/23 · ${esc(ex.packTag || "")} (10 câu · 3.00đ)`
        : p1.examMode === "custom"
          ? `Đề tự thiết kế · ${esc(ex.customTag || "")}`
          : `Đề Thi Part I Chuẩn ĐHTN (10 câu · 3.00 điểm)`;

      return `
        ${packSwitchBar}
        ${packPanel}
        <div class="exam-timer-bar">
          <div><strong>${barTitle}</strong> · <span class="badge">${(p1.examMode === "custom" ? getCustomExamCfg().difficulty : p1.difficulty) === "trap" ? "Nâng cao" : "Chuẩn sách"}</span></div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="timer-clock" id="p1-exam-clock">${clockStr}</span>
            <button type="button" class="btn btn-sm" id="p1-ex-timer-toggle">${p1.examTimerRunning ? "Tạm dừng" : "Bấm giờ"}</button>
            <button type="button" class="btn btn-sm btn-primary" id="p1-ex-new">${ic("actions/shuffle.png", "ic-sm", 15)}${p1.examMode === "pack" ? "Trộn lại đề này" : "Đề mới"}</button>
          </div>
        </div>

        ${
          ex.matchup.items.length > 0
            ? `
              <h4>A. Match-up (${ex.matchup.items.length} câu)</h4>
              <div class="table-wrap" style="margin-bottom:14px;">
                <table>
                  <thead><tr><th>Term</th><th style="width:105px;">Chọn</th><th>Definition (${letters[0]}–${letters[letters.length - 1]})</th></tr></thead>
                  <tbody>
                    ${ex.matchup.items
                      .map((it, idx) => {
                        const def = ex.matchup.definitions[idx];
                        const val = p1.examMuAns[it.num] || "";
                        const ok = p1.examChecked && val === it.answer;
                        const bad = p1.examChecked && val !== it.answer;
                        return `
                          <tr>
                            <td><strong>${it.num}. ${esc(it.term)}</strong></td>
                            <td>
                              <select class="select" data-p1-ex-mu="${it.num}" ${p1.examChecked ? "disabled" : ""}>
                                <option value="">--</option>
                                ${letters.map((l) => `<option value="${l}" ${val === l ? "selected" : ""}>${l}</option>`).join("")}
                              </select>
                              ${ok ? `<span class="badge badge-done">${ic("actions/check.png")}</span>` : ""}
                              ${bad ? `<span class="badge badge-error">${it.answer}</span>` : ""}
                            </td>
                            <td><strong>${def.letter}.</strong> ${esc(def.text)}</td>
                          </tr>
                        `;
                      })
                      .join("")}
                  </tbody>
                </table>
              </div>
            `
            : ""
        }

        ${
          ex.gapItems.length > 0
            ? `
              <h4>${ex.matchup.items.length > 0 ? "B" : "A"}. Fill in the Gaps (${ex.gapItems.length} câu)</h4>
              <div class="alert" style="margin-bottom:10px;">
                <strong>Word Box:</strong> ${ex.wordBox.map((w) => `<button type="button" class="word-chip" data-p1-ex-chip="${esc(w)}">${esc(w)}</button>`).join("")}
              </div>
              ${ex.gapItems
                .map((it) => {
                  const val = p1.examBAns[it.num] || "";
                  const ok = p1.examChecked && val.trim().toLowerCase() === it.answer.toLowerCase();
                  const bad = p1.examChecked && !ok;
                  return `
                    <div class="q-block">
                      <div><strong>Câu ${it.num}:</strong> ${esc(it.prompt)}</div>
                      <div style="display:flex;gap:8px;align-items:center;margin-top:6px;flex-wrap:wrap;">
                        <input type="text" class="input" style="max-width:260px;" data-p1-ex-gap="${it.num}" value="${esc(val)}" ${p1.examChecked ? "disabled" : ""} />
                        ${ok ? `<span class="badge badge-done">${ic("actions/check.png")}Chính xác</span>` : ""}
                        ${bad ? `<span class="badge badge-error">Đáp án: ${esc(it.answer)}</span>` : ""}
                        ${p1.examChecked && (it.keyword || it.vi) ? `<span class="kw-pill">${esc(it.keyword || "")}${it.vi ? ` (${esc(it.vi)})` : ""}</span>` : ""}
                      </div>
                    </div>
                  `;
                })
                .join("")}
            `
            : ""
        }

        ${
          ex.abcdItems.length > 0
            ? `
              <h4>${ex.matchup.items.length > 0 ? (ex.gapItems.length > 0 ? "C" : "B") : (ex.gapItems.length > 0 ? "B" : "A")}. Multiple Choices ABCD (${ex.abcdItems.length} câu)</h4>
              ${ex.abcdItems
                .map((it) => {
                  const picked = p1.examBAns[it.num];
                  return `
                    <div class="q-block">
                      <div><strong>Câu ${it.num}:</strong> ${esc(it.question)}</div>
                      <div class="option-list" style="grid-template-columns:repeat(2,minmax(0,1fr));">
                        ${Object.entries(it.options)
                          .map(([k, txt]) => {
                            let cls = "option-btn";
                            if (p1.examChecked) {
                              if (k === it.answer) cls += " correct";
                              else if (k === picked) cls += " wrong";
                            } else if (picked === k) cls += " selected";
                            return `<button type="button" class="${cls}" data-p1-ex-abcd="${it.num}" data-opt="${k}" ${p1.examChecked ? "disabled" : ""}><strong>${k}.</strong> ${esc(txt)}</button>`;
                          })
                          .join("")}
                      </div>
                      ${p1.examChecked && (it.keyword || it.vi) ? `<div style="margin-top:6px;"><span class="kw-pill">${esc(it.keyword || "")}${it.vi ? ` (${esc(it.vi)})` : ""}</span></div>` : ""}
                    </div>
                  `;
                })
                .join("")}
            `
            : ""
        }

        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px;">
          <button type="button" class="btn btn-primary" id="p1-ex-check" ${p1.examChecked ? "disabled" : ""}>Chấm điểm Part I (3.00đ)</button>
          ${
            p1.examChecked
              ? total >= 3.0
                ? `<span class="badge badge-done" style="font-size:0.95rem;">${ic("actions/check.png")}3.00 / 3.00đ · Sạch 0 lỗi!</span>`
                : `<span class="badge badge-error" style="font-size:0.95rem;">${ic("actions/cross.png")}${total.toFixed(2)} / 3.00đ · Còn lỗi</span>`
              : ""
          }
          ${
            p1.examChecked && p1.examMode === "pack"
              ? total >= 3.0
                ? `<button type="button" class="btn btn-primary" id="p1-expack-next-unclean">${ic("actions/next.png")}Đề chưa sạch tiếp →</button>`
                : `<button type="button" class="btn btn-primary" id="p1-expack-retry">${ic("actions/reset.png")}Làm lại đề này cho sạch 3.0đ</button>
                   <button type="button" class="btn" id="p1-ex-new2">Đề tiếp →</button>`
              : p1.examChecked
                ? `<button type="button" class="btn" id="p1-ex-new2">Làm đề tiếp theo →</button>`
                : ""
          }
        </div>

        ${
          hist.length
            ? `<div class="alert" style="margin-top:14px;"><strong>5 lượt thi thử Part I gần nhất:</strong> ${hist.map((h) => `<span class="badge">${h.score.toFixed(2)}đ</span>`).join(" ")}</div>`
            : ""
        }
      `;
    }

    function renderMatchupMode() {
      const totalOrig = D.part1.matchupSets.reduce((a, s) => a + s.items.length, 0);
      const subBar = `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;align-items:center;">
          <button type="button" class="btn btn-sm ${p1.muMode === "smart" ? "btn-primary" : ""}" data-p1-mumode="smart">${ic("nav/part1.png")}Phễu 5</button>
          <button type="button" class="btn btn-sm ${p1.muMode === "orig" ? "btn-primary" : ""}" data-p1-mumode="orig">${ic("ui/list.png")}${D.part1.matchupSets.length} Bảng</button>
          <button type="button" class="btn btn-sm ${p1.muMode === "gen" ? "btn-primary" : ""}" data-p1-mumode="gen">${ic("ui/swap.png")}Ngẫu nhiên</button>
          <button type="button" class="btn btn-sm ${p1.muMode === "arena" ? "btn-primary" : ""}" data-p1-mumode="arena">${ic("nav/matchup.png")}Nối thẻ</button>
          ${
            p1.muMode !== "arena"
              ? `<button type="button" class="btn btn-sm ${p1.muAnchor ? "btn-primary" : ""}" id="p1-mu-anchor-toggle" title="Bôi vàng 1–2 từ khóa neo trong định nghĩa">${ic("ui/neo.png")}Neo</button>
                 <button type="button" class="btn btn-sm ${p1.muInstant ? "btn-done" : ""}" id="p1-mu-instant-toggle" title="Chọn xong 1 câu biết đúng/sai ngay">${ic("ui/auto.png")}Chấm ngay</button>`
              : ""
          }
        </div>
      `;

      if (p1.muMode === "arena") {
        if (!p1.arenaPairs.length) startArena();
        const doneCount = Object.keys(p1.arenaMatched).length;
        const finished = doneCount === p1.arenaPairs.length;
        return `
          ${subBar}
          <div class="exam-timer-bar">
            <div><strong>Đấu Nối Thẻ (${doneCount}/${p1.arenaPairs.length} cặp)</strong> · Combo: <span class="streak-pill">${p1.arenaCombo}</span> · Lỗi: ${p1.arenaErrors}</div>
            <div style="display:flex;gap:8px;align-items:center;">
              <span class="timer-clock" id="arena-clock">${p1.arenaSec}s</span>
              <button type="button" class="btn btn-sm btn-primary" id="p1-arena-new">${ic("actions/shuffle.png", "ic-sm", 15)}Ván mới</button>
            </div>
          </div>
          ${finished ? `<div class="alert alert-done" style="margin-bottom:12px;">${ic("ui/trophy.png", "ic-sm", 15)}Hoàn thành trong <strong>${p1.arenaSec}s</strong> với ${p1.arenaErrors} lỗi! Bấm "Ván mới" để luyện tiếp.</div>` : ""}
          <div class="match-arena">
            <div class="match-col">
              ${p1.arenaTerms
                .map((t) => {
                  const matched = !!p1.arenaMatched[t.id];
                  const sel = p1.arenaPickTerm === t.id;
                  const wrong = p1.arenaWrongPair && p1.arenaWrongPair.t === t.id;
                  return `<button type="button" class="match-tile ${matched ? "matched" : ""} ${sel ? "selected" : ""} ${wrong ? "wrong" : ""}" data-arena-term="${esc(t.id)}" ${matched ? "disabled" : ""}><strong>${esc(t.term)}</strong></button>`;
                })
                .join("")}
            </div>
            <div class="match-col">
              ${p1.arenaDefs
                .map((d) => {
                  const matched = !!p1.arenaMatched[d.id];
                  const sel = p1.arenaPickDef === d.id;
                  const wrong = p1.arenaWrongPair && p1.arenaWrongPair.d === d.id;
                  return `<button type="button" class="match-tile ${matched ? "matched" : ""} ${sel ? "selected" : ""} ${wrong ? "wrong" : ""}" data-arena-def="${esc(d.id)}" ${matched ? "disabled" : ""}>${esc(d.text)}</button>`;
                })
                .join("")}
            </div>
          </div>
        `;
      }

      if (p1.muMode === "smart" && !p1.muSmartData) generateSmartMatchup();
      if (p1.muMode === "gen" && !p1.muGenData) generateMatchupTable();
      const fs = getMuFunnelStats();
      const origNavBar = `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          ${D.part1.matchupSets.map((s, i) => `<button type="button" class="btn btn-sm ${p1.muOrigIdx === i ? "btn-primary" : ""}" data-p1-muorig="${i}">${esc(s.shortLabel || `Bảng ${i + 1} (${s.items.length})`)}</button>`).join("")}
          <button type="button" class="btn btn-sm ${p1.muOrigIdx === "flagged" ? "btn-primary" : ""}" data-p1-muorig="flagged">${ic("ui/pin.png")}Bảng ôn (${fs.flaggedCount})</button>
          <button type="button" class="btn btn-sm ${p1.muOrigIdx === "list" ? "btn-primary" : ""}" data-p1-muorig="list">${ic("ui/list.png")}Full (${fs.total})</button>
        </div>
      `;
      if (p1.muMode === "orig" && p1.muOrigIdx === "list") {
        const mMap = ensureMuMastery();
        const qLow = (p1.muListQuery || "").trim().toLowerCase();
        const filteredPool = fs.allPool.filter((v) => {
          const isFl = !!(mMap[v.id] && mMap[v.id].flagged);
          if (p1.muListFilter === "flagged" && !isFl) return false;
          if (p1.muListFilter === "unflagged" && isFl) return false;
          return true;
        });
        return `
          ${subBar}
          ${origNavBar}
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
            <button type="button" class="btn btn-sm ${p1.muListFilter === "all" ? "btn-primary" : ""}" data-p1-mulist-filter="all">Tất cả (${fs.total})</button>
            <button type="button" class="btn btn-sm ${p1.muListFilter === "flagged" ? "btn-primary" : ""}" data-p1-mulist-filter="flagged">${ic("ui/pin.png", "ic-sm", 15)}Đã ghim (${fs.flaggedCount})</button>
            <button type="button" class="btn btn-sm ${p1.muListFilter === "unflagged" ? "btn-primary" : ""}" data-p1-mulist-filter="unflagged">Chưa ghim (${fs.total - fs.flaggedCount})</button>
            <input type="search" class="input" id="p1-mulist-search" value="${esc(p1.muListQuery)}" placeholder="Tìm nhanh thuật ngữ / nghĩa..." style="max-width:240px;" />
            ${fs.flaggedCount > 0 ? `${renderFlaggedBatchSelect(fs.flaggedCount, "p1-mulist-flagged-batch")}<button type="button" class="btn btn-sm btn-primary" data-p1-muorig="flagged">${ic("actions/next.png", "ic-sm", 15)}Làm Bảng ôn</button>` : ""}
            ${fs.flaggedCount > 0 ? `<button type="button" class="btn btn-sm" id="p1-mu-unflag-all">${ic("actions/cross.png", "ic-sm", 15)}Bỏ ghim hết</button>` : ""}
          </div>
          <div class="table-wrap">
            <table id="p1-mulist-table">
              <thead><tr><th style="width:90px;">Ghim</th><th>Thuật ngữ</th><th>Nghĩa &amp; Neo</th><th>Định nghĩa</th></tr></thead>
              <tbody>
                ${filteredPool
                  .map((v) => {
                    const isFl = !!(mMap[v.id] && mMap[v.id].flagged);
                    const sText = `${v.term} ${v.vi} ${v.keyword} ${v.definition}`.toLowerCase();
                    const hidden = qLow && !sText.includes(qLow) ? ' style="display:none;"' : "";
                    return `
                      <tr data-search="${esc(sText)}"${hidden}>
                        <td><button type="button" class="btn btn-sm ${isFl ? "btn-primary" : ""}" data-p1-mu-flag="${esc(v.id)}">${isFl ? `${ic("ui/pin.png", "ic-sm", 15)}Ghim` : "Ghim"}</button></td>
                        <td><strong>${esc(v.term)}</strong><br/><span class="badge">U${v.unit}</span></td>
                        <td>${esc(v.vi)}${v.keyword ? `<br/><mark class="mu-anchor">${esc(v.keyword)}</mark>` : ""}</td>
                        <td>${renderDefWithAnchor(v.definition, v.keyword)}</td>
                      </tr>
                    `;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        `;
      }
      const data = getActiveMatchupData();
      if (p1.muMode === "orig" && p1.muOrigIdx === "flagged" && !data) {
        return `
          ${subBar}
          ${origNavBar}
          <div class="alert">Chưa có từ nào được ghim. Vào <strong>${ic("ui/list.png")}Full</strong> hoặc bấm nút <strong>${ic("ui/pin.png")}Ôn</strong> cạnh bất kỳ thuật ngữ nào để thêm vào bảng ôn riêng này.</div>
        `;
      }
      const letters = data.definitions.map((d) => d.letter);
      let okCount = 0;
      if (p1.muChecked) data.items.forEach((it) => { if (p1.muAns[it.num] === it.answer) okCount++; });
      const allAnswered = data.items.every((it) => !!p1.muAns[it.num]);

      let modeHeader = "";
      if (p1.muMode === "smart") {
        const pGreen = Math.round((fs.green / fs.total) * 100);
        const pYellow = Math.round((fs.yellow / fs.total) * 100);
        const pRed = Math.round((fs.red / fs.total) * 100);
        modeHeader = `
          <div class="mu-funnel-card card-ornate">
            ${fs.green === fs.total ? `<img class="card-corner-tr" width="32" height="32" src="assets/frames/corner.png" alt="" />` : ""}
            <div class="mu-funnel-top">
              <div>
                <strong>Phễu 115 câu</strong>
                ${fs.green === fs.total ? `<span class="badge badge-done" style="margin-left:6px;">${ic("ui/crown.png", "ic-sm", 15)}Chắc 100%!</span>` : ""}
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <button type="button" class="btn btn-sm ${p1.muPreviewOpen ? "btn-primary" : ""}" id="p1-mu-preview-toggle" title="Xem nhanh 5 từ">${ic("actions/eye.png", "ic-sm", 15)}Xem</button>
                ${fs.wrongCount > 0 ? `<button type="button" class="btn btn-sm ${p1.muSmartFilter === "wrong" ? "btn-primary" : ""}" id="p1-mu-wrong-only">${ic("actions/cross.png", "ic-sm", 15)}Sai (${fs.wrongCount})</button>` : ""}
                ${fs.flaggedCount > 0 ? `<button type="button" class="btn btn-sm ${p1.muSmartFilter === "flagged" ? "btn-primary" : ""}" id="p1-mu-flag-only">${ic("ui/pin.png")}Ghim (${fs.flaggedCount})</button>` : ""}
                <button type="button" class="btn btn-sm" id="p1-open-flagged-list" title="Mở danh sách toàn bộ từ đã ghim">${ic("ui/list.png")}DS Ghim</button>
                <button type="button" class="btn btn-sm" id="p1-mu-reset-funnel" title="Đặt lại tiến độ phễu">${ic("actions/reset.png", "ic-sm", 15)}</button>
              </div>
            </div>
            <div class="mu-funnel-bar" aria-label="Tiến độ phễu 115 câu">
              <div class="mu-funnel-seg-green" style="width:${pGreen}%"></div>
              <div class="mu-funnel-seg-yellow" style="width:${pYellow}%"></div>
              <div class="mu-funnel-seg-red" style="width:${pRed}%"></div>
            </div>
            <div class="mu-funnel-badges">
              <span class="badge badge-done">${ic("actions/check.png", "ic-sm", 15)}Chắc 100%: ${fs.green}/${fs.total}</span>
              <span class="badge badge-warn">◐ Đang nhớ (1/2): ${fs.yellow}</span>
              <span class="badge badge-error">${ic("actions/cross.png", "ic-sm", 15)}Sai: ${fs.wrongCount}</span>
              <span class="badge">${ic("ui/pin.png", "ic-sm", 15)}Cần ôn: ${fs.flaggedCount}</span>
              <span class="badge">Chưa học: ${fs.unseen}</span>
            </div>
            ${
              p1.muPreviewOpen
                ? `<div class="mu-preview-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                      <strong>Xem nhanh 5 từ:</strong>
                      <button type="button" class="btn btn-sm btn-primary" id="p1-mu-preview-close">${ic("actions/check.png", "ic-sm", 15)}Ẩn đi &amp; Nối ngay!</button>
                    </div>
                    ${data.items.map((it) => `<div><strong>${it.num}. ${esc(it.term)}</strong>${it.vi ? ` — <em>${esc(it.vi)}</em>` : ""}${it.keyword ? ` · Neo: <mark class="mu-anchor">${esc(it.keyword)}</mark>` : ""}</div>`).join("")}
                  </div>`
                : ""
            }
          </div>
        `;
      } else if (p1.muMode === "orig") {
        if (p1.muOrigIdx === "flagged") {
          modeHeader = `
            ${origNavBar}
            <div class="mu-funnel-card card-ornate">
              <img class="card-bookmark-tag" width="20" height="26" src="assets/frames/bookmark.png" alt="" />
              <div class="mu-funnel-top" style="margin-bottom:0;padding-right:26px;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <strong>${esc(data.title || "")}</strong>
                  ${data.totalRounds > 1 ? `<span class="badge">Lượt ${data.roundIdx}/${data.totalRounds}</span>` : ""}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                  <label for="p1-mu-flagged-batch" style="display:inline-flex;align-items:center;gap:5px;font-size:0.85rem;font-weight:600;color:var(--ink-secondary);">
                    ${ic("actions/gear.png", "ic-sm", 14)}Mỗi lần:
                  </label>
                  ${renderFlaggedBatchSelect(fs.flaggedCount, "p1-mu-flagged-batch")}
                  ${
                    data.totalRounds > 1
                      ? `<button type="button" class="btn btn-sm" id="p1-mu-flagged-prev" title="Quay lại lượt trước" ${data.roundIdx <= 1 ? "disabled" : ""}>←</button>
                         <button type="button" class="btn btn-sm ${(p1.muChecked || allAnswered) ? "btn-primary" : ""}" id="p1-mu-flagged-next-top" title="Chuyển sang lượt từ ghim tiếp theo">${ic("actions/next.png", "ic-sm", 14)}${data.roundIdx < data.totalRounds ? "Lượt tiếp" : "Vòng mới"}</button>`
                      : ""
                  }
                </div>
              </div>
            </div>
          `;
        } else {
          modeHeader = `
            ${origNavBar}
            <div class="mu-funnel-card">
              <div class="mu-funnel-top" style="margin-bottom:0;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <strong>${esc(data.title || "")}</strong>
                  ${data.totalRounds > 1 ? `<span class="badge">Lượt ${data.roundIdx}/${data.totalRounds}</span>` : ""}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                  <label for="p1-mu-orig-batch" style="display:inline-flex;align-items:center;gap:5px;font-size:0.85rem;font-weight:600;color:var(--ink-secondary);">
                    ${ic("actions/gear.png", "ic-sm", 14)}Mỗi lần:
                  </label>
                  ${renderOrigBatchSelect(data.totalItems || data.items.length, "p1-mu-orig-batch")}
                  ${
                    data.totalRounds > 1
                      ? `<button type="button" class="btn btn-sm" id="p1-mu-orig-prev" title="Quay lại lượt trước" ${data.roundIdx <= 1 ? "disabled" : ""}>←</button>
                         <button type="button" class="btn btn-sm ${(p1.muChecked || allAnswered) ? "btn-primary" : ""}" id="p1-mu-orig-next-top" title="Chuyển sang lượt tiếp theo">${ic("actions/next.png", "ic-sm", 14)}${data.roundIdx < data.totalRounds ? "Lượt tiếp" : "Vòng mới"}</button>`
                      : ""
                  }
                </div>
              </div>
            </div>
          `;
        }
      } else {
        modeHeader = `<div style="margin-bottom:12px;"><button type="button" class="btn btn-sm btn-primary" id="p1-mu-regen">${ic("actions/shuffle.png", "ic-sm", 15)}Sinh bảng mới (${p1.muGenData.items.length} cặp)</button></div>`;
      }

      return `
        ${subBar}
        ${modeHeader}
        <div class="table-wrap">
          <table class="mu-stable-table">
            <thead><tr><th style="width:24%;">Thuật ngữ</th><th style="width:125px;">Chọn</th><th>Định nghĩa</th></tr></thead>
            <tbody>
              ${data.items
                .map((it, idx) => {
                  const def = data.definitions[idx];
                  const defOwner = data.items.find((x) => x.answer === def.letter);
                  const val = p1.muAns[it.num] || "";
                  const showFeedback = p1.muChecked || (p1.muInstant && val !== "");
                  const ok = showFeedback && val === it.answer;
                  const bad = showFeedback && val !== it.answer;
                  const mMap = ensureMuMastery();
                  const isFlagged = !!(it.vocabId && mMap[it.vocabId] && mMap[it.vocabId].flagged);
                  const isAnalyzed = !!p1.muAnalyzed[it.num];
                  const correctDef = data.definitions.find((d) => d.letter === it.answer);
                  const cp = isAnalyzed ? findConfusablePair(it.term) : null;
                  const confused = bad && val ? data.items.find((x) => x.answer === val) : null;
                  const contrastRow = bad
                    ? `<tr class="mu-contrast-row"><td colspan="3">
                        <div><strong>${ic("actions/check.png", "ic-sm", 15)}Đáp án đúng (${it.answer}):</strong> ${esc(it.term)}${it.vi ? ` <em>(${esc(it.vi)})</em>` : ""}${it.keyword ? ` · Neo: <mark class="mu-anchor">${esc(it.keyword)}</mark>` : ""}</div>
                        ${confused ? `<div style="margin-top:4px;"><strong>${ic("actions/cross.png", "ic-sm", 15)}Chọn nhầm (${val}):</strong> ${esc(confused.term)}${confused.vi ? ` <em>(${esc(confused.vi)})</em>` : ""}${confused.keyword ? ` · Neo: <mark class="mu-anchor">${esc(confused.keyword)}</mark>` : ""}</div>` : ""}
                      </td></tr>`
                    : "";
                  const analysisRow = showFeedback && isAnalyzed && correctDef
                    ? `<tr class="mu-analysis-row"><td colspan="3">
                        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                          <strong>${ic("actions/search.png", "ic-sm", 15)}Phân tích: ${esc(it.term)}</strong>
                          ${it.vi ? `<span>— <em>${esc(it.vi)}</em></span>` : ""}
                        </div>
                        <div style="margin-top:4px;"><strong>Mẹo chốt 2 giây:</strong> Gặp từ khóa neo ${it.keyword ? `<mark class="mu-anchor">${esc(it.keyword)}</mark>` : "<em>trong định nghĩa</em>"} → chốt ngay <strong>${esc(it.term)}</strong>.</div>
                        <div style="margin-top:4px;"><strong>Định nghĩa chuẩn (${it.answer}):</strong> ${renderDefWithAnchor(correctDef.text, it.keyword, true)}</div>
                        ${cp ? `<div style="margin-top:4px;">${ic("actions/warn.png", "ic-sm", 15)}<strong>Cặp dễ nhầm (${esc(cp.pair)}):</strong> ${esc(cp.leftHint)} ⇄ ${esc(cp.rightHint)}</div>` : ""}
                      </td></tr>`
                    : "";
                  const rowTools = (showFeedback || it.vocabId)
                    ? `<div class="mu-row-tools">
                        ${showFeedback ? `<button type="button" class="mu-mini-btn ${isAnalyzed ? "active" : ""}" data-p1-mu-analyze="${it.num}">${ic("actions/search.png", "ic-sm", 15)}Phân tích</button>` : ""}
                        ${it.vocabId ? `<button type="button" class="mu-mini-btn ${isFlagged ? "flagged" : ""}" data-p1-mu-flag="${esc(it.vocabId)}" title="Đánh dấu cần ôn lại">${ic("ui/pin.png", "ic-sm", 15)}${isFlagged ? "Đã ghim" : "Ôn"}</button>` : ""}
                      </div>`
                    : "";
                  return `
                    <tr>
                      <td><strong>${it.num}. ${esc(it.term)}</strong>${rowTools}</td>
                      <td>
                        <select class="select" data-p1-mu-q="${it.num}" ${p1.muChecked ? "disabled" : ""}>
                          <option value="">--</option>
                          ${letters.map((l) => `<option value="${l}" ${val === l ? "selected" : ""}>${l}</option>`).join("")}
                        </select>
                        ${ok ? `<span class="badge badge-done" style="margin-top:4px;">${ic("actions/check.png", "ic-sm", 15)}Đúng</span>` : ""}
                        ${bad ? `<span class="badge badge-error" style="margin-top:4px;">Sai · Đáp án: ${it.answer}</span>` : ""}
                      </td>
                      <td><strong>${def.letter}.</strong> ${renderDefWithAnchor(def.text, defOwner?.keyword)}</td>
                    </tr>
                    ${contrastRow}
                    ${analysisRow}
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
        <div style="margin-top:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="p1-mu-check" ${p1.muChecked ? "disabled" : ""}>Chấm điểm</button>
          ${p1.muChecked ? `<button type="button" class="btn" id="p1-mu-analyze-all">${data.items.every((it) => p1.muAnalyzed[it.num]) ? "Ẩn phân tích" : `${ic("actions/search.png", "ic-sm", 15)}Phân tích tất cả`}</button>` : ""}
          ${
            p1.muMode === "smart"
              ? `<button type="button" class="btn ${(p1.muChecked || allAnswered) ? "btn-primary" : ""}" id="p1-mu-smart-next">${ic("actions/next.png", "ic-sm", 15)}Tiếp 5</button>`
              : p1.muMode === "orig" && p1.muOrigIdx === "flagged"
                ? `${
                    data.totalRounds > 1
                      ? `<button type="button" class="btn ${(p1.muChecked || allAnswered) ? "btn-primary" : ""}" id="p1-mu-flagged-next">${ic("actions/next.png", "ic-sm", 15)}${data.roundIdx < data.totalRounds ? `Lượt tiếp (${data.roundIdx + 1}/${data.totalRounds})` : `Vòng mới (1/${data.totalRounds})`}</button>`
                      : ""
                  }
                  <button type="button" class="btn" id="p1-mu-flagged-retry" title="Giữ nguyên các từ của lượt này, đảo vị trí định nghĩa để làm lại">${ic("actions/reset.png", "ic-sm", 15)}Làm lại lượt này</button>
                  <button type="button" class="btn" id="p1-mu-reset" title="Xáo trộn toàn bộ từ đã ghim từ Lượt 1">${ic("actions/shuffle.png", "ic-sm", 15)}Trộn bộ mới</button>`
                : p1.muMode === "orig" && data.totalRounds > 1
                  ? `<button type="button" class="btn ${(p1.muChecked || allAnswered) ? "btn-primary" : ""}" id="p1-mu-orig-next">${ic("actions/next.png", "ic-sm", 15)}${data.roundIdx < data.totalRounds ? `Lượt tiếp (${data.roundIdx + 1}/${data.totalRounds})` : `Vòng mới (1/${data.totalRounds})`}</button>
                     <button type="button" class="btn" id="p1-mu-orig-retry" title="Giữ nguyên các từ của lượt này, đảo vị trí định nghĩa để làm lại">${ic("actions/reset.png", "ic-sm", 15)}Làm lại lượt này</button>
                     <button type="button" class="btn" id="p1-mu-reset" title="Trộn toàn bộ câu trong bảng này từ Lượt 1">${ic("actions/shuffle.png", "ic-sm", 15)}Trộn bộ mới</button>`
                  : `<button type="button" class="btn" id="p1-mu-reset">${ic("actions/shuffle.png", "ic-sm", 15)}Làm lại</button>`
          }
          ${p1.muChecked ? `<span class="badge badge-done">Đúng ${okCount} / ${data.items.length}</span>` : ""}
        </div>
      `;
    }

    function renderGapsMode() {
      if (p1.gapMode === "gen" && !p1.gapGenData) generateGaps();
      const box = p1.gapMode === "orig" ? D.part1.gapSets[p1.gapOrigIdx] : p1.gapGenData;
      let okCount = 0;
      if (p1.gapChecked) {
        box.items.forEach((it) => {
          if ((p1.gapAns[it.num] || "").trim().toLowerCase() === it.answer.toLowerCase()) okCount++;
        });
      }

      return `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <button type="button" class="btn btn-sm ${p1.gapMode === "orig" ? "btn-primary" : ""}" data-p1-gapmode="orig">Gốc (20)</button>
          <button type="button" class="btn btn-sm ${p1.gapMode === "gen" ? "btn-primary" : ""}" data-p1-gapmode="gen">∞ Cloze</button>
          ${
            p1.gapMode === "orig"
              ? D.part1.gapSets.map((g, i) => `<button type="button" class="btn btn-sm ${p1.gapOrigIdx === i ? "btn-done" : ""}" data-p1-gaporig="${i}">${esc(g.title)}</button>`).join("")
              : `<button type="button" class="btn btn-sm" id="p1-gap-regen">${ic("actions/shuffle.png")}Sinh bộ Cloze mới</button>`
          }
        </div>
        <div class="alert" style="margin-bottom:12px;">
          <strong>Word Box (bấm từ để điền nhanh):</strong><br/>
          <div style="margin-top:6px;">${box.wordBox.map((w) => `<button type="button" class="word-chip" data-p1-gap-chip="${esc(w)}">${esc(w)}</button>`).join("")}</div>
        </div>
        ${box.items
          .map((it) => {
            const val = p1.gapAns[it.num] || "";
            const ok = p1.gapChecked && val.trim().toLowerCase() === it.answer.toLowerCase();
            const bad = p1.gapChecked && !ok;
            return `
              <div class="q-block">
                <div><strong>Câu ${it.num}:</strong> ${esc(it.prompt)}</div>
                <div style="display:flex;gap:8px;align-items:center;margin-top:6px;flex-wrap:wrap;">
                  <input type="text" class="input" style="max-width:260px;" data-p1-gap-in="${it.num}" value="${esc(val)}" placeholder="Nhập hoặc bấm từ trong Word Box..." ${p1.gapChecked ? "disabled" : ""} />
                  ${ok ? `<span class="badge badge-done">${ic("actions/check.png")}Đúng</span>` : ""}
                  ${bad ? `<span class="badge badge-error">Đáp án: ${esc(it.answer)}</span>` : ""}
                </div>
              </div>
            `;
          })
          .join("")}
        <div style="display:flex;gap:10px;align-items:center;">
          <button type="button" class="btn btn-primary" id="p1-gap-check">Chấm điểm</button>
          <button type="button" class="btn" id="p1-gap-reset">Làm lại</button>
          ${p1.gapChecked ? `<span class="badge badge-done">Đúng ${okCount} / ${box.items.length}</span>` : ""}
        </div>
      `;
    }

    function renderAbcdMode() {
      if (p1.abcdMode === "gen" && !p1.abcdGenItems.length) generateAbcd();
      const items = p1.abcdMode === "orig" ? D.part1.abcdItems : p1.abcdGenItems;

      const controls = `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;align-items:center;">
          <button type="button" class="btn btn-sm ${p1.abcdMode === "funnel120" ? "btn-primary" : ""}" data-p1-abcdmode="funnel120">${ic("nav/funnel120.png")}Phễu 120</button>
          <button type="button" class="btn btn-sm ${p1.abcdMode === "orig" ? "btn-primary" : ""}" data-p1-abcdmode="orig">Gốc (${D.part1.abcdItems.length})</button>
          <button type="button" class="btn btn-sm ${p1.abcdMode === "gen" ? "btn-primary" : ""}" data-p1-abcdmode="gen">∞ 3 Chiều</button>
          ${
            p1.abcdMode === "gen"
              ? `
                <select class="select" id="p1-abcd-dir" style="max-width:210px;">
                  <option value="def2term" ${p1.abcdDir === "def2term" ? "selected" : ""}>Định nghĩa → Thuật ngữ</option>
                  <option value="term2def" ${p1.abcdDir === "term2def" ? "selected" : ""}>Thuật ngữ → Định nghĩa</option>
                  <option value="kw2term" ${p1.abcdDir === "kw2term" ? "selected" : ""}>Từ khóa 2 giây → Thuật ngữ</option>
                </select>
                <button type="button" class="btn btn-sm" id="p1-abcd-regen">${ic("actions/shuffle.png")}Sinh bộ mới</button>
              `
              : ""
          }
          ${
            p1.abcdMode !== "funnel120"
              ? `<button type="button" class="btn btn-sm ${p1.abcdView === "rapid" ? "btn-done" : ""}" id="p1-abcd-view-toggle">
                  ${ic("nav/funnel120.png")}Luyện Nhanh 1-câu
                </button>`
              : ""
          }
        </div>
      `;

      if (p1.abcdMode === "funnel120") {
        return `${controls}${renderFunnel120Mode()}`;
      }

      if (p1.abcdView === "rapid") {
        if (p1.rapidIdx >= items.length) {
          return `
            ${controls}
            <div class="card" style="text-align:center;">
              <h3 style="margin-top:0;">Hoàn thành lượt Luyện Nhanh!</h3>
              <p style="font-size:1.35rem;font-weight:700;color:var(--accent);">${p1.rapidScore} / ${items.length} câu đúng</p>
              <button type="button" class="btn btn-primary" id="p1-rapid-restart">Luyện tiếp lượt mới</button>
            </div>
          `;
        }
        const cur = items[p1.rapidIdx];
        const letters = ["A", "B", "C", "D"];
        return `
          ${controls}
          <div class="q-block" style="max-width:740px;margin:0 auto;">
            <div style="display:flex;justify-content:space-between;margin-bottom:10px;">
              <span class="badge">Câu ${p1.rapidIdx + 1} / ${items.length}</span>
              <span class="kbd-hint">Phím tắt: <code>1</code>–<code>4</code> chọn · <code>Enter</code> câu tiếp</span>
            </div>
            <p style="font-size:1.08rem;font-weight:600;margin-top:0;">${esc(cur.question)}</p>
            <div class="option-list">
              ${letters
                .map((k, idx) => {
                  if (!cur.options[k]) return "";
                  let cls = "option-btn";
                  if (p1.rapidPicked) {
                    if (k === cur.answer) cls += " correct";
                    else if (k === p1.rapidPicked) cls += " wrong";
                  }
                  return `<button type="button" class="${cls}" data-p1-rapid-pick="${k}" ${p1.rapidPicked ? "disabled" : ""}><strong>[${idx + 1}] ${k}.</strong> ${esc(cur.options[k])}</button>`;
                })
                .join("")}
            </div>
            ${
              p1.rapidPicked
                ? `
                  <div style="margin-top:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                    <span>${cur.keyword ? `Từ khóa: <span class="kw-pill">${esc(cur.keyword)}</span>` : ""}</span>
                    <button type="button" class="btn btn-primary" id="p1-rapid-next">Câu tiếp theo →</button>
                  </div>
                `
                : ""
            }
          </div>
        `;
      }

      let okCount = 0;
      if (p1.abcdChecked) items.forEach((it) => { if (p1.abcdAns[it.num] === it.answer) okCount++; });
      return `
        ${controls}
        ${items
          .map((it) => {
            const picked = p1.abcdAns[it.num];
            return `
              <div class="q-block">
                <div><strong>Câu ${it.num}:</strong> ${esc(it.question)}</div>
                <div class="option-list" style="grid-template-columns:repeat(2,minmax(0,1fr));">
                  ${Object.entries(it.options)
                    .map(([k, txt]) => {
                      let cls = "option-btn";
                      if (p1.abcdChecked) {
                        if (k === it.answer) cls += " correct";
                        else if (k === picked) cls += " wrong";
                      } else if (picked === k) cls += " selected";
                      return `<button type="button" class="${cls}" data-p1-abcd-q="${it.num}" data-opt="${k}" ${p1.abcdChecked ? "disabled" : ""}><strong>${k}.</strong> ${esc(txt)}</button>`;
                    })
                    .join("")}
                </div>
              </div>
            `;
          })
          .join("")}
        <div style="display:flex;gap:10px;align-items:center;">
          <button type="button" class="btn btn-primary" id="p1-abcd-check">Chấm điểm (${items.length} câu)</button>
          <button type="button" class="btn" id="p1-abcd-reset">Làm lại</button>
          ${p1.abcdChecked ? `<span class="badge badge-done">Đúng ${okCount} / ${items.length}</span>` : ""}
        </div>
      `;
    }

    function renderFunnel120Mode() {
      const fs = getF120Stats();
      if (!p1.f120Cur) nextF120Question();
      const cur = p1.f120Cur;
      if (!cur) {
        return `<div class="alert">Chưa có từ vựng trong phạm vi hiện tại.</div>`;
      }

      const pGreen = fs.total ? Math.round((fs.green / fs.total) * 100) : 0;
      const pRed = fs.total ? Math.round((fs.wrongCount / fs.total) * 100) : 0;

      const v = cur.vocab;
      const isDef2Term = p1.f120Dir === "def2term";
      const mMap = ensureMuMastery();
      const isFlagged = !!(mMap[v.id] && mMap[v.id].flagged);
      const pickedOpt = p1.f120Picked ? cur.options.find((o) => o.letter === p1.f120Picked) : null;
      const isOk = p1.f120Picked === cur.answerLetter;

      const headerCard = `
        <div class="mu-funnel-card">
          <div class="mu-funnel-top">
            <div>
              <strong>${ic("nav/funnel120.png")}Phễu 120</strong>
              ${fs.green === fs.total ? `<span class="badge badge-done" style="margin-left:6px;">${ic("ui/crown.png")}Thuộc 100%!</span>` : ""}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <button type="button" class="btn btn-sm ${p1.f120Dir === "term2def" ? "btn-primary" : ""}" id="p1-f120-dir" title="Đổi chiều hỏi">${ic("ui/swap.png")}${isDef2Term ? "Nghĩa → Từ" : "Từ → Nghĩa"}</button>
              <button type="button" class="btn btn-sm ${p1.f120Auto ? "btn-primary" : ""}" id="p1-f120-auto" title="Chọn đúng tự động qua câu tiếp theo">${ic("ui/auto.png")}Tự chuyển</button>
              <button type="button" class="btn btn-sm ${p1.f120Anchor ? "btn-primary" : ""}" id="p1-f120-anchor" title="Bôi vàng từ khóa neo">${ic("ui/neo.png")}Neo</button>
              ${fs.wrongCount > 0 ? `<button type="button" class="btn btn-sm ${p1.f120Filter === "wrong" ? "btn-primary" : ""}" id="p1-f120-wrong">${ic("actions/cross.png", "ic-sm", 15)}Sai (${fs.wrongCount})</button>` : ""}
              ${fs.flaggedCount > 0 ? `<button type="button" class="btn btn-sm ${p1.f120Filter === "flagged" ? "btn-primary" : ""}" id="p1-f120-flag">${ic("ui/pin.png")}Ghim (${fs.flaggedCount})</button>` : ""}
              <button type="button" class="btn btn-sm" id="p1-open-flagged-list" title="Mở danh sách toàn bộ từ đã ghim">${ic("ui/list.png")}DS Ghim</button>
              <button type="button" class="btn btn-sm" id="p1-f120-reset" title="Đặt lại tiến độ phễu 120 từ">${ic("actions/reset.png", "ic-sm", 15)}</button>
            </div>
          </div>
          <div class="mu-funnel-bar" aria-label="Tiến độ phễu 120 từ">
            <div class="mu-funnel-seg-green" style="width:${pGreen}%"></div>
            <div class="mu-funnel-seg-red" style="width:${pRed}%"></div>
          </div>
          <div class="mu-funnel-badges">
            <span class="badge badge-done">${ic("actions/check.png", "ic-sm", 15)}Thuộc: ${fs.green}/${fs.total}</span>
            <span class="badge badge-error">${ic("actions/cross.png", "ic-sm", 15)}Sai: ${fs.wrongCount}</span>
            <span class="badge">${ic("ui/pin.png", "ic-sm", 15)}Ghim: ${fs.flaggedCount}</span>
            <span class="badge">Chưa học: ${fs.unseen}</span>
          </div>
        </div>
      `;

      const optionsHtml = `
        <div class="option-list" style="grid-template-columns:${isDef2Term ? "repeat(2,minmax(0,1fr))" : "1fr"};margin-top:12px;">
          ${cur.options
            .map((o, idx) => {
              let cls = "option-btn";
              if (p1.f120Picked) {
                if (o.letter === cur.answerLetter) cls += " correct";
                else if (o.letter === p1.f120Picked) cls += " wrong";
              }
              const labelText = isDef2Term
                ? `<strong>${esc(o.vocab.term)}</strong>`
                : renderDefWithAnchor(o.vocab.definition, o.vocab.keyword, p1.f120Anchor);
              return `<button type="button" class="${cls}" data-p1-f120-pick="${o.letter}" ${p1.f120Picked ? "disabled" : ""} style="text-align:left;"><span class="badge" style="margin-right:6px;">${idx + 1}</span> <strong>${o.letter}.</strong> ${labelText}</button>`;
            })
            .join("")}
        </div>
      `;

      const feedbackHtml = p1.f120Picked
        ? `
          <div class="alert ${isOk ? "alert-done" : "alert-error"}" style="margin-top:12px;">
            ${
              isOk
                ? `<div><strong>${ic("actions/check.png", "ic-sm", 15)}Chính xác!</strong> ${esc(v.term)} — <em>${esc(v.vi)}</em>${v.keyword ? ` · <mark class="mu-anchor">${esc(v.keyword)}</mark>` : ""}</div>`
                : `<div><strong>${ic("actions/cross.png", "ic-sm", 15)}Chọn nhầm (${p1.f120Picked})!</strong> Từ này quay lại vòng ôn.</div>
                   <div style="margin-top:6px;"><strong>${ic("actions/check.png", "ic-sm", 15)}Đáp án đúng (${cur.answerLetter}):</strong> ${esc(v.term)} — <em>${esc(v.vi)}</em>${v.keyword ? ` · <mark class="mu-anchor">${esc(v.keyword)}</mark>` : ""}</div>
                   ${pickedOpt ? `<div style="margin-top:4px;"><strong>${ic("actions/cross.png", "ic-sm", 15)}Vừa chọn nhầm (${pickedOpt.letter}):</strong> ${esc(pickedOpt.vocab.term)} — <em>${esc(pickedOpt.vocab.vi)}</em>${pickedOpt.vocab.keyword ? ` · <mark class="mu-anchor">${esc(pickedOpt.vocab.keyword)}</mark>` : ""}</div>` : ""}`
            }
          </div>
          <div style="margin-top:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-sm ${isFlagged ? "btn-primary" : ""}" id="p1-f120-pin">${ic("ui/pin.png", "ic-sm", 15)}${isFlagged ? "Đã ghim" : "Ghim"}</button>
            </div>
            <button type="button" class="btn btn-primary" id="p1-f120-next">${ic("actions/next.png", "ic-sm", 15)}Tiếp</button>
          </div>
        `
        : "";

      return `
        ${headerCard}
        <div class="q-block" style="max-width:860px;margin:12px auto 0;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <span class="badge">Unit ${v.unit}</span>
          </div>
          <div class="f120-prompt" style="font-size:1.08rem;font-weight:600;color:var(--ink-heading);line-height:1.6;">
            ${isDef2Term ? renderDefWithAnchor(v.definition, v.keyword, p1.f120Anchor) : esc(v.term)}
          </div>
          ${optionsHtml}
          ${feedbackHtml}
        </div>
      `;
    }

    function renderDuelMode() {
      if (!p1.duelItems.length) startDuel();
      if (p1.duelIdx >= p1.duelItems.length) {
        return `
          <div class="card" style="text-align:center;">
            <h3 style="margin-top:0;">Hoàn thành Luyện 10 Cặp Từ Dễ Nhầm!</h3>
            <p style="font-size:1.3rem;font-weight:700;color:var(--accent);">${p1.duelScore} / ${p1.duelItems.length} câu chính xác</p>
            <button type="button" class="btn btn-primary" id="p1-duel-restart">Chơi vòng mới (xáo trộn)</button>
          </div>
        `;
      }
      const cur = p1.duelItems[p1.duelIdx];
      return `
        <div style="max-width:740px;margin:0 auto;">
          <div style="display:flex;justify-content:space-between;margin-bottom:10px;">
            <span class="badge">Cặp dễ nhầm ${p1.duelIdx + 1} / ${p1.duelItems.length} · ${esc(cur.pair)}</span>
            <span class="badge badge-done">Đúng: ${p1.duelScore}</span>
          </div>
          <div class="q-block">
            <p style="font-size:1.08rem;font-weight:600;margin-top:0;">${esc(cur.prompt)}</p>
            <div class="duel-grid">
              ${cur.options
                .map((opt) => {
                  let cls = "duel-card";
                  if (p1.duelPicked) {
                    if (opt === cur.answer) cls += " correct";
                    else if (opt === p1.duelPicked) cls += " wrong";
                  }
                  return `<button type="button" class="${cls}" data-duel-pick="${esc(opt)}" ${p1.duelPicked ? "disabled" : ""}>${esc(opt)}</button>`;
                })
                .join("")}
            </div>
            ${
              p1.duelPicked
                ? `
                  <div class="alert ${p1.duelPicked === cur.answer ? "alert-done" : "alert-error"}" style="margin-top:12px;">
                    Mẹo phân biệt 1 giây: <span class="kw-pill">${esc(cur.hint)}</span>
                  </div>
                  <div style="margin-top:10px;text-align:right;">
                    <button type="button" class="btn btn-primary" id="p1-duel-next">Câu tiếp theo →</button>
                  </div>
                `
                : ""
            }
          </div>
        </div>
      `;
    }

    function renderTypingMode() {
      if (!p1.typeItems.length) startTyping();
      if (p1.typeIdx >= p1.typeItems.length) {
        return `
          <div class="card" style="text-align:center;">
            <h3 style="margin-top:0;">Hoàn thành Luyện Gõ Chính Tả!</h3>
            <p style="font-size:1.3rem;font-weight:700;color:var(--accent);">${p1.typeScore} / ${p1.typeItems.length} từ chính xác</p>
            <button type="button" class="btn btn-primary" id="p1-type-restart">Sinh bộ từ mới</button>
          </div>
        `;
      }
      const cur = p1.typeItems[p1.typeIdx];
      const hintPreview = p1.typeHintLen > 0 ? cur.term.slice(0, p1.typeHintLen) + "…" : "";
      return `
        <div class="q-block" style="max-width:680px;margin:0 auto;">
          <div style="display:flex;justify-content:space-between;margin-bottom:10px;">
            <span class="badge">Từ ${p1.typeIdx + 1} / ${p1.typeItems.length} · Unit ${cur.unit}</span>
            <span class="badge badge-done">Đúng: ${p1.typeScore}</span>
          </div>
          <div style="font-size:1.1rem;font-weight:700;color:var(--accent);margin-bottom:6px;">${esc(cur.vi)}</div>
          <div style="margin-bottom:8px;">Từ khóa 2 giây: <span class="kw-pill">${esc(cur.keyword)}</span></div>
          <p style="margin-top:0;">${esc(cur.definition)}</p>
          <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" id="p1-type-hint">Gợi ý 1 chữ cái ${hintPreview ? `(${esc(hintPreview)})` : ""}</button>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <input type="text" class="input" id="p1-type-input" value="${esc(p1.typeInput)}" placeholder="Gõ thuật ngữ tiếng Anh..." ${p1.typeChecked ? "disabled" : ""} />
            <button type="button" class="btn btn-primary" id="p1-type-check" ${p1.typeChecked ? "disabled" : ""}>Kiểm tra</button>
          </div>
          ${
            p1.typeChecked
              ? `
                <div class="alert ${p1.typeCorrect ? "alert-done" : "alert-error"}" style="margin-top:12px;">
                  ${p1.typeCorrect ? "✓ Chính xác!" : `Chưa đúng. Đáp án chuẩn: <strong>${esc(cur.term)}</strong>`}
                </div>
                <div style="margin-top:10px;text-align:right;">
                  <button type="button" class="btn btn-primary" id="p1-type-next">Từ tiếp theo →</button>
                </div>
              `
              : ""
          }
        </div>
      `;
    }

    function renderWrongMode() {
      const s = getState();
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <h3 style="margin:0;">Kho Câu Hay Sai (${s.wrongBank.length} câu) &amp; Ôn SM-2</h3>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-sm btn-primary" id="p1-sm2-drill">${ic("nav/funnel120.png")}Ôn nhóm từ SM-2 yếu nhất</button>
            ${s.wrongBank.length ? `<button type="button" class="btn btn-sm" id="p1-wrong-clear-all">Xóa sạch kho</button>` : ""}
          </div>
        </div>
        ${
          !s.wrongBank.length
            ? `<div class="alert alert-done" style="text-align:center;"><img class="spot-empty" width="88" height="70" src="assets/spots/zen.png" alt="" />Kho câu sai đang trống — làm tốt lắm!</div>`
            : s.wrongBank
                .map(
                  (w) => `
                  <div class="q-block" style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
                    <div>
                      <span class="badge">${esc(w.kind)}</span>
                      <div style="margin-top:4px;font-weight:600;">${esc(w.prompt)}</div>
                      <div style="font-size:0.86rem;color:var(--done);margin-top:4px;">Đáp án: <strong>${esc(w.answer)}</strong> ${w.hint ? `· <span class="kw-pill">${esc(w.hint)}</span>` : ""}</div>
                    </div>
                    <button type="button" class="btn btn-sm btn-done" data-clear-wrong="${esc(w.id)}">${ic("actions/check.png", "ic-sm", 15)}Đã nhớ</button>
                  </div>
                `
                )
                .join("")
        }
      `;
    }

    function render() {
      const s = getState();
      let content = "";
      if (p1.sub === "exam") content = renderExamMode();
      else if (p1.sub === "matchup") content = renderMatchupMode();
      else if (p1.sub === "gaps") content = renderGapsMode();
      else if (p1.sub === "abcd") content = renderAbcdMode();
      else if (p1.sub === "duel") content = renderDuelMode();
      else if (p1.sub === "wrong") content = renderWrongMode();
      else content = renderExamMode();

      return `
        <div class="section-header">
          <div>
            <h1 class="section-title">Part I · Vocabulary (3.0đ)</h1>
          </div>
          <button type="button" class="btn btn-sm ${p1.showTopDash ? "btn-primary" : ""}" id="p1-toggle-dash" title="Mở/ẩn thống kê &amp; bộ lọc Unit">${ic("actions/gear.png", "ic-sm", 15)}</button>
        </div>
        ${p1.showTopDash ? renderTopDashboard() : ""}
        <div class="card">
          <div class="sub-tabs">
            <button type="button" class="sub-tab ${p1.sub === "exam" ? "active" : ""}" data-p1sub="exam">${ic("nav/mock.png")}Đề 3.0đ</button>
            <button type="button" class="sub-tab ${p1.sub === "matchup" ? "active" : ""}" data-p1sub="matchup">${ic("nav/matchup.png")}Match-up</button>
            <button type="button" class="sub-tab ${p1.sub === "gaps" ? "active" : ""}" data-p1sub="gaps">${ic("nav/gaps.png")}Gaps</button>
            <button type="button" class="sub-tab ${p1.sub === "abcd" ? "active" : ""}" data-p1sub="abcd">${ic("nav/abcd.png")}ABCD</button>
            <button type="button" class="sub-tab ${p1.sub === "duel" ? "active" : ""}" data-p1sub="duel">${ic("nav/duel.png")}10 Cặp</button>
            <button type="button" class="sub-tab ${p1.sub === "wrong" ? "active" : ""}" data-p1sub="wrong">${ic("nav/wrong.png")}Sai (${s.wrongBank.length})</button>
          </div>
          ${content}
        </div>
      `;
    }

    function openWrongTab() {
      p1.sub = "wrong";
    }

    function handleClick(t, reRender) {
      if (t.id === "p1-toggle-dash") {
        p1.showTopDash = !p1.showTopDash;
        reRender();
        return true;
      }
      if (t.matches("[data-p1sub]")) {
        clearTimeout(p1.f120AutoTimer);
        p1.f120AutoTimer = null;
        p1.sub = t.dataset.p1sub;
        reRender();
        return true;
      }
      if (t.matches("[data-p1-scope]")) {
        p1.scope = t.dataset.p1Scope === p1.scope ? "all" : t.dataset.p1Scope;
        p1.examData = null;
        p1.muGenData = null;
        p1.gapGenData = null;
        p1.abcdGenItems = [];
        p1.typeItems = [];
        p1.arenaPairs = [];
        reRender();
        return true;
      }
      if (t.id === "p1-ext-toggle") {
        p1.includeExtended = !p1.includeExtended;
        p1.examData = null;
        p1.muGenData = null;
        p1.gapGenData = null;
        p1.abcdGenItems = [];
        p1.typeItems = [];
        p1.arenaPairs = [];
        reRender();
        return true;
      }
      // Exam 3.0đ
      if (t.matches("[data-p1-exmode]")) {
        p1.examMode = t.dataset.p1Exmode;
        if (p1.examMode === "pack") loadPackExam(p1.examPackIdx);
        else if (p1.examMode === "custom") generateCustomExam();
        else generateExam30();
        reRender();
        return true;
      }
      if (t.matches("[data-p1-excfg-unit]")) {
        const raw = t.dataset.p1ExcfgUnit;
        const cfg = getCustomExamCfg();
        if (raw === "all") {
          cfg.units = [];
        } else {
          const u = Number(raw);
          const list = Array.isArray(cfg.units) ? [...cfg.units] : [];
          const pos = list.indexOf(u);
          if (pos >= 0) list.splice(pos, 1);
          else list.push(u);
          cfg.units = list;
        }
        saveCustomExamCfg();
        generateCustomExam();
        reRender();
        return true;
      }
      if (t.id === "p1-excustom-build") {
        generateCustomExam();
        reRender();
        return true;
      }
      if (t.matches("[data-p1-expack]")) {
        loadPackExam(Number(t.dataset.p1Expack));
        reRender();
        return true;
      }
      if (t.id === "p1-expack-retry") {
        loadPackExam(p1.examPackIdx);
        reRender();
        return true;
      }
      if (t.id === "p1-expack-next-unclean") {
        const pk = ensureExamPackState();
        let nextIdx = -1;
        for (let off = 1; off <= 23; off++) {
          const cand = (p1.examPackIdx + off) % 23;
          if (!(pk[cand] && pk[cand].perfect)) {
            nextIdx = cand;
            break;
          }
        }
        if (nextIdx === -1) {
          showToast("Chúc mừng! Anh đã sạch 100% cả 23/23 đề 3.0đ!");
          nextIdx = (p1.examPackIdx + 1) % 23;
        }
        loadPackExam(nextIdx);
        reRender();
        return true;
      }
      if (t.id === "p1-expack-reset") {
        if (confirm("Đặt lại tiến độ sạch 23 đề 3.0đ?")) {
          getState().exam30Pack = {};
          saveState();
          loadPackExam(0);
          reRender();
        }
        return true;
      }
      if (t.id === "p1-ex-new") {
        if (p1.examMode === "pack") loadPackExam(p1.examPackIdx);
        else if (p1.examMode === "custom") generateCustomExam();
        else generateExam30();
        reRender();
        return true;
      }
      if (t.id === "p1-ex-new2") {
        if (p1.examMode === "pack") loadPackExam((p1.examPackIdx + 1) % 23);
        else if (p1.examMode === "custom") generateCustomExam();
        else generateExam30();
        reRender();
        return true;
      }
      if (t.id === "p1-ex-timer-toggle") {
        if (p1.examTimerRunning) {
          clearInterval(p1.examTimerId);
          p1.examTimerRunning = false;
        } else {
          p1.examTimerRunning = true;
          p1.examTimerId = setInterval(() => {
            if (p1.examTimerSec > 0) {
              p1.examTimerSec--;
              const el = document.getElementById("p1-exam-clock");
              if (el) {
                const m = Math.floor(p1.examTimerSec / 60);
                const s = p1.examTimerSec % 60;
                el.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
              }
            } else {
              clearInterval(p1.examTimerId);
              p1.examTimerRunning = false;
              showToast("Hết 15 phút làm Part I!");
            }
          }, 1000);
        }
        reRender();
        return true;
      }
      if (t.matches("[data-p1-ex-chip]")) {
        const empty = p1.examData.gapItems.find((it) => !(p1.examBAns[it.num] || "").trim());
        const num = p1.activeGapNum || (empty ? empty.num : p1.examData.gapItems[0].num);
        p1.examBAns[num] = t.dataset.p1ExChip;
        p1.activeGapNum = null;
        reRender();
        return true;
      }
      if (t.matches("[data-p1-ex-abcd]")) {
        p1.examBAns[Number(t.dataset.p1ExAbcd)] = t.dataset.opt;
        reRender();
        return true;
      }
      if (t.id === "p1-ex-check") {
        p1.examChecked = true;
        clearInterval(p1.examTimerId);
        p1.examTimerRunning = false;
        const totalQ = p1.examData.matchup.items.length + p1.examData.gapItems.length + p1.examData.abcdItems.length;
        let correctQ = 0;
        p1.examData.matchup.items.forEach((it) => {
          const ok = p1.examMuAns[it.num] === it.answer;
          if (ok) correctQ++;
          else addWrongItem({ id: `v-${it.vocabId}`, kind: "Part I Đề 3.0đ", prompt: it.term, answer: it.vi || it.answer, hint: it.keyword || "" });
          if (it.vocabId) recordTermResult(it.vocabId, ok);
        });
        p1.examData.gapItems.forEach((it) => {
          const ok = (p1.examBAns[it.num] || "").trim().toLowerCase() === it.answer.toLowerCase();
          if (ok) correctQ++;
          else addWrongItem({ id: `v-${it.vocabId || it.prompt.slice(0, 32)}`, kind: "Part I Đề 3.0đ", prompt: it.prompt, answer: it.answer, hint: it.keyword || "" });
          if (it.vocabId) recordTermResult(it.vocabId, ok);
        });
        p1.examData.abcdItems.forEach((it) => {
          const ok = p1.examBAns[it.num] === it.answer;
          if (ok) correctQ++;
          else addWrongItem({ id: `v-${it.vocabId || it.question.slice(0, 32)}`, kind: "Part I Đề 3.0đ", prompt: it.question, answer: it.answer, hint: it.keyword || "" });
          if (it.vocabId) recordTermResult(it.vocabId, ok);
        });
        const roundedScore = totalQ > 0 ? Math.round((correctQ / totalQ) * 300) / 100 : 0;
        if (p1.examMode === "pack" && typeof p1.examData.packIdx === "number") {
          const pk = ensureExamPackState();
          const prev = pk[p1.examData.packIdx] || { best: 0, perfect: false, attempts: 0 };
          pk[p1.examData.packIdx] = {
            best: Math.max(prev.best || 0, roundedScore),
            perfect: !!(prev.perfect || roundedScore >= 3.0),
            attempts: (prev.attempts || 0) + 1,
          };
        }
        const st = ensureStats().part1Stats;
        st.attempts++;
        st.history.push({ score: roundedScore, date: new Date().toISOString().slice(0, 10) });
        saveState();
        reRender();
        return true;
      }

      // Match-up & Arena
      if (t.matches("[data-p1-mumode]")) {
        p1.muMode = t.dataset.p1Mumode;
        if (p1.muMode === "arena" && !p1.arenaPairs.length) startArena();
        reRender();
        return true;
      }
      if (t.matches("[data-p1-muorig]")) {
        const raw = t.dataset.p1Muorig;
        p1.muOrigIdx = raw === "flagged" || raw === "list" ? raw : Number(raw);
        if (p1.muOrigIdx === "flagged") buildFlaggedOrigSet("keep");
        else if (typeof p1.muOrigIdx === "number") buildOrigTableSet(p1.muOrigIdx, "keep");
        resetMuRoundUi();
        reRender();
        return true;
      }
      if (t.matches("[data-p1-mulist-filter]")) {
        p1.muListFilter = t.dataset.p1MulistFilter;
        reRender();
        return true;
      }
      if (t.id === "p1-open-flagged-list") {
        clearTimeout(p1.f120AutoTimer);
        p1.f120AutoTimer = null;
        p1.sub = "matchup";
        p1.muMode = "orig";
        p1.muOrigIdx = "list";
        p1.muListFilter = getMuFunnelStats().flaggedCount > 0 ? "flagged" : "all";
        reRender();
        return true;
      }
      if (t.id === "p1-mu-unflag-all") {
        if (confirm("Bỏ ghim toàn bộ các từ đã đánh dấu?")) {
          const m = ensureMuMastery();
          Object.keys(m).forEach((k) => {
            if (m[k]) m[k].flagged = false;
          });
          p1.muFlaggedData = null;
          p1.muFlaggedBatches = [];
          p1.muFlaggedBatchIdx = 0;
          saveState();
          showToast("Đã bỏ ghim toàn bộ.");
          reRender();
        }
        return true;
      }
      if (t.id === "p1-mu-preview-toggle") {
        p1.muPreviewOpen = !p1.muPreviewOpen;
        reRender();
        return true;
      }
      if (t.id === "p1-mu-preview-close") {
        p1.muPreviewOpen = false;
        reRender();
        return true;
      }
      if (t.matches("[data-p1-mu-analyze]")) {
        const qNum = Number(t.dataset.p1MuAnalyze);
        p1.muAnalyzed[qNum] = !p1.muAnalyzed[qNum];
        reRender();
        return true;
      }
      if (t.matches("[data-p1-mu-flag]")) {
        const vid = t.dataset.p1MuFlag;
        const flagged = toggleMuFlag(vid);
        showToast(flagged ? "📌 Đã đánh dấu cần ôn lại!" : "Đã bỏ ghim ôn.");
        reRender();
        return true;
      }
      if (t.id === "p1-mu-analyze-all") {
        const data = getActiveMatchupData();
        const allOn = data.items.every((it) => p1.muAnalyzed[it.num]);
        p1.muAnalyzed = {};
        if (!allOn) data.items.forEach((it) => { p1.muAnalyzed[it.num] = true; });
        reRender();
        return true;
      }
      if (t.id === "p1-mu-anchor-toggle") {
        p1.muAnchor = !p1.muAnchor;
        reRender();
        return true;
      }
      if (t.id === "p1-mu-smart-next") {
        generateSmartMatchup();
        reRender();
        return true;
      }
      if (t.id === "p1-mu-wrong-only") {
        p1.muSmartFilter = p1.muSmartFilter === "wrong" ? "all" : "wrong";
        generateSmartMatchup();
        reRender();
        return true;
      }
      if (t.id === "p1-mu-flag-only") {
        p1.muSmartFilter = p1.muSmartFilter === "flagged" ? "all" : "flagged";
        generateSmartMatchup();
        reRender();
        return true;
      }
      if (t.id === "p1-mu-reset-funnel") {
        if (confirm("Đặt lại toàn bộ tiến độ phễu 115 câu?")) {
          getState().muMastery = {};
          p1.muFlaggedData = null;
          p1.muFlaggedBatches = [];
          p1.muFlaggedBatchIdx = 0;
          saveState();
          p1.muSmartFilter = "all";
          generateSmartMatchup();
          reRender();
        }
        return true;
      }
      if (t.id === "p1-mu-instant-toggle") {
        p1.muInstant = !p1.muInstant;
        reRender();
        return true;
      }
      if (t.id === "p1-mu-regen") {
        generateMatchupTable();
        reRender();
        return true;
      }
      if (t.id === "p1-mu-check") {
        p1.muChecked = true;
        p1.muPreviewOpen = false;
        const data = getActiveMatchupData();
        data.items.forEach((it) => {
          const ok = p1.muAns[it.num] === it.answer;
          if (p1.muGraded[it.num]) return;
          p1.muGraded[it.num] = true;
          if (it.vocabId) {
            recordTermResult(it.vocabId, ok);
            recordMuMastery(it.vocabId, ok);
          } else {
            recordGenericStat(ok);
          }
          if (!ok) {
            const def = data.definitions.find((d) => d.letter === it.answer);
            addWrongItem({ id: `mu-${it.term}`, kind: "Match-up", prompt: it.term, answer: `${it.answer}. ${def ? def.text : ""}`, hint: it.keyword || "" });
          }
        });
        reRender();
        return true;
      }
      if (t.id === "p1-mu-flagged-next" || t.id === "p1-mu-flagged-next-top") {
        buildFlaggedOrigSet("next");
        resetMuRoundUi();
        reRender();
        return true;
      }
      if (t.id === "p1-mu-flagged-prev") {
        buildFlaggedOrigSet("prev");
        resetMuRoundUi();
        reRender();
        return true;
      }
      if (t.id === "p1-mu-flagged-retry") {
        buildFlaggedOrigSet("retry");
        resetMuRoundUi();
        reRender();
        return true;
      }
      if (t.id === "p1-mu-orig-next" || t.id === "p1-mu-orig-next-top") {
        if (typeof p1.muOrigIdx === "number") {
          buildOrigTableSet(p1.muOrigIdx, "next");
          resetMuRoundUi();
          reRender();
        }
        return true;
      }
      if (t.id === "p1-mu-orig-prev") {
        if (typeof p1.muOrigIdx === "number") {
          buildOrigTableSet(p1.muOrigIdx, "prev");
          resetMuRoundUi();
          reRender();
        }
        return true;
      }
      if (t.id === "p1-mu-orig-retry") {
        if (typeof p1.muOrigIdx === "number") {
          buildOrigTableSet(p1.muOrigIdx, "retry");
          resetMuRoundUi();
          reRender();
        }
        return true;
      }
      if (t.id === "p1-mu-reset") {
        if (p1.muMode === "smart") {
          generateSmartMatchup();
        } else if (p1.muMode === "orig") {
          if (p1.muOrigIdx === "flagged") buildFlaggedOrigSet("shuffle");
          else buildOrigTableSet(p1.muOrigIdx, "shuffle");
          resetMuRoundUi();
        } else {
          generateMatchupTable();
        }
        reRender();
        return true;
      }
      if (t.id === "p1-arena-new") {
        startArena();
        reRender();
        return true;
      }
      if (t.matches("[data-arena-term]")) {
        p1.arenaPickTerm = t.dataset.arenaTerm;
        p1.arenaWrongPair = null;
        if (p1.arenaPickDef) {
          if (p1.arenaPickTerm === p1.arenaPickDef) {
            p1.arenaMatched[p1.arenaPickTerm] = true;
            p1.arenaCombo++;
            recordTermResult(p1.arenaPickTerm, true);
          } else {
            p1.arenaErrors++;
            p1.arenaCombo = 0;
            p1.arenaWrongPair = { t: p1.arenaPickTerm, d: p1.arenaPickDef };
            recordTermResult(p1.arenaPickTerm, false);
          }
          p1.arenaPickTerm = null;
          p1.arenaPickDef = null;
        }
        reRender();
        return true;
      }
      if (t.matches("[data-arena-def]")) {
        p1.arenaPickDef = t.dataset.arenaDef;
        p1.arenaWrongPair = null;
        if (p1.arenaPickTerm) {
          if (p1.arenaPickTerm === p1.arenaPickDef) {
            p1.arenaMatched[p1.arenaPickTerm] = true;
            p1.arenaCombo++;
            recordTermResult(p1.arenaPickTerm, true);
          } else {
            p1.arenaErrors++;
            p1.arenaCombo = 0;
            p1.arenaWrongPair = { t: p1.arenaPickTerm, d: p1.arenaPickDef };
            recordTermResult(p1.arenaPickTerm, false);
          }
          p1.arenaPickTerm = null;
          p1.arenaPickDef = null;
        }
        reRender();
        return true;
      }

      // Gaps
      if (t.matches("[data-p1-gapmode]")) {
        p1.gapMode = t.dataset.p1Gapmode;
        reRender();
        return true;
      }
      if (t.matches("[data-p1-gaporig]")) {
        p1.gapOrigIdx = Number(t.dataset.p1Gaporig);
        p1.gapAns = {};
        p1.gapChecked = false;
        reRender();
        return true;
      }
      if (t.id === "p1-gap-regen") {
        generateGaps();
        reRender();
        return true;
      }
      if (t.matches("[data-p1-gap-chip]")) {
        const box = p1.gapMode === "orig" ? D.part1.gapSets[p1.gapOrigIdx] : p1.gapGenData;
        const empty = box.items.find((it) => !(p1.gapAns[it.num] || "").trim());
        const num = p1.activeGapNum || (empty ? empty.num : box.items[0].num);
        p1.gapAns[num] = t.dataset.p1GapChip;
        p1.activeGapNum = null;
        reRender();
        return true;
      }
      if (t.id === "p1-gap-check") {
        p1.gapChecked = true;
        const box = p1.gapMode === "orig" ? D.part1.gapSets[p1.gapOrigIdx] : p1.gapGenData;
        box.items.forEach((it) => {
          const ok = (p1.gapAns[it.num] || "").trim().toLowerCase() === it.answer.toLowerCase();
          if (it.vocabId) recordTermResult(it.vocabId, ok);
          else recordGenericStat(ok);
          if (!ok) addWrongItem({ id: `gap-${it.answer}`, kind: "Fill in Gaps", prompt: it.prompt, answer: it.answer, hint: it.keyword || "" });
        });
        reRender();
        return true;
      }
      if (t.id === "p1-gap-reset") {
        p1.gapAns = {};
        p1.gapChecked = false;
        reRender();
        return true;
      }

      // ABCD
      if (t.matches("[data-p1-abcdmode]")) {
        clearTimeout(p1.f120AutoTimer);
        p1.f120AutoTimer = null;
        p1.abcdMode = t.dataset.p1Abcdmode;
        p1.rapidIdx = 0;
        p1.rapidPicked = null;
        p1.rapidScore = 0;
        if (p1.abcdMode === "gen" && !p1.abcdGenItems.length) generateAbcd();
        reRender();
        return true;
      }
      if (t.id === "p1-abcd-regen") {
        generateAbcd();
        reRender();
        return true;
      }
      if (t.id === "p1-abcd-view-toggle") {
        p1.abcdView = p1.abcdView === "list" ? "rapid" : "list";
        p1.rapidIdx = 0;
        p1.rapidPicked = null;
        p1.rapidScore = 0;
        reRender();
        return true;
      }
      if (t.matches("[data-p1-abcd-q]")) {
        p1.abcdAns[Number(t.dataset.p1AbcdQ)] = t.dataset.opt;
        reRender();
        return true;
      }
      if (t.id === "p1-abcd-check") {
        p1.abcdChecked = true;
        const items = p1.abcdMode === "orig" ? D.part1.abcdItems : p1.abcdGenItems;
        items.forEach((it) => {
          const ok = p1.abcdAns[it.num] === it.answer;
          if (it.vocabId) recordTermResult(it.vocabId, ok);
          else recordGenericStat(ok);
          if (!ok) addWrongItem({ id: `abcd-${it.num}-${it.answer}`, kind: "ABCD", prompt: it.question, answer: `${it.answer}. ${it.options[it.answer]}`, hint: it.keyword || "" });
        });
        reRender();
        return true;
      }
      if (t.id === "p1-abcd-reset") {
        p1.abcdAns = {};
        p1.abcdChecked = false;
        reRender();
        return true;
      }
      if (t.matches("[data-p1-rapid-pick]")) {
        const items = p1.abcdMode === "orig" ? D.part1.abcdItems : p1.abcdGenItems;
        const cur = items[p1.rapidIdx];
        p1.rapidPicked = t.dataset.p1RapidPick;
        const ok = p1.rapidPicked === cur.answer;
        if (ok) p1.rapidScore++;
        else addWrongItem({ id: `abcd-${cur.num}-${cur.answer}`, kind: "ABCD", prompt: cur.question, answer: `${cur.answer}. ${cur.options[cur.answer]}`, hint: cur.keyword || "" });
        if (cur.vocabId) recordTermResult(cur.vocabId, ok);
        else recordGenericStat(ok);
        reRender();
        return true;
      }
      if (t.id === "p1-rapid-next") {
        p1.rapidIdx++;
        p1.rapidPicked = null;
        reRender();
        return true;
      }
      if (t.id === "p1-rapid-restart") {
        if (p1.abcdMode === "gen") generateAbcd();
        p1.rapidIdx = 0;
        p1.rapidPicked = null;
        p1.rapidScore = 0;
        reRender();
        return true;
      }

      // Duel
      if (t.matches("[data-duel-pick]")) {
        const cur = p1.duelItems[p1.duelIdx];
        p1.duelPicked = t.dataset.duelPick;
        const ok = p1.duelPicked === cur.answer;
        if (ok) p1.duelScore++;
        else addWrongItem({ id: `duel-${cur.id}`, kind: "Cặp dễ nhầm", prompt: cur.prompt, answer: cur.answer, hint: cur.hint });
        recordGenericStat(ok);
        reRender();
        return true;
      }
      if (t.id === "p1-duel-next") {
        p1.duelIdx++;
        p1.duelPicked = null;
        reRender();
        return true;
      }
      if (t.id === "p1-duel-restart") {
        startDuel();
        reRender();
        return true;
      }

      // Funnel 120 (4 options)
      if (t.id === "p1-f120-dir") {
        clearTimeout(p1.f120AutoTimer);
        p1.f120AutoTimer = null;
        p1.f120Dir = p1.f120Dir === "def2term" ? "term2def" : "def2term";
        reRender();
        return true;
      }
      if (t.id === "p1-f120-auto") {
        p1.f120Auto = !p1.f120Auto;
        reRender();
        return true;
      }
      if (t.id === "p1-f120-anchor") {
        p1.f120Anchor = !p1.f120Anchor;
        reRender();
        return true;
      }
      if (t.id === "p1-f120-wrong") {
        clearTimeout(p1.f120AutoTimer);
        p1.f120AutoTimer = null;
        p1.f120Filter = p1.f120Filter === "wrong" ? "all" : "wrong";
        nextF120Question();
        reRender();
        return true;
      }
      if (t.id === "p1-f120-flag") {
        clearTimeout(p1.f120AutoTimer);
        p1.f120AutoTimer = null;
        p1.f120Filter = p1.f120Filter === "flagged" ? "all" : "flagged";
        nextF120Question();
        reRender();
        return true;
      }
      if (t.id === "p1-f120-reset") {
        if (confirm("Đặt lại toàn bộ tiến độ Phễu 120 Từ?")) {
          clearTimeout(p1.f120AutoTimer);
          p1.f120AutoTimer = null;
          getState().abcdFunnel = {};
          p1.f120Filter = "all";
          saveState();
          nextF120Question();
          reRender();
          showToast("Đã đặt lại Phễu 120 Từ.");
        }
        return true;
      }
      if (t.matches("[data-p1-f120-pick]") && !p1.f120Picked && p1.f120Cur) {
        p1.f120Picked = t.dataset.p1F120Pick;
        const ok = p1.f120Picked === p1.f120Cur.answerLetter;
        const v = p1.f120Cur.vocab;
        recordF120Result(v.id, p1.f120Cur.dir, ok);
        if (!ok) {
          addWrongItem({
            id: `f120-${v.id}`,
            kind: "Phễu 120 Từ",
            prompt: v.definition,
            answer: `${v.term} (${v.vi})`,
            hint: v.keyword || "",
          });
        }
        reRender();
        if (ok && p1.f120Auto) {
          clearTimeout(p1.f120AutoTimer);
          p1.f120AutoTimer = setTimeout(() => {
            p1.f120AutoTimer = null;
            nextF120Question();
            reRender();
          }, 450);
        }
        return true;
      }
      if (t.id === "p1-f120-pin" && p1.f120Cur) {
        clearTimeout(p1.f120AutoTimer);
        p1.f120AutoTimer = null;
        const flagged = toggleMuFlag(p1.f120Cur.vocab.id);
        showToast(flagged ? "📌 Đã đánh dấu cần ôn lại!" : "Đã bỏ ghim ôn.");
        reRender();
        return true;
      }
      if (t.id === "p1-f120-next") {
        clearTimeout(p1.f120AutoTimer);
        p1.f120AutoTimer = null;
        nextF120Question();
        reRender();
        return true;
      }

      // Typing
      if (t.id === "p1-type-hint") {
        p1.typeHintLen++;
        reRender();
        return true;
      }
      if (t.id === "p1-type-check") {
        const cur = p1.typeItems[p1.typeIdx];
        const cleanAns = cur.term.toLowerCase().replace(/\s*\(.*?\)/g, "").trim();
        const userAns = p1.typeInput.trim().toLowerCase();
        const accepted = cleanAns.split("/").map((x) => x.trim());
        p1.typeChecked = true;
        p1.typeCorrect = accepted.includes(userAns) || userAns === cur.term.toLowerCase();
        if (p1.typeCorrect) p1.typeScore++;
        else addWrongItem({ id: `v-${cur.id}`, kind: "Gõ chính tả", prompt: cur.definition, answer: cur.term, hint: cur.keyword });
        recordTermResult(cur.id, p1.typeCorrect);
        reRender();
        return true;
      }
      if (t.id === "p1-type-next") {
        p1.typeIdx++;
        p1.typeInput = "";
        p1.typeHintLen = 0;
        p1.typeChecked = false;
        reRender();
        return true;
      }
      if (t.id === "p1-type-restart") {
        startTyping();
        reRender();
        return true;
      }

      // Wrong & SM-2
      if (t.matches("[data-clear-wrong]")) {
        removeWrongItem(t.dataset.clearWrong);
        reRender();
        return true;
      }
      if (t.id === "p1-wrong-clear-all") {
        getState().wrongBank = [];
        saveState();
        reRender();
        return true;
      }
      if (t.id === "p1-sm2-drill") {
        p1.scope = "due";
        p1.sub = "abcd";
        p1.abcdMode = "gen";
        p1.abcdView = "rapid";
        generateAbcd();
        reRender();
        return true;
      }

      return false;
    }

    function handleChange(t, reRender) {
      if (t.id === "p1-scope-sel") {
        p1.scope = t.value;
        p1.examData = null;
        p1.muGenData = null;
        p1.gapGenData = null;
        p1.abcdGenItems = [];
        p1.typeItems = [];
        reRender();
        return true;
      }
      if (t.id === "p1-mu-flagged-batch" || t.id === "p1-mulist-flagged-batch") {
        const val = Number(t.value);
        setFlaggedBatchSize(val);
        buildFlaggedOrigSet("shuffle");
        resetMuRoundUi();
        showToast(val === 0 ? "📌 Bảng ghim: Hiển thị tất cả từ đã ghim" : `📌 Bảng ghim: ${val} câu / lần`);
        reRender();
        return true;
      }
      if (t.id === "p1-mu-orig-batch") {
        const val = Number(t.value);
        setOrigBatchSize(val);
        if (typeof p1.muOrigIdx === "number") buildOrigTableSet(p1.muOrigIdx, "keep");
        resetMuRoundUi();
        showToast(val === 0 ? "12 Bảng: Hiển thị cả bảng" : `12 Bảng: ${val} câu / lần`);
        reRender();
        return true;
      }
      if (t.id && t.id.startsWith("p1-excfg-")) {
        const cfg = getCustomExamCfg();
        if (t.id === "p1-excfg-mu") cfg.muCount = Number(t.value);
        else if (t.id === "p1-excfg-btype") cfg.partBType = t.value;
        else if (t.id === "p1-excfg-bcount") cfg.bCount = Number(t.value);
        else if (t.id === "p1-excfg-bsource") cfg.bSource = t.value;
        else if (t.id === "p1-excfg-diff") cfg.difficulty = t.value;
        else if (t.id === "p1-excfg-min") cfg.minutes = Number(t.value);
        saveCustomExamCfg();
        generateCustomExam();
        reRender();
        return true;
      }
      if (t.id === "p1-count-sel") {
        p1.count = Number(t.value);
        p1.muGenData = null;
        p1.gapGenData = null;
        p1.abcdGenItems = [];
        p1.typeItems = [];
        reRender();
        return true;
      }
      if (t.id === "p1-diff-sel") {
        p1.difficulty = t.value;
        p1.examData = null;
        p1.gapGenData = null;
        p1.abcdGenItems = [];
        reRender();
        return true;
      }
      if (t.id === "p1-abcd-dir") {
        p1.abcdDir = t.value;
        generateAbcd();
        reRender();
        return true;
      }
      if (t.matches("[data-p1-ex-mu]")) {
        p1.examMuAns[Number(t.dataset.p1ExMu)] = t.value;
        return true;
      }
      if (t.matches("[data-p1-mu-q]")) {
        const qNum = Number(t.dataset.p1MuQ);
        p1.muAns[qNum] = t.value;
        if (p1.muInstant && t.value !== "") {
          const data = getActiveMatchupData();
          const it = data.items.find((x) => x.num === qNum);
          if (it && !p1.muGraded[qNum]) {
            p1.muGraded[qNum] = true;
            const ok = t.value === it.answer;
            if (it.vocabId) {
              recordTermResult(it.vocabId, ok);
              recordMuMastery(it.vocabId, ok);
            } else {
              recordGenericStat(ok);
            }
            if (!ok) {
              const def = data.definitions.find((d) => d.letter === it.answer);
              addWrongItem({ id: `mu-${it.term}`, kind: "Match-up", prompt: it.term, answer: `${it.answer}. ${def ? def.text : ""}`, hint: it.keyword || "" });
            }
          }
          reRender();
        }
        return true;
      }
      return false;
    }

    function handleInput(t) {
      if (t.matches("[data-p1-ex-gap]")) {
        p1.activeGapNum = Number(t.dataset.p1ExGap);
        p1.examBAns[p1.activeGapNum] = t.value;
        return true;
      }
      if (t.matches("[data-p1-gap-in]")) {
        p1.activeGapNum = Number(t.dataset.p1GapIn);
        p1.gapAns[p1.activeGapNum] = t.value;
        return true;
      }
      if (t.id === "p1-mulist-search") {
        p1.muListQuery = t.value;
        const q = t.value.trim().toLowerCase();
        document.querySelectorAll("#p1-mulist-table tbody tr").forEach((tr) => {
          tr.style.display = !q || (tr.dataset.search || "").includes(q) ? "" : "none";
        });
        return true;
      }
      if (t.id === "p1-type-input") {
        p1.typeInput = t.value;
        return true;
      }
      return false;
    }

    function handleKeydown(e, reRender) {
      if (p1.sub === "abcd" && p1.abcdMode === "funnel120" && p1.f120Cur) {
        const letters4 = ["A", "B", "C", "D"];
        if (["Digit1", "Digit2", "Digit3", "Digit4"].includes(e.code) && !p1.f120Picked) {
          const idx = Number(e.code.replace("Digit", "")) - 1;
          document.querySelector(`[data-p1-f120-pick="${letters4[idx]}"]`)?.click();
          return true;
        }
        if (e.code === "Enter" && p1.f120Picked) {
          document.getElementById("p1-f120-next")?.click();
          return true;
        }
      }
      if (p1.sub === "abcd" && p1.abcdView === "rapid") {
        const letters = ["A", "B", "C", "D"];
        if (["Digit1", "Digit2", "Digit3", "Digit4"].includes(e.code) && !p1.rapidPicked) {
          const idx = Number(e.code.replace("Digit", "")) - 1;
          const btn = document.querySelector(`[data-p1-rapid-pick="${letters[idx]}"]`);
          if (btn) btn.click();
          return true;
        }
        if (e.code === "Enter" && p1.rapidPicked) {
          const next = document.getElementById("p1-rapid-next");
          if (next) next.click();
          return true;
        }
      }
      if (p1.sub === "typing" && e.code === "Enter") {
        const chk = document.getElementById("p1-type-check");
        const nxt = document.getElementById("p1-type-next");
        if (chk && !chk.disabled) chk.click();
        else if (nxt) nxt.click();
        return true;
      }
      return false;
    }

    return { render, openWrongTab, handleClick, handleChange, handleInput, handleKeydown };
  }

  window.Part1Master = { create: createPart1Master };
})();
