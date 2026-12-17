// The deity's voice, one sentence at a time, and how far it has got.
//   cloud:   /api/deity-voice speaks in the persona's own voice; the jaw follows the audio's
//            loudness, read slightly ahead of what is heard.
//   browser: speechSynthesis; the jaw follows a syllable plan made from the text.
//   reading: the browser has a voice that never speaks (it ends at once without starting);
//            the jaw and subtitles follow the plan in silence.
//   muted:   no sound; the jaw and subtitles still follow the plan, like a film with the sound off.
// Sentences are fetched as soon as they arrive and played in order.
import { loudness, loudnessAt, MOUTH, openness, planDuration, planOpenness, spokenLength, syllablePlan } from './mouth.js';
import { createHall } from './hall.js';
import { trackAt, voiceShape } from './lips.js';

export const VOICE_ENDPOINT = 'api/deity-voice';
// He is a young man: prefer a male mainland voice (Edge, Windows, macOS names), then any male one.
const BROWSER = {
  rate: 0.9,
  pitch: 0.78,
  charsPerSecond: 4.3,
  maleHints: ['Yunxi', 'Yunjian', 'Yunyang', 'Yunze', 'Kangkang', 'Li-mu', 'Eddy', 'Reed', 'Rocko', '男'],
};
// A voice that ends sooner than this share of its plan, without ever starting, said nothing.
const SILENT_END = 0.3;
const READING = { charsPerSecond: 5 };
const END_GRACE_S = 3; // some browsers never fire 'end'
const SENTENCE_PAUSE_S = 0.5; // he closes his mouth and rests between sentences: short lines, long pauses

export function chineseVoice(speech) {
  const chinese = (speech?.getVoices?.() ?? []).filter((v) => /^zh/i.test(v.lang));
  const mainland = (v) => /CN|Hans/i.test(v.lang);
  const male = (v) => BROWSER.maleHints.some((hint) => v.name.includes(hint));
  return chinese.find((v) => male(v) && mainland(v)) ?? chinese.find(male) ?? chinese.find(mainland) ?? chinese[0] ?? null;
}

/** What the voice reads: a number such as a hotline goes digit by digit (12356 is 一二三五六,
 *  not 一万两千三百五十六); a year keeps its 年. Subtitles still show the text as written. */
export const forSpeech = (text) => text.replace(/\d{3,}(?![\d年])/g, (digits) => [...digits].join(' '));

const now = () => performance.now() / 1000;
const wait = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

