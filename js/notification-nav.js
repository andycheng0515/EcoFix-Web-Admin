
// ==========================================
// EcoFix Shared Navigation
// Real administrator profiles are managed
// by profile.js.
// ==========================================

(() => {

    const routes = {
        "Dashboard": "dashboard.html",
        "Manage Reports": "reports.html",
        "Manage Facilities": "facilities.html",
        "Notifications": "notifications.html",
        "Export Reports": "export.html",
        "Admin Profile": "profile.html"
    };

    document.querySelectorAll("[data-planned]")
        .forEach(el => {

            const label = el.dataset.planned;

            const route = routes[label];

            if (!route) return;

            el.removeAttribute("data-planned");

            if (label === "Notifications") {

                el.setAttribute(
                    "data-notifications-link",
                    ""
                );
            }

            el.addEventListener("click", event => {

                event.preventDefault();

                let destination = route;

                if (
                    label === "Export Reports" &&
                    !el.classList.contains("nav-item") &&
                    document.getElementById("statusFilter")
                ) {

                    const q = new URLSearchParams();

                    [
                        ["statusFilter", "status"],
                        ["categoryFilter", "category"],
                        ["dateFilter", "from"],
                        ["dateFilter", "to"],
                        ["searchReport", "q"]

                    ].forEach(([id, key]) => {

                        const value =
                            document.getElementById(id)?.value;

                        if (value) {

                            q.set(key, value);
                        }
                    });

                    destination += "?" + q.toString();
                }

                window.location.href = destination;
            });
        });

})();
