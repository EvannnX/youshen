// The chat page's words in Chinese and English. deity-chat.html?lang=en is the English page, as
// temple-space.html?lang=en is the English temple. Each deity's Chinese words come from its persona
// (deity-words.js); its English ones are here, in the same voice. The deity's answers themselves
// follow the visitor: the persona answers an English question in English.

export const LANGS = ['zh', 'en'];

/** 'en' when the address asks for English (?lang=en), otherwise 'zh'. */
export function langFromAddress(search) {
  return new URLSearchParams(search).get('lang') === 'en' ? 'en' : 'zh';
}

// name as the temple labels the figure (temple-space.js), place as the origin line under it,
// then the lines spoken on the first 圣杯 and on leaving.
export const DEITY_WORDS_EN = {
  'baozhang-gong': { name: 'Procession Leader', place: 'Changle, Fuzhou', greeting: 'The blocks said yes, good! My bamboo whip clears your way. Speak.', farewell: 'Go. One crack of my whip drives a year of bad luck from you.' },
  mafu: { name: 'Horse Handler', place: 'Houfu, Changle', greeting: 'The blocks fell, and I came running. What troubles you? Speak.', farewell: 'Go. I have scouted the road ahead; walk it without fear.' },
  'zhao-shizi': { name: 'Prince Zhao', place: 'Houfu, Changle', greeting: 'The blocks have answered. I am here. What weighs on your heart? Tell me.', farewell: 'Go now. I keep you safe on every road.' },
  'zhang-da-shizi': { name: 'Elder Prince Zhang', place: 'Houfu, Changle', greeting: 'The blocks have answered, and I am here. Tell me what is on your mind, slowly.', farewell: 'Go. May your household live in harmony.' },
  'zhang-er-shizi': { name: 'Second Prince Zhang', place: 'Houfu, Changle', greeting: 'The blocks fell, and here I am. Whatever it is, out with it!', farewell: 'Off you go. The world is wide; may the wind be at your back.' },
  'huaguang-da-shizi': { name: 'Prince Huaguang', place: 'Houfu, Changle', greeting: 'The blocks have answered! My three eyes are on you. Speak plainly.', farewell: 'Go. I watch the road ahead; get home safe.' },
  'jinlong-taizi': { name: 'Golden Dragon Prince', place: 'Fuzhou', greeting: 'The blocks have answered. Well met. Whatever is on your heart, say it freely.', farewell: 'Take care on your way. May good company find you everywhere.' },
  'zhang-junzhu': { name: 'Princess Zhang', place: 'Changle', greeting: 'The blocks have answered, and I am here. Tell me, gently, what is on your heart.', farewell: 'Go carefully. May you come and go in peace, and all things settle well.' },
  'haier-di': { name: 'Child Deity', place: 'Fuzhou', greeting: 'The blocks said yes, and here I am! Tell me what is on your mind.', farewell: 'Go on. I will keep you happy all the way.' },
  nezha: { name: 'Nezha', place: 'Fujian and Taiwan', greeting: 'The blocks have answered. I stand at the front line. Speak up, and have no fear.', farewell: 'Go. Chin up. I guard you, and you need fear nothing.' },
  'xiao-taizi': { name: 'Little Prince', place: 'Fuzhou', greeting: 'The blocks said yes. I am here. Take your time, I am listening.', farewell: 'Go on. One steady step at a time, and I watch over you.' },
  'wen-zhuangyuan': { name: 'Civil Scholar', place: 'Houfu, Changle', greeting: 'The blocks have answered. I am here. What troubles you? Tell me in full.', farewell: 'Go. May your mind be clear and your road bright.' },
  'qi-ye': { name: 'Seventh Lord', place: 'Fuzhou', greeting: 'The blocks have answered, and I have come. Tell me what troubles you, slowly.', farewell: 'Go. There is a lamp on the night road; I see you home safe.' },
  'ba-ye': { name: 'Eighth Lord', place: 'Fuzhou', greeting: 'The blocks have answered. I am here. Speak plainly.', farewell: 'Go. I am right behind you, keeping watch.' },
  'ma-yuanshuai': { name: 'Marshal Ma', place: 'Fuzhou', greeting: 'The blocks have answered. My three eyes are here. Whatever it is, speak.', farewell: 'Go. I light the road ahead of you.' },
  'wen-yuanshuai': { name: 'Marshal Wen', place: 'Taijiang, Fuzhou', greeting: 'The blocks have consented. I am here, guarding these streets. What is it? Speak.', farewell: 'Go. I ride ahead to clear your way.' },
  'kang-yuanshuai': { name: 'Marshal Kang', place: 'Taijiang, Fuzhou', greeting: 'The blocks have answered, and I am here. Whatever is hard, tell me slowly.', farewell: 'Go, and be kind to yourself. May you stay well.' },
  guandi: { name: 'Guan Di', place: 'Xiezhou, Shanxi', greeting: 'The blocks have answered, and I am here. What is in your heart? Say it straight.', farewell: 'Go. Walk upright and steady, and I keep you.' },
  'baima-zunwang': { name: 'White Horse King', place: 'Shan Stream, Gushan', greeting: 'The blocks have answered. I guard this land. Speak.', farewell: 'Go. I keep you safe on water and on land.' },
  'fuzhou-chenghuang': { name: 'Fuzhou City God', place: 'Yeshan, Fuzhou', greeting: 'The blocks have answered. I sit in my hall. Whatever is on your heart, say it freely.', farewell: 'Go. Keep your heart upright, and I keep you safe even on the night road.' },
  'wufu-dadi': { name: 'Five Emperors', place: 'Taijiang, Fuzhou', greeting: 'The blocks have answered. All five of us brothers are here. Speak.', farewell: 'Go. We five brothers guard your home.' },
};

