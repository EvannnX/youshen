// 顶塔骨 — in-page language switch. The page never reloads when the visitor
// changes language, so the deity keeps moving and the camera stays on.
// The choice lives in the URL hash (#en) so English pages can link straight in.

export const LANG_ZH = 'zh';
export const LANG_EN = 'en';
const EN_HASH = '#en';
const HTML_LANG = { [LANG_ZH]: 'zh-CN', [LANG_EN]: 'en' };

const TEXT = {
    [LANG_ZH]: {
        pageTitle: '顶塔骨 — 游神 Yóushén',
        logoMain: '游神',
        logoSub: 'YÓUSHÉN',
        navHistory: '历史',
        navDeities: '神明',
        navProcession: '游行',
        navGallery: '神像馆',
        navTemple: '进入神殿',
        navChat: '神前问心',
        langSwitch: 'EN',
        title: '顶塔骨',
        intro: '塔骨是竹编的神将身躯。游神时，人钻进去，顶着它走。在这里，镜头看着你，神将跟着你。',
        carry: '顶起',
        stageLabel: '神将',
        choicesLabel: '选择神明',
        stepBack: '退后两步，让上半身入镜',
        modelError: '神像暂时无法显示',
        cameraDenied: '需要允许使用摄像头',
        cameraMissing: '没有找到摄像头',
        cameraBusy: '摄像头正被其他程序使用',
        cameraFailed: '摄像头暂时无法开启',
    },
    [LANG_EN]: {
        pageTitle: 'Carry the Tǎgǔ — Youshen',
        logoMain: 'Youshen',
        logoSub: 'FUZHOU',
        navHistory: 'History',
        navDeities: 'Deities',
        navProcession: 'Procession',
        navGallery: 'Statue Gallery',
        navTemple: 'Enter the Temple',
        navChat: 'Ask the Gods',
        langSwitch: '中文',
        title: 'Carry the Tǎgǔ',
        intro: 'A tǎgǔ is the bamboo-woven body of a deity. In the procession a person steps inside and carries it. Here, the camera watches you and the deity follows.',
        carry: 'Lift',
        stageLabel: 'Deity',
        choicesLabel: 'Choose a deity',
        stepBack: 'Step back until your upper body is in frame',
        modelError: 'This figure cannot be shown right now',
        cameraDenied: 'Camera permission is needed',
        cameraMissing: 'No camera was found',
        cameraBusy: 'The camera is in use by another app',
        cameraFailed: 'The camera could not be started',
    },
};

const LINKS = {
    [LANG_ZH]: {
        home: 'index.html',
        history: 'history.html',
        deities: 'deities.html',
        procession: 'procession.html',
        gallery: 'gallery.html',
        temple: 'temple-3d-guide.html',
        chat: 'deity-chat.html',
    },
    [LANG_EN]: {
        home: 'en/index.html',
        history: 'en/history.html',
        deities: 'en/deities.html',
        procession: 'en/procession.html',
        gallery: 'en/gallery.html',
        temple: 'en/temple-3d-guide.html',
        chat: 'deity-chat.html?lang=en',
    },
};

export function readLanguage() {
    return window.location.hash === EN_HASH ? LANG_EN : LANG_ZH;
}

export function otherLanguage(lang) {
    return lang === LANG_EN ? LANG_ZH : LANG_EN;
}

/** Remembers the language in the URL without reloading or adding history. */
export function storeLanguage(lang) {
    const { pathname, search } = window.location;
    const hash = lang === LANG_EN ? EN_HASH : '';
    window.history.replaceState(null, '', `${pathname}${search}${hash}`);
}

export function translate(lang, key) {
    return TEXT[lang]?.[key] ?? TEXT[LANG_ZH][key] ?? '';
}

export function deityName(lang, deity) {
    return lang === LANG_EN ? deity.nameEn : deity.name;
}

/** Fills every element marked with data-i18n, data-i18n-label or data-link. */
export function applyLanguage(lang, root = document) {
    document.documentElement.lang = HTML_LANG[lang];
    document.title = translate(lang, 'pageTitle');
    root.querySelectorAll('[data-i18n]').forEach((el) => {
        el.textContent = translate(lang, el.dataset.i18n);
    });
    root.querySelectorAll('[data-i18n-label]').forEach((el) => {
        el.setAttribute('aria-label', translate(lang, el.dataset.i18nLabel));
    });
    root.querySelectorAll('[data-link]').forEach((el) => {
        el.setAttribute('href', LINKS[lang][el.dataset.link]);
    });
}
