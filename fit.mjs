#!/usr/bin/env node
// 코드 맞춤 (code-fit): README 같은 마크다운을 GitHub 화면에서 한 줄씩 깔끔하게 보이게 맞춘다.
// 양식 맞춤이 hwpx 한 줄에 드는지 재듯, 여기서는 GitHub 글 폭에 드는지 잰다. 의존 꾸러미 없음.
//
//   node fit.mjs README.md ...        재기만 한다(어긋난 곳이 있으면 끝 코드 1)
//   node fit.mjs --fix README.md ...  손 안 대도 되는 것(토씨 붙이기 · 줄바꿈 · 문장 나누기)을 고친다
//   node fit.mjs --phone README.md    폰에서 표 칸 낱말이 중간에서 꺾이지 않게 잇개를 넣고, 폰 폭의 표를 잰다
//   node fit.mjs --phone=all ...      본문 문단 · 목록에도 넣는다
//   node fit.mjs --unphone ...        잇개를 모두 뺀다(손으로 고치기 전에)
//
// 규칙은 RULES.md 에 있다.
import { readFileSync, writeFileSync } from "node:fs";

/** 글 폭(em). 2026-12-05 GitHub 저장소 첫 화면에서 실제로 줄이 꺾인 자리로 맞춘 값이다(본문 한 줄 ≈ 55.5em). */
export const BUDGET = { body: 50, h1: 25, h2: 33, h3: 40, table: 50, listStep: 2 };

/** 폰 글 폭(em). 393pt 폭 폰에서 README 표가 차지한 폭 327pt ÷ 16px. 표 칸 여백은 PC 와 같이 1.7em. */
export const PHONE = 20;

/** 낱말 잇개(U+2060). 보이지 않고, 앞뒤 글자 사이에서 줄을 꺾지 못하게 한다. */
export const JOIN = "\u2060";

const PARTICLES = ["은", "는", "이", "가", "을", "를", "의", "에", "에서", "에는", "에도", "와", "과", "로", "으로", "도", "만", "라", "이라", "이다", "입니다", "까지", "부터", "처럼", "보다", "뿐", "뿐입니다", "에게", "에게는", "라고", "이라고", "대로", "이고", "이며", "이나", "나", "랑"];

/** 글자 하나의 폭(em). 한글 · 전각 1, 영문 대문자 0.65, 그 밖의 영문 · 숫자 0.5~0.55, 빈칸 0.27, 문장부호 0.3. */
export function charWidth(ch, mono = false) {
  if (ch === JOIN) return 0;
  const o = ch.codePointAt(0);
  const wide = (o >= 0x1100 && o <= 0x11ff) || (o >= 0x2e80 && o <= 0xa4cf) || (o >= 0xac00 && o <= 0xd7a3) || (o >= 0xf900 && o <= 0xfaff) || (o >= 0xfe30 && o <= 0xfe4f) || (o >= 0xff00 && o <= 0xff60) || (o >= 0x1f300 && o <= 0x1faff) || "「」『』".includes(ch);
  if (wide) return 1;
  if (mono) return 0.6;
  if (ch === " ") return 0.27;
  if (".,:;·()~'|!\"[]".includes(ch)) return 0.3;
  if (/[0-9]/.test(ch)) return 0.55;
  if (/[A-Z]/.test(ch)) return 0.65;
  return 0.5;
}

