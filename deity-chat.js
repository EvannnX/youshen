// 问神: cast the blocks, ask, and the figure answers aloud. ?deity=<id> chooses the figure; ?lang=en is the English page.
import { createScene } from './src/chat/scene.js';
import { DEITIES, deityFromAddress } from './src/chat/deities.js';
import { createVoice } from './src/chat/voice.js';
import { castBlocks, CASTS, closedForToday, readCastRecord, recordCast, REFUSAL_PAUSE_MS } from './src/chat/divination.js';
import { askDeity, takeSentences } from './src/chat/conversation.js';
import { clack } from './src/chat/clack.js';
import { MOUTH } from './src/chat/mouth.js';
import { createMusic } from './src/chat/hall.js';
import { deityIn, langFromAddress, otherLanguageAddress, pageWords } from './src/chat/page-words.js';

const DEITY = deityFromAddress(location.search);
const LANG = langFromAddress(location.search); // ?lang=en is the English page
const words = pageWords(LANG);
const deity = deityIn(LANG, DEITIES[DEITY], DEITY);
const LINES = { ...words.lines, silent: words.silent(deity) };
// The persona keeps silence in Chinese whatever the page's language; either form is silence.
const SILENCES = new Set([pageWords('zh').silent(DEITIES[DEITY]), LINES.silent].map((line) => line.replace(/\s/g, '')));
const QUESTION_MAX = 120;
const QUESTIONS_PER_VISIT = 10;  // then he takes his leave
const REST_AFTER_S = 40;     // with no new question for this long, the camera draws back
const CAST_SETTLE_MS = 900;  // the blocks land before the result is read
const BEAT_MS = { result: 1200, invite: 600 };  // after 圣杯: the result is read, then the name fades, then he speaks
const CAPTION_LINGER_MS = 2800; // his last words stay to be read and fade before the question line returns
const CLAUSE_END = /[，、；：,;]/;  // captions change at these as well as at the end of a sentence
const CAST_RECORD_KEY = `youshen.${DEITY}.casts`;

const $ = (id) => document.getElementById(id);
const body = document.body;
const ui = {
  cast: $('cast'), castSaid: $('castSaid'), ask: $('ask'), question: $('question'), send: $('send'),
  listen: $('listen'), leave: $('leave'), oracle: $('oracle'), asked: $('asked'), spoken: $('spoken'), loading: $('loading'), sound: $('soundToggle'),
};

// For review: ?jaw=2 holds the mouth open that many degrees, ?lips=-1 or 1 holds a lip shape, ?mark=close takes the near shot
// (?mark=mouth a tight one on the lips), ?marks shows where the rig puts the mouth.
const review = new URLSearchParams(location.search);

/** The words on the page are the chosen deity's, in the page's language. */
function nameThePage() {
  document.documentElement.lang = LANG === 'en' ? 'en' : 'zh-CN';
  document.title = words.title(deity);
  $('deityName').textContent = deity.name;
  $('deityPlace').textContent = deity.place;
  $('scene').setAttribute('aria-label', words.figure(deity));
  ui.question.placeholder = words.ask(deity);
  $('questionLabel').textContent = words.ask(deity);
  $('brand').href = words.home;
  $('brand').setAttribute('aria-label', words.homeLabel);
  $('templeLink').href = words.temple;
  $('templeLink').textContent = words.templeLabel;
  const other = $('langSwitch');
  other.href = otherLanguageAddress(LANG, DEITY);
  other.textContent = words.switchLabel;
  other.lang = LANG === 'en' ? 'zh-CN' : 'en';
  ui.cast.textContent = words.cast;
  ui.send.textContent = words.send;
  ui.listen.textContent = words.listen;
  ui.listen.setAttribute('aria-label', words.listenLabel);
  ui.leave.textContent = words.leave;
  $('disclosure').textContent = words.disclosure;
  ui.loading.textContent = words.loading;
  ui.spoken.lang = LANG === 'en' ? 'en' : 'zh-CN';
  showSound(true);
}

function showSound(on) {
  ui.sound.textContent = on ? words.soundOn : words.soundOff;
  ui.sound.setAttribute('aria-label', on ? words.soundOnLabel : words.soundOffLabel);
}
nameThePage();

const scene = createScene($('scene'), {
  figure: deity.figure,
  name: deity.name,
  marks: review.has('marks'),
  lively: deity.figure.lively && !review.has('still'), // ?still shows the jaw alone, for comparing
  onProgress: (share) => { ui.loading.textContent = share < 1 ? words.loading : ''; },
});
const voice = createVoice({ deity: DEITY });
scene.setMouthSource(() => voice.level());
scene.setLipSource(() => voice.spread());
let music = null; // the temple's music, from the first cast on

function startMusic() {
  if (!music && voice.audioContext) {
    music = createMusic(voice.audioContext, $('hallMusic'), () => voice.speaking);
    music.setMuted(voice.engine === 'muted');
  }
  music?.start();
}