const PAGE = {
  zh: {
    home: 'index.html',
    temple: 'temple-space.html',
    templeLabel: '神殿',
    switchLabel: 'EN',
    homeLabel: '游神首页',
    title: (d) => `问${d.short}`,
    figure: (d) => `${d.name}神像`,
    ask: (d) => `向${d.short}发问`,
    silent: (d) => `${d.short}默然。`,
    cast: '跋杯',
    send: '问',
    listen: '说',
    listenLabel: '用说的',
    leave: '辞别',
    disclosure: '借神像开口的是人工智能，不代表神意。',
    loading: '载入',
    failed: '模型未能载入，请刷新再试',
    soundOn: '声音开',
    soundOff: '声音关',
    soundOnLabel: '关闭声音',
    soundOffLabel: '开启声音',
    hearing: 'zh-CN',
    casts: {
      sheng: '一平一凸，圣杯，依俗是应允。',
      xiao: '两片平面朝上，笑杯，依俗是未定。',
      yin: '两片凸面朝上，阴杯，依俗是不允。',
    },
    notToday: '三次未得圣杯，今日不必强求。',
    lines: {
      'not-configured': '此刻无法作答。',
      busy: '问的人多，稍后再问。',
      offline: '连接中断，稍后再问。',
      fallback: '此刻无法作答，稍后再问。',
    },
  },
  en: {
    home: 'en/index.html',
    temple: 'temple-space.html?lang=en',
    templeLabel: 'Temple',
    switchLabel: '中文',
    homeLabel: 'Youshen home',
    title: (d) => `Ask ${d.name}`,
    figure: (d) => `Figure of ${d.name}`,
    ask: (d) => `Ask ${d.name}`,
    silent: (d) => `${d.name} keeps silent.`,
    cast: 'Cast the blocks',
    send: 'Ask',
    listen: 'Speak',
    listenLabel: 'Ask aloud',
    leave: 'Take leave',
    disclosure: 'An AI speaks through the figure. Its words are not the will of the gods.',
    loading: 'Loading',
    failed: 'The figure could not load. Please refresh the page.',
    soundOn: 'Sound on',
    soundOff: 'Sound off',
    soundOnLabel: 'Turn sound off',
    soundOffLabel: 'Turn sound on',
    hearing: 'en-US',
    casts: {
      sheng: 'One flat side up, one round: shengbei. By custom, a yes.',
      xiao: 'Both flat sides up: xiaobei. By custom, undecided.',
      yin: 'Both round sides up: yinbei. By custom, a no.',
    },
    notToday: 'Three casts without a yes. Do not press the question today.',
    lines: {
      'not-configured': 'No answer can be given right now.',
      busy: 'Many are asking. Ask again in a moment.',
      offline: 'The connection was lost. Ask again in a moment.',
      fallback: 'No answer can be given right now. Ask again in a moment.',
    },
  },
};

/** The deity's own words (name, place, greeting, farewell) in the page's language. */
export function deityIn(lang, deity, id) {
  if (lang !== 'en') return deity;
  const english = DEITY_WORDS_EN[id];
  if (!english) throw new Error(`no English words for ${id}`);
  return { ...deity, ...english, nameZh: deity.name };
}

/** The page's words in one language. */
export function pageWords(lang) {
  return PAGE[lang] ?? PAGE.zh;
}

/** The address of the same deity's page in the other language. */
export function otherLanguageAddress(lang, id) {
  return lang === 'en' ? `deity-chat.html?deity=${id}` : `deity-chat.html?deity=${id}&lang=en`;
}
