
// ==========================================
// EcoFix Administrator Dashboard
// Real Backend API Integration
// ==========================================

(() => {

    const PAGE_SIZE = 25;

    const statusColours = {
        "Pending": "#e4b34f",
        "In Progress": "#6e9be2",
        "Resolved": "#42a36b",
        "Other": "#92999e"
    };

    const statusClasses = {
        "Pending": "status-pending",
        "In Progress": "status-progress",
        "Resolved": "status-resolved"
    };

    let authService = null;
    let apiService = null;

    let statistics = null;
    let reports = [];
    let categoryBreakdown = [];
    let dailyActivity = [];

    let activeFilter = "All";
    let isLoading = false;
    let isLeaving = false;
    let hasMore = false;
    let requestVersion = 0;

    const get = id => document.getElementById(id);

    const refreshButton = get("refreshDashboard");
    const connectionLabel = get("connectionLabel");
    const dashboardMessage = get("dashboardMessage");

    // ======================================
    // Date Formatting
    // Malaysia Time
    // ======================================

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

        return date.toLocaleString(
            "en-GB",
            options
        );
    }

    function formatDay(value) {

        const date = new Date(
            `${value}T00:00:00Z`
        );

        return date.toLocaleDateString(
            "en-GB",
            {
                day: "numeric",
                month: "short",
                timeZone: "UTC"
            }
        );
    }

    // ======================================
    // Session Protection
    // ======================================

    function isCurrentRequest(uid, version) {

        return (
            !isLeaving &&
            requestVersion === version &&
            authService?.auth.currentUser?.uid === uid
        );
    }

    // ======================================
    // Dashboard Messages
    // ======================================

    function showMessage(message, state = "normal") {

        dashboardMessage.textContent = message;

        dashboardMessage.style.color =
            state === "error"
                ? "var(--text-primary)"
                : "var(--text-secondary)";

        dashboardMessage.style.borderLeftColor =
            state === "error"
                ? "#d97757"
                : "var(--accent)";
    }

    function setConnectionLabel(message) {

        connectionLabel.textContent = message;
    }

    function setLoading(value) {

        isLoading = value;

        refreshButton.disabled = value;

        refreshButton.textContent = value
            ? "Refreshing..."
            : "Refresh";

        get("dashboardContent").setAttribute(
            "aria-busy",
            String(value)
        );

        updateControls();
    }

    function updateControls() {

        const disabled =
            isLoading || statistics === null;

        document
            .querySelectorAll(".stat-card[data-filter]")
            .forEach(card => {
                card.disabled = disabled;

                card.setAttribute(
                    "aria-pressed",
                    String(
                        card.dataset.filter === activeFilter
                    )
                );
            });

        get("viewAll").disabled = disabled;
    }

    // ======================================
    // Clear Dashboard Data
    // ======================================

    function clearDashboard(message) {

        statistics = null;
        reports = [];
        categoryBreakdown = [];
        dailyActivity = [];
        hasMore = false;

        [
            "totalReports",
            "pendingReports",
            "progressReports",
            "resolvedReports",
            "donutTotal",
            "resolutionRate"
        ].forEach(id => {
            get(id).textContent = "—";
        });

        get("statusLegend").replaceChildren();

        get("statusChart").style.background =
            "var(--border)";

        get("statusChart").setAttribute(
            "aria-label",
            "Report statistics unavailable"
        );

        get("activityChart").replaceChildren();

        get("activityChart").setAttribute(
            "aria-label",
            "Report activity unavailable"
        );

        get("categoryChart").replaceChildren();

        get("reportSummary").textContent = message;

        showTableMessage(message);

        updateControls();
    }

    function showTableMessage(message) {

        const tableBody = get("reportsTableBody");

        tableBody.replaceChildren();

        const row = tableBody.insertRow();
        const cell = row.insertCell();

        cell.colSpan = 6;
        cell.textContent = message;
        cell.style.textAlign = "center";
    }

    // ======================================
    // Validate Backend Responses
    // ======================================

    function isCount(value) {

        return (
            Number.isSafeInteger(value) &&
            value >= 0
        );
    }

    function validateDashboardResponse(data) {

        const stats = data?.statistics;

        if (
            !stats ||
            !isCount(stats.totalReports) ||
            !isCount(stats.pending) ||
            !isCount(stats.inProgress) ||
            !isCount(stats.resolved) ||
            !isCount(stats.otherStatus) ||
            !Number.isFinite(stats.resolutionRate) ||
            stats.resolutionRate < 0 ||
            stats.resolutionRate > 100
        ) {
            throw new Error(
                "Invalid dashboard statistics."
            );
        }

        const statusTotal =
            stats.pending +
            stats.inProgress +
            stats.resolved +
            stats.otherStatus;

        if (statusTotal !== stats.totalReports) {
            throw new Error(
                "Inconsistent report statistics."
            );
        }

        if (
            !Array.isArray(data.categoryBreakdown) ||
            !data.categoryBreakdown.every(item =>
                typeof item?.category === "string" &&
                isCount(item.count)
            )
        ) {
            throw new Error(
                "Invalid report category statistics."
            );
        }

        const categoryTotal =
            data.categoryBreakdown.reduce(
                (sum, item) => sum + item.count,
                0
            );

        if (categoryTotal !== stats.totalReports) {
            throw new Error(
                "Inconsistent category statistics."
            );
        }

        if (
            !Array.isArray(data.dailyActivity) ||
            data.dailyActivity.length !== 7 ||
            !data.dailyActivity.every(item =>
                typeof item?.date === "string" &&
                /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
                Number.isFinite(
                    new Date(
                        `${item.date}T00:00:00Z`
                    ).getTime()
                ) &&
                isCount(item.count)
            )
        ) {
            throw new Error(
                "Invalid daily activity statistics."
            );
        }
    }

    function validateReportsResponse(data) {

        if (
            !Array.isArray(data?.reports) ||
            data.count !== data.reports.length ||
            data.reports.length > PAGE_SIZE ||
            typeof data.hasMore !== "boolean" ||
            !data.reports.every(report =>
                typeof report?.id === "string" &&
                report.id.length > 0 &&
                typeof report.category === "string"
            )
        ) {
            throw new Error(
                "Invalid report list response."
            );
        }
    }

    // ======================================
    // Statistics Cards
    // ======================================

    function renderStatistics() {

        get("totalReports").textContent =
            statistics.totalReports;

        get("pendingReports").textContent =
            statistics.pending;

        get("progressReports").textContent =
            statistics.inProgress;

        get("resolvedReports").textContent =
            statistics.resolved;

        get("resolutionRate").textContent =
            `${statistics.resolutionRate.toFixed(2)}%`;
    }

    // ======================================
    // Report Status Donut Chart
    // ======================================

    function renderDonutChart() {

        const chart = get("statusChart");
        const legend = get("statusLegend");

        const total = statistics.totalReports;

        get("donutTotal").textContent = total;

        const statuses = [
            {
                name: "Pending",
                count: statistics.pending
            },
            {
                name: "In Progress",
                count: statistics.inProgress
            },
            {
                name: "Resolved",
                count: statistics.resolved
            }
        ];

        if (statistics.otherStatus > 0) {

            statuses.push({
                name: "Other",
                count: statistics.otherStatus
            });
        }

        legend.replaceChildren();

        let currentPercentage = 0;

        const segments = [];

        statuses.forEach(item => {

            const percentage = total
                ? item.count / total * 100
                : 0;

            const start = currentPercentage;
            const end = start + percentage;

            const colour =
                statusColours[item.name];

            if (item.count > 0) {

                segments.push(
                    `${colour} ${start}% ${end}%`
                );
            }

            currentPercentage = end;

            const row =
                document.createElement("div");

            row.className = "legend-item";

            const dot =
                document.createElement("span");

            dot.className = "legend-dot";
            dot.style.background = colour;

            const label =
                document.createElement("span");

            label.textContent = item.name;

            const value =
                document.createElement("strong");

            value.textContent =
                `${Math.round(percentage)}%`;

            value.title =
                `${item.count} reports`;

            row.append(dot, label, value);

            legend.appendChild(row);
        });

        chart.style.background = total > 0
            ? `conic-gradient(${segments.join(",")})`
            : "var(--border)";

        chart.setAttribute(
            "aria-label",
            statuses.map(item =>
                `${item.name}: ${item.count}`
            ).join(", ")
        );
    }

    // ======================================
    // SVG Helper
    // ======================================

    function createSVG(
        tag,
        attributes,
        text = ""
    ) {

        const element =
            document.createElementNS(
                "http://www.w3.org/2000/svg",
                tag
            );

        Object.entries(attributes).forEach(
            ([key, value]) => {
                element.setAttribute(key, value);
            }
        );

        if (text !== "") {
            element.textContent = text;
        }

        return element;
    }

    // ======================================
    // Daily Report Activity Chart
    // Last Seven Days
    // ======================================

    function renderActivityChart() {

        const svg = get("activityChart");

        svg.replaceChildren();

        const labels = dailyActivity.map(
            item => formatDay(item.date)
        );

        const values = dailyActivity.map(
            item => item.count
        );

        const maxValue = Math.max(
            2,
            Math.ceil(
                Math.max(...values) / 2
            ) * 2
        );

        const left = 32;
        const right = 415;
        const top = 20;
        const bottom = 150;

        const chartWidth = right - left;
        const chartHeight = bottom - top;

        // Grid lines

        for (let i = 0; i <= 2; i++) {

            const y =
                bottom - chartHeight * i / 2;

            svg.appendChild(
                createSVG("line", {
                    x1: left,
                    y1: y,
                    x2: right,
                    y2: y,
                    stroke: "var(--border)",
                    "stroke-dasharray": "4 4"
                })
            );

            svg.appendChild(
                createSVG("text", {
                    x: 18,
                    y: y + 4,
                    fill: "var(--text-secondary)",
                    "font-size": 10,
                    "text-anchor": "middle"
                }, String(maxValue * i / 2))
            );
        }

        const points = values.map(
            (value, index) => ({

                x: left +
                    index * chartWidth / 6,

                y: bottom -
                    value / maxValue * chartHeight,

                value
            })
        );

        // Area below the line

        const areaPoints = [
            `${left},${bottom}`,
            ...points.map(
                p => `${p.x},${p.y}`
            ),
            `${right},${bottom}`
        ].join(" ");

        svg.appendChild(
            createSVG("polygon", {
                points: areaPoints,
                fill: "#42976a",
                opacity: 0.13
            })
        );

        // Main line

        svg.appendChild(
            createSVG("polyline", {
                points: points.map(
                    p => `${p.x},${p.y}`
                ).join(" "),
                fill: "none",
                stroke: "var(--accent)",
                "stroke-width": 2.5,
                "stroke-linejoin": "round"
            })
        );

        // Data points

        points.forEach((point, index) => {

            const dot = createSVG("circle", {
                cx: point.x,
                cy: point.y,
                r: 4,
                fill: "var(--surface)",
                stroke: "var(--accent)",
                "stroke-width": 2
            });

            dot.appendChild(
                createSVG(
                    "title",
                    {},
                    `${labels[index]}: ${point.value} reports`
                )
            );

            svg.appendChild(dot);

            svg.appendChild(
                createSVG("text", {
                    x: point.x,
                    y: 175,
                    fill: "var(--text-secondary)",
                    "font-size": 9,
                    "text-anchor": "middle"
                }, labels[index])
            );
        });

        svg.setAttribute(
            "aria-label",
            labels.map((label, index) =>
                `${label}: ${values[index]} reports`
            ).join(", ")
        );
    }

    // ======================================
    // Dynamic Category Chart
    // ======================================

    function renderCategoryChart() {

        const chart = get("categoryChart");

        chart.replaceChildren();

        if (categoryBreakdown.length === 0) {

            const message =
                document.createElement("p");

            message.textContent =
                "No report categories available.";

            message.style.color =
                "var(--text-secondary)";

            chart.appendChild(message);

            return;
        }

        const maxCount = Math.max(
            1,
            ...categoryBreakdown.map(
                item => item.count
            )
        );

        categoryBreakdown.forEach(item => {

            const row =
                document.createElement("div");

            row.className = "category-row";

            const name =
                document.createElement("span");

            name.textContent = item.category;

            const track =
                document.createElement("div");

            track.className = "bar-track";

            const bar =
                document.createElement("div");

            bar.className = "bar-fill";

            bar.style.width =
                `${item.count / maxCount * 100}%`;

            const count =
                document.createElement("strong");

            count.textContent = item.count;

            track.appendChild(bar);

            row.append(name, track, count);

            chart.appendChild(row);
        });
    }

    // ======================================
    // Format GPS Location
    // ======================================

    function formatLocation(report) {

        if (
            !Number.isFinite(report.latitude) ||
            !Number.isFinite(report.longitude)
        ) {
            return "Location unavailable";
        }

        return (
            `${report.latitude.toFixed(5)}, ` +
            `${report.longitude.toFixed(5)}`
        );
    }

    // ======================================
    // Recent Reports Table
    // ======================================

    function renderReports(filter = activeFilter) {

        activeFilter = filter;

        updateControls();

        const tableBody = get("reportsTableBody");

        const summary = get("reportSummary");

        tableBody.replaceChildren();

        const filteredReports = reports.filter(
            report =>
                filter === "All" ||
                report.status === filter
        );

        const filterLabel =
            filter === "All"
                ? "reports"
                : `${filter} reports`;

        summary.textContent =
            `Showing ${filteredReports.length} ${filterLabel} ` +
            `from the latest ${reports.length} reports` +
            (hasMore
                ? " — more reports exist."
                : ".");

        if (filteredReports.length === 0) {

            showTableMessage(
                "No matching recent reports."
            );

            return;
        }

        filteredReports.forEach(report => {

            const row = tableBody.insertRow();

            const category =
                report.category === "Other Issues" &&
                report.customCategory
                    ? `Other Issues: ${report.customCategory}`
                    : report.category;

            const values = [
                report.id,
                category,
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

                    cell.style.overflowWrap =
                        "anywhere";
                }
            });

            const statusCell = row.insertCell();

            const badge =
                document.createElement("span");

            const status =
                report.status || "Unknown";

            const statusClass =
                Object.hasOwn(statusClasses, status)
                    ? statusClasses[status]
                    : "";

            badge.className =
                `status-badge ${statusClass}`;

            badge.textContent = status;

            statusCell.appendChild(badge);
        });
    }

    // ======================================
    // Render Dashboard
    // ======================================

    function renderDashboard() {

        renderStatistics();
        renderDonutChart();
        renderActivityChart();
        renderCategoryChart();
        renderReports();
    }

    // ======================================
    // Handle Expired Administrator Session
    // ======================================

    async function endSession(uid) {

        isLeaving = true;

        requestVersion++;

        clearDashboard(
            "Administrator session expired."
        );

        document.documentElement.dataset.adminReady =
            "false";

        try {

            if (
                authService?.auth.currentUser?.uid
                === uid
            ) {

                await authService.logoutAdmin();
            }

        } finally {

            window.location.replace(
                "../index.html"
            );
        }
    }

    // ======================================
    // Load Real Backend Data
    // ======================================

    async function loadDashboard() {

        if (isLoading || isLeaving) {
            return;
        }

        const version = ++requestVersion;

        let uid = null;

        setLoading(true);

        clearDashboard(
            "Loading report data..."
        );

        setConnectionLabel("Loading");

        showMessage(
            "Connecting to EcoFix Backend..."
        );

        try {

            if (!authService || !apiService) {

                [authService, apiService] =
                    await Promise.all([
                        import("./auth.js"),
                        import("./api.js")
                    ]);
            }

            if (isLeaving) {
                return;
            }

            const user =
                await authService.waitForAuthReady();

            if (isLeaving) {
                return;
            }

            if (!user) {

                await endSession(null);

                return;
            }

            uid = user.uid;

            // Load statistics and recent reports
            // concurrently using the same session.

            const [
                dashboardData,
                reportsData
            ] = await Promise.all([

                apiService.apiRequest(
                    "/api/admin/dashboard/stats",
                    { user }
                ),

                apiService.apiRequest(
                    `/api/admin/reports?limit=${PAGE_SIZE}`,
                    { user }
                )
            ]);

            // Reject responses from an old session.

            if (
                !isCurrentRequest(uid, version)
            ) {
                return;
            }

            validateDashboardResponse(
                dashboardData
            );

            validateReportsResponse(
                reportsData
            );

            statistics =
                dashboardData.statistics;

            categoryBreakdown = apiService.completeCategoryBreakdown(
                dashboardData.categoryBreakdown
            );

            dailyActivity =
                dashboardData.dailyActivity;

            reports =
                reportsData.reports;

            hasMore =
                reportsData.hasMore;

            renderDashboard();

            setConnectionLabel("Live Data");

            showMessage(
                "Connected to EcoFix Backend. " +
                `Last updated: ${formatDate(
                    dashboardData.generatedAt,
                    true
                )} (MYT).`
            );

        } catch (error) {

            if (
                isLeaving ||
                requestVersion !== version
            ) {
                return;
            }

            if (
                uid &&
                authService?.auth.currentUser?.uid
                !== uid
            ) {
                return;
            }

            if (
                error.status === 401 ||
                error.status === 403
            ) {

                await endSession(uid);

                return;
            }

            clearDashboard(
                "Unable to load report data."
            );

            setConnectionLabel(
                "Unavailable"
            );

            showMessage(
                `${error.message || "Unable to load dashboard."} ` +
                "Please click Refresh to try again.",
                "error"
            );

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
    // Statistics Card Filters
    // ======================================

    document
        .querySelectorAll(".stat-card[data-filter]")
        .forEach(card => {

            card.addEventListener("click", () => {

                if (!statistics || isLoading) {
                    return;
                }

                renderReports(
                    card.dataset.filter
                );

                const reducedMotion =
                    window.matchMedia(
                        "(prefers-reduced-motion: reduce)"
                    ).matches;

                get("recentReportsSection")
                    .scrollIntoView({
                        behavior: reducedMotion
                            ? "auto"
                            : "smooth"
                    });
            });
        });

    get("viewAll").addEventListener(
        "click",
        () => {

            if (statistics && !isLoading) {

                renderReports("All");
            }
        }
    );

    refreshButton.addEventListener(
        "click",
        loadDashboard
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

            const isOpen =
                sidebar.classList.toggle("open");

            menuToggle.setAttribute(
                "aria-expanded",
                String(isOpen)
            );
        }
    );

    document.addEventListener(
        "click",
        event => {

            if (
                sidebar.classList.contains("open") &&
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
    // Prevent Outdated Responses After Leaving
    // ======================================

    window.addEventListener(
        "pagehide",
        () => {

            isLeaving = true;

            requestVersion++;

            clearDashboard(
                "Dashboard session closed."
            );
        }
    );

    // ======================================
    // Initialise Dashboard
    // ======================================

    loadDashboard();

})();
