/* Luyện từ, làm bài và nhật ký lỗi. Mọi dữ liệu nằm trong trình duyệt, không gửi đi đâu. */
(() => {
  "use strict";
  const src = document.currentScript.src;
  const asset = (p) => new URL("../assets/" + p, src);
  const page = (p) => new URL("../" + p, src).href;
  const cache = {};
  const load = (p) => (cache[p] ||= fetch(asset(p)).then((r) => {
    if (!r.ok) throw new Error(p + " " + r.status);
    return r.json();
  }));

  /* ---------- tiện ích ---------- */
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (k === "html") n.innerHTML = v;
      else n.setAttribute(k, v === true ? "" : v);
    }
    n.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
    return n;
  };
  /* thay nội dung một nút, bỏ qua phần tử rỗng */
  const put = (n, ...kids) => n.replaceChildren(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  const btn = (text, fn, cls = "") => el("button", { type: "button", class: ("ir-btn " + cls).trim(), onclick: fn }, text);
  const shuffle = (a) => {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [b[i], b[j]] = [b[j], b[i]];
    }
    return b;
  };
  const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
  const LETTER = (i) => String.fromCharCode(65 + i);
  /* *từ* trong câu ví dụ thành chữ đậm */
  const marked = (s, blank) => s.split("*").map((t, i) => (i % 2 ? (blank ? el("span", { class: "ir-gap" }, "_____") : el("strong", {}, t)) : t));

  /* ---------- lưu trong trình duyệt ---------- */
  const KEY = "ielts-reading.v1";
  const store = (() => {
    let d = {};
    try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { d = {}; }
    d = { srs: {}, log: [], mine: {}, scores: [], draft: {}, ...d };
    return {
      d,
      save() { try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch { return false; } },
      replace(x) { Object.assign(d, { srs: {}, log: [], mine: {}, scores: [], draft: {} }, x); return this.save(); },
    };
  })();
  const today = () => { const t = new Date(); return Math.floor((t - t.getTimezoneOffset() * 6e4) / 864e5); };
  const dateText = (day) => new Date(day * 864e5).toLocaleDateString("vi-VN", { timeZone: "UTC" });

  const canSpeak = "speechSynthesis" in window;
  const speak = (text) => {
    if (!canSpeak) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-GB"; u.rate = 0.9;
    speechSynthesis.speak(u);
  };

  /* ---------- từ vựng: tra cứu ---------- */
  let lexicon = null;
  async function loadLexicon() {
    if (lexicon) return lexicon;
    const data = await load("tu-vung.json");
    const map = new Map();
    data.nhom.forEach((g) => g.tu.forEach((w) => {
      const item = { ...w, nhom: g.id };
      [w.w, ...(w.dang || [])].forEach((f) => { if (!map.has(f)) map.set(f, item); });
    }));
    return (lexicon = { data, map });
  }
  function lookup(form, map) {
    const f = form.toLowerCase().replace(/’/g, "'").replace(/'s$/, "");
    const tries = [f];
    const add = (x) => tries.push(x);
    if (f.endsWith("ies")) add(f.slice(0, -3) + "y");
    if (f.endsWith("es")) add(f.slice(0, -2));
    if (f.endsWith("s")) add(f.slice(0, -1));
    if (f.endsWith("ied")) add(f.slice(0, -3) + "y");
    if (f.endsWith("ed")) { add(f.slice(0, -2)); add(f.slice(0, -1)); add(f.slice(0, -3)); }
    if (f.endsWith("ing")) { add(f.slice(0, -3)); add(f.slice(0, -3) + "e"); add(f.slice(0, -4)); }
    if (f.endsWith("ly")) { add(f.slice(0, -2)); }
    for (const t of tries) if (t.length > 2 && map.has(t)) return map.get(t);
    return null;
  }

  /* ---------- thẻ từ ---------- */
  const STEPS = [0, 1, 2, 4, 8, 16];
  const known = (w) => (store.d.srs[w] ? store.d.srs[w].b : -1);
  function grade(w, ok) {
    const s = store.d.srs[w] || { b: 0, d: 0 };
    /* chưa tới hạn mà trả lời đúng thì giữ nguyên lịch, để làm nhiều bài trong một ngày không đẩy từ đi xa */
    if (ok && s.b > 0 && s.d > today()) return;
    s.b = ok ? Math.min(s.b + 1, STEPS.length - 1) : 0;
    s.d = today() + STEPS[s.b];
    store.d.srs[w] = s;
    store.save();
  }

  function flashcards(box, words, onEnd) {
    let queue = words.slice(), seen = 0, right = 0;
    const total = queue.length;
    const missed = new Set();
    const stage = el("div", { class: "ir-stage" });
    put(box, stage);
    let onKey = null;
    const stop = () => { if (onKey) document.removeEventListener("keydown", onKey); };
    function next() {
      stop();
      if (!queue.length) {
        put(stage, 
          el("p", { class: "ir-big" }, `Xong ${total} từ. Nhớ ngay lần đầu: ${total - missed.size}.`),
          missed.size ? el("p", {}, "Từ còn quên: " + [...missed].join(", ")) : null,
          btn("Quay lại", () => onEnd(), "ir-main"));
        return;
      }
      const w = queue.shift();
      const back = el("div", { class: "ir-back", hidden: true },
        el("p", { class: "ir-vi" }, w.vi),
        w.syn ? el("p", {}, el("span", { class: "ir-label" }, "Cách nói khác: "), w.syn) : null);
      const show = btn("Xem nghĩa", () => reveal(), "ir-main");
      const no = btn("Chưa nhớ", () => mark(false), "ir-no");
      const yes = btn("Nhớ", () => mark(true), "ir-yes");
      const rate = el("div", { class: "ir-row", hidden: true }, no, yes);
      let open = false;
      function reveal() { open = true; back.hidden = false; rate.hidden = false; show.hidden = true; }
      function mark(ok) {
        if (ok) { right++; if (!missed.has(w.w)) grade(w.w, true); }
        else { missed.add(w.w); grade(w.w, false); queue.splice(Math.min(4, queue.length), 0, w); }
        seen++;
        next();
      }
      onKey = (e) => {
        if (!stage.isConnected || e.target.closest("input,select,textarea")) return;
        if (!open && (e.key === " " || e.key === "Enter")) { e.preventDefault(); reveal(); }
        else if (open && e.key === "1") mark(false);
        else if (open && e.key === "2") mark(true);
      };
      document.addEventListener("keydown", onKey);
      put(stage, 
        el("div", { class: "ir-meta" }, `Còn ${queue.length + 1} thẻ`),
        el("p", { class: "ir-word" }, w.w, " ", el("small", {}, w.pos),
          canSpeak ? btn("Nghe", () => speak(w.w), "ir-small") : null),
        w.ex ? el("p", { class: "ir-ex" }, marked(w.ex)) : null,
        back, el("div", { class: "ir-row" }, show), rate,
        el("p", { class: "ir-hint" }, "Phím tắt: dấu cách để xem nghĩa, 1 là chưa nhớ, 2 là nhớ. Hãy tự nói nghĩa ra trước khi lật thẻ."));
    }
    next();
  }

  /* hai từ có chung một chữ trong nghĩa hoặc trong cách nói khác thì không dùng làm phương án sai cho nhau */
  const pieces = (w) => (w._p ||= new Set([...w.vi.toLowerCase().split(/[^\p{L}]+/u), ...`${w.w}, ${w.syn}`.toLowerCase().split(/\s*[,;]\s*/)].filter((t) => t.length > 1)));
  const clash = (a, b) => [...pieces(a)].some((t) => pieces(b).has(t));
  function wordQuestions(words, pool, kinds) {
    const pick = (w, key) => {
      const fit = shuffle(pool.filter((x) => x.w !== w.w && x[key] && !clash(x, w)));
      const same = fit.filter((x) => x.pos === w.pos), rest = fit.filter((x) => x.pos !== w.pos);
      return [...same, ...rest].slice(0, 3);
    };
    return words.map((w, i) => {
      const kind = kinds[i % kinds.length];
      if (kind === "nghia") return { stem: ["Nghĩa của ", el("strong", {}, w.w), " là gì?"], right: w.vi, options: shuffle([w.vi, ...pick(w, "vi").map((x) => x.vi)]), w };
      if (kind === "dien") return { stem: ["Chọn từ điền vào chỗ trống. ", el("span", { class: "ir-ex" }, marked(w.ex, true)), el("span", { class: "ir-hint" }, ` (${w.vi})`)], right: w.w, options: shuffle([w.w, ...pick(w, "w").map((x) => x.w)]), w };
      return { stem: ["Từ nào gần nghĩa nhất với ", el("strong", {}, w.syn), "?"], right: w.w, options: shuffle([w.w, ...pick(w, "syn").map((x) => x.w)]), w };
    });
  }

  function runQuiz(box, questions, onEnd) {
    let i = 0, score = 0;
    const wrong = [];
    function next() {
      if (i >= questions.length) {
        put(box, 
          el("p", { class: "ir-big" }, `Đúng ${score} trên ${questions.length}.`),
          wrong.length ? el("div", {}, el("p", {}, "Xem lại những câu sai:"), el("ul", {}, wrong.map((q) => el("li", {}, q.w ? [el("strong", {}, q.w.w), ": ", q.w.vi] : [q.right, q.why ? ". " + q.why : ""])))) : null,
          btn("Quay lại", () => onEnd({ score, wrong }), "ir-main"));
        return;
      }
      const q = questions[i];
      const note = el("div", { class: "ir-note", hidden: true, role: "status" });
      const go = btn(i + 1 < questions.length ? "Câu tiếp theo" : "Xem kết quả", () => { i++; next(); }, "ir-main");
      go.hidden = true;
      const opts = q.options.map((o) => btn(o, () => {
        const ok = o === q.right;
        if (ok) score++; else wrong.push(q);
        opts.forEach((b) => { b.disabled = true; if (b.textContent === q.right) b.classList.add("ir-ok"); else if (b.textContent === o) b.classList.add("ir-bad"); });
        if (q.w && !q.free) grade(q.w.w, ok);
        put(note, el("strong", {}, ok ? "Đúng. " : "Chưa đúng. "), ...(q.w ? [el("b", {}, q.w.w), ": ", q.w.vi, ". ", ...marked(q.w.ex)] : [q.why || ""]));
        note.hidden = false; go.hidden = false; go.focus();
      }, "ir-opt"));
      put(box, el("div", { class: "ir-meta" }, `Câu ${i + 1} trên ${questions.length}`), el("p", { class: "ir-stem" }, q.stem), el("div", { class: "ir-opts" }, opts), note, go);
    }
    next();
  }

  /* một nhóm từ */
  async function deckWidget(root) {
    const { data } = await loadLexicon();
    const all = data.nhom.flatMap((g) => g.tu);
    const g = data.nhom.find((x) => x.id === root.dataset.tu);
    const box = el("div", { class: "ir-panel" });
    put(root, box);
    function home() {
      const done = g.tu.filter((w) => known(w.w) >= 1).length;
      put(box, 
        el("p", {}, `Đã nhớ ${done} trên ${g.tu.length} từ của nhóm này.`),
        el("div", { class: "ir-bar" }, el("span", { style: `width:${(100 * done) / g.tu.length}%` })),
        el("div", { class: "ir-row" },
          btn("Lật thẻ", () => flashcards(box, shuffle(g.tu), home), "ir-main"),
          btn("Trắc nghiệm nghĩa", () => runQuiz(box, wordQuestions(shuffle(g.tu).slice(0, 15), all, ["nghia"]), home)),
          btn("Điền vào câu", () => runQuiz(box, wordQuestions(shuffle(g.tu).slice(0, 15), all, ["dien"]), home)),
          btn("Tìm cách nói khác", () => runQuiz(box, wordQuestions(shuffle(g.tu.filter((w) => w.syn)).slice(0, 15), all, ["thay"]), home))));
    }
    home();
  }

  /* ôn mỗi ngày */
  async function dailyWidget(root) {
    const { data } = await loadLexicon();
    const all = data.nhom.flatMap((g) => g.tu.map((w) => ({ ...w, nhom: g.id })));
    const box = el("div", { class: "ir-panel" });
    put(root, box);
    function home() {
      const mine = Object.entries(store.d.mine).map(([w, vi]) => ({ w, vi, pos: "của bạn", ex: "", syn: "" })).filter((m) => !all.some((x) => x.w === m.w));
      const pool = [...all, ...mine];
      const t = today();
      const due = pool.filter((w) => store.d.srs[w.w] && store.d.srs[w.w].d <= t);
      const order = data.thu_tu;
      const rank = (w) => (w.nhom ? order.indexOf(w.nhom) : -1);
      const fresh = pool.filter((w) => !store.d.srs[w.w]).sort((a, b) => rank(a) - rank(b));
      const learned = pool.filter((w) => known(w.w) >= 1).length;
      const size = el("select", { class: "ir-sel", "aria-label": "Số từ mới" }, [20, 40, 60, 100].map((n) => el("option", { value: n, selected: n === 40 }, `${n} từ mới`)));
      put(box, 
        el("p", { class: "ir-big" }, `Đến hạn ôn: ${due.length} từ. Đã nhớ: ${learned} trên ${pool.length}.`),
        el("div", { class: "ir-bar" }, el("span", { style: `width:${(100 * learned) / pool.length}%` })),
        el("div", { class: "ir-row" },
          due.length ? btn(`Ôn ${due.length} từ đến hạn`, () => flashcards(box, shuffle(due), home), "ir-main") : null,
          fresh.length ? btn("Học từ mới", () => flashcards(box, fresh.slice(0, +size.value), home), due.length ? "" : "ir-main") : null,
          fresh.length ? size : null,
          learned >= 10 ? btn("Kiểm tra 20 từ đã học", () => runQuiz(box, wordQuestions(shuffle(all.filter((w) => known(w.w) >= 0)).slice(0, 20), all, ["dien", "thay", "nghia"]), home)) : null),
        el("p", { class: "ir-hint" }, "Từ mới lấy theo thứ tự nên học: nhóm nền trước, nhóm chủ đề sau. Từ nhớ được sẽ quay lại sau 1, 2, 4, 8, 16 ngày. Từ quên quay lại ngay trong buổi."));
    }
    home();
  }

  /* kiểm tra vốn từ */
  async function placementWidget(root) {
    const { data } = await loadLexicon();
    const all = data.nhom.flatMap((g) => g.tu.map((w) => ({ ...w, nhom: g.id })));
    const box = el("div", { class: "ir-panel" });
    put(root, box);
    const start = () => {
      const pick = [1, 2, 3].flatMap((b) => shuffle(all.filter((w) => w.bac === b)).slice(0, 14).map((w) => ({ ...w })));
      const qs = wordQuestions(shuffle(pick), all, ["nghia"]).map((q) => ({ ...q, free: true, options: [...q.options, "Không biết từ này"] }));
      runQuiz(box, qs, ({ wrong }) => {
        const bad = new Set(wrong.map((q) => q.w.w));
        const rows = [1, 2, 3].map((b) => { const g = pick.filter((w) => w.bac === b); return [b, g.filter((w) => !bad.has(w.w)).length, g.length]; });
        const share = rows.map(([, a, n]) => a / n);
        const count = [1, 2, 3].map((b) => all.filter((w) => w.bac === b).length);
        const est = Math.round(share.reduce((s, x, i) => s + x * count[i], 0));
        const lo = share.findIndex((x) => x < 0.8);
        put(box, 
          el("p", { class: "ir-big" }, `Ước chừng bạn đã biết ${est} trên ${all.length} từ của repo.`),
          el("table", {}, el("thead", {}, el("tr", {}, ["Bậc", "Đúng", "Tỉ lệ"].map((x) => el("th", {}, x)))),
            el("tbody", {}, rows.map(([b, a, n]) => el("tr", {}, el("td", {}, String(b)), el("td", {}, `${a}/${n}`), el("td", {}, Math.round((100 * a) / n) + "%"))))),
          el("p", {}, lo < 0 ? "Cả ba bậc đều từ 80% trở lên. Bạn có thể chuyển sang luyện đề, và chỉ học những từ gặp trong bài mà chưa biết."
            : `Bậc ${lo + 1} là bậc thấp nhất chưa đạt 80%. Hãy học các từ bậc ${lo + 1} trước.`),
          el("p", { class: "ir-hint" }, "Mẫu chỉ có 42 từ nên con số lệch khoảng một phần mười là bình thường. Đoán mò trúng cũng làm kết quả cao hơn thực tế, hãy chọn Không biết từ này khi chưa chắc."),
          btn("Làm lại", start));
      });
    };
    put(box, el("p", {}, "42 từ, 14 từ mỗi bậc, chọn nghĩa đúng. Mất khoảng 6 phút."), btn("Bắt đầu", start, "ir-main"));
  }

  /* trắc nghiệm soạn sẵn */
  async function quizWidget(root) {
    const q = await load(`quiz/${root.dataset.quiz}.json`);
    const box = el("div", { class: "ir-panel" });
    put(root, box);
    const home = () => put(box, el("p", {}, `${q.cau.length} câu.`), btn("Bắt đầu", () =>
      runQuiz(box, shuffle(q.cau).map((c) => ({ stem: marked(c.q), options: shuffle(c.o), right: c.o[0], why: c.why })), home), "ir-main"));
    home();
  }

  /* ---------- làm bài đọc ---------- */
  const TYPE = {
    mc: "Trắc nghiệm", mc2: "Trắc nghiệm", tfng: "True, False, Not Given", ynng: "Yes, No, Not Given",
    info: "Tìm đoạn chứa thông tin", heading: "Nối tiêu đề", feature: "Nối đặc điểm", ending: "Nối đuôi câu",
    sentence: "Hoàn thành câu", summary: "Tóm tắt, ghi chú, bảng, quy trình", bank: "Tóm tắt, ghi chú, bảng, quy trình",
    diagram: "Dán nhãn sơ đồ", short: "Trả lời ngắn",
  };
  const INSTR = {
    mc: () => "Choose the correct letter, A, B, C or D.",
    mc2: () => "Choose TWO letters, A to E.",
    tfng: () => "Do the following statements agree with the information in the passage? Write TRUE, FALSE or NOT GIVEN.",
    ynng: () => "Do the following statements agree with the views or claims of the writer? Write YES, NO or NOT GIVEN.",
    info: (g) => "Which paragraph contains the following information? " + (g.note || ""),
    heading: () => "Choose the correct heading for each paragraph from the list of headings below.",
    feature: (g) => "Match each statement with the correct option. " + (g.note || ""),
    ending: () => "Complete each sentence with the correct ending below.",
    sentence: (g) => `Complete the sentences below. Choose ${g.limit} from the passage for each answer.`,
    summary: (g) => `Complete the ${{ notes: "notes", table: "table", flow: "flow-chart", summary: "summary" }[g.form]} below. Choose ${g.limit} from the passage for each answer.`,
    bank: () => "Complete the summary using the list of words below.",
    diagram: (g) => `Label the diagram below. Choose ${g.limit} from the passage for each answer.`,
    short: (g) => `Answer the questions below. Choose ${g.limit} from the passage for each answer.`,
  };
  const REASONS = ["Không biết từ", "Hiểu sai câu dài", "Tìm sai chỗ", "Mắc bẫy", "Sai chính tả, số từ", "Hết giờ, đoán"];
  const norm = (s) => s.toLowerCase().replace(/[’]/g, "'").replace(/[.,;:!?"]/g, "").trim().replace(/\s+/g, " ").replace(/^(a|an|the) /, "");
  /* mốc chính thức 15, 23, 30, 35 câu cho band 5, 6, 7, 8; ở giữa là nội suy, làm tròn xuống nửa band */
  function band(raw) {
    const pts = [[0, 1], [15, 5], [23, 6], [30, 7], [35, 8], [40, 9]];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      if (raw <= x1) return Math.floor((y0 + ((raw - x0) * (y1 - y0)) / (x1 - x0)) * 2 + 1e-9) / 2;
    }
    return 9;
  }

  function passageView(p, lex) {
    const gloss = Object.entries(p.gloss || {}).sort((a, b) => b[0].length - a[0].length);
    const body = el("div", { class: "ir-pass" }, el("h3", {}, p.title));
    const tip = el("div", { class: "ir-tip", role: "status" });
    const looked = new Set();
    let active = false;
    const paras = p.paras.map((text, pi) => {
      const spans = [];
      const node = el("p", { "data-p": pi }, el("b", { class: "ir-plet" }, LETTER(pi)));
      const taken = [];
      gloss.forEach(([g, vi]) => {
        const re = new RegExp("(?<![A-Za-z])" + g.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![A-Za-z])", "gi");
        for (const m of text.matchAll(re)) {
          const s = m.index, e = s + m[0].length;
          if (!taken.some((t) => s < t.e && e > t.s)) taken.push({ s, e, vi });
        }
      });
      const wordRe = /[A-Za-zéôÀ-ÿ]+(?:['’-][A-Za-z]+)*/g;
      const marks = taken.slice();
      for (const m of text.matchAll(wordRe)) {
        const s = m.index, e = s + m[0].length;
        if (!taken.some((t) => s < t.e && e > t.s)) marks.push({ s, e });
      }
      marks.sort((a, b) => a.s - b.s);
      let at = 0;
      const push = (s, e, cls, vi) => {
        const sp = el("span", cls ? { class: cls } : {}, text.slice(s, e));
        sp._s = s; sp._e = e;
        if (vi !== undefined) sp._vi = vi;
        spans.push(sp); node.append(sp);
      };
      marks.forEach((m) => {
        if (m.s > at) push(at, m.s);
        push(m.s, m.e, m.vi ? "ir-w ir-hard" : "ir-w", m.vi || null);
        at = m.e;
      });
      if (at < text.length) push(at, text.length);
      return { node, spans, text };
    });
    body.append(...paras.map((x) => x.node));
    body.addEventListener("click", (e) => {
      const t = e.target.closest(".ir-w");
      if (!active || !t) { tip.classList.remove("ir-on"); return; }
      const word = t.textContent;
      const hit = t._vi ? null : lookup(word, lex.map);
      const vi = t._vi || (hit && hit.vi);
      const base = hit ? hit.w : word.toLowerCase();
      if (vi) looked.add(base);
      put(tip, el("strong", {}, base), ": ",
        vi || "chưa có trong từ điển của repo. ",
        vi ? null : el("a", { href: "https://dictionary.cambridge.org/dictionary/english/" + encodeURIComponent(base), target: "_blank", rel: "noopener noreferrer" }, "Tra Cambridge"),
        el("span", { class: "ir-row" },
          canSpeak ? btn("Nghe", () => speak(word), "ir-small") : null,
          vi ? btn(store.d.mine[base] ? "Đã lưu" : "Lưu từ", (ev) => { store.d.mine[base] = vi; store.save(); ev.target.textContent = "Đã lưu"; ev.target.disabled = true; }, "ir-small") : null,
          btn("Đóng", () => tip.classList.remove("ir-on"), "ir-small")));
      tip.classList.add("ir-on");
    });
    return {
      node: body, tip, looked,
      lookupOn(on) { active = on; body.classList.toggle("ir-lookup", on); if (!on) tip.classList.remove("ir-on"); },
      show(quotes) {
        body.querySelectorAll(".ir-ev").forEach((x) => x.classList.remove("ir-ev"));
        let first = null;
        quotes.forEach((q) => {
          for (const x of paras) {
            const s = x.text.indexOf(q);
            if (s < 0) continue;
            x.spans.forEach((sp) => { if (sp._s < s + q.length && sp._e > s) { sp.classList.add("ir-ev"); first ||= sp; } });
            break;
          }
        });
        if (first) first.scrollIntoView({ behavior: "smooth", block: "center" });
      },
      translate(vi) {
        paras.forEach((x, i) => {
          if (x.node.nextElementSibling?.classList.contains("ir-trans")) return;
          x.node.after(el("details", { class: "ir-trans" }, el("summary", {}, "Bản dịch đoạn " + LETTER(i)), el("p", {}, vi[i])));
        });
      },
    };
  }

  function questionsView(p, startNo, id) {
    const node = el("div", { class: "ir-qs" });
    const items = [];
    let no = startNo;
    const status = (n) => el("span", { class: "ir-st", id: `${id}-s${n}` });
    const numTag = (n) => el("b", { class: "ir-n" }, String(n));
    const selectFor = (n, values, register) => {
      const s = el("select", { class: "ir-sel", "aria-label": "Câu " + n }, el("option", { value: "" }, "Chọn"), values.map((v) => el("option", { value: v }, v)));
      register(() => s.value, () => { s.disabled = true; });
      return s;
    };
    p.groups.forEach((g) => {
      const first = no;
      const size = g.items.reduce((t, it) => t + (g.type === "mc2" ? 2 : 1), 0);
      const last = first + size - 1;
      const sec = el("section", { class: "ir-group" },
        el("h4", {}, first === last ? `Question ${first}` : `Questions ${first} to ${last}`),
        el("p", { class: "ir-instr" }, INSTR[g.type](g)));
      const values = g.type === "tfng" ? ["TRUE", "FALSE", "NOT GIVEN"] : g.type === "ynng" ? ["YES", "NO", "NOT GIVEN"]
        : g.type === "heading" ? g.options.map((_, i) => ROMAN[i]) : g.type === "info" ? g.options : g.options ? g.options.map((_, i) => LETTER(i)) : null;
      const list = () => el("ul", { class: "ir-list" }, g.options.map((o, i) => el("li", {}, el("b", {}, values[i]), " " + o)));
      const register = (n, it, mark) => (get, lock) => items.push({ n, it, type: g.type, group: g, get, lock, mark, values });
      const textInput = (n, it, mark) => {
        const inp = el("input", { type: "text", class: "ir-in", autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-label": "Câu " + n });
        register(n, it, mark)(() => inp.value, () => { inp.disabled = true; });
        return inp;
      };
      /* chỗ trống {} trong một dòng chữ */
      const fill = (line, take) => line.split("{}").flatMap((t, i, a) => {
        if (i === a.length - 1) return [t];
        const { n, it } = take();
        const mark = status(n);
        const field = g.type === "bank" ? selectFor(n, values, register(n, it, mark)) : textInput(n, it, mark);
        return [t, el("span", { class: "ir-blank" }, numTag(n), field, mark)];
      });

      if (g.type === "heading" || g.type === "ending" || g.type === "bank") sec.append(list());
      if (g.type === "feature") sec.append(list());
      if (["summary", "bank", "diagram"].includes(g.type)) {
        let k = 0;
        const take = () => ({ n: no++, it: g.items[k++] });
        const box = el("div", { class: "ir-sheet ir-" + (g.form || g.type) }, g.title ? el("p", { class: "ir-sheet-t" }, g.title) : null);
        const lines = g.text.trim().split("\n");
        if (g.type === "diagram") box.append(el("img", { src: asset(`hinh/${g.svg}.svg`).href, alt: "Sơ đồ có đánh số cần điền nhãn", class: "ir-svg" }));
        if (g.form === "table") {
          box.append(el("table", {}, lines.map((l, r) => el("tr", {}, l.split("|").map((c) => el(r ? "td" : "th", {}, fill(c.trim(), take)))))));
        } else if (g.form === "flow") {
          box.append(el("ol", { class: "ir-flow" }, lines.map((l) => el("li", {}, fill(l, take)))));
        } else {
          lines.forEach((l) => box.append(el("p", { class: l.startsWith("- ") ? "ir-dash" : "" }, fill(l.replace(/^- /, ""), take))));
        }
        sec.append(box);
      } else {
        g.items.forEach((it) => {
          const n = no;
          const mark = status(n);
          const row = el("div", { class: "ir-q" });
          if (g.type === "mc" || g.type === "tfng" || g.type === "ynng") {
            const vals = g.type === "mc" ? it.o.map((_, i) => LETTER(i)) : values;
            const name = `${id}-q${n}`;
            const radios = vals.map((v, i) => {
              const r = el("input", { type: "radio", name, value: v });
              return { r, lab: el("label", { class: g.type === "mc" ? "ir-rad" : "ir-seg" }, r, g.type === "mc" ? el("span", {}, el("b", {}, v), " " + it.o[i]) : el("span", {}, v)) };
            });
            register(n, it, mark)(() => (radios.find((x) => x.r.checked)?.r.value || ""), () => radios.forEach((x) => { x.r.disabled = true; }));
            row.append(el("p", {}, numTag(n), it.q, mark), el("div", { class: g.type === "mc" ? "" : "ir-segs", role: "radiogroup", "aria-label": "Câu " + n }, radios.map((x) => x.lab)));
            no++;
          } else if (g.type === "mc2") {
            const mark2 = status(n + 1);
            const checks = it.o.map((o, i) => el("input", { type: "checkbox", value: LETTER(i) }));
            checks.forEach((c) => c.addEventListener("change", () => { if (checks.filter((x) => x.checked).length > 2) c.checked = false; }));
            const chosen = () => checks.filter((x) => x.checked).map((x) => x.value);
            const lock = () => checks.forEach((x) => { x.disabled = true; });
            /* hai chữ cái không cần đúng thứ tự */
            const slot = (i) => () => { const c = chosen(); const good = c.filter((x) => it.a.includes(x)); const bad = c.filter((x) => !it.a.includes(x)); return [...good, ...bad][i] || ""; };
            [0, 1].forEach((i) => items.push({ n: n + i, it, type: g.type, group: g, get: slot(i), lock, mark: i ? mark2 : mark, any: it.a }));
            row.append(el("p", {}, numTag(`${n}, ${n + 1}`), it.q, mark, mark2), el("div", {}, it.o.map((o, i) => el("label", { class: "ir-rad" }, checks[i], el("span", {}, el("b", {}, LETTER(i)), " " + o)))));
            no += 2;
          } else if (g.type === "sentence") {
            no++;
            row.append(el("p", {}, fill(it.q, () => ({ n, it }))));
          } else if (g.type === "short") {
            no++;
            row.append(el("p", {}, numTag(n), it.q, " ", textInput(n, it, mark), mark));
          } else {
            no++;
            row.append(el("p", {}, numTag(n), it.q, " ", selectFor(n, values, register(n, it, mark)), mark));
          }
          sec.append(row);
        });
      }
      node.append(sec);
    });
    return { node, items, next: no };
  }

  /* "AND/OR A NUMBER" chỉ cho thêm một chỗ khi câu trả lời thật sự có con số */
  const NUMBER = /\d|^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|(twen|thir|for|fif|six|seven|eigh|nine)ty(-\w+)?|hundred|thousand|million|billion)$/i;
  const tooLong = (text, limit) => {
    const words = text.split(/\s+/).filter(Boolean);
    const max = /THREE/.test(limit) ? 3 : /TWO/.test(limit) ? 2 : 1;
    return words.length > max + (/NUMBER/.test(limit) && words.some((w) => NUMBER.test(w)) ? 1 : 0);
  };
  function judge(q) {
    const got = q.get().trim();
    if (q.type === "mc2") return { got, ok: q.any.includes(got), want: q.any.join(", ") };
    if (Array.isArray(q.it.a)) {
      const n = norm(got);
      const ok = n !== "" && q.it.a.some((a) => norm(String(a)) === n);
      const over = tooLong(got, q.group.limit);
      return { got, ok: ok && !over, over, want: [...new Set(q.it.a.map((a) => String(a)))].join(" / ") };
    }
    return { got, ok: got === String(q.it.a), want: String(q.it.a) };
  }

  function explain(q, res, view, bai) {
    const box = el("div", { class: "ir-exp " + (res.ok ? "ir-exp-ok" : "ir-exp-bad") });
    const quotes = [].concat(q.it.ev);
    box.append(
      el("p", {}, el("b", {}, `Câu ${q.n}. `), res.ok ? "Đúng. " : res.got ? `Bạn chọn ${res.got}. ` : "Bỏ trống. ", "Đáp án: ", el("strong", {}, res.want), res.over ? " (câu trả lời của bạn quá số từ cho phép)" : ""),
      el("p", {}, q.it.why),
      el("p", { class: "ir-quote" }, "“" + quotes.join("” … “") + "” ", btn("Xem trong bài", () => view.show(quotes), "ir-small")));
    if (q.it.pp && q.it.pp.length) box.append(el("table", { class: "ir-pp" }, el("tr", {}, el("th", {}, "Trong đề"), el("th", {}, "Trong bài")), q.it.pp.map(([a, b]) => el("tr", {}, el("td", {}, a), el("td", {}, b)))));
    if (!res.ok) {
      const entry = { bai, n: q.n, type: TYPE[q.type], day: today(), why: "" };
      store.d.log.push(entry);
      const s = el("select", { class: "ir-sel", "aria-label": "Lý do sai câu " + q.n, onchange: () => { entry.why = s.value; store.save(); } }, el("option", { value: "" }, "Vì sao sai?"), REASONS.map((r) => el("option", { value: r }, r)));
      box.append(s);
    }
    return box;
  }

  function timer(minutes, already) {
    let left = minutes * 60 - already, id = null, used = already;
    const face = el("span", { class: "ir-clock" }, (left < 0 ? "quá giờ " : "") + clock(Math.abs(left)));
    const tick = () => { left--; used++; face.textContent = (left < 0 ? "quá giờ " : "") + clock(Math.abs(left)); face.classList.toggle("ir-late", left < 0); };
    const b = btn("Bấm giờ", () => { if (id) { clearInterval(id); id = null; b.textContent = "Tiếp tục"; } else { id = setInterval(tick, 1000); b.textContent = "Tạm dừng"; } });
    return { node: el("span", { class: "ir-timer" }, face, b), used: () => used, stop() { clearInterval(id); id = null; b.hidden = true; return used; } };
  }

  async function exerciseWidget(root) {
    const isTest = !!root.dataset.de;
    const ids = isTest ? ["a", "b", "c"].map((x) => `${root.dataset.de}${x}`) : [root.dataset.bai];
    const [lex, ...parts] = await Promise.all([loadLexicon(), ...ids.map((i) => load(`bai/${i}.json`))]);
    const kind = isTest ? "test" : parts[0].paras.join(" ").length > 1500 ? "bac" : "dang";
    let no = 1;
    const views = parts.map((p, i) => {
      const v = passageView(p, lex);
      const q = questionsView(p, no, ids[i]);
      no = q.next;
      const exp = el("div", { class: "ir-exps" });
      const pane = el("div", { class: "ir-split" }, el("div", { class: "ir-left" }, v.node), el("div", { class: "ir-right" }, q.node, exp));
      return { p, v, q, exp, pane };
    });
    const total = no - 1;
    /* bài đang làm dở: giá trị từng ô theo thứ tự trên trang, kèm số giây đã dùng */
    const key = root.dataset.de || root.dataset.bai;
    const fields = () => views.flatMap((x) => [...x.q.node.querySelectorAll("input, select")]);
    const draft = store.d.draft[key];
    if (draft && draft.v.length === fields().length) {
      fields().forEach((f, i) => { if (f.type === "radio" || f.type === "checkbox") f.checked = !!draft.v[i]; else f.value = draft.v[i]; });
    }
    const clockBox = timer(isTest ? 60 : parts[0].minutes, draft ? draft.t : 0);
    const keep = () => {
      if (submit.hidden) return;
      const v = fields().map((f) => (f.type === "radio" || f.type === "checkbox" ? f.checked : f.value));
      if (v.some(Boolean)) { store.d.draft[key] = { v, t: clockBox.used() }; store.save(); }
    };
    views.forEach((x) => { x.q.node.addEventListener("input", keep); x.q.node.addEventListener("change", keep); });
    window.addEventListener("pagehide", keep);
    const result = el("div", { class: "ir-result", role: "status" });
    const chk = el("input", { type: "checkbox", onchange: () => views.forEach((x) => x.v.lookupOn(chk.checked)) });
    const look = el("label", { class: "ir-check" }, chk, " Tra từ khi bấm vào bài");
    const tabs = isTest ? el("div", { class: "ir-row", role: "tablist" }, views.map((x, i) => btn(`Passage ${i + 1}`, () => tab(i), "ir-tab"))) : null;
    function tab(i) {
      views.forEach((x, j) => { x.pane.hidden = j !== i; if (tabs) { tabs.children[j].classList.toggle("ir-main", j === i); tabs.children[j].setAttribute("aria-pressed", j === i); } });
    }
    const submit = btn("Nộp bài", () => {
      const empty = views.flatMap((x) => x.q.items).filter((q) => !q.get().trim()).length;
      if (empty && submit.dataset.sure !== "1") {
        submit.dataset.sure = "1";
        put(result, el("p", {}, `Còn ${empty} câu trống. Trả lời sai không bị trừ điểm, nên hãy đoán cho đủ. Bấm Nộp bài lần nữa nếu vẫn muốn nộp.`));
        return;
      }
      submit.hidden = true;
      const used = clockBox.stop();
      let score = 0;
      const per = {};
      views.forEach((x, i) => {
        x.exp.append(el("h4", {}, "Chữa bài"));
        x.q.items.forEach((q) => {
          const r = judge(q);
          q.lock();
          if (r.ok) score++;
          const t = TYPE[q.type];
          per[t] ||= [0, 0]; per[t][1]++; if (r.ok) per[t][0]++;
          q.mark.textContent = r.ok ? " đúng" : " sai";
          q.mark.classList.add(r.ok ? "ir-t" : "ir-f");
          x.exp.append(explain(q, r, x.v, root.dataset.ten || x.p.title));
        });
        if (x.p.vi) x.v.translate(x.p.vi);
      });
      delete store.d.draft[key];
      store.d.scores.push({ bai: root.dataset.ten || parts[0].title, score, total, day: today(), sec: used });
      store.save();
      chk.checked = true; views.forEach((x) => x.v.lookupOn(true));
      put(result, 
        el("p", { class: "ir-big" }, `Đúng ${score} trên ${total}` + (isTest ? `. Band ước chừng: ${band(score).toFixed(1)}.` : ".")),
        isTest ? el("p", {}, score >= 27 ? "Đã chạm đích 27 câu. Làm thêm một đề chính thức để kiểm tra lại." : `Cần thêm ${27 - score} câu để chạm đích 27 câu cho band 6.5.`) : null,
        el("table", {}, el("tr", {}, ["Dạng câu hỏi", "Đúng"].map((h) => el("th", {}, h))), Object.entries(per).map(([t, [a, n]]) => el("tr", {}, el("td", {}, t), el("td", {}, `${a}/${n}`)))),
        el("p", {}, "Bên dưới câu hỏi có phần chữa từng câu. Với mỗi câu sai, hãy chọn lý do, nhật ký lỗi sẽ cộng dồn lại. Giờ bạn có thể bấm vào từ trong bài để xem nghĩa và lưu lại."),
        used ? el("p", { class: "ir-hint" }, `Thời gian làm: ${clock(used)}.`) : null,
        btn("Làm lại từ đầu", () => location.reload()));
      result.scrollIntoView({ behavior: "smooth", block: "start" });
    }, "ir-main");
    const head = el("div", { class: "ir-head" }, clockBox.node, look, submit);
    put(root, el("div", { class: "ir-ex-root ir-k-" + kind }, head, result, tabs, views.map((x) => x.pane), views.map((x) => x.v.tip)));
    tab(0);
  }

  /* ---------- nhật ký ---------- */
  function logWidget(root) {
    const box = el("div", { class: "ir-panel" });
    put(root, box);
    const count = (key) => {
      const m = {};
      store.d.log.forEach((e) => { const k = e[key] || "Chưa ghi lý do"; m[k] = (m[k] || 0) + 1; });
      return Object.entries(m).sort((a, b) => b[1] - a[1]);
    };
    const bars = (title, rows) => {
      const max = Math.max(1, ...rows.map((r) => r[1]));
      return el("div", {}, el("h4", {}, title), el("div", { class: "ir-bars" }, rows.map(([k, n]) => el("div", { class: "ir-b" }, el("span", {}, k), el("span", { class: "ir-bar" }, el("span", { style: `width:${(100 * n) / max}%` })), el("b", {}, String(n))))));
    };
    const ADVICE = {
      "Không biết từ": "Lưu các từ đó khi chữa bài, rồi ôn ở trang Ôn từ mỗi ngày.",
      "Hiểu sai câu dài": "Học lại ba bài Câu dài trong phần Kỹ năng đọc và làm bài tập ở cuối mỗi bài.",
      "Tìm sai chỗ": "Trước khi tìm, đoán xem từ khóa có thể được viết lại thành gì. Xem trang Nhận ra ý được viết lại.",
      "Mắc bẫy": "Đọc trang Các kiểu bẫy rồi tìm xem mình hay vướng kiểu nào nhất.",
      "Sai chính tả, số từ": "Chép lại từ trong bài từng chữ, kiểm tra số ít, số nhiều và giới hạn từ.",
      "Hết giờ, đoán": "Xem lại cách chia 60 phút và tập bỏ câu khó sau một phút rưỡi.",
    };
    function draw() {
      const top = count("why").find(([k]) => ADVICE[k]);
      put(box, 
        store.d.scores.length ? el("table", {}, el("tr", {}, ["Ngày", "Bài", "Kết quả", "Thời gian"].map((h) => el("th", {}, h))),
          store.d.scores.slice(-15).reverse().map((s) => el("tr", {}, el("td", {}, dateText(s.day)), el("td", {}, s.bai), el("td", {}, `${s.score}/${s.total}`), el("td", {}, s.sec ? clock(s.sec) : "không bấm giờ")))) : el("p", {}, "Chưa có bài nào. Làm một bài đọc rồi quay lại đây."),
        store.d.log.length ? bars("Sai nhiều nhất ở dạng", count("type")) : null,
        store.d.log.length ? bars("Lý do sai", count("why")) : null,
        top ? el("p", { class: "ir-note" }, el("strong", {}, "Việc nên làm trước: "), ADVICE[top[0]]) : null,
        el("div", { class: "ir-row" },
          btn("Xuất dữ liệu", () => {
            const a = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(store.d)], { type: "application/json" })), download: "ielts-reading.json" });
            a.click(); URL.revokeObjectURL(a.href);
          }),
          (() => {
            const f = el("input", { type: "file", accept: "application/json", hidden: true, onchange: async () => {
              try { const x = JSON.parse(await f.files[0].text()); if (!x || typeof x.srs !== "object" || !Array.isArray(x.log)) throw 0; store.replace(x); draw(); } catch { alert("Tệp này không đúng định dạng dữ liệu của repo."); }
            } });
            return [btn("Nhập dữ liệu", () => f.click()), f];
          })(),
          btn("Xóa nhật ký", () => { if (confirm("Xóa điểm và nhật ký lỗi? Tiến độ học từ vẫn giữ.")) { store.d.log.length = 0; store.d.scores.length = 0; store.save(); draw(); } })));
    }
    draw();
  }

  function mineWidget(root) {
    const box = el("div", { class: "ir-panel" });
    put(root, box);
    const draw = () => {
      const rows = Object.entries(store.d.mine);
      put(box, rows.length ? el("table", {}, el("tr", {}, ["Từ", "Nghĩa", ""].map((h) => el("th", {}, h))), rows.map(([w, vi]) => el("tr", {}, el("td", {}, el("strong", {}, w)), el("td", {}, vi), el("td", {}, btn("Bỏ", () => { delete store.d.mine[w]; delete store.d.srs[w]; store.save(); draw(); }, "ir-small")))))
        : el("p", {}, "Chưa lưu từ nào. Khi chữa bài đọc, bấm vào một từ rồi chọn Lưu từ."),
        rows.length ? btn("Lật thẻ các từ này", () => flashcards(box, shuffle(rows.map(([w, vi]) => ({ w, vi, pos: "", ex: "", syn: "" }))), draw), "ir-main") : null);
    };
    draw();
  }

  /* bảng từ: che nghĩa để tự kiểm tra */
  function tableTools(root) {
    const table = root.nextElementSibling?.querySelector("table") || root.parentElement.querySelector("table");
    if (!table) return;
    const b = btn("Che nghĩa", () => { const on = table.classList.toggle("ir-hide"); b.textContent = on ? "Hiện nghĩa" : "Che nghĩa"; });
    put(root, b, el("span", { class: "ir-hint" }, " Khi che, bấm vào từng ô để xem."));
    table.addEventListener("click", (e) => { const c = e.target.closest("td"); if (c && table.classList.contains("ir-hide")) c.classList.toggle("ir-peek"); });
  }

  const WIDGETS = [
    ["[data-tu]", (n) => (n.dataset.tu === "moi-ngay" ? dailyWidget(n) : deckWidget(n))],
    ["[data-von-tu]", placementWidget], ["[data-quiz]", quizWidget],
    ["[data-bai]", exerciseWidget], ["[data-de]", exerciseWidget],
    ["[data-nhat-ky]", logWidget], ["[data-tu-cua-toi]", mineWidget], ["[data-che]", tableTools],
  ];
  const start = () => WIDGETS.forEach(([sel, fn]) => document.querySelectorAll(sel).forEach((n) => {
    Promise.resolve().then(() => fn(n)).catch((e) => { console.error(e); put(n, el("p", { class: "ir-note" }, "Không tải được phần luyện tập. Hãy tải lại trang.")); });
  }));
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