if (review.has('jaw')) {
  const held = Math.min(Math.max(Number(review.get('jaw')) || 0, 0), MOUTH.maxDegrees) / MOUTH.maxDegrees;
  scene.setMouthSource(() => held);
}
if (review.has('lips')) {
  const held = Math.min(Math.max(Number(review.get('lips')) || 0, -1), 1); // ?lips=-1 round, 1 wide
  scene.setLipSource(() => held);
}
if (['close', 'mouth'].includes(review.get('mark'))) scene.setMark(review.get('mark'));

const state = { history: [], caption: '', ends: [], sentence: 0, shown: 0, busy: false, ended: false, restTimer: 0, turnTimer: 0, asked: 0 };
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---- the day's casts, kept so that a refusal is not undone by reloading the page ----
const today = () => new Date().toLocaleDateString('sv'); // YYYY-MM-DD, the visitor's own day

function loadCasts() {
  try {
    return readCastRecord(localStorage.getItem(CAST_RECORD_KEY), today());
  } catch {
    return readCastRecord(null, today()); // storage refused (private mode): count this visit only
  }
}

function keepCasts(record) {
  try {
    localStorage.setItem(CAST_RECORD_KEY, JSON.stringify(record));
  } catch (error) {
    console.warn('could not keep the day\'s casts', error);
  }
}

let casts = loadCasts();

scene.ready.then(() => {
  body.classList.remove('is-loading');
  if (closedForToday(casts)) ui.castSaid.textContent = words.notToday;
  else ui.cast.disabled = false;
}, (error) => {
  console.error('the figure did not load', error);
  ui.loading.textContent = words.failed;
});

// ---- captions: the sentence being spoken, revealed as it is said ----
function clearCaption() {
  Object.assign(state, { caption: '', ends: [], sentence: 0, shown: 0 });
  ui.spoken.replaceChildren();
}

/** Add a sentence; the caption shows it a clause at a time, so no line runs long. */
function extendCaption(text) {
  const start = [...state.caption].length;
  const chars = [...text];
  const clauseEnds = chars.flatMap((ch, i) => (CLAUSE_END.test(ch) && i < chars.length - 1 ? [start + i + 1] : []));
  state.caption += text;
  state.ends = [...state.ends, ...clauseEnds, start + chars.length];
}

/** The clause holding the last character spoken: it stays up through the pause after it. */
function sentenceAt(revealed) {
  const index = state.ends.findIndex((end) => end >= revealed);
  return index === -1 ? state.ends.length - 1 : index;
}

function revealCaption() {
  const chars = [...state.caption];
  const target = Math.min(chars.length, voice.revealed());
  const sentence = sentenceAt(Math.max(target, 1));
  if (sentence !== state.sentence) {
    ui.spoken.replaceChildren();
    state.sentence = sentence;
    state.shown = sentence > 0 ? state.ends[sentence - 1] : 0;
  }
  if (target > state.shown) {
    const pieces = chars.slice(state.shown, target).map((ch) => Object.assign(document.createElement('span'), { textContent: ch }));
    ui.spoken.append(...pieces);
    state.shown = target;
  }
}

/** The camera moves in on his first syllable, not on the question. */
function followVoice() {
  if (voice.speaking && !state.ended && scene.mark === 'rest') scene.setMark('close');
}

function everyFrame() {
  revealCaption();
  followVoice();
  requestAnimationFrame(everyFrame);
}
requestAnimationFrame(everyFrame);

function speak(sentence) {
  extendCaption(sentence);
  return voice.say(sentence);
}

function speakLine(text) {
  voice.stop();
  voice.begin();
  clearCaption();
  return speak(text);
}

/** Silence is shown, never voiced: the mouth stays shut and only the words appear. */
function keepSilent() {
  voice.stop();
  voice.begin();
  clearCaption();
  state.ends = [LINES.silent.length];
  ui.spoken.append(Object.assign(document.createElement('span'), { textContent: LINES.silent }));
}
const isSilence = (text) => {
  const bare = text.replace(/\s/g, '');
  return [...SILENCES].some((line) => bare === line || bare === line.slice(0, -1));
};

// ---- a turn: while he speaks the question line steps aside for his words ----
function beginTurn() {
  clearTimeout(state.restTimer);
  clearTimeout(state.turnTimer);
  ui.oracle.classList.remove('is-fading');
  body.classList.add('is-speaking');
}

/** His words stay where they were, fade, and only then does the question line come back there. */
function endTurn() {
  ui.oracle.classList.add('is-fading');
  clearTimeout(state.turnTimer);
  state.turnTimer = setTimeout(() => body.classList.remove('is-speaking'), CAPTION_LINGER_MS);
  waitForQuestion();
}

