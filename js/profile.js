
import { apiRequest } from "./api.js";
import { initializePasswordChange } from "./password.js";

const ENDPOINT = "/api/admin/profile";
const $ = id => document.getElementById(id);

// ==========================================
// Global Administrator Identity
// ==========================================

function renderIdentity(profile) {
    const name = profile?.name || "Administrator";
    const initial = Array.from(name)[0]?.toUpperCase() || "A";

    document.querySelectorAll(".profile-text strong")
        .forEach(el => { el.textContent = name; });

    document.querySelectorAll(".profile-button .avatar")
        .forEach(el => { el.textContent = initial; });

    const banner = document.querySelector(".welcome-banner p");

    if (banner) {
        banner.textContent = profile
            ? "WELCOME BACK, " + name.toUpperCase()
            : "WELCOME BACK";
    }
}

// ==========================================
// Validate Backend Profile Response
// ==========================================

function validateProfile(data, uid) {
    const p = data?.profile;

    if (
        !p ||
        p.uid !== uid ||
        p.role !== "admin" ||
        typeof p.name !== "string" ||
        !p.name.trim() ||
        !(p.email === null || typeof p.email === "string") ||
        !(p.phoneNumber === null || typeof p.phoneNumber === "string")
    ) {
        throw new Error("Invalid administrator profile response.");
    }

    return p;
}

// ==========================================
// Initialize Administrator Profile
// ==========================================

