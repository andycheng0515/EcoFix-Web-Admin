
// =========================================
// ECOFIX SHARED MOCK DATA
// =========================================

const EcoFixData = (() => {

    const STORAGE_KEY = "ecofix-admin-data-v1";

    // =========================================
    // INITIAL REPORT DATA
    // =========================================

    const initialReports = [
        {
            id: "ECO-001",
            category: "Blocked Drain",
            reporter: "Timothy",
            location: "Sibu Town",
            latitude: 2.29000,
            longitude: 111.83000,
            date: "2026-12-05",
            status: "Pending",
            description: "A blocked drain near a walkway.",
            image: null
        },
        {
            id: "ECO-002",
            category: "Illegal Dumping",
            reporter: "Alex",
            location: "Rejang Park",
            latitude: 2.30000,
            longitude: 111.84000,
            date: "2026-12-03",
            status: "In Progress",
            description: "Rubbish left beside a roadside.",
            image: null
        },
        {
            id: "ECO-003",
            category: "Overflowing Dustbin",
            reporter: "Sarah",
            location: "Sibu Town",
            latitude: 2.28000,
            longitude: 111.82000,
            date: "2026-11-30",
            status: "Resolved",
            description: "A public dustbin has overflowed.",
            image: null
        },
        {
            id: "ECO-004",
            category: "Water Leakage",
            reporter: "Daniel",
            location: "Sibu Jaya",
            latitude: 2.27000,
            longitude: 111.96000,
            date: "2026-12-06",
            status: "Pending",
            description: "Water leaking near a public walkway.",
            image: null
        },
        {
            id: "ECO-005",
            category: "Littering",
            reporter: "Michelle",
            location: "Sibu Town",
            latitude: 2.29500,
            longitude: 111.83500,
            date: "2026-12-06",
            status: "Resolved",
            description: "Litter scattered around a public area.",
            image: null
        }
    ];

    const statuses = [
        "Pending",
        "In Progress",
        "Resolved"
    ];

    const categories = [
        "Blocked Drain",
        "Illegal Dumping",
        "Overflowing Dustbin",
        "Water Leakage",
        "Littering"
    ];


    // =========================================
    // LOCAL STORAGE
    // =========================================

    function loadData() {

        const saved = localStorage.getItem(STORAGE_KEY);

        if (saved) {

            const data = JSON.parse(saved);

            if (
                Array.isArray(data.reports) &&
                Array.isArray(data.notifications)
            ) {
                return data;
            }

            throw new Error("Invalid saved EcoFix data.");

        }

        return {
            reports: structuredClone(initialReports),
            notifications: []
        };

    }

    function saveData(data) {

        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(data)
        );

    }


    // =========================================
    // REPORT MANAGEMENT
    // =========================================

    function getReports() {

        return loadData().reports;

    }

    function getReportById(id) {

        return getReports().find(
            report => report.id === id
        );

    }


    // =========================================
    // UPDATE REPORT STATUS
    // =========================================

    function updateReportStatus(id, newStatus) {

        if (!statuses.includes(newStatus)) {

            throw new Error("Invalid report status.");

        }

        const data = loadData();

        const report = data.reports.find(
            item => item.id === id
        );

        if (!report) {

            throw new Error("Report not found.");

        }

        const oldStatus = report.status;

        if (oldStatus === newStatus) {

            return report;

        }

        report.status = newStatus;

        report.updatedAt =
            new Date().toISOString();


        // Generate notification automatically

        data.notifications.unshift({

            id: crypto.randomUUID(),

            type: "status_update",

            title: "Report status updated",

            message:
                `${report.id}: ${oldStatus} → ${newStatus}`,

            reportId: report.id,

            createdAt: new Date().toISOString(),

            read: false

        });

        saveData(data);

        return report;

    }


    // =========================================
    // NOTIFICATION MANAGEMENT
    // =========================================

    function getNotifications() {

        return loadData().notifications;

    }


    // Mark one notification as read

    function markNotificationRead(id) {

        const data = loadData();

        const notification =
            data.notifications.find(
                item => item.id === id
            );

        if (!notification) {

            throw new Error(
                "Notification not found."
            );

        }

        notification.read = true;

        saveData(data);

    }


    // Mark all notifications as read

    function markAllNotificationsRead() {

        const data = loadData();

        data.notifications.forEach(notification => {

            notification.read = true;

        });

        saveData(data);

    }


    // Get unread notification count

    function getUnreadCount() {

        return getNotifications().filter(
            notification => !notification.read
        ).length;

    }


    // =========================================
    // PUBLIC FUNCTIONS
    // =========================================

    return {

        getReports,

        getReportById,

        updateReportStatus,

        getNotifications,

        markNotificationRead,

        markAllNotificationsRead,

        getUnreadCount,

        statuses,

        categories

    };

})();
