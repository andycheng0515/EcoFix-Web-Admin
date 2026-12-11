
(() => {
    const $ = id => document.getElementById(id);
    const form = $("exportFilters");
    const body = $("exportBody");
    const error = $("exportError");
    const summary = $("exportSummary");
    const scopeLabel = $("exportScope");
    const connection = document.querySelector(".page-heading .demo-label");
    const buttons = ["downloadCsv", "downloadPdf", "printPdf"].map($);
    const controls = [...form.querySelectorAll("input, select, button")];
    const refresh = $("refreshExport");
    const statuses = ["Pending", "In Progress", "Resolved"];
    const labels = ["Report ID", "Category", "Resident UID", "GPS coordinates", "Date (MYT)", "Status"];
    const PAGE_SIZE = 100;
    const MAX_REPORTS = 5000;
    const params = new URLSearchParams(location.search);

    let auth, api, user;
    let leaving = false;
    let busy = false;
    let ready = false;
    let reports = [];
    let rows = [];
    let loadedAt = "";
    let pdfPromise;

    // ======================================
    // Administrator Session
    // ======================================

    function current() {
        return !leaving && !!user && auth?.auth.currentUser?.uid === user.uid;
    }

    // ======================================
    // Malaysia Date and Time
    // ======================================

    function malaysiaTime(value) {
        const ms = Date.parse(value);
        if (!Number.isFinite(ms)) return "";
        return new Date(ms + 8 * 3600000)
            .toISOString()
            .slice(0, 19)
            .replace("T", " ");
    }

    // ======================================
    // Normalize Backend Report
    // ======================================

    function normalize(r) {
        if (
            !r ||
            typeof r.id !== "string" ||
            !/^[A-Za-z0-9_-]{1,128}$/.test(r.id)
        ) {
            throw new Error("Invalid report ID in server response.");
        }

        const category =
            typeof r.category === "string" && r.category.trim()
                ? r.category
                : "Other Issues";

        const displayCategory =
            category === "Other Issues" && r.customCategory
                ? `${category}: ${r.customCategory}`
                : category;

        const gps =
            Number.isFinite(r.latitude) &&
            Number.isFinite(r.longitude)
                ? `${r.latitude.toFixed(6)}, ${r.longitude.toFixed(6)}`
                : "Unavailable";

        const date = malaysiaTime(r.createdAt);

        return {
            id: r.id,
            category,
            dateKey: date.slice(0, 10),

            status:
                typeof r.status === "string" && r.status
                    ? r.status
                    : "Unknown",

            description:
                typeof r.description === "string"
                    ? r.description
                    : "",

            displayCategory,
            reporter: r.userId ?? "Unavailable",
            gps,
            date: date || "Unavailable"
        };
    }

    function cells(r) {
        return [
            r.id,
            r.displayCategory,
            r.reporter,
            r.gps,
            r.date,
            r.status
        ].map(String);
    }

    // ======================================
    // Report Filters
    // ======================================

    function filters() {
        return {
            status: $("exportStatus").value,
            category: $("exportCategory").value,
            from: $("exportFrom").value,
            to: $("exportTo").value,
            query: $("exportSearch").value.trim()
        };
    }

    function scopeText(s) {
        return `Status: ${s.status} | Category: ${s.category} | Dates (MYT): ${s.from || "Any"} to ${s.to || "Any"}${s.query ? " | Search: " + s.query : ""}`;
    }

    // ======================================
    // Loading and Export Controls
    // ======================================

    function setControls() {
        controls.forEach(el => {
            el.disabled = busy || !ready;
        });

        refresh.disabled = busy || leaving;

        buttons.forEach(el => {
            el.disabled =
                busy ||
                !ready ||
                !rows.length ||
                !current();
        });
    }

    // ======================================
    // Render Filtered Report Preview
    // ======================================

    function render() {
        const s = filters();

        const valid =
            !(s.from && s.to && s.from > s.to);

        const query = s.query.toLowerCase();

        rows = ready && valid && current()
            ? reports.filter(r =>
                (s.status === "All" || r.status === s.status) &&
                (s.category === "All" || r.category === s.category) &&
                (!s.from || (r.dateKey && r.dateKey >= s.from)) &&
                (!s.to || (r.dateKey && r.dateKey <= s.to)) &&
                (!query ||
                    [...cells(r), r.description]
                        .join(" ")
                        .toLowerCase()
                        .includes(query))
            )
            : [];

        error.textContent = valid
            ? ""
            : "From date must not be later than To date.";

        body.replaceChildren();

        for (const r of rows) {
            const tr = body.insertRow();

            cells(r).forEach(value => {
                tr.insertCell().textContent = value;
            });
        }

        if (!rows.length) {
            const td = body.insertRow().insertCell();

            td.colSpan = labels.length;
            td.className = "empty-state";

            td.textContent = !ready
                ? "Report data unavailable or loading."
                : "No matching reports.";
        }

        const count = status =>
            rows.filter(r => r.status === status).length;

        const other =
            rows.filter(r => !statuses.includes(r.status)).length;

        summary.textContent = ready
            ? `${rows.length} matching / ${reports.length} loaded | Pending: ${count("Pending")} | In Progress: ${count("In Progress")} | Resolved: ${count("Resolved")}${other ? " | Other: " + other : ""}`
            : "Report data not loaded.";

        scopeLabel.textContent =
            scopeText(s) +
            (loadedAt ? ` | Loaded: ${loadedAt} MYT` : "");

        setControls();
    }

    // ======================================
    // Real Report Categories
    // ======================================

    function updateCategories(selected) {
        const select = $("exportCategory");

        const values = api.mergeReportCategories(
            reports.map(r => r.category)
        );

        // Preserve an active filter even if
        // it has no matching records.

        if (
            selected &&
            selected !== "All" &&
            !values.includes(selected)
        ) {
            values.push(selected);
        }

        select.replaceChildren(
            new Option("All categories", "All", true, true)
        );

        values.forEach(value => {
            select.add(new Option(value, value));
        });

        select.value = selected || "All";
    }

    // ======================================
    // Reject Invalid Administrator Session
    // ======================================

    async function rejectSession() {
        if (leaving) return;

        const sameUser = current();

        leaving = true;
        ready = false;
        reports = [];
        rows = [];

        render();

        try {
            if (sameUser) await auth.logoutAdmin();
        } catch (_) {}

        location.replace("../index.html");
    }

    // ======================================
    // Load All Report Pages
    // ======================================

    async function load() {
        if (busy || leaving) return;

        busy = true;
        ready = false;
        reports = [];
        loadedAt = "";

        render();

        connection.textContent = "Loading...";

        try {
            auth = await import("./auth.js");
            api = await import("./api.js");

            user = await auth.waitForAuthReady();

            if (!current()) {
                if (!leaving) await rejectSession();
                return;
            }

            const all = [];
            const seen = new Set();

            let cursor = null;

            while (true) {
                const q = new URLSearchParams({
                    limit: String(PAGE_SIZE)
                });

                if (cursor) {
                    q.set("cursor", cursor);
                }

                const data = await api.apiRequest(
                    `/api/admin/reports?${q}`,
                    { user }
                );

                if (!current()) return;

                // Validate pagination response.

                if (
                    !Array.isArray(data.reports) ||
                    data.count !== data.reports.length ||
                    data.count > PAGE_SIZE ||
                    typeof data.hasMore !== "boolean" ||
                    (
                        data.hasMore &&
                        (
                            !data.count ||
                            data.nextCursor !== data.reports.at(-1)?.id
                        )
                    ) ||
                    (
                        !data.hasMore &&
                        data.nextCursor !== null
                    )
                ) {
                    throw new Error("Invalid report pagination response.");
                }

                for (const raw of data.reports) {
                    const r = normalize(raw);

                    if (seen.has(r.id)) {
                        throw new Error(
                            "Duplicate report detected. Refresh to try again."
                        );
                    }

                    seen.add(r.id);
                    all.push(r);
                }

                // Prevent excessive browser memory usage.

                if (
                    all.length > MAX_REPORTS ||
                    (
                        all.length === MAX_REPORTS &&
                        data.hasMore
                    )
                ) {
                    throw new Error(
                        "Export exceeds 5,000 reports. A server-side export is required."
                    );
                }

                connection.textContent =
                    `Loading ${all.length} reports...`;

                if (!data.hasMore) break;

                cursor = data.nextCursor;
            }

            reports = all;

            updateCategories(
                $("exportCategory").value ||
                params.get("category") ||
                "All"
            );

            loadedAt = malaysiaTime(
                new Date().toISOString()
            );

            ready = true;

            connection.textContent = "Live Data";

            render();

        } catch (e) {

            if (leaving) return;

            if (e?.status === 401 || e?.status === 403) {
                await rejectSession();
                return;
            }

            ready = false;
            reports = [];

            connection.textContent = "Unavailable";

            render();

            error.textContent =
                e.message ||
                "Unable to load reports. Refresh to retry.";

        } finally {

            busy = false;

            setControls();
        }
    }

    // ======================================
    // CSV Formula Injection Protection
    // ======================================

    function csvCell(value) {
        let s = String(value ?? "");

        if (
            /^[\s\uFEFF]*[=+@\-\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/u.test(s)
        ) {
            s = "'" + s;
        }

        return '"' + s.replace(/"/g, '""') + '"';
    }

    // ======================================
    // Download Local File
    // ======================================

    function saveBlob(blob, filename) {
        const url = URL.createObjectURL(blob);

        const a = document.createElement("a");

        a.href = url;
        a.download = filename;

        document.body.append(a);

        a.click();
        a.remove();

        setTimeout(
            () => URL.revokeObjectURL(url),
            1000
        );
    }

    function filename(extension) {
        return `EcoFix-Reports-${malaysiaTime(new Date().toISOString()).slice(0, 10)}.${extension}`;
    }

    // ======================================
    // Load PDF Library When Requested
    // ======================================

    function loadPdf() {
        if (window.jspdf?.jsPDF) {
            return Promise.resolve(window.jspdf.jsPDF);
        }

        if (!pdfPromise) {
            pdfPromise = new Promise((resolve, reject) => {
                const script = document.createElement("script");

                const fail = () => {
                    clearTimeout(timer);
                    script.remove();

                    reject(new Error(
                        "PDF library unavailable. Use Print / Save as PDF instead."
                    ));
                };

                const timer = setTimeout(fail, 15000);

                script.src =
                    "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js";

                script.onload = () => {
                    clearTimeout(timer);

                    if (window.jspdf?.jsPDF) {
                        resolve(window.jspdf.jsPDF);
                    } else {
                        fail();
                    }
                };

                script.onerror = fail;

                document.head.append(script);

            }).catch(e => {
                pdfPromise = null;
                throw e;
            });
        }

        return pdfPromise;
    }

    // ======================================
    // Export Filtered Reports
    // ======================================

    async function exportFile(kind) {
        if (busy || !ready || !current()) return;

        render();

        if (!rows.length) return;

        const records = rows.map(cells);
        const scope = scopeLabel.textContent;
        const totals = summary.textContent;

        busy = true;

        setControls();

        try {
            // Verify permission again before
            // creating a local file.

            await auth.verifyAdminSession(user);

            if (!current()) return;

            // ==================================
            // CSV Export
            // ==================================

            if (kind === "csv") {
                const csv = [labels, ...records]
                    .map(row => row.map(csvCell).join(","))
                    .join("\r\n");

                saveBlob(
                    new Blob(
                        ["\uFEFF", csv],
                        { type: "text/csv;charset=utf-8" }
                    ),
                    filename("csv")
                );

            // ==================================
            // Browser Print / Save as PDF
            // ==================================

            } else if (kind === "print") {

                window.print();

            // ==================================
            // PDF Export
            // ==================================

            } else {

                // Standard PDF fonts cannot reliably
                // display every language.

                if (
                    [scope, totals, ...records.flat()]
                        .some(v => /[^\u0020-\u007E]/.test(v))
                ) {
                    throw new Error(
                        "Some characters require browser fonts. Use Print / Save as PDF instead."
                    );
                }

                const JsPDF = await loadPdf();

                if (!current()) return;

                const doc = new JsPDF({
                    orientation: "landscape",
                    unit: "mm",
                    format: "a4"
                });

                const widths = [43, 55, 52, 44, 41, 34];

                const left = 14;

                let y;

                // PDF header and summary.

                function header() {
                    doc.setFillColor(18, 62, 44);

                    doc.rect(0, 0, 297, 30, "F");

                    doc.setTextColor(255, 255, 255);
                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(17);

                    doc.text(
                        "EcoFix | Community Issue Report Summary",
                        left,
                        13
                    );

                    doc.setFontSize(10);
                    doc.setFont("helvetica", "normal");

                    doc.text(
                        "Sibu, Sarawak | Internal prototype report | Malaysia time (UTC+8)",
                        left,
                        23
                    );

                    doc.setTextColor(20, 40, 30);
                    doc.setFontSize(9);

                    const lines =
                        doc.splitTextToSize(scope, 269);

                    doc.text(lines, left, 37);

                    y = 37 + lines.length * 4 + 3;

                    const totalLines =
                        doc.splitTextToSize(totals, 269);

                    doc.text(totalLines, left, y);

                    y += totalLines.length * 4 + 4;

                    if (y > 100) {
                        throw new Error(
                            "PDF filter summary is too long. Use Print / Save as PDF instead."
                        );
                    }

                    doc.setFillColor(220, 239, 227);

                    doc.rect(left, y, 269, 9, "F");

                    doc.setFont("helvetica", "bold");

                    let x = left;

                    labels.forEach((label, i) => {
                        doc.text(label, x + 2, y + 6);
                        x += widths[i];
                    });

                    y += 9;

                    doc.setFont("helvetica", "normal");
                }

                header();

                // PDF table records.

                for (const record of records) {

                    const lines = record.map(
                        (value, i) =>
                            doc.splitTextToSize(
                                value,
                                widths[i] - 4
                            )
                    );

                    const height = Math.max(
                        10,
                        ...lines.map(l => l.length * 4 + 4)
                    );

                    if (y + height > 190) {
                        doc.addPage();
                        header();
                    }

                    if (y + height > 190) {
                        throw new Error(
                            "A report row is too long for PDF. Use Print / Save as PDF instead."
                        );
                    }

                    let x = left;

                    lines.forEach((l, i) => {
                        doc.text(l, x + 2, y + 5);
                        x += widths[i];
                    });

                    y += height;

                    doc.setDrawColor(215, 227, 219);

                    doc.line(left, y, left + 269, y);
                }

                // PDF page numbering.

                const pages = doc.getNumberOfPages();

                for (let page = 1; page <= pages; page++) {
                    doc.setPage(page);

                    doc.setFontSize(8);
                    doc.setTextColor(100);

                    doc.text(
                        `Confidential | EcoFix prototype | Page ${page} of ${pages}`,
                        left,
                        201
                    );
                }

                if (current()) {
                    doc.save(filename("pdf"));
                }
            }

        } catch (e) {

            if (!current()) return;

            if (e?.status === 401 || e?.status === 403) {
                await rejectSession();
            } else {
                error.textContent =
                    e.message ||
                    "Export failed. Please try again.";
            }

        } finally {

            busy = false;

            setControls();
        }
    }

    // ======================================
    // Restore URL Filters
    // ======================================

    $("exportSearch").maxLength = 160;

    if (statuses.includes(params.get("status"))) {
        $("exportStatus").value = params.get("status");
    }

    $("exportFrom").value =
        params.get("from") || "";

    $("exportTo").value =
        params.get("to") || "";

    $("exportSearch").value =
        (params.get("q") || "").slice(0, 160);

    if (params.get("category")) {
        $("exportCategory").add(
            new Option(
                params.get("category"),
                params.get("category")
            )
        );

        $("exportCategory").value =
            params.get("category");
    }

    // ======================================
    // Event Listeners
    // ======================================

    form.addEventListener("input", render);

    form.addEventListener(
        "submit",
        e => e.preventDefault()
    );

    form.addEventListener(
        "reset",
        () => setTimeout(render, 0)
    );

    refresh.addEventListener(
        "click",
        () => void load()
    );

    $("downloadCsv").addEventListener(
        "click",
        () => void exportFile("csv")
    );

    $("downloadPdf").addEventListener(
        "click",
        () => void exportFile("pdf")
    );

    $("printPdf").addEventListener(
        "click",
        () => void exportFile("print")
    );

    // ======================================
    // Clear Data When Leaving Page
    // ======================================

    window.addEventListener("pagehide", () => {
        leaving = true;
        ready = false;
        reports = [];
        rows = [];

        render();
    });

    // ======================================
    // Initial Report Loading
    // ======================================

    void load();

})();
