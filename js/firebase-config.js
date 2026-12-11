
// ==========================================
// EcoFix Web Admin Configuration
// ==========================================

export const firebaseConfig = {
    apiKey: "AIzaSyCXqL9BDr8ru7Ll5g-AW335pBBISDbrlTU",
    authDomain: "ecofix-development.firebaseapp.com",
    projectId: "ecofix-development",
    storageBucket: "ecofix-development.firebasestorage.app",
    messagingSenderId: "378385259569",
    appId: "1:378385259569:web:1f4c69f88233291d668910"
};

// ==========================================
// Backend API Configuration
// ==========================================

// Local Backend for development
export const LOCAL_API_BASE_URL =
    "http://localhost:3000";

// Cloud Backend deployed on Render
export const CLOUD_API_BASE_URL =
    "https://ecofix-backend.onrender.com";

// Active Backend API
export const API_BASE_URL = CLOUD_API_BASE_URL;

// API request timeout
export const API_TIMEOUT = 90000;
