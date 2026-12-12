// 문제 데이터 검증: node tools/validate.mjs
// 오류가 있으면 종료 코드 1 (나중에 GitHub Actions에서 배포 전에 돌리기 좋음)
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const LEVELS = new Set(['A2', 'B1', 'B2']);
const ARRANGE_MIN = 4, ARRANGE_MAX = 14;   // app.js와 같은 값

const errors = [], warns = [];
const ids = new Map(), sentences = new Map();
let nSent = 0, nArrange = 0, nBlank = 0;

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const read = (f) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));

// 인자로 준 파일은 index.json에 아직 안 올라가 있어도 같이 검사 (예: node tools/validate.mjs data/modal.json)
const manifest = read('index.json');
const extra = process.argv.slice(2).map((p) => p.replace(/\\/g, '/').split('/').pop());
for (const file of [...new Set([...manifest.packs, ...extra])]) {
  let pack;
  try { pack = read(file); } catch (e) { errors.push(`${file}: JSON 파싱 실패 - ${e.message}`); continue; }
  if (!pack.topic) errors.push(`${file}: topic 없음`);
  for (const s of pack.items || []) {
    const at = `${file} ${s.id || '(id 없음)'}`;
    nSent++;
    for (const k of ['id', 'level', 'en', 'ko']) if (!s[k]) errors.push(`${at}: ${k} 없음`);
    if (s.id) { if (ids.has(s.id)) errors.push(`${at}: id 중복 (${ids.get(s.id)})`); ids.set(s.id, file); }
    if (s.level && !LEVELS.has(s.level)) errors.push(`${at}: level "${s.level}"은 A2/B1/B2 중 하나여야 함`);
    if (!s.en) continue;

    const norm = s.en.toLowerCase().replace(/[^a-z' ]/g, '').trim();
    if (sentences.has(norm)) errors.push(`${at}: 같은 문장이 이미 있음 (${sentences.get(norm)})`);
    sentences.set(norm, s.id);

    if (!/[.?!]$/.test(s.en)) warns.push(`${at}: 문장 끝에 . ? ! 없음`);
    const words = s.en.replace(/[.?!]+$/, '').split(/\s+/);
    if (words.length >= ARRANGE_MIN && words.length <= ARRANGE_MAX) nArrange++;
    else warns.push(`${at}: ${words.length}단어라 배열 문제에서 제외됨`);

    for (const [i, b] of (s.blanks || []).entries()) {
      const bt = `${at} 빈칸${i + 1}`;
      const hits = s.en.match(new RegExp(`\\b${escRe(b.answer)}\\b`, 'gi')) || [];
      if (hits.length === 0) errors.push(`${bt}: 정답 "${b.answer}"이 문장에 없음`);
      if (hits.length > 1) errors.push(`${bt}: 정답 "${b.answer}"이 문장에 ${hits.length}번 나옴 (어디가 빈칸인지 모호)`);
      const opts = (b.options || []).map((o) => o.toLowerCase());
      if (opts.length !== 4) errors.push(`${bt}: 보기는 4개여야 함 (${opts.length}개)`);
      if (new Set(opts).size !== opts.length) errors.push(`${bt}: 보기 중복`);
      if (!opts.includes(b.answer.toLowerCase())) errors.push(`${bt}: 보기에 정답이 없음`);
      nBlank++;
    }
  }
}

warns.forEach((w) => console.log('⚠ ' + w));
errors.forEach((e) => console.log('✖ ' + e));
console.log(`\n문장 ${nSent}개 → 배열 ${nArrange} + 빈칸 ${nBlank} = 문제 ${nArrange + nBlank}개`);
console.log(errors.length ? `오류 ${errors.length}개` : '오류 없음');
process.exit(errors.length ? 1 : 0);