function waitForQuestion() {
  clearTimeout(state.restTimer);
  state.restTimer = setTimeout(() => scene.setMark('rest'), REST_AFTER_S * 1000);
}

// ---- 跋杯 ----
function cast() {
  voice.unlock();
  startMusic();
  ui.cast.disabled = true;
  ui.castSaid.textContent = '';
  clack(voice.context);
  const fell = castBlocks();
  const result = CASTS[fell];
  const said = words.casts[fell];
  casts = recordCast(loadCasts(), result);
  keepCasts(casts);
  setTimeout(() => {
    ui.castSaid.textContent = said;
    if (result.answered) return open();
    if (closedForToday(casts)) {
      ui.castSaid.textContent = `${said}${LANG === 'en' ? ' ' : ''}${words.notToday}`;
      return;
    }
    const pause = result === CASTS.yin ? REFUSAL_PAUSE_MS : 0;
    setTimeout(() => { ui.cast.disabled = false; }, pause);
  }, CAST_SETTLE_MS);
}

async function open() {
  await pause(BEAT_MS.result);
  body.classList.add('is-answered');
  await pause(BEAT_MS.invite);
  ui.ask.hidden = false;
  beginTurn();
  await speakLine(deity.greeting);
  endTurn();
  ui.question.focus({ preventScroll: true });
}

// ---- asking ----
function cleanQuestion(raw) {
  return raw.replace(/\s+/g, ' ').trim().slice(0, QUESTION_MAX);
}

async function streamAnswer(messages) {
  let pending = '';
  let answer = '';
  for await (const piece of askDeity({ deity: DEITY, messages })) {
    if (piece.done) {
      if (piece.stop === 'refusal') return { refused: true };
      break;
    }
    answer += piece.text;
    const { sentences, rest } = takeSentences(pending + piece.text);
    pending = rest;
    sentences.filter((sentence) => !isSilence(sentence)).forEach(speak);
  }
  takeSentences(pending, { force: true }).sentences.filter((sentence) => !isSilence(sentence)).forEach(speak);
  return { answer: answer.trim(), refused: isSilence(answer) };
}

async function ask(question) {
  state.busy = true;
  body.classList.add('is-waiting');
  ui.send.disabled = true;
  ui.asked.textContent = question;
  voice.stop();
  voice.begin();
  clearCaption();
  beginTurn();
  const messages = [...state.history, { role: 'user', content: question }];
  try {
    const { answer, refused } = await streamAnswer(messages);
    if (refused || !answer) {
      keepSilent();
    } else {
      state.history = [...messages, { role: 'assistant', content: answer }];
      await voice.idle();
    }
  } catch (error) {
    console.warn('deity-chat failed', error);
    await speakLine(LINES[error.code] ?? LINES.fallback);
  } finally {
    state.busy = false;
    state.asked += 1;
    body.classList.remove('is-waiting');
    ui.send.disabled = false;
    endTurn();
  }
  if (state.asked >= QUESTIONS_PER_VISIT) await takeLeave();
}

async function takeLeave() {
  ui.ask.hidden = true;
  body.classList.add('is-ended');
  beginTurn();
  await speakLine(deity.farewell);
  state.ended = true;
  endTurn();
  clearTimeout(state.restTimer);
  scene.setMark('rest');
}

ui.cast.addEventListener('click', cast);
ui.leave.addEventListener('click', () => { if (!state.busy && !state.ended) takeLeave(); });
ui.question.addEventListener('input', () => { if (!state.busy) waitForQuestion(); });

ui.ask.addEventListener('submit', (event) => {
  event.preventDefault();
  const question = cleanQuestion(ui.question.value);
  if (!question || state.busy) return;
  voice.unlock();
  ui.question.value = '';
  ask(question);
});

ui.sound.addEventListener('click', () => {
  const on = ui.sound.getAttribute('aria-pressed') !== 'true';
  ui.sound.setAttribute('aria-pressed', String(on));
  showSound(on);
  voice.setMuted(!on);
  music?.setMuted(!on);
});

// ---- asking aloud, where the browser can listen ----
const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
if (Recognition) {
  const recognition = new Recognition();
  recognition.lang = words.hearing;
  recognition.interimResults = true;
  ui.listen.hidden = false;
  recognition.addEventListener('result', (event) => {
    const heard = [...event.results].map((r) => r[0].transcript).join('');
    ui.question.value = heard;
    if (event.results[event.results.length - 1].isFinal) ui.ask.requestSubmit();
  });
  recognition.addEventListener('end', () => ui.listen.setAttribute('aria-pressed', 'false'));
  recognition.addEventListener('error', (event) => console.warn('speech recognition', event.error));
  ui.listen.addEventListener('click', () => {
    if (state.busy) return;
    voice.unlock();
    ui.listen.setAttribute('aria-pressed', 'true');
    recognition.start();
  });
}
