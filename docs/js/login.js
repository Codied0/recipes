// Anmeldeseite: login.html?next=<seite>.html

// Nur relative Seiten aus diesem Ordner als Ziel erlauben (kein offener Redirect)
function safeNext() {
    const next = getUrlParam("next") || "";
    if (/^[a-z0-9_-]+\.html([?#][^/\\]*)?$/i.test(next)) return next;
    return "./";
}

const nextUrl = safeNext();

document.getElementById("loginForm").addEventListener("submit", async event => {
    event.preventDefault();
    const loginError = document.getElementById("loginError");
    const button = event.submitter || event.target.querySelector("[type=submit]");
    loginError.hidden = true;
    if (button) button.disabled = true;

    try {
        const { error } = await sb.auth.signInWithPassword({
            email: document.getElementById("email").value.trim(),
            password: document.getElementById("password").value
        });
        if (error) {
            loginError.textContent = /invalid/i.test(error.message || "")
                ? "E-Mail oder Passwort falsch."
                : toError(error).message;
            loginError.hidden = false;
            if (button) button.disabled = false;
            return;
        }
        // Daten eines vorher angemeldeten Kontos nicht offline weiterverwenden
        await clearPrivateCaches();
        window.location.href = nextUrl;
    } catch (error) {
        loginError.textContent = toError(error).message;
        loginError.hidden = false;
        if (button) button.disabled = false;
    }
});

document.getElementById("signOutButton").addEventListener("click", signOutAndReload);

async function load() {
    try {
        if (!sb) {
            document.getElementById("notConfigured").hidden = false;
            return;
        }
        const user = await initAuth();
        if (user.loggedIn) {
            document.getElementById("loggedInEmail").textContent = user.email || "";
            document.getElementById("loggedInSection").hidden = false;
        } else {
            document.getElementById("loginSection").hidden = false;
            document.getElementById("email").focus();
        }
    } finally {
        document.getElementById("loading").hidden = true;
    }
}

load();
