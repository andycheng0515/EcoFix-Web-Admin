
// ==========================================
// EcoFix Web Admin API Service
// ==========================================

import {
    API_BASE_URL,
    API_TIMEOUT
} from "./firebase-config.js";

// ==========================================
// API Error
// ==========================================

export class ApiError extends Error {

    constructor(message, status = 0, data = null) {

        super(message);

        this.name = "ApiError";
        this.status = status;
        this.data = data;
    }
}

// ==========================================
// General Administrator API Request
// ==========================================

export async function apiRequest(
    endpoint,
    {
        user,
        method = "GET",
        body = null
    } = {}
) {

    // Validate administrator session.

    if (!user) {

        throw new ApiError(
            "Please sign in first.",
            401
        );
    }

    // Validate API endpoint.

    const url = new URL(endpoint, API_BASE_URL);
    const baseUrl = new URL(API_BASE_URL);

    if (
        url.origin !== baseUrl.origin ||
        !url.pathname.startsWith("/api/admin/")
    ) {

        throw new ApiError(
            "Invalid administrator API endpoint."
        );
    }

    // Retrieve Firebase ID Token.

    let token;

    try {

        token = await user.getIdToken();

    } catch (error) {

        throw new ApiError(
            "Unable to verify your login session.",
            401
        );
    }

    // Prepare request headers.

    const headers = {
        "Accept": "application/json",
        "Authorization": `Bearer ${token}`
    };

    const options = {
        method,
        headers,
        credentials: "omit",
        cache: "no-store",
        redirect: "error"
    };

    if (body !== null) {

        headers["Content-Type"] =
            "application/json";

        options.body = JSON.stringify(body);
    }

    // Request timeout.

    const controller = new AbortController();

    options.signal = controller.signal;

    const timeout = setTimeout(
        () => controller.abort(),
        API_TIMEOUT
    );

    try {

        const response = await fetch(
            url.toString(),
            options
        );

        let data = null;

        try {

            data = await response.json();

        } catch (error) {

            if (controller.signal.aborted) {
                throw error;
            }
        }

        // Handle HTTP errors.

        if (!response.ok) {

            throw new ApiError(
                data?.message ||
                `Request failed (${response.status}).`,
                response.status,
                data
            );
        }

        // Validate API response.

        if (!data || data.success !== true) {

            throw new ApiError(
                data?.message ||
                "Invalid server response.",
                response.status,
                data
            );
        }

        // ==================================
        // Global Notification Badge Update
        // ==================================

        // Refresh the shared notification badge
        // after a successful report status change.

        if (
            method.toUpperCase() === "PATCH" &&
            /^\/api\/admin\/reports\/[^/]+\/status$/
                .test(url.pathname) &&
            data.changed === true
        ) {

            window.dispatchEvent(
                new Event(
                    "ecofix:admin-notifications-changed"
                )
            );
        }

        return data;

    } catch (error) {

        // Handle request timeout.

        if (controller.signal.aborted) {

            throw new ApiError(
                "Request timed out. Please try again.",
                408
            );
        }

        // Preserve API errors.

        if (error instanceof ApiError) {

            throw error;
        }

        // Handle network errors.

        throw new ApiError(
            "Unable to connect to the EcoFix Backend.",
            0
        );

    } finally {

        clearTimeout(timeout);
    }
}

// ==========================================
// Get Administrator Identity
// ==========================================

export async function getAdminProfile(user) {

    return apiRequest(
        "/api/admin/me",
        {
            user,
            method: "GET"
        }
    );
}


// Shared community issue categories.

export {
    REPORT_CATEGORIES,
    mergeReportCategories,
    completeCategoryBreakdown
} from "./report-categories.js";