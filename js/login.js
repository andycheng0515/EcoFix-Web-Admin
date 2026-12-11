
// =========================================
// ECOFIX ADMIN LOGIN
// =========================================

const loginForm =
    document.getElementById("loginForm");

const emailInput =
    document.getElementById("email");

const passwordInput =
    document.getElementById("password");

const togglePassword =
    document.getElementById("togglePassword");

const loginButton =
    document.getElementById("loginButton");

const buttonText =
    document.getElementById("buttonText");

const spinner =
    document.getElementById("spinner");

const loginMessage =
    document.getElementById("loginMessage");

let authService = null;
let isLoading = false;

// =========================================
// Show / Hide Password
// =========================================

togglePassword.addEventListener(
    "click",
    function () {

        const isHidden =
            passwordInput.type === "password";

        passwordInput.type =
            isHidden ? "text" : "password";

        togglePassword.textContent =
            isHidden ? "Hide" : "Show";

        togglePassword.setAttribute(
            "aria-pressed",
            String(isHidden)
        );
    }
);

// =========================================
// Display Message
// =========================================

function showMessage(message, type) {

    loginMessage.textContent = message;

    loginMessage.className =
        `login-message ${type}`;
}

// =========================================
// Clear Message
// =========================================

function clearMessage() {

    loginMessage.textContent = "";

    loginMessage.className =
        "login-message";
}

emailInput.addEventListener(
    "input",
    function () {
        if (authService && !isLoading) {
            clearMessage();
        }
    }
);

passwordInput.addEventListener(
    "input",
    function () {
        if (authService && !isLoading) {
            clearMessage();
        }
    }
);

// =========================================
// Loading Animation
// =========================================

function setLoading(loading) {

    isLoading = loading;

    loginButton.disabled =
        loading || !authService;

    emailInput.disabled = loading;

    passwordInput.disabled = loading;

    togglePassword.disabled = loading;

    buttonText.textContent =
        loading ? "Signing in..." : "Sign in";

    spinner.classList.toggle(
        "hidden",
        !loading
    );

    loginForm.setAttribute(
        "aria-busy",
        String(loading)
    );
}

// =========================================
// Real Administrator Login
// =========================================

loginForm.addEventListener(
    "submit",
    async function (event) {

        event.preventDefault();

        if (isLoading || !authService) {
            return;
        }

        clearMessage();

        const email =
            emailInput.value.trim();

        const password =
            passwordInput.value;

        const emailPattern =
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        // =================================
        // Validate Email
        // =================================

        if (!emailPattern.test(email)) {

            showMessage(
                "Please enter a valid email address.",
                "error"
            );

            return;
        }

        // =================================
        // Validate Password
        // =================================

        if (password.length < 6) {

            showMessage(
                "Password must contain at least 6 characters.",
                "error"
            );

            return;
        }

        setLoading(true);

        let loginSucceeded = false;

        try {

            // =============================
            // Firebase Authentication
            // Backend Administrator Check
            // =============================

            await authService.loginAdmin(
                email,
                password
            );

            loginSucceeded = true;

            passwordInput.value = "";

            showMessage(
                "Administrator login successful.",
                "success"
            );

            // =============================
            // Open Administrator Dashboard
            // =============================

            window.location.replace(
                "pages/dashboard.html"
            );

        } catch (error) {

            passwordInput.value = "";

            showMessage(
                authService.getAuthErrorMessage(
                    error
                ),
                "error"
            );

        } finally {

            if (!loginSucceeded) {
                setLoading(false);
            }
        }
    }
);

// =========================================
// Initialize Secure Authentication
// =========================================

async function initializeLogin() {

    loginButton.disabled = true;

    buttonText.textContent =
        "Connecting...";

    spinner.classList.remove("hidden");

    try {

        const service =
            await import("./auth.js");

        // Wait for Firebase to restore
        // any previous authentication state.

        const previousUser =
            await service.waitForAuthReady();

        // The login page requires a fresh
        // sign-in rather than reusing an old session.

        if (previousUser) {
            await service.logoutAdmin();
        }

        authService = service;

        clearMessage();

    } catch (error) {

        authService = null;

        showMessage(
            "Unable to initialize authentication. Please check your internet connection and Firebase configuration, then refresh this page.",
            "error"
        );

    } finally {

        setLoading(false);
    }
}

initializeLogin();