export function createVoice({ deity, fetchImpl = fetch, speech = globalThis.speechSynthesis } = {}) {
  let context = null;
  let hall = null; // where the cloud voice goes in: the hall's warmth and reverberation
  let engine = 'cloud';
  let muted = false;
  let queue = Promise.resolve();
  let generation = 0;
  let current = null; // { text, start, plan, duration, source, audio }
  let finishedChars = 0;

  /** Call from a click or key press: browsers only let sound start from a gesture. */
  function unlock() {
    if (!context) {
      context = new AudioContext();
      hall = createHall(context);
    }
    if (context.state === 'suspended') context.resume();
  }

  async function fetchAudio(text) {
    if (engine !== 'cloud' || !context) return null;
    const response = await fetchImpl(VOICE_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deity, text: forSpeech(text) }),
    });
    if (response.status === 503) {
      engine = 'browser';
      return null;
    }
    if (!response.ok) throw new Error(`deity-voice answered ${response.status}`);
    return context.decodeAudioData(await response.arrayBuffer());
  }

  function playAudio(text, buffer) {
    return new Promise((resolve) => {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(hall);
      const plan = syllablePlan(text);
      const samples = buffer.getChannelData(0);
      const levels = loudness(samples, buffer.sampleRate);
      const { spread } = voiceShape(samples, buffer.sampleRate);
      current = { text, start: context.currentTime, plan, duration: buffer.duration, levels, spread, source };
      source.onended = resolve;
      source.start();
    });
  }

  /** Resolves true once spoken, false if the browser's voice ended at once without a sound. */
  function speakInBrowser(text) {
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(forSpeech(text));
      utterance.lang = 'zh-CN';
      utterance.voice = chineseVoice(speech);
      utterance.rate = BROWSER.rate;
      utterance.pitch = BROWSER.pitch;
      const plan = syllablePlan(text, { charsPerSecond: BROWSER.charsPerSecond });
      const begun = now();
      let started = false;
      current = { text, start: begun, plan, duration: planDuration(plan) };
      utterance.onstart = () => {
        started = true;
        if (current?.text === text) current.start = now();
      };
      utterance.onboundary = (event) => {
        started = true;
        // Re-align the plan to the character the voice has actually reached.
        const syllable = current?.plan.find((s) => s.index >= event.charIndex);
        if (syllable) current.start = now() - syllable.start;
      };
      const finish = () => {
        clearTimeout(timer);
        resolve(started || now() - begun > planDuration(plan) * SILENT_END);
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      const timer = setTimeout(finish, (planDuration(plan) / BROWSER.rate + END_GRACE_S) * 1000);
      speech.speak(utterance);
    });
  }

  async function readAlong(text) {
    const plan = syllablePlan(text, READING);
    current = { text, start: now(), plan, duration: planDuration(plan) };
    await wait(planDuration(plan) + 0.2);
  }

  /** Queue a sentence. Its audio is requested at once, so it is ready when its turn comes. */
  function say(text) {
    const mine = generation;
    const audio = muted ? Promise.resolve(null) : fetchAudio(text).catch((error) => {
      console.warn('deity voice unavailable, using the browser voice', error);
      engine = 'browser';
      return null;
    });
    queue = queue.then(async () => {
      if (mine !== generation) return;
      const buffer = await audio;
      if (mine !== generation) return;
      if (buffer && !muted) await playAudio(text, buffer);
      else if (!muted && engine !== 'reading' && speech && chineseVoice(speech)) {
        if (!(await speakInBrowser(text))) {
          engine = 'reading';
          await readAlong(text);
        }
      } else await readAlong(text);
      if (mine !== generation) return;
      finishedChars += [...text].length;
      current = null;
      await wait(SENTENCE_PAUSE_S);
    });
    return queue;
  }

  function elapsed() {
    if (!current) return 0;
    if (current.levels) {
      // Stretch the plan over the real audio so subtitles keep pace with the voice.
      const t = context.currentTime - current.start;
      return (t / current.duration) * planDuration(current.plan);
    }
    return now() - current.start;
  }

  return {
    unlock,
    say,
    /** Resolves when everything queued has been said. */
    idle: () => queue,
    /** Start a new answer: forget what was said before. */
    begin() {
      finishedChars = 0;
    },
    stop() {
      generation += 1;
      current?.source?.stop();
      speech?.cancel?.();
      current = null;
      queue = Promise.resolve();
    },
    setMuted(value) {
      muted = value;
    },
    /** How open the mouth should be now, 0 to 1. */
    level() {
      if (!current) return 0;
      if (current.levels) {
        const heard = context.currentTime - current.start;
        return openness(loudnessAt(current.levels, heard + MOUTH.lead));
      }
      return planOpenness(current.plan, elapsed());
    },
    /** The lips' shape now, -1 (round) to 1 (wide); 0 without the cloud voice's audio to read. */
    spread() {
      if (!current?.spread) return 0;
      return trackAt(current.spread, context.currentTime - current.start + MOUTH.lead);
    },
    /** Characters of the current answer already spoken. */
    revealed() {
      if (!current) return finishedChars;
      return finishedChars + spokenLength(current.text, current.plan, elapsed());
    },
    get speaking() {
      return current !== null;
    },
    /** The audio context once unlocked, whether or not the sound is on: the page's music lives in it. */
    get audioContext() {
      return context;
    },
    /** The page's audio context once unlocked, for small sounds of its own. */
    get context() {
      return muted ? null : context;
    },
    get engine() {
      return muted ? 'muted' : engine;
    },
  };
}