/** 마크다운 한 줄이 화면에 차지하는 폭(em). 코드 · 굵게 · 링크를 푼다. */
export function lineWidth(src) {
  let s = src.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/<img[^>]*>/g, "");
  s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<(https?:[^>]+)>/g, "$1").replace(/\\$/, "");
  let w = 0;
  const parts = s.split(/(`[^`]+`)/);
  for (const p of parts) {
    if (p.startsWith("`") && p.endsWith("`") && p.length > 1) {
      for (const ch of p.slice(1, -1)) w += charWidth(ch, true);
      w += 0.5; // 코드 칸의 안쪽 여백
      continue;
    }
    const bolds = p.split(/(\*\*[^*]+\*\*)/);
    for (const b of bolds) {
      const bold = b.startsWith("**") && b.endsWith("**");
      const t = bold ? b.slice(2, -2) : b;
      let x = 0;
      for (const ch of t) x += charWidth(ch);
      w += bold ? x * 1.04 : x;
    }
  }
  return Math.round(w * 10) / 10;
}

const particleRe = new RegExp(`([」』)\\]\`*A-Za-z0-9%]) (${PARTICLES.join("|")})(?=[\\s.,:;)·]|$)`, "g");
/** 「…」 · `코드` · 영문 · 숫자 뒤 토씨는 붙인다(「확인 못 함」 은 → 「확인 못 함」은). */
export const glueParticles = (line) =>
  line
    .split(/(`[^`]+`)/)
    .map((p, i, all) => {
      if (i % 2) return p; // 코드 칸 안은 건드리지 않는다
      const before = i > 0 ? all[i - 1].slice(-1) : ""; // 코드 칸 바로 뒤 토씨
      return (before + p).replace(particleRe, "$1$2").slice(before.length);
    })
    .join("");

/** 문장 끝(다. 요. 함. 음. ? !)에서 나눈다. 한 문장이 넘으면 그대로 둔다(사람이 줄임). */
function splitSentences(line, budget) {
  const m = line.match(/^(\s*(?:> )?(?:[-*] |\d+\. )?)(.*)$/);
  const lead = m[1];
  const body = m[2];
  // 굵게(**) · 코드(`) 안에서는 나누지 않는다
  const pieces = [];
  let from = 0;
  for (const m of body.matchAll(/(?<=[다요함음됨줌봄씀짐임]\.|[?!]) (?=\S)/g)) {
    const head = body.slice(0, m.index);
    if ((head.match(/\*\*/g) ?? []).length % 2 || (head.match(/`/g) ?? []).length % 2) continue;
    pieces.push(body.slice(from, m.index));
    from = m.index + 1;
  }
  pieces.push(body.slice(from));
  if (pieces.length < 2) return [line];
  const out = [];
  let cur = "";
  for (const p of pieces) {
    const next = cur ? `${cur} ${p}` : p;
    if (cur && lineWidth(next) > budget) {
      out.push(cur);
      cur = p;
    } else cur = next;
  }
  out.push(cur);
  const pad = lead.startsWith(">") ? "> " : " ".repeat(lead.length);
  return out.map((t, i) => (i === 0 ? lead : pad) + t);
}

// GitHub 페이지는 lang="en" 이라 브라우저가 한글을 글자마다 꺾는다. 폰처럼 좁으면 「나 / 눔」 이 된다.
// README 에는 CSS 를 못 넣으니, 꺾일 수 있는 글자 사이에 잇개를 넣어 띄어쓰기 자리에서만 꺾이게 한다.
const HANGUL = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
const ALNUM = /[A-Za-z0-9]/;
const OPENS = "「『([";
const CLOSES = "」』)]%";
/** a 와 b 사이에서 줄이 꺾일 수 있고, 꺾이면 낱말이 갈라지는가. */
function bond(a, b) {
  if (HANGUL.test(a)) return HANGUL.test(b) || ALNUM.test(b) || OPENS.includes(b);
  if (HANGUL.test(b)) return ALNUM.test(a) || CLOSES.includes(a);
  return false;
}
// 건드리지 않는 곳: 코드 칸 · 그림 · 링크 주소 · 꺾쇠 주소 · HTML 태그 · 맨 주소
const KEEP = /(!\[[^\]]*\]\([^)]*\)|\]\([^)]*\)|<[^>\n]+>|https?:\/\/[^\s)|]+)/;

/** 줄을 [글, 건드리지 않는 곳, 글, …]으로 나눈다. 코드 칸은 여는 백틱 수와 같은 수의 백틱에서 닫힌다. */
function pieces(line) {
  const out = [];
  let text = "";
  const flush = () => {
    text.split(KEEP).forEach((p, i) => (i % 2 ? out.push(p) : out.length % 2 ? out.push("", p) : out.push(p)));
    text = "";
  };
  let i = 0;
  while (i < line.length) {
    if (line[i] !== "`") {
      text += line[i++];
      continue;
    }
    let n = 0;
    while (line[i + n] === "`") n++;
    let j = i + n;
    let close = -1;
    while (j < line.length) {
      const k = line.indexOf("`".repeat(n), j);
      if (k < 0) break;
      let m = 0;
      while (line[k + m] === "`") m++;
      if (m === n) {
        close = k;
        break;
      }
      j = k + m;
    }
    if (close < 0) {
      text += "`".repeat(n);
      i += n;
      continue;
    }
    flush();
    out.push(line.slice(i, close + n));
    i = close + n;
  }
  flush();
  return out;
}

function edges(p) {
  if (p.startsWith("`")) {
    const inner = p.replace(/^`+ ?| ?`+$/g, "");
    return [inner[0] ?? "", inner.slice(-1)];
  }
  if (p.startsWith("!")) return ["", ""];
  if (p.startsWith("]")) return ["]", ")"];
  if (p.startsWith("<")) return [p[1] ?? "", p.slice(-2, -1)];
  return [p[0], p.slice(-1)];
}

/** 한 줄의 꺾이면 안 되는 글자 사이마다 잇개를 넣는다. 굵게(** _) 표시는 건너뛰어 본다. */
export function joinLine(line) {
  let out = "";
  let prev = " ";
  pieces(line).forEach((p, i) => {
    if (!p) return;
    if (i % 2) {
      const [first, last] = edges(p);
      if (first && bond(prev, first)) out += JOIN;
      out += p;
      prev = last || " ";
      return;
    }
    for (const ch of p) {
      if (ch === "*" || ch === "_") {
        out += ch;
        continue;
      }
      if (bond(prev, ch)) out += JOIN;
      out += ch;
      prev = ch;
    }
  });
  return out;
}

export const unjoin = (text) => text.split(JOIN).join("");

/** 마크다운을 줄 단위로 나눠 종류를 붙인다. */
function classify(lines) {
  let fence = false;
  return lines.map((raw) => {
    const t = raw.trim();
    if (/^(```|~~~)/.test(t)) {
      fence = !fence;
      return { raw, kind: "fence" };
    }
    if (fence) return { raw, kind: "code" };
    if (!t) return { raw, kind: "blank" };
    if (/^#{1,6} /.test(t)) return { raw, kind: "h", level: t.match(/^#+/)[0].length };
    if (t.startsWith("|")) return { raw, kind: "table" };
    if (t.startsWith(">")) return { raw, kind: "quote", depth: 0 };
    if (/^<[a-z!/]/i.test(t) || /^---+$/.test(t) || /^\[[^\]]+\]:/.test(t)) return { raw, kind: "other" };
    if (/^([-*]|\d+\.) /.test(t)) return { raw, kind: "item", depth: Math.floor((raw.length - raw.trimStart().length) / 2) };
    if (/^\s+\S/.test(raw)) return { raw, kind: "cont", depth: Math.floor((raw.length - raw.trimStart().length) / 2) - 1 };
    return { raw, kind: "text" };
  });
}

function tableWidth(rows) {
  const cells = rows.filter((r) => !/^\|[\s:|-]+\|$/.test(r.trim())).map((r) => r.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim()));
  const cols = Math.max(...cells.map((c) => c.length));
  let total = 0;
  for (let i = 0; i < cols; i++) total += Math.max(...cells.map((c, ri) => lineWidth(ri === 0 && c[i] ? `**${c[i]}**` : c[i] ?? ""))) + 1.7;
  return Math.round(total * 10) / 10;
}

const cellsOf = (rows) => rows.filter((r) => !/^\|[\s:|-]+\|$/.test(r.trim())).map((r) => r.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim()));

/**
 * 폰 폭에서 표를 잰다. 잇개를 넣은 칸은 띄어쓰기 자리에서만 꺾이니, 칸의 가장 긴 낱말이 그 열의 가장 좁은 폭이다.
 * 열 폭은 브라우저처럼 나눈다(좁은 폭 + 남는 폭을 「한 줄로 쓸 때 폭 - 좁은 폭」 비율로).
 * 표가 가장 좁아도 폰 폭을 넘으면 옆으로 밀리고, 머리 줄 · 첫 칸이 두 줄이 되면 짚는다.
 */
function phoneTable(rows) {
  const cells = cellsOf(rows);
  const cols = Math.max(...cells.map((c) => c.length));
  const text = (ri, c) => (ri === 0 && c ? `**${c}**` : c ?? "");
  const max = [];
  const min = [];
  for (let i = 0; i < cols; i++) {
    max.push(Math.max(...cells.map((c, ri) => lineWidth(text(ri, c[i])))) + 1.7);
    min.push(Math.max(...cells.map((c, ri) => Math.max(0, ...text(ri, c[i]).split(/ +/).map((w) => lineWidth(w))))) + 1.7);
  }
  const sumMin = min.reduce((a, b) => a + b, 0);
  const sumMax = max.reduce((a, b) => a + b, 0);
  if (sumMin > PHONE) return [{ what: "폰 표 밀림", w: Math.round(sumMin * 10) / 10, budget: PHONE, text: rows[0].trim().slice(0, 40) }];
  if (sumMax <= PHONE) return [];
  const width = max.map((m, i) => min[i] + ((m - min[i]) * (PHONE - sumMin)) / (sumMax - sumMin));
  const out = [];
  cells.forEach((c, ri) =>
    c.forEach((cell, ci) => {
      if (ri > 0 && ci > 0) return;
      if (lineWidth(text(ri, cell)) + 1.7 > width[ci] + 0.05) out.push({ what: "폰 두 줄", ri, w: Math.round((lineWidth(text(ri, cell)) + 1.7) * 10) / 10, budget: Math.round(width[ci] * 10) / 10, text: cell });
    }),
  );
  return out;
}

/**
 * phone: "table"(표 칸에 잇개) · "all"(본문 · 목록까지) · false(뺌) · undefined(있던 대로 둠).
 * 재기와 고치기는 잇개를 뺀 글로 하고, 마지막에 다시 넣는다.
 */
export function fit(source, { fix = false, phone } = {}) {
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const had = source.includes(JOIN);
  let lines = unjoin(source).split(/\r?\n/);
  const hadKinds = new Set(classify(source.split(/\r?\n/)).filter((c) => c.raw.includes(JOIN)).map((c) => c.kind));
  const scope = phone === undefined ? (had ? ([...hadKinds].some((k) => k !== "table") ? "all" : "table") : false) : phone;
  if (fix) {
    // 1) 토씨 붙이기 · 2) 넘는 줄을 문장 끝에서 나누기
    const cls = classify(lines);
    const next = [];
    cls.forEach((c, i) => {
      if (!["text", "item", "cont", "quote", "table", "h"].includes(c.kind)) return next.push(c.raw);
      const glued = glueParticles(c.raw.replace(/\\$/, ""));
      const hadBreak = /\\$/.test(c.raw);
      if (c.kind === "table" || c.kind === "h") return next.push(glued);
      const budget = BUDGET.body - BUDGET.listStep * ((c.depth ?? 0) + (c.kind === "text" ? 0 : 1));
      const split = lineWidth(glued) > budget ? splitSentences(glued, budget) : [glued];
      split.forEach((s, k) => next.push(k === split.length - 1 && hadBreak ? `${s}\\` : s));
    });
    lines = next;
    // 3) 한 문단 안의 줄은 화면에서도 따로 보이게 끝에 \ 를 붙인다(마지막 줄 빼고)
    const cls2 = classify(lines);
    lines = cls2.map((c, i) => {
      const n = cls2[i + 1];
      const prose = (k) => k === "text" || k === "item" || k === "cont" || k === "quote";
      if (!prose(c.kind) || !n) return c.raw;
      const joins = (c.kind === "text" && n.kind === "text") || (c.kind === "quote" && n.kind === "quote") || ((c.kind === "item" || c.kind === "cont") && n.kind === "cont");
      if (!joins || /\\$/.test(c.raw)) return c.raw;
      return `${c.raw}\\`;
    });
  }

  const issues = [];
  const cls = classify(lines);
  let tableStart = -1;
  cls.forEach((c, i) => {
    const at = i + 1;
    if (c.kind === "table" && tableStart < 0) tableStart = i;
    if (c.kind !== "table" && tableStart >= 0) {
      const rows = lines.slice(tableStart, i);
      const w = tableWidth(rows);
      if (w > BUDGET.table) issues.push({ at: tableStart + 1, what: "표 폭", w, budget: BUDGET.table, text: rows[0].slice(0, 40) });
      tableStart = -1;
    }
    if (["text", "item", "cont", "quote", "h"].includes(c.kind)) {
      const budget = c.kind === "h" ? BUDGET[`h${Math.min(c.level, 3)}`] : BUDGET.body - BUDGET.listStep * ((c.depth ?? 0) + (c.kind === "text" ? 0 : 1));
      const body = c.raw.trim().replace(/^#+ |^> |^([-*]|\d+\.) /, "");
      const w = lineWidth(body);
      if (w > budget) issues.push({ at, what: "줄 넘침", w, budget, text: body });
      if (glueParticles(c.raw) !== c.raw) issues.push({ at, what: "토씨 띄움", text: c.raw.trim() });
      if (/—/.test(c.raw.replace(/`[^`]+`/g, "")) && /[가-힣]/.test(c.raw)) issues.push({ at, what: "긴 줄표", text: c.raw.trim() });
      const n = cls[i + 1];
      const joins = n && ((c.kind === "text" && n.kind === "text") || (c.kind === "quote" && n.kind === "quote") || ((c.kind === "item" || c.kind === "cont") && n.kind === "cont"));
      if (joins && !/\\$/.test(c.raw)) issues.push({ at, what: "줄이 붙어 보임", text: c.raw.trim().slice(0, 40) });
    }
    if (c.kind === "table") {
      if (glueParticles(c.raw) !== c.raw) issues.push({ at, what: "토씨 띄움", text: c.raw.trim().slice(0, 60) });
      if (/[^0-9]\.\s*\|\s*$/.test(c.raw) && !/^\|[\s:|-]+\|$/.test(c.raw.trim())) issues.push({ at, what: "칸 끝 마침표", text: c.raw.trim().slice(0, 60) });
    }
  });
  if (tableStart >= 0) {
    const w = tableWidth(lines.slice(tableStart));
    if (w > BUDGET.table) issues.push({ at: tableStart + 1, what: "표 폭", w, budget: BUDGET.table, text: lines[tableStart].slice(0, 40) });
  }
  if (scope) {
    // 폰: 표마다 폭을 재고, 잇개를 넣는다(제목은 넣지 않는다. 제목 글로 만드는 #주소가 바뀐다)
    let start = -1;
    cls.forEach((c, i) => {
      if (c.kind === "table" && start < 0) start = i;
      if (start >= 0 && (c.kind !== "table" || i === cls.length - 1)) {
        const end = c.kind === "table" ? i + 1 : i;
        for (const x of phoneTable(lines.slice(start, end))) issues.push({ at: start + 1 + (x.ri ? x.ri + 1 : 0), ...x });
        start = -1;
      }
    });
    const kinds = scope === "all" ? ["table", "text", "item", "cont", "quote"] : ["table"];
    lines = cls.map((c) => (kinds.includes(c.kind) && !/^\|[\s:|-]+\|$/.test(c.raw.trim()) ? joinLine(c.raw) : c.raw));
  }
  const text = lines.join(eol);
  return { text: !fix && phone === undefined ? source : text, issues };
}

