#!/usr/bin/env node
// 코드 맞춤 (code-fit): README 같은 마크다운을 GitHub 화면에서 한 줄씩 깔끔하게 보이게 맞춘다.
// 양식 맞춤이 hwpx 한 줄에 드는지 재듯, 여기서는 GitHub 글 폭에 드는지 잰다. 의존 꾸러미 없음.
//
//   node fit.mjs README.md ...        재기만 한다(어긋난 곳이 있으면 끝 코드 1)
//   node fit.mjs --fix README.md ...  손 안 대도 되는 것(토씨 붙이기 · 줄바꿈 · 문장 나누기)을 고친다
//
// 규칙은 RULES.md 에 있다.
import { readFileSync, writeFileSync } from "node:fs";

/** 글 폭(em). 2026-12-05 GitHub 저장소 첫 화면에서 실제로 줄이 꺾인 자리로 맞춘 값이다(본문 한 줄 ≈ 55.5em). */
export const BUDGET = { body: 50, h1: 25, h2: 33, h3: 40, table: 50, listStep: 2 };

const PARTICLES = ["은", "는", "이", "가", "을", "를", "의", "에", "에서", "에는", "에도", "와", "과", "로", "으로", "도", "만", "라", "이라", "이다", "입니다", "까지", "부터", "처럼", "보다", "뿐", "뿐입니다", "에게", "에게는", "라고", "이라고", "대로", "이고", "이며", "이나", "나", "랑"];

/** 글자 하나의 폭(em). 한글 · 전각 1, 영문 대문자 0.65, 그 밖의 영문 · 숫자 0.5~0.55, 빈칸 0.27, 문장부호 0.3. */
export function charWidth(ch, mono = false) {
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

export function fit(text, { fix = false } = {}) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  let lines = text.split(/\r?\n/);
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
  return { text: lines.join(eol), issues };
}

if (process.argv[1] && /fit\.mjs$/.test(process.argv[1])) {
  const args = process.argv.slice(2);
  const fix = args.includes("--fix");
  const files = args.filter((a) => !a.startsWith("--"));
  if (!files.length) {
    console.log("쓰는 법: node fit.mjs [--fix] README.md ...");
    process.exit(2);
  }
  let bad = 0;
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    const { text, issues } = fit(src, { fix });
    if (fix && text !== src) writeFileSync(f, text);
    console.log(`${f}: ${issues.length ? `${issues.length}곳` : "맞음"}${fix && text !== src ? " (고침)" : ""}`);
    for (const x of issues) console.log(`  ${x.at}행 ${x.what}${x.w ? ` ${x.w}em > ${x.budget}em` : ""}  ${x.text}`);
    bad += issues.length;
  }
  process.exitCode = bad ? 1 : 0;
}
