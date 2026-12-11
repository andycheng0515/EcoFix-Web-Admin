// ==========================================
// EcoFix Official Community Issue Categories
// Must match the Backend allowedCategories.
// ==========================================

export const REPORT_CATEGORIES = Object.freeze([
    "Overflowing Dustbin",
    "Illegal Dumping",
    "Blocked Drain",
    "Water Leakage",
    "Potholes",
    "Damaged Streetlights",
    "Damaged Public Facilities",
    "Fallen Trees",
    "Overgrown Vegetation",
    "Flooding",
    "Illegal Open Burning",
    "Water Pollution",
    "Noise Pollution",
    "Other Issues"
]);

// Include all official categories and preserve
// any historical categories found in the database.

export function mergeReportCategories(existing = []) {

    const legacy = [...new Set(existing.filter(category =>
        typeof category === "string" &&
        category.trim() &&
        category !== "All" &&
        !REPORT_CATEGORIES.includes(category)
    ))].sort((a, b) => a.localeCompare(b));

    return [...REPORT_CATEGORIES, ...legacy];
}

// Include categories with zero reports without
// changing the actual report counts.

export function completeCategoryBreakdown(items) {

    const counts = new Map(
        REPORT_CATEGORIES.map(category => [category, 0])
    );

    for (const { category, count } of items) {

        counts.set(
            category,
            (counts.get(category) ?? 0) + count
        );
    }

    return [...counts]
        .map(([category, count]) => ({
            category,
            count
        }))
        .sort((a, b) =>
            b.count - a.count ||
            a.category.localeCompare(b.category)
        );
}