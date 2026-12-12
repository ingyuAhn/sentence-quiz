'use strict';

/* ───────── 설정 ───────── */
const SESSION_SIZE = 10;
const STORE_KEY = 'sq.progress.v1';
const ARRANGE_MIN = 4;   // 배열 문제로 쓸 최소 단어 수
const ARRANGE_MAX = 14;  // 최대 단어 수

/* ───────── 상태 ───────── */
let questions = [];          // 전체 문제 풀
let progress = loadProgress();
const pick = { type: 'mix', topics: new Set(), level: 'all' };
let session = null;

const $ = (id) => document.getElementById(id);
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ───────── 진도 저장 (localStorage) ───────── */
function loadProgress() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
}
function saveProgress() { localStorage.setItem(STORE_KEY, JSON.stringify(progress)); }
function record(qid, correct) {
  const p = progress[qid] || { c: 0, w: 0, last: 0, wrongNow: false };
  if (correct) p.c++; else p.w++;
  p.last = Date.now();
  p.wrongNow = !correct;          // 마지막에 틀렸으면 오답노트에 남음
  progress[qid] = p;
  saveProgress();
}

/* ───────── 데이터 로드 → 문제 생성 ───────── */
async function loadData() {
  const manifest = await (await fetch('data/index.json', { cache: 'no-cache' })).json();
  const packs = await Promise.all(manifest.packs.map((f) => fetch('data/' + f, { cache: 'no-cache' }).then((r) => r.json())));
  for (const pack of packs) {
    for (const s of pack.items) buildQuestions(s, pack.topic);
  }
  $('dataInfo').textContent = `문장 ${packs.reduce((n, p) => n + p.items.length, 0)}개 · 문제 ${questions.length}개 · v${manifest.version}`;
}

function splitSentence(en) {
  const m = en.trim().match(/^(.*?)([.?!]*)$/);
  return { words: m[1].split(/\s+/), end: m[2] };
}

