
// =========================================
// ECOFIX THEME MANAGEMENT
// =========================================

const THEME_KEY = "ecofix-admin-theme";

function getSavedTheme() {
    try {
        return localStorage.getItem(THEME_KEY) === "dark"
            ? "dark"
            : "light";
    } catch (error) {
        return "light";
    }
}

function applyTheme(theme) {

    document.documentElement.setAttribute(
        "data-theme",
        theme
    );

    try {
        localStorage.setItem(THEME_KEY, theme);
    } catch (error) {
        console.warn("Theme preference could not be saved.");
    }

    const themeIcon = document.getElementById("themeIcon");
    const themeToggle = document.getElementById("themeToggle");


    if (themeIcon) {

        if (theme === "dark") {

            themeIcon.textContent = "☀";

        } else {

            themeIcon.innerHTML = `
            <svg width="23" height="23"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round">

                <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472 7 7 0 0 0 9.473 9.472Z"/>

            </svg>
        `;

        }

    }


    if (themeToggle) {
        themeToggle.setAttribute(
            "aria-label",
            theme === "dark"
                ? "Switch to light mode"
                : "Switch to dark mode"
        );
    }
}

function toggleTheme() {

    const currentTheme =
        document.documentElement.getAttribute("data-theme");

    const newTheme =
        currentTheme === "dark" ? "light" : "dark";

    applyTheme(newTheme);
}

// Apply theme before page rendering
applyTheme(getSavedTheme());

// Connect button after page loads
document.addEventListener("DOMContentLoaded", function () {

    applyTheme(getSavedTheme());

    const themeToggle =
        document.getElementById("themeToggle");

    if (themeToggle) {
        themeToggle.addEventListener(
            "click",
            toggleTheme
        );
    }

});
