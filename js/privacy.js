const GPPrivacy = (() => {
    const PAGE = '/privacidad.html';
    const panel = document.getElementById('privacy-panel');
    const title = document.getElementById('privacy-title');
    const body = document.getElementById('privacy-body');
    let content = null;
    let opener = null;
    let inHistory = false;

    function privacyLink(event) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return null;
        }
        const link = event.composedPath().find((node) => node instanceof HTMLAnchorElement);
        if (!link || link.origin !== window.location.origin || link.pathname !== PAGE) {
            return null;
        }
        return link;
    }

    async function fetchSection() {
        const response = await fetch(PAGE);
        if (!response.ok) {
            throw new Error('HTTP ' + response.status);
        }
        const page = new DOMParser().parseFromString(await response.text(), 'text/html');
        const section = page.querySelector('main section');
        if (!section) {
            throw new Error('Sin contenido');
        }
        return section;
    }

    function render(section) {
        const heading = section.querySelector('h3');
        if (heading) {
            title.textContent = heading.textContent;
            heading.remove();
        }
        body.replaceChildren(...[...section.childNodes].map((node) => document.importNode(node, true)));
    }

    function load() {
        if (!content) {
            body.textContent = 'Cargando…';
            content = fetchSection().then(render).catch(() => {
                content = null;
                body.textContent = 'No se ha podido cargar la política de privacidad. Vuelve a intentarlo con conexión.';
            });
        }
        return content;
    }

    function open(link) {
        opener = link;
        if (!panel.open) {
            panel.showModal();
            history.pushState(Object.assign({}, history.state, { gpPrivacy: true }), '', window.location.href);
            inHistory = true;
        }
        return load();
    }

    function close() {
        if (panel.open) {
            panel.close();
        }
    }

    document.addEventListener('click', (event) => {
        const link = privacyLink(event);
        if (link) {
            event.preventDefault();
            open(link);
        }
    });

    document.getElementById('privacy-close').addEventListener('click', close);

    panel.addEventListener('click', (event) => {
        if (event.target === panel) {
            close();
        }
    });

    panel.addEventListener('close', () => {
        if (inHistory) {
            history.back();
        }
        if (opener && opener.isConnected) {
            opener.focus();
        }
        opener = null;
    });

    window.addEventListener('popstate', (event) => {
        if (!inHistory || (event.state && event.state.gpPrivacy)) {
            return;
        }
        inHistory = false;
        event.stopImmediatePropagation();
        close();
    });

    return { open, close };
})();
