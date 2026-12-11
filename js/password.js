
import {
    EmailAuthProvider,
    reauthenticateWithCredential,
    updatePassword
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    verifyAdminSession,
    logoutAdmin
} from "./auth.js";

export function initializePasswordChange(
    user,
    { isCurrent, onUnauthorized }
) {
    const $ = id => document.getElementById(id);

    const dialog = $("passwordDialog");
    const form = $("passwordForm");
    const open = $("openPasswordDialog");
    const close = $("closePasswordDialog");
    const cancel = $("cancelPassword");
    const feedback = $("passwordFeedback");

    const current = $("currentPassword");
    const next = $("newPassword");
    const confirm = $("confirmPassword");

    const submit = form.querySelector(
        'button[type="submit"]'
    );

    const inputs = [current, next, confirm];

    const toggles = [
        ...dialog.querySelectorAll(
            "[data-password-target]"
        )
    ];

    const common = new Set([
        "password1234",
        "password12345",
        "password123456",
        "123456789012",
        "1234567890123",
        "qwertyuiop12",
        "administrator",
        "letmein12345",
        "aaaaaaaaaaaa",
        "admin12345678"
    ]);

    let busy = false;
    let mustSignIn = false;

    // ======================================
    // Feedback Message
    // ======================================

    function message(text = "", type = "") {

        feedback.textContent = text;

        feedback.className =
            "password-feedback" +
            (type ? " " + type : "");
    }

    // ======================================
    // Password Requirements
    // ======================================

    function rules() {

        const n = next.value;

        const result = {

            lengthRule:
                Array.from(n).length >= 12,

            commonRule:
                !!n.trim() &&
                !common.has(n.toLowerCase().trim()),

            differentRule:
                !!current.value &&
                !!n &&
                current.value !== n,

            matchRule:
                !!n &&
                n === confirm.value
        };

        for (
            const [id, passed]
            of Object.entries(result)
        ) {

            $(id).classList.toggle(
                "passed",
                passed
            );

            $(id).dataset.state =
                passed ? "met" : "not-met";
        }

        return Object.values(result)
            .every(Boolean);
    }

    // ======================================
    // Clear Sensitive Form Data
    // ======================================

    function clearFields() {

        form.reset();

        inputs.forEach(el => {
            el.type = "password";
        });

        toggles.forEach(el => {

            el.textContent = "Show";

            el.setAttribute(
                "aria-pressed",
                "false"
            );
        });

        rules();
    }

    // ======================================
    // Loading State
    // ======================================

    function setBusy(value) {

        busy = value;

        inputs.forEach(el => {
            el.disabled = busy || mustSignIn;
        });

        toggles.forEach(el => {
            el.disabled = busy || mustSignIn;
        });

        open.disabled =
            busy || mustSignIn || !isCurrent();

        close.disabled =
            busy || mustSignIn;

        cancel.disabled =
            busy || mustSignIn;

        submit.disabled = busy;

        submit.textContent = mustSignIn
            ? "Return to login"
            : busy
                ? "Please wait..."
                : "Change password";

        form.setAttribute(
            "aria-busy",
            String(busy)
        );
    }

    // ======================================
    // Sign Out After Password Change
    // ======================================

    async function returnToLogin() {

        setBusy(true);

        try {

            if (isCurrent()) {
                await logoutAdmin();
            }

        } catch (_) {

            setBusy(false);

            message(
                "Please try Return to login again to finish signing out.",
                "error"
            );

            return;
        }

        window.location.replace("../index.html");
    }

    // ======================================
    // Open Password Dialog
    // ======================================

    open.addEventListener("click", () => {

        if (
            busy ||
            mustSignIn ||
            !isCurrent()
        ) {
            return;
        }

        clearFields();

        message();

        dialog.showModal();
    });

    // ======================================
    // Close Password Dialog
    // ======================================

    [close, cancel].forEach(el => {

        el.addEventListener("click", () => {

            if (!busy && !mustSignIn) {
                dialog.close();
            }
        });
    });

    dialog.addEventListener("cancel", event => {

        if (busy || mustSignIn) {
            event.preventDefault();
        }
    });

    dialog.addEventListener("close", () => {

        clearFields();

        message();
    });

    // ======================================
    // Show / Hide Password
    // ======================================

    toggles.forEach(el => {

        el.addEventListener("click", () => {

            if (busy || mustSignIn) return;

            const input = $(
                el.dataset.passwordTarget
            );

            const show =
                input.type === "password";

            input.type =
                show ? "text" : "password";

            el.textContent =
                show ? "Hide" : "Show";

            el.setAttribute(
                "aria-pressed",
                String(show)
            );
        });
    });

    // ======================================
    // Live Password Validation
    // ======================================

    inputs.forEach(el => {

        el.addEventListener("input", () => {

            message();

            rules();
        });
    });

    window.addEventListener(
        "pagehide",
        clearFields
    );

    // ======================================
    // Submit Password Change
    // ======================================

    form.addEventListener(
        "submit",
        async event => {

            event.preventDefault();

            if (busy || !isCurrent()) return;

            if (mustSignIn) {

                await returnToLogin();

                return;
            }

            if (!rules() || !current.value) {

                message(
                    "Please meet all listed password requirements.",
                    "error"
                );

                return;
            }

            if (!user.email) {

                message(
                    "This account does not have an email address.",
                    "error"
                );

                return;
            }

            setBusy(true);

            message(
                "Verifying your current password..."
            );

            let updating = false;

            try {

                // Verify administrator permission.

                await verifyAdminSession(user);

                if (!isCurrent()) return;

                // Verify the current password.

                const credential =
                    EmailAuthProvider.credential(
                        user.email,
                        current.value
                    );

                await reauthenticateWithCredential(
                    user,
                    credential
                );

                if (!isCurrent()) return;

                // Update the Firebase password.

                message(
                    "Updating your password..."
                );

                updating = true;

                await updatePassword(
                    user,
                    next.value
                );

                if (!isCurrent()) return;

                mustSignIn = true;

                message(
                    "Password changed successfully. Return to login and sign in with your new password.",
                    "success"
                );

            } catch (error) {

                if (!isCurrent()) return;

                // Reject expired or invalid sessions.

                if (
                    error?.status === 401 ||
                    error?.status === 403 ||
                    [
                        "auth/user-disabled",
                        "auth/user-token-expired",
                        "auth/invalid-user-token",
                        "auth/user-not-found"
                    ].includes(error?.code)
                ) {

                    await onUnauthorized();

                    return;
                }

                const code = error?.code;

                // Do not repeat an uncertain update.

                if (
                    updating &&
                    ![
                        "auth/weak-password",
                        "auth/password-does-not-meet-requirements",
                        "auth/requires-recent-login",
                        "auth/too-many-requests"
                    ].includes(code)
                ) {

                    mustSignIn = true;

                    message(
                        "Password change could not be confirmed. Return to login and try your new password first.",
                        "error"
                    );

                } else if (
                    [
                        "auth/wrong-password",
                        "auth/invalid-credential",
                        "auth/invalid-login-credentials"
                    ].includes(code)
                ) {

                    message(
                        "Incorrect current password.",
                        "error"
                    );

                } else if (
                    [
                        "auth/weak-password",
                        "auth/password-does-not-meet-requirements"
                    ].includes(code)
                ) {

                    message(
                        "The new password does not meet Firebase password requirements.",
                        "error"
                    );

                } else if (
                    code === "auth/too-many-requests"
                ) {

                    message(
                        "Too many attempts. Please try again later.",
                        "error"
                    );

                } else if (
                    code === "auth/requires-recent-login"
                ) {

                    message(
                        "Please sign in again before changing your password.",
                        "error"
                    );

                } else {

                    message(
                        "Unable to verify your account. Check your connection and try again.",
                        "error"
                    );
                }

            } finally {

                clearFields();

                if (isCurrent()) {
                    setBusy(false);
                }
            }
        }
    );

    // ======================================
    // Initialize Controls
    // ======================================

    clearFields();

    setBusy(false);
}
