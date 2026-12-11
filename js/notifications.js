
(() => {
    "use strict";

    const BASE = "/api/admin/notifications";
    const PAGE_SIZE = 30;

    const TYPES = {
        report_submitted: ["type-submitted", "+"],
        report_in_progress: ["type-progress", "↻"],
        report_resolved: ["type-resolved", "✓"]
    };

    const get = id => document.getElementById(id);

    const setText = (id, value) => {
        get(id).textContent = String(value);
    };

    const filters = document.querySelectorAll(
        "[data-notification-filter]"
    );

    const list = get("notificationList");

    let authService, apiService, sessionUid, unsubscribe;

    let notifications = [];
    let unreadCount = null;
    let nextCursor = null;
    let hasMore = false;
    let usedCursors = new Set();

    let currentFilter = "All";
    let busy = false;
    let leaving = false;
    let toastTimer;

    // ======================================
    // Session Protection
    // ======================================

    function isCurrent(user) {
        return !leaving && !!user &&
            user.uid === sessionUid &&
            authService?.auth.currentUser?.uid === sessionUid;
    }

    // ======================================
    // Messages and Toast
    // ======================================

    function showMessage(message, error = false) {
        setText("notificationMessage", message);

        get("notificationMessage").dataset.error =
            String(error);
    }

    function showToast(message) {
        setText("toast", message);

        get("toast").classList.add("show");

        clearTimeout(toastTimer);

        toastTimer = setTimeout(() => {
            get("toast").classList.remove("show");
        }, 3000);
    }

    // ======================================
    // Malaysia Time Formatting
    // ======================================

    function formatTime(value) {
        return new Date(value).toLocaleString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            timeZone: "Asia/Kuala_Lumpur",
            hour12: false
        }) + " MYT";
    }

    // ======================================
    // API Response Validation
    // ======================================

    function isCount(value) {
        return Number.isSafeInteger(value) &&
            value >= 0;
    }

    function isReportId(id) {
        return typeof id === "string" &&
            /^[A-Za-z0-9_-]{1,128}$/.test(id) &&
            !/^__.*__$/.test(id);
    }

    function validNotification(item) {
        return item &&
            Object.hasOwn(TYPES, item.type) &&
            isReportId(item.reportId) &&
            item.id === `${item.type}_${item.reportId}` &&
            typeof item.title === "string" &&
            typeof item.message === "string" &&
            typeof item.createdAt === "string" &&
            Number.isFinite(Date.parse(item.createdAt)) &&
            typeof item.isRead === "boolean";
    }

    function validatePage(data, cursor) {
        const items = data.notifications;

        if (
            !Array.isArray(items) ||
            data.count !== items.length ||
            items.length > PAGE_SIZE ||
            !items.every(validNotification) ||
            new Set(items.map(item => item.id)).size !== items.length ||
            !isCount(data.unreadCount) ||
            typeof data.hasMore !== "boolean"
        ) {
            throw new Error(
                "Invalid notification response."
            );
        }

        if (data.hasMore) {
            if (
                !items.length ||
                data.nextCursor !== items.at(-1).id ||
                data.nextCursor === cursor ||
                (cursor && usedCursors.has(data.nextCursor))
            ) {
                throw new Error(
                    "Invalid notification pagination."
                );
            }
        } else if (data.nextCursor !== null) {
            throw new Error(
                "Invalid notification cursor."
            );
        }
    }

    // ======================================
    // Enable and Disable Controls
    // ======================================

    function updateControls() {
        const ready = unreadCount !== null;

        get("refreshNotifications").disabled =
            busy || leaving || !sessionUid;

        get("markAllRead").disabled =
            busy || leaving || !ready || unreadCount === 0;

        get("loadMoreNotifications").hidden =
            !ready || !hasMore;

        get("loadMoreNotifications").disabled =
            busy || leaving || !hasMore;

        get("notificationContent").setAttribute(
            "aria-busy",
            String(busy)
        );

        filters.forEach(button => {
            button.disabled =
                busy || leaving || !ready;

            const active =
                button.dataset.notificationFilter === currentFilter;

            button.classList.toggle("active", active);
            button.classList.toggle("selected", active);

            button.setAttribute(
                "aria-pressed",
                String(active)
            );
        });

        list.querySelectorAll("button").forEach(button => {
            button.disabled =
                busy || leaving || !ready;
        });
    }

    // ======================================
    // Statistics and Notification Badges
    // ======================================

    function renderStatistics() {
        const ready = unreadCount !== null;

        setText(
            "totalNotifications",
            ready ? notifications.length : "—"
        );

        setText(
            "unreadNotifications",
            ready ? unreadCount : "—"
        );

        setText(
            "readNotifications",
            ready
                ? notifications.filter(n => n.isRead).length
                : "—"
        );

        [
            "sidebarUnreadBadge",
            "topbarUnreadBadge"
        ].forEach(id => {

            const badge = get(id);

            badge.hidden =
                !ready || unreadCount === 0;

            badge.textContent = ready
                ? (
                    unreadCount > 99
                        ? "99+"
                        : String(unreadCount)
                )
                : "";

            badge.title = ready
                ? `${unreadCount} unread notifications`
                : "";
        });
    }

    // ======================================
    // Empty and Loading States
    // ======================================

    function emptyState(title, message) {
        const box = document.createElement("div");

        box.className = "notification-empty";

        const heading = document.createElement("h3");

        heading.textContent = title;

        const paragraph = document.createElement("p");

        paragraph.textContent = message;

        box.append(heading, paragraph);

        list.replaceChildren(box);
    }

    // ======================================
    // Create Notification Card
    // ======================================

    function createItem(notification) {

        const item = document.createElement("article");

        item.className = "notification-item" +
            (notification.isRead ? "" : " unread");

        // Notification icon.

        const icon = document.createElement("div");

        const [iconClass, symbol] =
            TYPES[notification.type];

        icon.className =
            "notification-icon " + iconClass;

        icon.textContent = symbol;

        icon.setAttribute("aria-hidden", "true");

        // Notification content.

        const content = document.createElement("div");

        content.className = "notification-content";

        const title = document.createElement("h4");

        title.textContent = notification.title;

        const message = document.createElement("p");

        message.textContent = notification.message;

        const time = document.createElement("span");

        time.className = "notification-time";

        time.textContent =
            formatTime(notification.createdAt) +
            (notification.isRead ? " · Read" : " · Unread");

        const report = document.createElement("span");

        report.className = "notification-report-id";

        report.textContent =
            "Report ID: " + notification.reportId;

        // Action buttons.

        const actions = document.createElement("div");

        actions.className = "notification-actions";

        const view = document.createElement("button");

        view.type = "button";
        view.className = "secondary-button";
        view.textContent = "View report";

        view.addEventListener("click", () => {
            openReport(notification);
        });

        actions.append(view);

        // Only unread notifications have
        // a Mark as read button.

        if (!notification.isRead) {

            const read = document.createElement("button");

            read.type = "button";
            read.className = "text-button";
            read.textContent = "Mark as read";

            read.addEventListener("click", () => {
                markRead(notification);
            });

            actions.append(read);
        }

        content.append(
            title,
            message,
            time,
            report,
            actions
        );

        item.append(icon, content);

        // Unread indicator.

        if (!notification.isRead) {

            const dot = document.createElement("span");

            dot.className = "unread-dot";

            dot.setAttribute("aria-hidden", "true");

            item.append(dot);
        }

        return item;
    }

    // ======================================
    // Render Notification Page
    // ======================================

    function render() {

        renderStatistics();

        if (unreadCount === null) {

            emptyState(
                busy
                    ? "Loading notifications..."
                    : "Notifications unavailable",

                busy
                    ? "Please wait."
                    : "Select Refresh to try again."
            );

            setText(
                "notificationSummary",
                "Notification data unavailable"
            );

            setText(
                "paginationMessage",
                "No notification data loaded."
            );

        } else {

            const visible = notifications.filter(item =>
                currentFilter === "All" ||
                (
                    currentFilter === "Unread" &&
                    !item.isRead
                ) ||
                (
                    currentFilter === "Read" &&
                    item.isRead
                )
            );

            list.replaceChildren();

            if (visible.length) {

                visible.forEach(item => {
                    list.append(createItem(item));
                });

            } else {

                emptyState(
                    "No matching notifications",

                    hasMore
                        ? "Select Load more to check older notifications."
                        : "There are no notifications matching this filter."
                );
            }

            setText(
                "notificationSummary",
                `${visible.length} shown · ${notifications.length} loaded`
            );

            setText(
                "paginationMessage",

                hasMore
                    ? "More notifications are available."
                    : "All available notifications loaded."
            );
        }

        updateControls();
    }

    // ======================================
    // Clear Previous Notification Data
    // ======================================

    function clearData() {
        notifications = [];
        unreadCount = null;
        nextCursor = null;
        hasMore = false;

        usedCursors.clear();
    }

    // ======================================
    // Session Cleanup
    // ======================================

    function cleanup() {
        leaving = true;
        busy = false;

        unsubscribe?.();

        unsubscribe = null;

        clearTimeout(toastTimer);

        clearData();

        get("toast").classList.remove("show");

        render();
    }

    async function endSession(signOut) {

        if (leaving) return;

        cleanup();

        document.documentElement.dataset.adminReady =
            "false";

        try {

            if (
                signOut &&
                authService.auth.currentUser?.uid === sessionUid
            ) {
                await authService.logoutAdmin();
            }

        } catch (error) {

            console.error(
                "Session cleanup failed."
            );

        } finally {

            window.location.replace("../index.html");
        }
    }

    // ======================================
    // GET Admin Notifications
    // ======================================

    async function fetchPage(user, reset) {

        const cursor = reset ? null : nextCursor;

        const params = new URLSearchParams({
            limit: String(PAGE_SIZE)
        });

        if (cursor) {
            params.set("cursor", cursor);
        }

        const data = await apiService.apiRequest(
            `${BASE}?${params}`,
            { user }
        );

        // Ignore outdated responses.

        if (!isCurrent(user)) return false;

        validatePage(data, cursor);

        if (reset) {
            clearData();
        }

        if (cursor) {
            usedCursors.add(cursor);
        }

        // Merge pages without duplicate IDs.

        const merged = new Map(
            notifications.map(item => [
                item.id,
                item
            ])
        );

        data.notifications.forEach(item => {
            merged.set(item.id, item);
        });

        // Newest notifications first.

        notifications = [...merged.values()].sort(
            (a, b) =>
                Date.parse(b.createdAt) -
                Date.parse(a.createdAt) ||
                (
                    a.id === b.id
                        ? 0
                        : a.id > b.id
                            ? -1
                            : 1
                )
        );

        unreadCount = data.unreadCount;
        nextCursor = data.nextCursor;
        hasMore = data.hasMore;

        setText("connectionLabel", "Live Data");

        showMessage(
            "Last updated: " + formatTime(new Date())
        );

        render();

        return true;
    }

    // ======================================
    // Safe API Operation Handler
    // ======================================

    async function run(action, keepOnError = false) {

        if (busy || leaving || !sessionUid) return;

        const user = authService.auth.currentUser;

        if (!isCurrent(user)) {

            await endSession(false);

            return;
        }

        busy = true;

        updateControls();

        try {

            await action(user);

        } catch (error) {

            if (!isCurrent(user)) return;

            // Invalid or expired administrator session.

            if (
                error?.status === 401 ||
                error?.status === 403
            ) {

                await endSession(true);

                return;
            }

            // Do not display unconfirmed data.

            if (!keepOnError) {
                clearData();
            }

            setText(
                "connectionLabel",
                "Refresh needed"
            );

            showMessage(
                (error?.message || "Request failed.") +
                " Please refresh and try again.",
                true
            );

            render();

        } finally {

            if (!leaving) {

                busy = false;

                if (unreadCount === null) {
                    render();
                } else {
                    updateControls();
                }
            }
        }
    }

    // ======================================
    // Refresh and Load More
    // ======================================

    function loadNotifications(reset = true) {

        if (
            !reset &&
            (!hasMore || !nextCursor)
        ) return;

        return run(async user => {

            if (reset) {
                clearData();
            }

            setText(
                "connectionLabel",
                "Loading..."
            );

            showMessage(
                reset
                    ? "Loading notifications..."
                    : "Loading older notifications..."
            );

            render();

            await fetchPage(user, reset);

        }, !reset);
    }

    // ======================================
    // PATCH Single Notification Read Status
    // ======================================

    async function writeRead(user, notification) {

        const data = await apiService.apiRequest(

            `${BASE}/${encodeURIComponent(notification.id)}/read`,

            {
                user,
                method: "PATCH"
            }
        );

        if (!isCurrent(user)) return false;

        if (
            data.notificationId !== notification.id ||
            data.isRead !== true ||
            typeof data.changed !== "boolean"
        ) {

            throw new Error(
                "Unable to confirm read status."
            );
        }

        return true;
    }

    // ======================================
    // Refresh After Successful Update
    // ======================================

    async function refreshAfterWrite(user, message) {

        try {

            if (await fetchPage(user, true)) {
                showToast(message);
            }

        } catch (error) {

            if (
                error?.status === 401 ||
                error?.status === 403
            ) {
                throw error;
            }

            throw new Error(
                message +
                " However, the latest list could not be loaded."
            );
        }
    }

    // ======================================
    // Mark as Read
    // ======================================

    function markRead(notification) {

        return run(async user => {

            if (await writeRead(user, notification)) {

                await refreshAfterWrite(
                    user,
                    "Notification marked as read."
                );
            }
        });
    }

    // ======================================
    // Mark All as Read
    // ======================================

    function markAllRead() {

        if (
            unreadCount === null ||
            unreadCount === 0
        ) return;

        return run(async user => {

            const data = await apiService.apiRequest(
                `${BASE}/read-all`,
                {
                    user,
                    method: "PATCH"
                }
            );

            if (!isCurrent(user)) return;

            if (
                !isCount(data.updatedCount) ||
                !isCount(data.unreadCount) ||
                typeof data.complete !== "boolean" ||
                data.complete !== (data.unreadCount === 0)
            ) {

                throw new Error(
                    "Unable to confirm mark-all result."
                );
            }

            await refreshAfterWrite(
                user,

                data.complete
                    ? "All notifications marked as read."
                    : "Some unread notifications remain. You can mark all again."
            );
        });
    }

    // ======================================
    // Open Report Details
    // ======================================

    function openReport(notification) {

        return run(async user => {

            // Mark unread notification before navigation.

            if (
                !notification.isRead &&
                !await writeRead(user, notification)
            ) return;

            if (!isCurrent(user)) return;

            window.location.href =
                "reports.html?id=" +
                encodeURIComponent(notification.reportId);
        });
    }

    // ======================================
    // Notification Filters
    // ======================================

    filters.forEach(button => {

        button.addEventListener("click", () => {

            if (
                busy ||
                leaving ||
                unreadCount === null
            ) return;

            currentFilter =
                button.dataset.notificationFilter;

            render();
        });
    });

    // ======================================
    // Connect Page Buttons
    // ======================================

    get("refreshNotifications").addEventListener(
        "click",
        () => loadNotifications(true)
    );

    get("loadMoreNotifications").addEventListener(
        "click",
        () => loadNotifications(false)
    );

    get("markAllRead").addEventListener(
        "click",
        markAllRead
    );

    // ======================================
    // Responsive Sidebar
    // ======================================

    const sidebar = get("sidebar");
    const menuToggle = get("menuToggle");

    function closeSidebar() {

        sidebar.classList.remove("open");

        menuToggle.setAttribute(
            "aria-expanded",
            "false"
        );
    }

    menuToggle.addEventListener("click", () => {

        menuToggle.setAttribute(
            "aria-expanded",
            String(sidebar.classList.toggle("open"))
        );
    });

    document.addEventListener("click", event => {

        if (
            !sidebar.contains(event.target) &&
            !menuToggle.contains(event.target)
        ) {

            closeSidebar();
        }
    });

    document.addEventListener("keydown", event => {

        if (event.key === "Escape") {

            closeSidebar();
        }
    });

    // Clear sensitive page data when leaving.

    window.addEventListener(
        "pagehide",
        cleanup
    );

    // ======================================
    // Initialize Notification Page
    // ======================================

    async function initialize() {

        busy = true;

        render();

        try {

            // Load modules after authentication guard.

            [authService, apiService] =
                await Promise.all([

                    import(
                        new URL(
                            "../js/auth.js",
                            window.location.href
                        ).href
                    ),

                    import(
                        new URL(
                            "../js/api.js",
                            window.location.href
                        ).href
                    )
                ]);

            const user =
                await authService.waitForAuthReady();

            if (leaving) return;

            if (!user) {

                await endSession(false);

                return;
            }

            sessionUid = user.uid;

            // Prevent another account from seeing
            // the previous administrator's data.

            unsubscribe = authService.observeAuthState(
                current => {

                    if (current?.uid !== sessionUid) {

                        void endSession(false);
                    }
                }
            );

            busy = false;

            await loadNotifications(true);

        } catch (error) {

            if (leaving) return;

            busy = false;

            clearData();

            setText(
                "connectionLabel",
                "Unavailable"
            );

            showMessage(
                "Unable to initialize notifications. Reload this page to try again.",
                true
            );

            render();
        }
    }

    // ======================================
    // Start Page
    // ======================================

    void initialize();

})();
