
// ==========================================
// EcoFix Administrator Authentication Guard
// + Global Notification Badge
// ==========================================

const root = document.documentElement;

const BADGE_EVENT =
    "ecofix:admin-notifications-changed";

let authService = null;
let apiService = null;
let verifiedUid = null;
let unsubscribe = null;

let isChecking = false;
let isLeaving = false;

const loadedScripts = new WeakSet();

// ==========================================
// Global Notification Badge State
// ==========================================

let badgeLinks = [];
let badgeBusy = false;
let badgeQueued = false;
let badgeGeneration = 0;

// ==========================================
// Authentication Status
// ==========================================

const statusBox = document.createElement("div");

statusBox.id = "ecofix-auth-status";

statusBox.setAttribute("role", "status");
statusBox.setAttribute("aria-live", "polite");

document.body.appendChild(statusBox);

// ==========================================
// Lock Protected Page
// ==========================================

function lockPage(
    message = "Verifying administrator session..."
) {

    root.dataset.adminReady = "false";

    statusBox.textContent = message;
}

// ==========================================
// Unlock Protected Page
// ==========================================

function unlockPage() {

    root.dataset.adminReady = "true";

    statusBox.textContent = "";
}

// ==========================================
// Stop Authentication Listener
// ==========================================

function stopAuthListener() {

    if (unsubscribe) {

        unsubscribe();

        unsubscribe = null;
    }
}

// ==========================================
// Display Global Notification Count
// ==========================================

function showBadgeCount(count) {

    for (const link of badgeLinks) {

        const badge = link.querySelector(
            ".ecofix-global-badge"
        );

        badge.hidden =
            count === null || count === 0;

        badge.textContent =
            count === null
                ? ""
                : count > 99
                    ? "99+"
                    : String(count);

        const label =
            count === null

                ? "Notifications (unread count unavailable)"

                : `Notifications, ${count} unread`;

        link.setAttribute("aria-label", label);

        link.title = label;
    }
}

// ==========================================
// Clear Notification Badge
// ==========================================

function clearBadge() {

    badgeGeneration++;

    badgeQueued = false;

    showBadgeCount(null);
}

// ==========================================
// Redirect to Login Page
// ==========================================

function redirectToLogin() {

    isLeaving = true;

    verifiedUid = null;

    clearBadge();

    lockPage("Returning to login page...");

    stopAuthListener();

    window.location.replace("../index.html");
}

// ==========================================
// Reject Invalid Administrator Session
// ==========================================

async function rejectSession() {

    if (isLeaving) return;

    const uid = verifiedUid;

    isLeaving = true;

    clearBadge();

    lockPage(
        "Administrator access expired. Signing out..."
    );

    stopAuthListener();

    try {

        if (
            authService?.auth.currentUser &&
            (
                !uid ||
                authService.auth.currentUser.uid === uid
            )
        ) {

            await authService.logoutAdmin();
        }

    } catch (error) {

        console.error(
            "Session cleanup failed."
        );

    } finally {

        redirectToLogin();
    }
}

// ==========================================
// Display Recoverable Error
// ==========================================

function showError(message, retryAction) {

    lockPage(message);

    const retryButton =
        document.createElement("button");

    retryButton.type = "button";

    retryButton.textContent = "Try again";

    retryButton.addEventListener(
        "click",
        retryAction
    );

    const loginLink =
        document.createElement("a");

    loginLink.href = "../index.html";

    loginLink.textContent = "Back to login";

    statusBox.append(
        retryButton,
        loginLink
    );
}

// ==========================================
// Load Page Scripts After Authentication
// ==========================================

async function loadPageScripts() {

    const scripts = document.querySelectorAll(
        "script[data-admin-src]"
    );

    for (const original of scripts) {

        if (loadedScripts.has(original)) {

            continue;
        }

        if (isLeaving) {

            return;
        }

        await new Promise((resolve, reject) => {

            const script =
                document.createElement("script");

            for (const attribute of original.attributes) {

                if (
                    attribute.name !== "type" &&
                    attribute.name !== "data-admin-src"
                ) {

                    script.setAttribute(
                        attribute.name,
                        attribute.value
                    );
                }
            }

            script.async = false;

            script.onload = () => {

                loadedScripts.add(original);

                resolve();
            };

            script.onerror = () => {

                script.remove();

                reject(
                    new Error(
                        "Unable to load page resources."
                    )
                );
            };

            script.src =
                original.dataset.adminSrc;

            document.body.appendChild(script);
        });
    }
}

