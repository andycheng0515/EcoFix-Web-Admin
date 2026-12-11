
// ==========================================
// EcoFix Web Admin Authentication Service
// ==========================================

import {
    initializeApp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
    getAuth,
    setPersistence,
    browserSessionPersistence,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    firebaseConfig
} from "./firebase-config.js";

import {
    ApiError,
    getAdminProfile
} from "./api.js";

// ==========================================
// Initialize Firebase
// ==========================================

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);

// ==========================================
// Verify Administrator Session
// ==========================================

export async function verifyAdminSession(
    user = auth.currentUser
) {
    if (
        !user ||
        auth.currentUser?.uid !== user.uid
    ) {
        throw new ApiError(
            "Please sign in first.",
            401
        );
    }

    // Verify administrator permission
    // through the trusted Backend.

    const response = await getAdminProfile(user);

    // Prevent using a response from a
    // different or outdated login session.

    if (auth.currentUser?.uid !== user.uid) {
        throw new ApiError(
            "Your login session has changed.",
            401
        );
    }

    const adminUser = response.user;

    if (
        !adminUser ||
        adminUser.uid !== user.uid ||
        adminUser.admin !== true ||
        adminUser.role !== "admin"
    ) {
        throw new ApiError(
            "Administrator access required.",
            403
        );
    }

    return adminUser;
}

// ==========================================
// Administrator Login
// ==========================================

export async function loginAdmin(
    email,
    password
) {
    // ======================================
    // Validate Input
    // ======================================

    if (
        typeof email !== "string" ||
        !email.trim() ||
        typeof password !== "string" ||
        !password
    ) {
        throw new Error(
            "Please enter your email and password."
        );
    }

    // ======================================
    // Configure Session Persistence
    // ======================================

    await setPersistence(
        auth,
        browserSessionPersistence
    );

    // ======================================
    // Firebase Authentication
    // ======================================

    const credential =
        await signInWithEmailAndPassword(
            auth,
            email.trim(),
            password
        );

    const user = credential.user;

    try {
        // ==================================
        // Refresh Firebase ID Token
        // ==================================

        await user.getIdToken(true);

        // ==================================
        // Verify Administrator Permission
        // ==================================

        return await verifyAdminSession(user);

    } catch (error) {
        // ==================================
        // Reject Unauthorized Login
        // ==================================

        if (auth.currentUser?.uid === user.uid) {
            await signOut(auth);
        }

        throw error;
    }
}

// ==========================================
// Administrator Logout
// ==========================================

export async function logoutAdmin() {
    await signOut(auth);
}

// ==========================================
// Wait for Firebase Authentication
// ==========================================

export async function waitForAuthReady() {
    await auth.authStateReady();

    return auth.currentUser;
}

// ==========================================
// Authentication State Listener
// ==========================================

export function observeAuthState(callback) {
    return onAuthStateChanged(
        auth,
        callback
    );
}

// ==========================================
// User-Friendly Authentication Errors
// ==========================================

export function getAuthErrorMessage(error) {
    if (error instanceof ApiError) {
        if (error.status === 403) {
            return "Access denied. Administrator account required.";
        }

        if (error.status === 401) {
            return "Your login session is invalid. Please sign in again.";
        }

        if (error.status === 503) {
            return "Authentication service unavailable. Please try again.";
        }

        return error.message;
    }

    switch (error?.code) {
        case "auth/invalid-email":
            return "Please enter a valid email address.";

        case "auth/invalid-credential":
        case "auth/user-not-found":
        case "auth/wrong-password":
        case "auth/invalid-login-credentials":
            return "Incorrect email or password.";

        case "auth/user-disabled":
            return "This account has been disabled.";

        case "auth/too-many-requests":
            return "Too many login attempts. Please try again later.";

        case "auth/network-request-failed":
            return "Network error. Please check your internet connection.";

        case "auth/operation-not-allowed":
            return "Email and password login is not enabled.";

        default:
            return "Unable to sign in. Please try again.";
    }
}
