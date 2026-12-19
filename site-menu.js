// The header's links on a phone or tablet: one word opens them over the page (responsive.css).
// On a wider screen the button is hidden and the links stay in their row.
(() => {
    const OPEN_CLASS = 'is-open';
    const LOCK_CLASS = 'is-menu-open'; // keeps the page from scrolling under the menu
    const WORDS = { zh: { open: '菜单', close: '关闭' }, en: { open: 'Menu', close: 'Close' } };

    const root = document.documentElement;
    const header = document.querySelector('.site-nav');
    const links = header?.querySelector('.nav-links');
    if (!links || links.children.length < 2) return;

    links.id ||= 'siteNavLinks';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'nav-toggle';
    toggle.setAttribute('aria-controls', links.id);
    links.before(toggle);

    const isOpen = () => header.classList.contains(OPEN_CLASS);
    const render = () => {
        const words = root.lang.startsWith('en') ? WORDS.en : WORDS.zh;
        toggle.textContent = isOpen() ? words.close : words.open;
        toggle.setAttribute('aria-expanded', String(isOpen()));
    };
    const setOpen = (shouldOpen) => {
        header.classList.toggle(OPEN_CLASS, shouldOpen);
        root.classList.toggle(LOCK_CLASS, shouldOpen);
        render();
    };

    toggle.addEventListener('click', () => setOpen(!isOpen()));
    links.addEventListener('click', (event) => { if (event.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !isOpen()) return;
        setOpen(false);
        toggle.focus();
    });
    // Turned to a wide screen while open, or restored by the back button: start closed.
    window.matchMedia('(min-width: 901px)').addEventListener('change', () => setOpen(false));
    window.addEventListener('pageshow', (event) => { if (event.persisted) setOpen(false); });
    // The 顶塔骨 page changes language without reloading.
    new MutationObserver(render).observe(root, { attributes: true, attributeFilter: ['lang'] });
    render();
})();
