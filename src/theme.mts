const themeKey = "ecma-compat-table.theme";
const systemDark = window.matchMedia?.("(prefers-color-scheme: dark)");
const themeButton = document.querySelector<HTMLButtonElement>("#darkTheme")!;

function readPreference() {
    try {
        const saved = localStorage.getItem(themeKey);
        return saved === "dark" || saved === "light" ? saved : null;
    } catch {
        return null;
    }
}

function applyTheme(theme: "light" | "dark") {
    document.documentElement.dataset.theme = theme;
    themeButton.ariaPressed = String(theme === "dark");
    themeButton.title = theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
}

function followSystem() {
    applyTheme(systemDark?.matches ? "dark" : "light");
}

// Apply the theme before the table module and its JSON imports finish loading.
const saved = readPreference();
if (saved) applyTheme(saved);
else {
    followSystem();
    systemDark?.addEventListener("change", followSystem);
}

themeButton.addEventListener("click", event => {
    if (!event.isTrusted) return;
    systemDark?.removeEventListener("change", followSystem);
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(theme);
    try {
        localStorage.setItem(themeKey, theme);
    } catch {
        // The current view still works when storage is blocked or full.
    }
});