// ==========================================
// Monitor Authentication State
// ==========================================

function monitorAuthState() {

    stopAuthListener();

    unsubscribe = authService.observeAuthState(
        user => {

            if (
                !isLeaving &&
                (
                    !user ||
                    user.uid !== verifiedUid
                )
            ) {

                redirectToLogin();
            }
        }
    );
}

// ==========================================
// Setup Global Notification Badge
// ==========================================

function setupGlobalBadge() {

    // Notifications page already manages
    // its own live notification badges.

    if (
        window.location.pathname
            .split("/")
            .pop() === "notifications.html"
    ) {

        return;
    }

    // Find notification navigation buttons.

    badgeLinks = [
        ...document.querySelectorAll(
            '[data-notifications-link], a[href="notifications.html"]'
        )
    ];

    if (!badgeLinks.length) return;

    // Add shared badge styles.

    if (
        !document.getElementById(
            "ecofix-global-badge-style"
        )
    ) {

        const style =
            document.createElement("style");

        style.id =
            "ecofix-global-badge-style";

        style.textContent = `

            .ecofix-global-badge {

                display: inline-flex;

                align-items: center;

                justify-content: center;

                min-width: 20px;

                height: 20px;

                padding: 0 5px;

                border-radius: 20px;

                background: #dc2626;

                color: #fff;

                font-size: 10px;

                font-weight: 700;

                line-height: 1;

                flex-shrink: 0;
            }

            .ecofix-global-badge[hidden] {

                display: none !important;
            }

            .nav-item .ecofix-global-badge {

                margin-left: auto;
            }

            .icon-button.ecofix-badge-host {

                position: relative;
            }

            .icon-button .ecofix-global-badge {

                position: absolute;

                top: -5px;

                right: -5px;
            }

        `;

        document.head.appendChild(style);
    }

    // Create badges and remove old mock badges.

    for (const link of badgeLinks) {

        link.querySelectorAll(
            ".notification-count, .ecofix-global-badge"
        ).forEach(badge => {

            badge.remove();
        });

        link.classList.add(
            "ecofix-badge-host"
        );

        const badge =
            document.createElement("span");

        badge.className =
            "ecofix-global-badge";

        badge.hidden = true;

        badge.setAttribute(
            "aria-hidden",
            "true"
        );

        link.appendChild(badge);
    }

    showBadgeCount(null);
}

// ==========================================
// Validate Badge Session
// ==========================================

function canRefreshBadge() {

    return !isLeaving &&

        root.dataset.adminReady === "true" &&

        !!verifiedUid &&

        authService?.auth.currentUser?.uid
            === verifiedUid &&

        badgeLinks.length > 0;
}

// ==========================================
// GET Real Administrator Unread Count
// ==========================================

async function refreshGlobalBadge() {

    if (!canRefreshBadge()) return;

    // Avoid simultaneous badge requests.

    if (badgeBusy) {

        badgeQueued = true;

        return;
    }

    badgeBusy = true;

    const generation = badgeGeneration;

    const user =
        authService.auth.currentUser;

    const isCurrent = () =>

        canRefreshBadge() &&

        generation === badgeGeneration &&

        user.uid === verifiedUid;

    try {

        if (!apiService) {

            apiService =
                await import("./api.js");
        }

        if (!isCurrent()) return;

        const data =
            await apiService.apiRequest(

                "/api/admin/notifications/unread-count",

                { user }
            );

        // Ignore outdated session responses.

        if (!isCurrent()) return;

        // Validate unread count.

        if (
            !Number.isSafeInteger(
                data.unreadCount
            ) ||
            data.unreadCount < 0
        ) {

            throw new Error(
                "Invalid unread count."
            );
        }

        showBadgeCount(data.unreadCount);

    } catch (error) {

        if (!isCurrent()) return;

        // Never display a fake count
        // when the API request fails.

        showBadgeCount(null);

        if (
            error?.status === 401 ||
            error?.status === 403
        ) {

            await rejectSession();

        } else {

            console.warn(
                "Unable to refresh administrator notification count."
            );
        }

    } finally {

        badgeBusy = false;

        if (badgeQueued) {

            badgeQueued = false;

            if (canRefreshBadge()) {

                void refreshGlobalBadge();
            }
        }
    }
}

