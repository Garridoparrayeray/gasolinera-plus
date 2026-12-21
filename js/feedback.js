const GPFeedback = (() => {
    const ADDRESS = ['garridoparrayeraytx', 'gmail.com'].join('@');
    // Buzón de consultas de Plusa (plusa.es/portal/consultas). Si no responde, queda el correo como plan B.
    const INBOX_URL = 'https://plusa.es/api/public/inquiries';
    const MAX_MESSAGE = 1500;
    const KINDS = { suggestion: 'Sugerencia', bug: 'Error', other: 'Otro comentario' };

    const kind = document.getElementById('feedback-kind');
    const message = document.getElementById('feedback-message');
    const email = document.getElementById('feedback-email');
    const technical = document.getElementById('feedback-tech');
    const sendButton = document.getElementById('feedback-send');
    const copyButton = document.getElementById('feedback-copy');
    const note = document.getElementById('feedback-note');
    const count = document.getElementById('feedback-count');

    function say(text) {
        note.textContent = text;
        note.hidden = text === '';
    }

    async function appVersion() {
        const App = GPNative.plugin('App');
        if (App) {
            try {
                const info = await App.getInfo();
                return `${info.version} (${info.build})`;
            } catch (error) {
                return 'desconocida';
            }
        }
        return 'web';
    }

    async function technicalInfo() {
        const lines = [
            `Versión: ${await appVersion()}`,
            `Sistema: ${GPNative.platform()}`,
            `Pantalla de la app: ${document.documentElement.dataset.view || 'desconocida'}`,
            `Conexión: ${navigator.onLine}`,
            `Idioma: ${navigator.language}`,
            `Tamaño de pantalla: ${window.innerWidth}x${window.innerHeight}`,
            `Navegador: ${navigator.userAgent}`,
            `Fecha: ${new Date().toISOString()}`,
        ];
        return lines.join('\n');
    }

    // Lo mismo que technicalInfo, con las claves que admite Plusa (cualquier otra la descarta).
    async function technicalContext() {
        return {
            version: await appVersion(),
            platform: GPNative.platform(),
            view: document.documentElement.dataset.view || '',
            online: String(navigator.onLine),
            language: navigator.language,
            screen: `${window.innerWidth}x${window.innerHeight}`,
            userAgent: navigator.userAgent,
        };
    }

    async function sendToPlusa(text) {
        const payload = {
            app: 'gasolinera-plus',
            kind: kind.value,
            message: text.slice(0, MAX_MESSAGE),
            email: email.value.trim(),
            locale: document.documentElement.lang || 'es',
            context: {},
            website: '',
        };
        if (technical.checked) {
            payload.context = await technicalContext();
        }
        // text/plain: el navegador no hace la petición previa (CORS) y Plusa lee el JSON igual.
        const response = await fetch(INBOX_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify(payload),
        });
        return response.status;
    }

    async function build() {
        const text = message.value.trim();
        if (text.length < 5) {
            say('Cuéntanos un poco más para poder ayudarte.');
            return null;
        }
        let body = text.slice(0, MAX_MESSAGE);
        if (technical.checked) {
            body += `\n\n---\nDatos técnicos (no incluyen tu ubicación ni tus datos personales):\n${await technicalInfo()}`;
        }
        return { subject: `Gasolinera+ · ${KINDS[kind.value]}`, body };
    }

    function openMail(mail) {
        const url = `mailto:${ADDRESS}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`;
        if (GPNative.isNative()) {
            return GPNative.openExternal(url);
        }
        window.location.href = url;
        return Promise.resolve();
    }

    async function send() {
        const mail = await build();
        if (!mail) {
            return;
        }
        const address = email.value.trim();
        if (address !== '' && !email.checkValidity()) {
            say('Revisa el correo: no parece una dirección válida.');
            email.focus();
            return;
        }
        sendButton.disabled = true;
        let status = 0;
        try {
            status = await sendToPlusa(message.value.trim());
        } catch (error) {
            status = 0;
        }
        sendButton.disabled = false;
        if (status === 201) {
            message.value = '';
            count.textContent = `0 / ${MAX_MESSAGE}`;
            if (address !== '') {
                say('¡Gracias! Lo hemos recibido y te contestaremos a ' + address + '.');
            } else {
                say('¡Gracias! Lo hemos recibido. Si quieres respuesta, deja tu correo la próxima vez.');
            }
            return;
        }
        // Sin conexión, demasiados envíos seguidos o Plusa caído: el correo de siempre.
        await openMail(mail);
        say('No hemos podido enviarlo directamente, así que se ha abierto tu aplicación de correo con el mensaje preparado. Pulsa enviar allí. Si no se abre, usa «Copiar mensaje» y escríbenos a ' + ADDRESS + '.');
    }

    async function copy() {
        const mail = await build();
        if (!mail) {
            return;
        }
        const text = `Para: ${ADDRESS}\nAsunto: ${mail.subject}\n\n${mail.body}`;
        try {
            await navigator.clipboard.writeText(text);
            say('Mensaje copiado. Pégalo en un correo a ' + ADDRESS + '.');
        } catch (error) {
            say('No se pudo copiar. Escríbenos a ' + ADDRESS + ' contándonos lo que ocurre.');
        }
    }

    document.querySelectorAll('.feedback-kind').forEach((button) => {
        button.addEventListener('click', () => {
            kind.value = button.dataset.kind;
            document.querySelectorAll('.feedback-kind').forEach((other) => {
                other.setAttribute('aria-pressed', String(other === button));
            });
        });
    });
    message.addEventListener('input', () => {
        count.textContent = `${message.value.length} / ${MAX_MESSAGE}`;
        say('');
    });
    sendButton.addEventListener('click', () => send().catch((error) => say('No se pudo enviar: ' + error.message)));
    copyButton.addEventListener('click', () => copy());

    return { build };
})();