function buildQuestions(s, topic) {
  const base = { sid: s.id, topic, level: s.level, en: s.en, ko: s.ko, tip: s.tip || '' };
  const { words, end } = splitSentence(s.en);
  if (words.length >= ARRANGE_MIN && words.length <= ARRANGE_MAX) {
    questions.push({ ...base, id: s.id + ':a', kind: 'arrange', words, end });
  }
  (s.blanks || []).forEach((b, i) => {
    const re = new RegExp(`\\b${b.answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const m = s.en.match(re);
    if (!m) return;   // 검증 스크립트가 걸러주지만 혹시 몰라서
    questions.push({
      ...base, id: `${s.id}:b${i}`, kind: 'blank',
      before: s.en.slice(0, m.index), after: s.en.slice(m.index + m[0].length),
      answer: m[0], options: b.options,
    });
  });
}

/* ───────── 홈 화면 ───────── */
function filtered() {
  return questions.filter((q) =>
    (pick.type === 'mix' || q.kind === pick.type) &&
    (pick.topics.size === 0 || pick.topics.has(q.topic)) &&
    (pick.level === 'all' || q.level === pick.level));
}

function renderHome() {
  const seen = questions.filter((q) => progress[q.id]).length;
  const tried = Object.values(progress).reduce((n, p) => n + p.c + p.w, 0);
  const right = Object.values(progress).reduce((n, p) => n + p.c, 0);
  $('stats').innerHTML = `
    <div class="stat"><b>${seen}</b><span>푼 문제 / ${questions.length}</span></div>
    <div class="stat"><b>${tried ? Math.round((right / tried) * 100) : 0}%</b><span>정답률</span></div>
    <div class="stat"><b>${todayCount()}</b><span>오늘 푼 문제</span></div>`;

  const counts = {};
  questions.forEach((q) => { counts[q.topic] = (counts[q.topic] || 0) + 1; });
  $('topics').innerHTML = Object.keys(counts).map((t) =>
    `<button class="chip ${pick.topics.has(t) ? 'on' : ''}" data-topic="${esc(t)}">${esc(t)}<em>${counts[t]}</em></button>`).join('');
  $('topicHint').textContent = pick.topics.size ? `${pick.topics.size}개 선택` : '전체';

  const wrong = wrongQuestions().length;
  $('wrongCount').textContent = wrong ? `(${wrong})` : '';
  $('reviewBtn').disabled = wrong === 0;

  const pool = filtered().length;
  $('startBtn').disabled = pool === 0;
  $('startBtn').textContent = pool === 0 ? '조건에 맞는 문제가 없어요' : `${Math.min(SESSION_SIZE, pool)}문제 시작`;
}

function todayCount() {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  return Object.values(progress).filter((p) => p.last >= start.getTime()).length;
}
function wrongQuestions() { return questions.filter((q) => progress[q.id]?.wrongNow); }

/* 출제 우선순위: 최근 틀린 문제 → 안 푼 문제 → 오래전에 푼 문제 */
function chooseSet(pool) {
  const score = (q) => {
    const p = progress[q.id];
    if (!p) return 1 + Math.random();
    if (p.wrongNow) return 2 + Math.random();
    return Math.random() * 0.5 + Math.min(0.5, (Date.now() - p.last) / (7 * 864e5));
  };
  return pool.map((q) => [score(q), q]).sort((a, b) => b[0] - a[0]).slice(0, SESSION_SIZE).map((x) => x[1]);
}

/* ───────── 퀴즈 진행 ───────── */
function startSession(list) {
  if (!list.length) return;
  session = { list: shuffle(list), i: 0, right: 0, wrongs: [] };
  show('quiz');
  renderQuestion();
}

function renderQuestion() {
  const q = session.list[session.i];
  session.answered = false;
  session.chosen = q.kind === 'arrange' ? [] : null;

  $('progFill').style.width = `${(session.i / session.list.length) * 100}%`;
  $('progText').textContent = `${session.i + 1}/${session.list.length}`;
  $('qType').textContent = q.kind === 'arrange' ? '문장 배열' : '빈칸 채우기';
  $('qTopic').textContent = q.topic;
  $('qKo').textContent = q.ko;
  $('feedback').className = 'feedback hidden';
  $('checkBtn').textContent = '확인';
  $('checkBtn').disabled = true;

  $('arrangeBox').classList.toggle('hidden', q.kind !== 'arrange');
  $('blankBox').classList.toggle('hidden', q.kind !== 'blank');

  if (q.kind === 'arrange') {
    // 정답과 같은 순서로 섞이지 않도록
    let order;
    do { order = shuffle(q.words.map((_, i) => i)); } while (q.words.length > 1 && order.map((i) => q.words[i]).join(' ') === q.words.join(' '));
    session.bankOrder = order;
    renderArrange(q);
  } else {
    $('blankSentence').innerHTML = `${esc(q.before)}<span class="gap" id="gap">&nbsp;</span>${esc(q.after)}`;
    $('options').innerHTML = shuffle(q.options).map((o) => `<button class="opt" data-opt="${esc(o)}">${esc(o)}</button>`).join('');
  }
}

function renderArrange(q) {
  const area = $('answerArea');
  area.className = 'answer';
  area.innerHTML = session.chosen.map((wi, pos) => `<button class="tok" data-pos="${pos}">${esc(q.words[wi])}</button>`).join('');
  $('bankArea').innerHTML = session.bankOrder.map((wi) =>
    `<button class="tok ${session.chosen.includes(wi) ? 'used' : ''}" data-wi="${wi}">${esc(q.words[wi])}</button>`).join('');
  $('checkBtn').disabled = session.chosen.length !== q.words.length;
}

function check() {
  const q = session.list[session.i];
  let correct;
  if (q.kind === 'arrange') {
    const built = session.chosen.map((wi) => q.words[wi]).join(' ');
    correct = built === q.words.join(' ');   // 같은 단어가 두 번 나와도 문자열로 비교
    $('answerArea').classList.add(correct ? 'ok' : 'bad');
  } else {
    correct = session.chosen.toLowerCase() === q.answer.toLowerCase();
    document.querySelectorAll('.opt').forEach((b) => {
      if (b.dataset.opt.toLowerCase() === q.answer.toLowerCase()) b.classList.add('ok');
      else if (b.dataset.opt === session.chosen) b.classList.add('bad');
    });
    $('gap').textContent = q.answer;
  }

  session.answered = true;
  record(q.id, correct);
  if (correct) session.right++; else session.wrongs.push(q);

  const fb = $('feedback');
  fb.className = 'feedback ' + (correct ? 'ok' : 'bad');
  $('fbHead').textContent = correct ? '정답!' : '아쉬워요. 정답은';
  $('fbEn').textContent = q.en;
  $('fbTip').textContent = q.tip;
  $('checkBtn').textContent = session.i + 1 < session.list.length ? '다음' : '결과 보기';
  $('checkBtn').disabled = false;
}

function next() {
  session.i++;
  if (session.i < session.list.length) renderQuestion();
  else renderResult();
}

function renderResult() {
  show('result');
  const n = session.list.length;
  $('scoreBig').textContent = `${session.right} / ${n}`;
  const r = session.right / n;
  $('scoreMsg').textContent = r === 1 ? '완벽해요!' : r >= 0.7 ? '잘했어요. 틀린 문장만 한 번 더 보고 가요.' : '틀린 문제는 오답노트에 저장됐어요.';
  $('wrongList').innerHTML = session.wrongs.map((q) =>
    `<li><div class="en">${esc(q.en)}</div><div class="k">${esc(q.ko)}${q.tip ? ' · ' + esc(q.tip) : ''}</div></li>`).join('');
}

/* ───────── 발음 (브라우저 내장 TTS) ───────── */
function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US'; u.rate = 0.95;
  const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith('en'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

function show(name) {
  ['home', 'quiz', 'result'].forEach((s) => $(s).classList.toggle('hidden', s !== name));
  window.scrollTo(0, 0);
}

/* ───────── 이벤트 ───────── */
function bind() {
  $('typeSeg').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    pick.type = b.dataset.type;
    [...$('typeSeg').children].forEach((x) => x.classList.toggle('on', x === b));
    renderHome();
  };
  $('levelSeg').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    pick.level = b.dataset.level;
    [...$('levelSeg').children].forEach((x) => x.classList.toggle('on', x === b));
    renderHome();
  };
  $('topics').onclick = (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    const t = b.dataset.topic;
    pick.topics.has(t) ? pick.topics.delete(t) : pick.topics.add(t);
    renderHome();
  };
  $('startBtn').onclick = () => startSession(chooseSet(filtered()));
  $('reviewBtn').onclick = () => startSession(shuffle(wrongQuestions()).slice(0, SESSION_SIZE));
  $('resetBtn').onclick = () => {
    if (confirm('푼 기록과 오답노트를 모두 지울까요?')) { progress = {}; saveProgress(); renderHome(); }
  };
  $('quitBtn').onclick = () => { speechSynthesis?.cancel(); show('home'); renderHome(); };
  $('againBtn').onclick = () => startSession(chooseSet(filtered()));
  $('homeBtn').onclick = () => { show('home'); renderHome(); };
  $('speakBtn').onclick = () => speak(session.list[session.i].en);

  // 문장 배열: 아래 단어 → 위로, 위 단어 → 다시 아래로
  $('bankArea').onclick = (e) => {
    const b = e.target.closest('.tok'); if (!b || session.answered || b.classList.contains('used')) return;
    session.chosen.push(+b.dataset.wi);
    renderArrange(session.list[session.i]);
  };
  $('answerArea').onclick = (e) => {
    const b = e.target.closest('.tok'); if (!b || session.answered) return;
    session.chosen.splice(+b.dataset.pos, 1);
    renderArrange(session.list[session.i]);
  };
  // 빈칸: 보기 선택
  $('options').onclick = (e) => {
    const b = e.target.closest('.opt'); if (!b || session.answered) return;
    session.chosen = b.dataset.opt;
    document.querySelectorAll('.opt').forEach((x) => x.classList.toggle('sel', x === b));
    $('gap').textContent = session.chosen;
    $('checkBtn').disabled = false;
  };

  $('checkBtn').onclick = () => (session.answered ? next() : check());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !$('quiz').classList.contains('hidden') && !$('checkBtn').disabled) $('checkBtn').click();
    if (e.key === 'Backspace' && session && !session.answered && session.list[session.i].kind === 'arrange' && session.chosen.length) {
      session.chosen.pop(); renderArrange(session.list[session.i]);
    }
  });
}

bind();
loadData().then(renderHome).catch((err) => {
  $('dataInfo').textContent = '문제 데이터를 불러오지 못했어요. (로컬 파일로 열었다면 서버로 열어주세요)';
  console.error(err);
});