if (process.argv[1] && /fit\.mjs$/.test(process.argv[1])) {
  const args = process.argv.slice(2);
  const fix = args.includes("--fix");
  const phone = args.includes("--unphone") ? false : args.includes("--phone=all") ? "all" : args.includes("--phone") ? "table" : undefined;
  const write = fix || phone !== undefined;
  const files = args.filter((a) => !a.startsWith("--"));
  if (!files.length) {
    console.log("쓰는 법: node fit.mjs [--fix] [--phone | --phone=all | --unphone] README.md ...");
    process.exit(2);
  }
  let bad = 0;
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    const { text, issues } = fit(src, { fix, phone });
    if (write && text !== src) writeFileSync(f, text);
    // 폰 검사는 어림값이라 참고로만 보인다(끝 코드에 안 셈). 실제 폰 폭은 기기 · 글꼴마다 다르다.
    const hard = issues.filter((x) => !x.what.startsWith("폰"));
    const soft = issues.filter((x) => x.what.startsWith("폰"));
    console.log(`${f}: ${hard.length ? `${hard.length}곳` : "맞음"}${soft.length ? ` · 폰 참고 ${soft.length}곳` : ""}${write && text !== src ? " (고침)" : ""}`);
    for (const x of [...hard, ...soft]) console.log(`  ${x.at}행 ${x.what}${x.w ? ` ${x.w}em > ${x.budget}em` : ""}  ${x.text}`);
    bad += hard.length;
  }
  process.exitCode = bad ? 1 : 0;
}
