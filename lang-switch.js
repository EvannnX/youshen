// Language switch for the content pages. Each page has a counterpart file in
// the other language; this makes moving between the two feel like switching
// in place: the reader stays at the same section and the words cross-fade,
// instead of the page reloading from the top.
//
// Loaded in <head> without defer so the transition hooks are in place before
// the first frame. Marked links: <a data-lang-switch href="…counterpart…">.
(() => {
    const STORE_KEY = 'youshenLangSwitch';
    const MAX_AGE_MS = 10000;
    const FADE_MS = 260;
    const SECTION_SELECTOR = 'section';

    const pending = takePending();
    let isLeavingForLanguage = false;
    let hasReaderScrolled = false;

    injectTransitionStyle();

    // Only the language switch cross-fades; ordinary navigation is untouched.
    window.addEventListener('pageswap', (event) => {
        if (!isLeavingForLanguage) event.viewTransition?.skipTransition();
    });
    window.addEventListener('pagereveal', (event) => {
        if (!pending) event.viewTransition?.skipTransition();
        else restorePosition();
    });
    window.addEventListener('pageshow', () => { isLeavingForLanguage = false; });

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('[data-lang-switch]').forEach((link) => {
            link.addEventListener('click', () => rememberPosition(link));
        });
        if (!pending) return;
        restorePosition();
        window.addEventListener('wheel', markReaderScrolled, { passive: true, once: true });
        window.addEventListener('touchmove', markReaderScrolled, { passive: true, once: true });
        window.addEventListener('keydown', markReaderScrolled, { once: true });
    });
    // Images change section heights as they load; settle once more at the end.
    window.addEventListener('load', () => {
        if (pending && !hasReaderScrolled) restorePosition();
    });

    function markReaderScrolled() {
        hasReaderScrolled = true;
    }

    function injectTransitionStyle() {
        const style = document.createElement('style');
        style.textContent = `
            @view-transition { navigation: auto; }
            ::view-transition-old(root), ::view-transition-new(root) { animation-duration: ${FADE_MS}ms; }
            @media (prefers-reduced-motion: reduce) {
                ::view-transition-old(root), ::view-transition-new(root) { animation: none; }
            }`;
        document.head.appendChild(style);
    }

    function rememberPosition(link) {
        const sections = [...document.querySelectorAll(SECTION_SELECTOR)];
        const scrollTop = window.scrollY;
        const index = findCurrentSection(sections, scrollTop);
        const section = sections[index];
        const position = {
            path: new URL(link.href).pathname,
            time: Date.now(),
            sectionCount: sections.length,
            sectionIndex: index,
            sectionProgress: section ? (scrollTop - pageTop(section)) / Math.max(section.offsetHeight, 1) : 0,
            pageProgress: scrollTop / Math.max(maxScroll(), 1),
        };
        try {
            sessionStorage.setItem(STORE_KEY, JSON.stringify(position));
            isLeavingForLanguage = true;
        } catch (error) {
            // Storage blocked: the link still works, it just opens at the top.
            console.warn('Language switch could not remember the scroll position', error);
        }
    }

    /** The position saved by the page we just came from, if it was meant for this one. */
    function takePending() {
        try {
            const raw = sessionStorage.getItem(STORE_KEY);
            if (!raw) return null;
            const position = JSON.parse(raw);
            const isForThisPage = position?.path === window.location.pathname;
            const isFresh = Date.now() - position?.time < MAX_AGE_MS;
            if (isForThisPage || !isFresh) sessionStorage.removeItem(STORE_KEY);
            return isForThisPage && isFresh ? position : null;
        } catch (error) {
            console.warn('Language switch could not read the saved scroll position', error);
            return null;
        }
    }

    function restorePosition() {
        if (!document.body) return;
        const sections = [...document.querySelectorAll(SECTION_SELECTOR)];
        const section = sections.length === pending.sectionCount ? sections[pending.sectionIndex] : null;
        const top = section
            ? pageTop(section) + pending.sectionProgress * section.offsetHeight
            : pending.pageProgress * maxScroll();
        window.scrollTo({ top: Math.max(top, 0), behavior: 'instant' });
    }

    function findCurrentSection(sections, scrollTop) {
        let current = -1;
        sections.forEach((section, index) => {
            if (pageTop(section) <= scrollTop + 1) current = index;
        });
        return current;
    }

    function pageTop(element) {
        return element.getBoundingClientRect().top + window.scrollY;
    }

    function maxScroll() {
        return document.documentElement.scrollHeight - window.innerHeight;
    }
})();