// ==========================================
// Verify Protected Page Access
// ==========================================

async function protectPage() {

    if (isChecking || isLeaving) {

        return;
    }

    isChecking = true;

    lockPage();

    try {

        // Load authentication service.

        if (!authService) {

            authService =
                await import("./auth.js");
        }

        // Restore Firebase login session.

        const user =
            await authService.waitForAuthReady();

        if (isLeaving) return;

        if (!user) {

            redirectToLogin();

            return;
        }

        // Verify administrator permission.

        const admin =
            await authService.verifyAdminSession(
                user
            );

        if (isLeaving) return;

        verifiedUid = admin.uid;

        monitorAuthState();

        // Initialize protected page scripts.

        await loadPageScripts();

        if (isLeaving) return;

        // Verify current session again.

        if (
            authService.auth.currentUser?.uid
                !== verifiedUid
        ) {

            redirectToLogin();

            return;
        }

        // Initialize global notification badge.

        setupGlobalBadge();

        // Load the real profile for every protected page.

        const profileService = await import("./profile.js");

        const isCurrentProfileSession = () =>
            !isLeaving &&
            verifiedUid === user.uid &&
            authService.auth.currentUser?.uid === user.uid;

        if (!isCurrentProfileSession()) {
            if (!isLeaving) redirectToLogin();
            return;
        }

        profileService.initializeAdminProfile(user, {
            isCurrent: isCurrentProfileSession,
            onUnauthorized: rejectSession
        });

        unlockPage();

        // Load badge without blocking
        // the entire protected page.

        void refreshGlobalBadge();

    } catch (error) {

        if (isLeaving) return;

        if (
            error?.status === 401 ||
            error?.status === 403
        ) {

            await rejectSession();

            return;
        }

        console.error(
            "Administrator verification failed:",
            error
        );

        showError(
            "Unable to verify administrator access. Please check your connection and try again.",
            protectPage
        );

    } finally {

        isChecking = false;
    }
}

// ==========================================
// Real Administrator Logout
// ==========================================

async function handleLogout() {

    if (isLeaving || !authService) {

        return;
    }

    isLeaving = true;

    clearBadge();

    lockPage("Signing out...");

    try {

        await authService.logoutAdmin();

        redirectToLogin();

    } catch (error) {

        isLeaving = false;

        showError(
            "Unable to sign out. Please try again.",
            handleLogout
        );
    }
}

// ==========================================
// Connect Existing Logout Buttons
// ==========================================

document.addEventListener(

    "click",

    event => {

        if (
            !event.target.closest?.(
                ".logout-item"
            )
        ) {

            return;
        }

        event.preventDefault();

        event.stopImmediatePropagation();

        void handleLogout();
    },

    true
);

// ==========================================
// Refresh When Browser Regains Focus
// ==========================================

window.addEventListener("focus", () => {

    if (
        document.visibilityState === "visible"
    ) {

        void refreshGlobalBadge();
    }
});

// ==========================================
// Refresh When Returning to Browser Tab
// ==========================================

document.addEventListener(
    "visibilitychange",
    () => {

        if (
            document.visibilityState === "visible"
        ) {

            void refreshGlobalBadge();
        }
    }
);

// ==========================================
// Refresh After Report Status Update
// ==========================================

window.addEventListener(
    BADGE_EVENT,
    () => {

        void refreshGlobalBadge();
    }
);

// ==========================================
// Lock Page Before Browser Navigation
// ==========================================

window.addEventListener(
    "pagehide",
    () => {

        isLeaving = true;

        verifiedUid = null;

        clearBadge();

        lockPage();

        stopAuthListener();
    }
);

// ==========================================
// Browser Back / Forward Cache Protection
// ==========================================

window.addEventListener(
    "pageshow",
    event => {

        if (event.persisted) {

            isLeaving = true;

            verifiedUid = null;

            clearBadge();

            lockPage(
                "Refreshing administrator session..."
            );

            stopAuthListener();

            window.location.reload();
        }
    }
);

// ==========================================
// Start Authentication Guard
// ==========================================

void protectPage();