export function initializeAdminProfile(user, {
    isCurrent,
    onUnauthorized
}) {
    if (!isCurrent()) return;

    const form = $("profileForm");
    const isProfilePage = !!form;

    let saved = null;
    let busy = false;
    let toastTimer;

    let refreshButton;
    let message;
    let connection;
    let saveButton;

    // ======================================
    // Toast Message
    // ======================================

    function toast(text) {
        const el = $("toast");

        if (!el) return;

        el.textContent = text;
        el.classList.add("show");

        clearTimeout(toastTimer);

        toastTimer = setTimeout(
            () => el.classList.remove("show"),
            3000
        );
    }

    // ======================================
    // Profile Connection Status
    // ======================================

    function status(text, label) {
        if (!isProfilePage) return;

        message.textContent = text;

        if (connection) {
            connection.textContent = label;
        }
    }

    // ======================================
    // Render Administrator Profile
    // ======================================

    function render(profile) {
        renderIdentity(profile);

        if (!isProfilePage) return;

        $("profileName").value =
            profile?.name || "";

        $("profileEmail").value =
            profile?.email || "";

        $("profilePhone").value =
            profile?.phoneNumber || "";

        $("profileTitle").textContent =
            profile?.name || "Administrator";

        $("profileEmailText").textContent =
            profile?.email || "—";

        $("profileAvatar").textContent =
            Array.from(profile?.name || "A")[0].toUpperCase();
    }

    // ======================================
    // Loading and Saving State
    // ======================================

    function setBusy(value) {
        busy = value;

        if (!isProfilePage) return;

        const disabled = busy || !saved;

        $("profileName").disabled = disabled;
        $("profilePhone").disabled = disabled;
        $("cancelProfile").disabled = disabled;

        saveButton.disabled = disabled;
        refreshButton.disabled = busy;

        form.setAttribute(
            "aria-busy",
            String(busy)
        );
    }

    // ======================================
    // Handle Invalid Administrator Session
    // ======================================

    async function handleUnauthorized(error) {

        if (
            error?.status !== 401 &&
            error?.status !== 403
        ) {
            return false;
        }

        saved = null;

        render(null);
        setBusy(true);

        await onUnauthorized();

        return true;
    }

    // ======================================
    // GET Administrator Profile
    // ======================================

    async function load() {

        if (busy || !isCurrent()) return;

        saved = null;

        render(null);
        setBusy(true);

        status(
            "Loading administrator profile...",
            "Loading..."
        );

        try {

            const data = await apiRequest(
                ENDPOINT,
                { user }
            );

            if (!isCurrent()) return;

            saved = validateProfile(
                data,
                user.uid
            );

            render(saved);

            status(
                "Profile loaded from the EcoFix Backend.",
                "Live Data"
            );

        } catch (error) {

            if (!isCurrent()) return;

            if (await handleUnauthorized(error)) {
                return;
            }

            status(
                "Unable to load profile. Please refresh to try again.",
                "Unavailable"
            );

            console.warn(
                "Unable to load administrator profile."
            );

        } finally {

            if (isCurrent()) {
                setBusy(false);
            }
        }
    }

    // ======================================
    // PATCH Administrator Profile
    // ======================================

    async function save(event) {

        event.preventDefault();

        if (
            busy ||
            !saved ||
            !isCurrent()
        ) {
            return;
        }

        const name =
            $("profileName").value.trim();

        const phone =
            $("profilePhone").value.trim();

        const digits =
            phone.replace(/[^0-9]/g, "");

        // Validate administrator name.

        if (
            name.length < 2 ||
            name.length > 80 ||
            /[\x00-\x1F\x7F]/.test(name)
        ) {

            status(
                "Name must contain 2 to 80 characters on one line.",
                "Live Data"
            );

            return;
        }

        // Validate optional phone number.

        if (
            phone &&
            (
                phone.length > 32 ||
                !/^\+?[0-9 ()-]+$/.test(phone) ||
                digits.length < 7 ||
                digits.length > 15
            )
        ) {

            status(
                "Enter a valid phone number containing 7 to 15 digits.",
                "Live Data"
            );

            return;
        }

        setBusy(true);

        status(
            "Saving administrator profile...",
            "Saving..."
        );

        try {

            const data = await apiRequest(
                ENDPOINT,
                {
                    user,
                    method: "PATCH",
                    body: {
                        name,
                        phoneNumber: phone || null
                    }
                }
            );

            if (!isCurrent()) return;

            if (typeof data.changed !== "boolean") {
                throw new Error(
                    "Invalid profile update response."
                );
            }

            saved = validateProfile(
                data,
                user.uid
            );

            render(saved);

            const text = data.changed

                ? "Admin profile updated successfully."

                : "No changes required.";

            status(text, "Live Data");

            toast(text);

        } catch (error) {

            if (!isCurrent()) return;

            if (await handleUnauthorized(error)) {
                return;
            }

            if (error?.status === 400) {

                status(
                    error.message,
                    "Live Data"
                );

            } else {

                // A failed response does not prove
                // that the database write failed.

                saved = null;

                render(null);

                status(
                    "Save could not be confirmed. Refresh before trying again.",
                    "Unavailable"
                );
            }

        } finally {

            if (isCurrent()) {
                setBusy(false);
            }
        }
    }

    // ======================================
    // Initialize Profile Page Controls
    // ======================================

    if (isProfilePage) {

        connection = document.querySelector(
            ".page-heading .demo-label"
        );

        saveButton = form.querySelector(
            'button[type="submit"]'
        );

        // Create status message.

        message = document.createElement("p");

        message.className = "extra-muted";

        message.setAttribute(
            "role",
            "status"
        );

        message.setAttribute(
            "aria-live",
            "polite"
        );

        // Create refresh button.

        refreshButton =
            document.createElement("button");

        refreshButton.type = "button";

        refreshButton.className =
            "secondary-button";

        refreshButton.textContent =
            "Refresh profile";

        form.after(
            message,
            refreshButton
        );

        // Save profile.

        form.addEventListener(
            "submit",
            save
        );

        // Refresh profile.

        refreshButton.addEventListener(
            "click",
            () => void load()
        );

        // Cancel unsaved changes.

        $("cancelProfile").addEventListener(
            "click",
            () => {

                if (
                    busy ||
                    !saved ||
                    !isCurrent()
                ) {
                    return;
                }

                render(saved);

                status(
                    "Unsaved changes discarded.",
                    "Live Data"
                );
            }
        );

        // ==================================
        // Preserve Existing Theme Settings
        // ==================================

        function syncTheme() {

            const theme =
                document.documentElement.getAttribute(
                    "data-theme"
                );

            document.querySelectorAll(
                "[data-theme-choice]"
            ).forEach(el => {

                el.setAttribute(
                    "aria-pressed",
                    String(
                        el.dataset.themeChoice === theme
                    )
                );
            });
        }

        document.querySelectorAll(
            "[data-theme-choice]"
        ).forEach(el => {

            el.addEventListener(
                "click",
                () => {

                    applyTheme(
                        el.dataset.themeChoice
                    );

                    syncTheme();
                }
            );
        });

        $("themeToggle").addEventListener(
            "click",
            () => queueMicrotask(syncTheme)
        );

        syncTheme();

        // ==================================
        // Password Integration
        // Reserved for Step 8.20.6
        // ==================================

        initializePasswordChange(user, { isCurrent, onUnauthorized });

        setBusy(false);
    }

    // ======================================
    // Load Profile From Backend
    // ======================================

    void load();
}
