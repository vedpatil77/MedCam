// MedCam Authentication Controller (Powered by Firebase Authentication)

/**
 * Helper to ensure FirebaseAuthService is ready
 */
async function getAuthService() {
    let attempts = 0;
    while (!window.FirebaseAuthService && attempts < 30) {
        await new Promise(r => setTimeout(r, 50));
        attempts++;
    }
    return window.FirebaseAuthService;
}

/**
 * Handle user login with Firebase Email/Password
 */
async function login() {
    const emailInput = document.getElementById("email");
    const passwordInput = document.getElementById("password");
    if (!emailInput || !passwordInput) return;

    const email = emailInput.value.trim();
    const password = passwordInput.value.trim();

    if (!email || !password) {
        if (typeof showToast !== 'undefined') showToast("Please enter email and password", "warning");
        return;
    }

    const authService = await getAuthService();
    if (!authService) {
        if (typeof showToast !== 'undefined') showToast("Authentication service loading, please retry in a moment", "warning");
        return;
    }

    const result = await authService.logIn(email, password);

    if (result && result.success) {
        if (typeof showToast !== 'undefined') showToast("Login Successful", "success");
        setTimeout(() => {
            const isInPages = window.location.pathname.includes('/pages/');
            window.location.href = isInPages ? "../index.html" : "index.html";
        }, 1000);
    } else {
        const msg = (result && result.message) ? result.message : "Invalid email or password";
        if (typeof showToast !== 'undefined') showToast(msg, "error");
    }
}

/**
 * Handle user registration with Firebase Email/Password & Firestore profile creation
 */
async function signup() {
    const nameInput = document.getElementById("name");
    const emailInput = document.getElementById("email");
    const passwordInput = document.getElementById("password");
    const confirmPasswordInput = document.getElementById("confirmPassword");
    const roleInput = document.getElementById("role");

    const name = nameInput ? nameInput.value.trim() : "";
    const email = emailInput ? emailInput.value.trim() : "";
    const password = passwordInput ? passwordInput.value.trim() : "";
    const confirmPassword = confirmPasswordInput ? confirmPasswordInput.value.trim() : "";
    const role = roleInput ? roleInput.value : "patient";

    if (!name || !email || !password) {
        if (typeof showToast !== 'undefined') showToast("Please fill all required fields", "warning");
        return;
    }

    if (confirmPasswordInput && password !== confirmPassword) {
        if (typeof showToast !== 'undefined') showToast("Passwords do not match", "warning");
        return;
    }

    if (password.length < 6) {
        if (typeof showToast !== 'undefined') showToast("Password must be at least 6 characters long", "warning");
        return;
    }

    const authService = await getAuthService();
    if (!authService) {
        if (typeof showToast !== 'undefined') showToast("Authentication service loading, please retry in a moment", "warning");
        return;
    }

    const result = await authService.signUp(name, email, password, role);

    if (result && result.success) {
        if (typeof showToast !== 'undefined') showToast("Account Created Successfully", "success");
        setTimeout(() => {
            const isInPages = window.location.pathname.includes('/pages/');
            window.location.href = isInPages ? "../index.html" : "index.html";
        }, 1000);
    } else {
        const msg = (result && result.message) ? result.message : "Signup Failed";
        if (typeof showToast !== 'undefined') showToast(msg, "error");
    }
}

/**
 * Sign out user via Firebase Auth and clear local sessions
 */
async function logout() {
    const authService = await getAuthService();
    if (authService) {
        await authService.logOut();
    } else {
        if (window.setAuthToken) window.setAuthToken(null);
        if (window.OfflineStore) window.OfflineStore.clearAllData();
        localStorage.removeItem("user");
        localStorage.removeItem("userRole");
        localStorage.removeItem("selectedPatient");
    }

    if (typeof showToast !== 'undefined') showToast("Logged out successfully", "success");

    setTimeout(() => {
        const isInPages = window.location.pathname.includes('/pages/');
        window.location.href = isInPages ? "../index.html" : "index.html";
    }, 800);
}

/**
 * Verify authentication status on protected pages
 */
async function checkAuth() {
    const authService = await getAuthService();
    if (authService) {
        authService.onAuthStateChanged((firebaseUser, profile) => {
            if (!firebaseUser) {
                if (typeof showToast !== 'undefined') showToast("Please login first", "warning");
                setTimeout(() => {
                    const isInPages = window.location.pathname.includes('/pages/');
                    window.location.href = isInPages ? "login.html" : "pages/login.html";
                }, 1000);
            }
        });
    } else {
        const token = window.getAuthToken ? window.getAuthToken() : (sessionStorage.getItem("medproject_jwt_token") || localStorage.getItem("medproject_jwt_token"));
        if (!token) {
            if (typeof showToast !== 'undefined') showToast("Please login first", "warning");
            setTimeout(() => {
                const isInPages = window.location.pathname.includes('/pages/');
                window.location.href = isInPages ? "login.html" : "pages/login.html";
            }, 1000);
        }
    }
}
