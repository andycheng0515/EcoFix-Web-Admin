
// ==========================================
// EcoFix Administrator Report Management
// Real Backend & Status Update Integration
// ==========================================

(() => {
    const PAGE_SIZE = 25;

    const STATUSES = [
        "Pending",
        "In Progress",
        "Resolved"
    ];

    const STATUS_CLASSES = {
        "Pending": "status-pending",
        "In Progress": "status-progress",
        "Resolved": "status-resolved"
    };

    const get = id => document.getElementById(id);

    const searchInput = get("searchReport");
    const statusFilter = get("statusFilter");
    const categoryFilter = get("categoryFilter");
    const dateFilter = get("dateFilter");

    const reportsBody = get("reportsBody");
    const reportDialog = get("reportDialog");

    const refreshButton = get("refreshReports");
    const loadMoreButton = get("loadMore");

    const reportPhoto = get("reportPhoto");
    const photoMessage = get("photoMessage");

    let authService = null;
    let apiService = null;
    let config = null;

    let statistics = null;
    let reports = [];
    let categories = [];

    let nextCursor = null;
    let hasMore = false;
    let usedCursors = new Set();

    let isLoading = false;
    let isLeaving = false;

    let requestVersion = 0;
    let detailVersion = 0;

    let activeReportId = null;
    let currentReportStatus = null;
    let isSavingStatus = false;
    let sessionUid = null;

    let unsubscribe = null;
    let imageController = null;
    let photoObjectUrl = null;

    let toastTimer = null;
    let deepLinkHandled = false;

    // ======================================
    // Helpers
    // ======================================

    function setText(id, value) {
        get(id).textContent = value;
    }

    function isCount(value) {
        return Number.isSafeInteger(value) && value >= 0;
    }

    function isValidId(value) {
        return typeof value === "string" &&
            /^[A-Za-z0-9_-]{1,128}$/.test(value);
    }

    function formatDate(value, includeTime = false) {
        if (!value) {
            return "—";
        }

        const date = new Date(value);

        if (!Number.isFinite(date.getTime())) {
            return "—";
        }

        const options = {
            day: "2-digit",
            month: "short",
            year: "numeric",
            timeZone: "Asia/Kuala_Lumpur"
        };

        if (includeTime) {
            options.hour = "2-digit";
            options.minute = "2-digit";
            options.hour12 = false;
        }

        return date.toLocaleString("en-GB", options);
    }

    function malaysiaDateKey(value) {
        if (!value) {
            return "";
        }

        const date = new Date(value);

        if (!Number.isFinite(date.getTime())) {
            return "";
        }

        const parts = new Intl.DateTimeFormat(
            "en-GB",
            {
                timeZone: "Asia/Kuala_Lumpur",
                year: "numeric",
                month: "2-digit",
                day: "2-digit"
            }
        ).formatToParts(date);

        const values = Object.fromEntries(
            parts.map(part => [part.type, part.value])
        );

        return `${values.year}-${values.month}-${values.day}`;
    }

    function hasValidLocation(report) {
        return (
            Number.isFinite(report.latitude) &&
            Number.isFinite(report.longitude) &&
            Math.abs(report.latitude) <= 90 &&
            Math.abs(report.longitude) <= 180
        );
    }

    function formatLocation(report) {
        if (!hasValidLocation(report)) {
            return "Location unavailable";
        }

        return (
            `${report.latitude.toFixed(5)}, ` +
            `${report.longitude.toFixed(5)}`
        );
    }

    function formatCategory(report) {
        if (
            report.category === "Other Issues" &&
            report.customCategory
        ) {
            return `Other Issues: ${report.customCategory}`;
        }

        return report.category || "Unknown";
    }

    function getStatusClass(status) {
        return Object.hasOwn(STATUS_CLASSES, status)
            ? STATUS_CLASSES[status]
            : "";
    }

    // ======================================
    // Messages
    // ======================================

    function showToast(message) {
        const toast = get("toast");

        toast.textContent = message;
        toast.classList.add("show");

        clearTimeout(toastTimer);

        toastTimer = setTimeout(() => {
            toast.classList.remove("show");
        }, 3500);
    }

    function showMessage(message, error = false) {
        const element = get("reportsMessage");

        element.textContent = message;

        element.style.borderLeftColor = error
            ? "#d97757"
            : "var(--accent)";
    }

    function showTableMessage(message) {
        reportsBody.replaceChildren();

        const row = reportsBody.insertRow();
        const cell = row.insertCell();

        cell.colSpan = 7;
        cell.className = "empty-state";
        cell.textContent = message;
    }

    // ======================================
    // Authentication & Session Protection
    // ======================================

    function isSameUser(uid) {
        return (
            !isLeaving &&
            uid !== null &&
            sessionUid === uid &&
            authService?.auth.currentUser?.uid === uid
        );
    }

    function isCurrentRequest(uid, version) {
        return (
            isSameUser(uid) &&
            requestVersion === version
        );
    }

    function isCurrentDetail(uid, version, id) {
        return (
            isSameUser(uid) &&
            detailVersion === version &&
            activeReportId === id &&
            reportDialog.open
        );
    }

    function stopAuthListener() {
        if (unsubscribe) {
            unsubscribe();
            unsubscribe = null;
        }
    }

    async function initializeServices() {
        if (!authService || !apiService || !config) {
            [
                authService,
                apiService,
                config
            ] = await Promise.all([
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
                ),
                import(
                    new URL(
                        "../js/firebase-config.js",
                        window.location.href
                    ).href
                )
            ]);
        }

        const user = await authService.waitForAuthReady();

        if (isLeaving) {
            return null;
        }

        if (!user) {
            await endSession(null);
            return null;
        }

        if (
            sessionUid !== null &&
            sessionUid !== user.uid
        ) {
            await endSession(sessionUid);
            return null;
        }

        sessionUid = user.uid;

        if (!unsubscribe) {
            unsubscribe = authService.observeAuthState(
                currentUser => {
                    if (
                        !isLeaving &&
                        currentUser?.uid !== sessionUid
                    ) {
                        endSession(sessionUid);
                    }
                }
            );
        }

        return user;
    }

    async function endSession(uid) {
        if (isLeaving) {
            return;
        }

        isLeaving = true;
        requestVersion++;

        stopAuthListener();
        closeReport();

        clearReports("Administrator session expired.");

        document.documentElement.dataset.adminReady = "false";

        const statusBox = get("ecofix-auth-status");

        if (statusBox) {
            statusBox.textContent = "Returning to login page...";
        }

        try {
            if (
                uid &&
                authService?.auth.currentUser?.uid === uid
            ) {
                await authService.logoutAdmin();
            }
        } catch (error) {
            console.error("Session cleanup failed.");
        } finally {
            window.location.replace("../index.html");
        }
    }

    // ======================================
    // Loading State
    // ======================================

    function updateControls() {
        refreshButton.disabled =
            isLoading || isLeaving || isSavingStatus;

        refreshButton.textContent =
            isLoading ? "Loading..." : "Refresh";

        loadMoreButton.hidden = !hasMore;

        loadMoreButton.disabled =
            isLoading || isLeaving ||
            isSavingStatus || !hasMore;

        loadMoreButton.textContent =
            isLoading ? "Loading..." : "Load More";

        get("reportsContent").setAttribute(
            "aria-busy",
            String(isLoading)
        );

        document.querySelectorAll(
            ".stat-card[data-status]"
        ).forEach(card => {
            card.disabled =
                statistics === null || isLeaving;

            const selected =
                card.dataset.status === statusFilter.value;

            card.classList.toggle("selected", selected);

            card.setAttribute(
                "aria-pressed",
                String(selected)
            );
        });

        updateStatusControls();
    }

    function setLoading(value) {
        isLoading = value;
        updateControls();
    }

    function clearReports(message) {
        statistics = null;
        reports = [];
        categories = [];

        nextCursor = null;
        hasMore = false;
        usedCursors = new Set();

        [
            "totalCount",
            "pendingCount",
            "progressCount",
            "resolvedCount"
        ].forEach(id => {
            setText(id, "—");
        });

        setText("reportCount", message);
        setText("paginationMessage", message);

        showTableMessage(message);
        updateControls();
    }

    // ======================================
    // API Response Validation
    // ======================================

    function validateStatistics(data) {
        const stats = data?.statistics;

        if (
            !stats ||
            !isCount(stats.totalReports) ||
            !isCount(stats.pending) ||
            !isCount(stats.inProgress) ||
            !isCount(stats.resolved) ||
            !isCount(stats.otherStatus)
        ) {
            throw new Error("Invalid report statistics.");
        }

        if (
            stats.pending +
            stats.inProgress +
            stats.resolved +
            stats.otherStatus !== stats.totalReports
        ) {
            throw new Error("Inconsistent report statistics.");
        }

        if (
            !Array.isArray(data.categoryBreakdown) ||
            !data.categoryBreakdown.every(item =>
                typeof item?.category === "string" &&
                isCount(item.count)
            )
        ) {
            throw new Error("Invalid report category data.");
        }
    }

    function validateReport(report) {
        if (
            !report ||
            !isValidId(report.id) ||
            typeof report.category !== "string" ||
            typeof report.hasImage !== "boolean"
        ) {
            throw new Error("Invalid report data.");
        }
    }

    function validatePage(data) {
        if (
            !Array.isArray(data?.reports) ||
            data.count !== data.reports.length ||
            data.reports.length > PAGE_SIZE ||
            typeof data.hasMore !== "boolean"
        ) {
            throw new Error("Invalid report list response.");
        }

        data.reports.forEach(validateReport);

        if (
            data.hasMore &&
            (
                data.reports.length === 0 ||
                !isValidId(data.nextCursor) ||
                usedCursors.has(data.nextCursor)
            )
        ) {
            throw new Error("Invalid pagination cursor.");
        }

        if (
            !data.hasMore &&
            data.nextCursor !== null
        ) {
            throw new Error("Invalid final pagination response.");
        }
    }

    // ======================================
    // Report Statistics
    // ======================================

    function renderStatistics() {
        if (!statistics) {
            return;
        }

        setText("totalCount", statistics.totalReports);
        setText("pendingCount", statistics.pending);
        setText("progressCount", statistics.inProgress);
        setText("resolvedCount", statistics.resolved);
    }

    // ======================================
    // Category Filters
    // ======================================

    function renderCategories() {
        const previousValue = categoryFilter.value;

        const allCategories = apiService.mergeReportCategories([
            ...categories,
            ...reports.map(report => report.category)
        ]);

        categoryFilter.replaceChildren();

        const allOption = document.createElement("option");

        allOption.value = "All";
        allOption.textContent = "All categories";

        categoryFilter.appendChild(allOption);

        allCategories.forEach(category => {
            const option = document.createElement("option");

            option.value = category;
            option.textContent = category;

            categoryFilter.appendChild(option);
        });

        categoryFilter.value =
            allCategories.includes(previousValue)
                ? previousValue
                : "All";
    }

    function getFilteredReports() {
        const search = searchInput.value.trim().toLowerCase();
        const status = statusFilter.value;
        const category = categoryFilter.value;
        const date = dateFilter.value;

        return reports.filter(report => {
            const searchableText = [
                report.id,
                report.userId,
                report.category,
                report.customCategory,
                report.description,
                report.status,
                formatLocation(report)
            ].join(" ").toLowerCase();

            const matchesSearch =
                searchableText.includes(search);

            const matchesStatus =
                status === "All" || report.status === status;

            const matchesCategory =
                category === "All" || report.category === category;

            const matchesDate =
                !date ||
                malaysiaDateKey(report.createdAt) === date;

            return (
                matchesSearch &&
                matchesStatus &&
                matchesCategory &&
                matchesDate
            );
        });
    }

    // ======================================
    // Render Report Table
    // ======================================

    function renderReports() {
        updateControls();

        if (!statistics) {
            return;
        }

        const filteredReports = getFilteredReports();

        reportsBody.replaceChildren();

        setText(
            "reportCount",
            `${filteredReports.length} matching report(s) ` +
            `from ${reports.length} loaded`
        );

        setText(
            "paginationMessage",
            `${reports.length} report(s) loaded` +
            (
                hasMore
                    ? " — more reports available."
                    : " — no more pages."
            )
        );

        if (filteredReports.length === 0) {
            showTableMessage(
                hasMore
                    ? "No matching loaded reports. " +
                      "Load more reports to continue searching."
                    : "No matching reports found."
            );

            return;
        }

        filteredReports.forEach(report => {
            const row = reportsBody.insertRow();

            const values = [
                report.id,
                formatCategory(report),
                report.userId || "Unknown",
                formatLocation(report),
                formatDate(report.createdAt)
            ];

            values.forEach((value, index) => {
                const cell = row.insertCell();

                cell.textContent = value;

                if (index === 0) {
                    cell.className = "report-id";
                }

                if (index === 0 || index === 2) {
                    cell.title = String(value);
                }
            });

            const statusCell = row.insertCell();
            const statusBadge = document.createElement("span");

            const status = report.status || "Unknown";

            statusBadge.className =
                `status-badge ${getStatusClass(status)}`;

            statusBadge.textContent = status;

            statusCell.appendChild(statusBadge);

            const actionCell = row.insertCell();
            const viewButton = document.createElement("button");

            viewButton.type = "button";
            viewButton.className = "view-button";
            viewButton.textContent = "View";

            viewButton.addEventListener(
                "click",
                () => openReport(report.id)
            );

            actionCell.appendChild(viewButton);
        });
    }

    // ======================================
    // Load Live Reports
    // ======================================

    async function loadReports(
        reset = true,
        keepDetail = false
    ) {
        if (
            isLoading ||
            isLeaving ||
            (isSavingStatus && !keepDetail)
        ) {
            return false;
        }

        if (!reset && (!hasMore || !nextCursor)) {
            return;
        }

        const version = ++requestVersion;

        let uid = null;

        setLoading(true);

        if (reset) {
            if (!keepDetail) {
                closeReport();
            }

            clearReports("Loading reports...");

            setText("connectionLabel", "Loading");

            showMessage("Connecting to EcoFix Backend...");
        } else {
            showMessage("Loading more reports...");
        }

        try {
            const user = await initializeServices();

            if (!user || isLeaving) {
                return;
            }

            uid = user.uid;

            const params = new URLSearchParams({
                limit: String(PAGE_SIZE)
            });

            if (!reset) {
                params.set("cursor", nextCursor);
            }

            let dashboardData = null;
            let pageData = null;

            if (reset) {
                [
                    dashboardData,
                    pageData
                ] = await Promise.all([
                    apiService.apiRequest(
                        "/api/admin/dashboard/stats",
                        { user }
                    ),
                    apiService.apiRequest(
                        `/api/admin/reports?${params}`,
                        { user }
                    )
                ]);
            } else {
                pageData = await apiService.apiRequest(
                    `/api/admin/reports?${params}`,
                    { user }
                );
            }

            if (!isCurrentRequest(uid, version)) {
                return;
            }

            validatePage(pageData);

            if (reset) {
                validateStatistics(dashboardData);

                statistics = dashboardData.statistics;

                categories = dashboardData.categoryBreakdown
                    .map(item => item.category);
            }

            const existingIds = new Set(
                reports.map(report => report.id)
            );

            pageData.reports.forEach(report => {
                if (!existingIds.has(report.id)) {
                    reports.push(report);
                    existingIds.add(report.id);
                }
            });

            hasMore = pageData.hasMore;
            nextCursor = pageData.nextCursor;

            if (nextCursor) {
                usedCursors.add(nextCursor);
            }

            renderStatistics();
            renderCategories();
            renderReports();

            setText("connectionLabel", "Live Data");

            showMessage(
                "Connected to EcoFix Backend. " +
                `${reports.length} report(s) loaded.`
            );

            // Support links to specific report details.

            if (reset && !deepLinkHandled) {
                deepLinkHandled = true;

                const reportId = new URLSearchParams(
                    window.location.search
                ).get("id");

                if (isValidId(reportId)) {
                    openReport(reportId);
                }
            }

            return true;

        } catch (error) {
            if (
                isLeaving ||
                requestVersion !== version
            ) {
                return;
            }

            if (uid && !isSameUser(uid)) {
                return;
            }

            if (
                error.status === 401 ||
                error.status === 403
            ) {
                await endSession(uid);
                return;
            }

            if (reset) {
                clearReports("Unable to load reports.");

                setText("connectionLabel", "Unavailable");
            }

            showMessage(
                `${error.message || "Unable to load reports."} ` +
                (
                    reset
                        ? "Click Refresh to try again."
                        : "Click Load More to try again, or Refresh."
                ),
                true
            );

            return false;

        } finally {
            if (
                !isLeaving &&
                requestVersion === version
            ) {
                setLoading(false);
            }
        }
    }

    // ======================================
    // Report Progress Timeline
    // ======================================

    function renderProgress(status) {
        const timeline = get("progressTimeline");

        timeline.replaceChildren();

        const currentIndex = STATUSES.indexOf(status);

        STATUSES.forEach((item, index) => {
            const step = document.createElement("div");

            step.className =
                index <= currentIndex
                    ? "timeline-step completed"
                    : "timeline-step";

            const circle = document.createElement("span");

            circle.className = "timeline-circle";

            circle.textContent =
                index <= currentIndex
                    ? "✓"
                    : index + 1;

            const label = document.createElement("span");

            label.textContent = item;

            step.append(circle, label);

            if (index === currentIndex) {
                const current = document.createElement("span");

                current.className = "timeline-current";
                current.textContent = "Current";

                step.appendChild(current);
            }

            timeline.appendChild(step);
        });
    }

    // ======================================
    // Report Photo Cleanup
    // ======================================

    function clearPhoto(message) {
        if (imageController) {
            imageController.abort();
            imageController = null;
        }

        reportPhoto.onerror = null;
        reportPhoto.hidden = true;
        reportPhoto.removeAttribute("src");

        if (photoObjectUrl) {
            URL.revokeObjectURL(photoObjectUrl);
            photoObjectUrl = null;
        }

        photoMessage.hidden = false;
        photoMessage.textContent = message;
    }

    // ======================================
    // Reset Report Details
    // ======================================

    function resetDetails() {
        setText("detailCategory", "Loading report...");
        setText("detailId", "");

        setText(
            "detailMessage",
            "Retrieving report details..."
        );

        [
            "detailDescription",
            "detailReporter",
            "detailDate",
            "detailLocation",
            "detailCoordinates",
            "detailUpdatedAt"
        ].forEach(id => {
            setText(id, "—");
        });

        get("mapLink").hidden = true;
        get("mapLink").removeAttribute("href");

        currentReportStatus = null;

        get("newStatus").value = "";

        setStatusResult("");
        updateStatusControls();

        get("progressTimeline").replaceChildren();

        clearPhoto("Loading report evidence...");
    }

    // ======================================
    // Render Report Details
    // ======================================

    function renderReportDetails(report) {
        setText(
            "detailCategory",
            formatCategory(report)
        );

        setText(
            "detailId",
            `${report.id} · ${report.status || "Unknown"}`
        );

        setText(
            "detailDescription",
            report.description || "No description provided."
        );

        setText(
            "detailReporter",
            report.userId || "Unknown"
        );

        setText(
            "detailDate",
            formatDate(report.createdAt, true) +
            (report.createdAt ? " (MYT)" : "")
        );

        setText(
            "detailUpdatedAt",
            formatDate(report.updatedAt, true) +
            (report.updatedAt ? " (MYT)" : "")
        );

        setText(
            "detailLocation",
            hasValidLocation(report)
                ? "GPS location submitted by resident"
                : "Location unavailable"
        );

        setText(
            "detailCoordinates",
            formatLocation(report)
        );

        const mapLink = get("mapLink");

        if (hasValidLocation(report)) {
            const latitude = report.latitude;
            const longitude = report.longitude;

            mapLink.href =
                `https://www.openstreetmap.org/` +
                `?mlat=${latitude}&mlon=${longitude}` +
                `#map=16/${latitude}/${longitude}`;

            mapLink.hidden = false;
        } else {
            mapLink.hidden = true;
            mapLink.removeAttribute("href");
        }

        currentReportStatus = STATUSES.includes(report.status)
            ? report.status
            : null;

        get("newStatus").value = currentReportStatus || "";

        updateStatusControls();

        renderProgress(report.status);

        setText(
            "detailMessage",
            "Live report details · Malaysia Time"
        );
    }

    // ======================================
    // Load Protected Report Photo
    // ======================================

    async function loadReportPhoto(
        report,
        user,
        version
    ) {
        const uid = user.uid;
        const id = report.id;

        clearPhoto("Loading report photo...");

        if (!report.hasImage) {
            photoMessage.textContent =
                "No photo was uploaded for this report.";

            return;
        }

        const controller = new AbortController();

        imageController = controller;

        let timeout = null;

        try {
            const expectedPath =
                `/api/admin/reports/${encodeURIComponent(id)}/image`;

            const baseUrl = new URL(config.API_BASE_URL);

            const imageUrl = new URL(
                expectedPath,
                baseUrl
            );

            if (
                report.imageUrl !== expectedPath ||
                imageUrl.origin !== baseUrl.origin ||
                imageUrl.pathname !== expectedPath
            ) {
                throw new Error("Invalid protected image URL.");
            }

            let token;

            try {
                token = await user.getIdToken();
            } catch (error) {
                throw new apiService.ApiError(
                    "Unable to verify your session.",
                    401
                );
            }

            if (
                controller.signal.aborted ||
                !isCurrentDetail(uid, version, id)
            ) {
                return;
            }

            timeout = setTimeout(() => {
                controller.abort();
            }, config.API_TIMEOUT);

            const response = await fetch(
                imageUrl.toString(),
                {
                    method: "GET",
                    headers: {
                        "Accept":
                            "image/jpeg,image/png,image/webp",
                        "Authorization":
                            `Bearer ${token}`
                    },
                    credentials: "omit",
                    cache: "no-store",
                    redirect: "error",
                    signal: controller.signal
                }
            );

            if (!response.ok) {
                throw new apiService.ApiError(
                    `Unable to retrieve photo (${response.status}).`,
                    response.status
                );
            }

            const contentType = (
                response.headers.get("Content-Type") || ""
            )
                .split(";")[0]
                .trim()
                .toLowerCase();

            const allowedTypes = [
                "image/jpeg",
                "image/png",
                "image/webp"
            ];

            if (!allowedTypes.includes(contentType)) {
                throw new Error("Invalid image content type.");
            }

            const blob = await response.blob();

            if (blob.size === 0) {
                throw new Error("The report photo is empty.");
            }

            if (
                controller.signal.aborted ||
                !isCurrentDetail(uid, version, id)
            ) {
                return;
            }

            photoObjectUrl = URL.createObjectURL(blob);

            reportPhoto.onerror = () => {
                if (isCurrentDetail(uid, version, id)) {
                    clearPhoto(
                        "Unable to display the report photo."
                    );
                }
            };

            reportPhoto.src = photoObjectUrl;
            reportPhoto.hidden = false;
            photoMessage.hidden = true;

        } catch (error) {
            if (!isCurrentDetail(uid, version, id)) {
                return;
            }

            if (
                error.status === 401 ||
                error.status === 403
            ) {
                await endSession(uid);
                return;
            }

            if (controller.signal.aborted) {
                clearPhoto(
                    "Photo request timed out. " +
                    "Close and reopen the report to retry."
                );

                return;
            }

            if (error.status === 404) {
                clearPhoto(
                    "The uploaded photo is unavailable."
                );

                return;
            }

            clearPhoto(
                "Unable to load the report photo. " +
                "Close and reopen the report to retry."
            );

        } finally {
            clearTimeout(timeout);

            if (imageController === controller) {
                imageController = null;
            }
        }
    }

    // ======================================
    // Open Report Details
    // ======================================

    async function openReport(id) {
        if (
            isLeaving ||
            isSavingStatus ||
            !isValidId(id)
        ) {
            return;
        }

        const user = authService?.auth.currentUser;

        if (!user || !isSameUser(user.uid)) {
            await endSession(sessionUid);
            return;
        }

        const uid = user.uid;
        const version = ++detailVersion;

        activeReportId = id;

        resetDetails();

        if (!reportDialog.open) {
            reportDialog.showModal();
        }

        try {
            const data = await apiService.apiRequest(
                `/api/admin/reports/${encodeURIComponent(id)}`,
                { user }
            );

            if (!isCurrentDetail(uid, version, id)) {
                return;
            }

            const report = data.report;

            validateReport(report);

            if (report.id !== id) {
                throw new Error("Unexpected report ID.");
            }

            renderReportDetails(report);

            await loadReportPhoto(
                report,
                user,
                version
            );

        } catch (error) {
            if (!isCurrentDetail(uid, version, id)) {
                return;
            }

            if (
                error.status === 401 ||
                error.status === 403
            ) {
                await endSession(uid);
                return;
            }

            currentReportStatus = null;

            updateStatusControls();

            setText(
                "detailCategory",
                "Report unavailable"
            );

            setText(
                "detailMessage",
                error.status === 404
                    ? "Report not found."
                    : error.message ||
                      "Unable to retrieve report details."
            );

            clearPhoto("Report evidence unavailable.");

            showToast("Unable to load report details.");
        }
    }

    // ======================================
    // Close Report Details
    // ======================================

    function closeReport() {
        detailVersion++;
        activeReportId = null;

        resetDetails();

        if (reportDialog.open) {
            reportDialog.close();
        }
    }

    get("closeDialog").addEventListener(
        "click",
        () => {
            if (!isSavingStatus) {
                closeReport();
            }
        }
    );

    reportDialog.addEventListener(
        "cancel",
        event => {
            if (isSavingStatus) {
                event.preventDefault();
            }
        }
    );

    reportDialog.addEventListener(
        "close",
        () => {
            if (!reportDialog.open) {
                detailVersion++;
                activeReportId = null;

                resetDetails();
            }
        }
    );

    // ======================================
    // NEW: Report Status Update Messages
    // ======================================

    function setStatusResult(message, error = false) {
        const element = get("statusResult");

        element.textContent = message;
        element.dataset.error = String(error);
    }

    // ======================================
    // NEW: Status Dropdown & Save Controls
    // ======================================

    function updateStatusControls() {
        const select = get("newStatus");
        const saveButton = get("saveStatus");

        const currentIndex =
            STATUSES.indexOf(currentReportStatus);

        const locked =
            isSavingStatus || isLoading || isLeaving;

        const canEdit =
            currentIndex >= 0 &&
            currentIndex < STATUSES.length - 1;

        // Only allow forward status changes.

        for (const option of select.options) {
            const index = STATUSES.indexOf(option.value);

            const allowed = currentIndex < 0
                ? option.value === ""
                : index >= currentIndex;

            option.disabled = !allowed;
            option.hidden = !allowed;
        }

        if (currentIndex < 0) {
            select.value = "";
        } else if (
            STATUSES.indexOf(select.value) < currentIndex
        ) {
            select.value = currentReportStatus;
        }

        select.disabled = locked || !canEdit;

        saveButton.disabled =
            locked ||
            !canEdit ||
            STATUSES.indexOf(select.value) <= currentIndex;

        saveButton.textContent =
            isSavingStatus
                ? "Saving..."
                : "Save changes";

        get("closeDialog").disabled =
            isSavingStatus && !isLeaving;

        get("statusForm").setAttribute(
            "aria-busy",
            String(isSavingStatus)
        );

        setText(
            "statusHelp",
            currentIndex < 0
                ? "Load the report details before updating its status."
                : currentReportStatus === "Resolved"
                    ? "This report has been resolved. Its status cannot be changed."
                    : "Select a later status and save. The resident will receive an in-app notification."
        );
    }

    // ======================================
    // NEW: Refresh Details After Update
    // ======================================

    async function refreshStatusDetails(
        user,
        version,
        id
    ) {
        try {
            const data = await apiService.apiRequest(
                `/api/admin/reports/${encodeURIComponent(id)}`,
                { user }
            );

            if (!isCurrentDetail(user.uid, version, id)) {
                return false;
            }

            validateReport(data.report);

            if (data.report.id !== id) {
                throw new Error("Unexpected report ID.");
            }

            renderReportDetails(data.report);

            return true;

        } catch (error) {
            if (!isCurrentDetail(user.uid, version, id)) {
                return false;
            }

            if (
                error.status === 401 ||
                error.status === 403
            ) {
                await endSession(user.uid);
                return false;
            }

            currentReportStatus = null;

            updateStatusControls();

            setText(
                "detailMessage",
                "Latest details unavailable. Close and reopen the report to refresh."
            );

            if (error.status === 404) {
                setText("detailCategory", "Report unavailable");
                setText("detailId", id);

                clearPhoto("Report evidence unavailable.");
            }

            return false;
        }
    }

    // ======================================
    // NEW: Status Selection Event
    // ======================================

    get("newStatus").addEventListener(
        "change",
        () => {
            setStatusResult("");
            updateStatusControls();
        }
    );

    // ======================================
    // NEW: Save Report Status
    // PATCH /api/admin/reports/:id/status
    // ======================================

    get("statusForm").addEventListener(
        "submit",
        async event => {
            event.preventDefault();

            if (
                isSavingStatus ||
                isLoading ||
                isLeaving ||
                !reportDialog.open
            ) {
                return;
            }

            const id = activeReportId;
            const version = detailVersion;

            const user = authService?.auth.currentUser;

            const status = get("newStatus").value;

            const previousIndex =
                STATUSES.indexOf(currentReportStatus);

            const nextIndex =
                STATUSES.indexOf(status);

            if (!user || !isSameUser(user.uid)) {
                await endSession(sessionUid);
                return;
            }

            if (
                !isValidId(id) ||
                previousIndex < 0 ||
                nextIndex <= previousIndex
            ) {
                updateStatusControls();
                return;
            }

            // Prevent duplicate submissions.

            isSavingStatus = true;

            updateControls();

            setStatusResult("Saving report status...");

            let resultMessage = "";
            let failed = false;

            try {
                try {
                    // Send authenticated PATCH request.

                    const result = await apiService.apiRequest(
                        `/api/admin/reports/${encodeURIComponent(id)}/status`,
                        {
                            user,
                            method: "PATCH",
                            body: {
                                status
                            }
                        }
                    );

                    if (
                        !isCurrentDetail(
                            user.uid,
                            version,
                            id
                        )
                    ) {
                        return;
                    }

                    // Validate the backend response.

                    if (
                        result.reportId !== id ||
                        result.status !== status ||
                        typeof result.changed !== "boolean" ||
                        typeof result.notificationCreated !== "boolean"
                    ) {
                        throw new Error(
                            "Unexpected status update response."
                        );
                    }

                    // Show the confirmed report status.

                    currentReportStatus = result.status;

                    get("newStatus").value = result.status;

                    setText(
                        "detailId",
                        `${id} · ${result.status}`
                    );

                    setText(
                        "detailUpdatedAt",
                        "Refreshing..."
                    );

                    renderProgress(result.status);

                    updateStatusControls();

                    if (!result.changed) {
                        resultMessage =
                            "Report status is already up to date. " +
                            "No duplicate notification was created.";
                    } else if (result.notificationCreated) {
                        resultMessage =
                            "Report status updated successfully. " +
                            "Resident notification created.";
                    } else {
                        resultMessage =
                            "Report status updated successfully. " +
                            "No new notification was needed.";
                    }

                } catch (error) {
                    if (
                        !isCurrentDetail(
                            user.uid,
                            version,
                            id
                        )
                    ) {
                        return;
                    }

                    if (
                        error.status === 401 ||
                        error.status === 403
                    ) {
                        await endSession(user.uid);
                        return;
                    }

                    failed = true;

                    if (error.status === 409) {
                        resultMessage =
                            "Status change rejected: " +
                            (
                                error.message ||
                                "The report status has changed."
                            );
                    } else if (
                        error.status === 400 ||
                        error.status === 404
                    ) {
                        resultMessage =
                            error.message ||
                            "Status change rejected.";
                    } else {
                        resultMessage =
                            "Could not confirm the update: " +
                            (
                                error.message ||
                                "Request failed."
                            );
                    }
                }

                // Reload authoritative data from backend.
                // Keep the report details dialog open.

                setStatusResult(
                    resultMessage + " Refreshing live data...",
                    failed
                );

                const [
                    detailOk,
                    listOk
                ] = await Promise.all([
                    refreshStatusDetails(
                        user,
                        version,
                        id
                    ),
                    loadReports(true, true)
                ]);

                if (
                    !isCurrentDetail(
                        user.uid,
                        version,
                        id
                    )
                ) {
                    return;
                }

                if (failed && detailOk) {
                    resultMessage +=
                        ` Latest status: ${currentReportStatus || "Unknown"}.`;
                }

                if (!detailOk) {
                    resultMessage +=
                        " Close and reopen the report to refresh its details.";
                }

                if (!listOk) {
                    resultMessage +=
                        " Report list/statistics could not refresh. " +
                        "Use Refresh after closing.";
                }

                setStatusResult(
                    resultMessage,
                    failed || !detailOk || !listOk
                );

            } finally {
                isSavingStatus = false;

                if (!isLeaving) {
                    updateControls();
                }
            }
        }
    );

    // ======================================
    // Search & Filter Events
    // ======================================

    searchInput.addEventListener(
        "input",
        renderReports
    );

    statusFilter.addEventListener(
        "change",
        renderReports
    );

    categoryFilter.addEventListener(
        "change",
        renderReports
    );

    dateFilter.addEventListener(
        "change",
        renderReports
    );

    get("resetFilters").addEventListener(
        "click",
        () => {
            searchInput.value = "";
            statusFilter.value = "All";
            categoryFilter.value = "All";
            dateFilter.value = "";

            renderReports();
        }
    );

    document.querySelectorAll(
        ".stat-card[data-status]"
    ).forEach(card => {
        card.addEventListener(
            "click",
            () => {
                statusFilter.value = card.dataset.status;

                renderReports();
            }
        );
    });

    // ======================================
    // Refresh & Pagination
    // ======================================

    refreshButton.addEventListener(
        "click",
        () => loadReports(true)
    );

    loadMoreButton.addEventListener(
        "click",
        () => loadReports(false)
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

    menuToggle.addEventListener(
        "click",
        () => {
            const open = sidebar.classList.toggle("open");

            menuToggle.setAttribute(
                "aria-expanded",
                String(open)
            );
        }
    );

    document.addEventListener(
        "click",
        event => {
            if (
                !sidebar.contains(event.target) &&
                !menuToggle.contains(event.target)
            ) {
                closeSidebar();
            }
        }
    );

    document.addEventListener(
        "keydown",
        event => {
            if (event.key === "Escape") {
                closeSidebar();
            }
        }
    );

    // ======================================
    // Cleanup When Leaving Page
    // ======================================

    window.addEventListener(
        "pagehide",
        () => {
            isLeaving = true;

            requestVersion++;

            stopAuthListener();

            closeReport();

            clearReports("Report session closed.");

            clearTimeout(toastTimer);
        }
    );

    // ======================================
    // Initialize Live Reports
    // ======================================

    loadReports(true);

})();
