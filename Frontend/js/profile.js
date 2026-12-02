// MedCam Comprehensive Profile Page Controller
let currentUser = null;

function getCurrentUser() {
    if (window.OfflineStore && window.OfflineStore.getUser()) {
        return window.OfflineStore.getUser();
    }
    try {
        const u = localStorage.getItem('user') || localStorage.getItem('medproject_user');
        return u ? JSON.parse(u) : null;
    } catch (e) {
        return null;
    }
}

async function loadProfile() {
    const token = window.getAuthToken ? window.getAuthToken() : (sessionStorage.getItem("medproject_jwt_token") || localStorage.getItem("medproject_jwt_token"));
    let localUser = getCurrentUser();

    if (!token && !localUser) {
        window.location.href = "login.html";
        return;
    }

    // Populate immediately from local cache if available for instant responsiveness
    if (localUser) {
        currentUser = localUser;
        renderProfileUI(localUser);
    }

    const userId = localUser ? (localUser.id || localUser._id) : null;
    if (!userId) {
        return;
    }

    // Fetch fresh profile from backend
    try {
        const response = await getUserProfile(userId);
        if (response && response.success && response.user) {
            currentUser = response.user;
            if (window.OfflineStore) {
                window.OfflineStore.saveUser(currentUser);
            }
            localStorage.setItem('user', JSON.stringify(currentUser));
            if (currentUser.role) {
                localStorage.setItem('userRole', currentUser.role);
            }
            renderProfileUI(currentUser);
        }
    } catch (err) {
        console.warn("Could not load fresh profile from API, using cached data:", err);
    }
}

function renderProfileUI(user) {
    if (!user) return;

    // Elements
    const nameEl = document.getElementById('profile-name');
    const emailEl = document.getElementById('profile-email');
    const roleBadgeEl = document.getElementById('profile-role-badge');
    const avatarInitialsEl = document.getElementById('avatar-initials');
    const medicalEl = document.getElementById('medical-conditions');
    const emergencyContactEl = document.getElementById('emergency-contact');
    const emergencyPhoneCallBtn = document.getElementById('emergency-call-btn');
    const caretakerStatusEl = document.getElementById('caretaker-status-text');

    if (nameEl) nameEl.textContent = user.name || 'User';
    if (emailEl) emailEl.textContent = user.email || 'No email provided';

    // Role badge
    if (roleBadgeEl) {
        const role = (user.role || 'patient').toUpperCase();
        roleBadgeEl.textContent = role;
        if (role === 'CARETAKER') {
            roleBadgeEl.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-200 dark:border-purple-800';
        } else {
            roleBadgeEl.className = 'px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800';
        }
    }

    // Avatar initials
    if (avatarInitialsEl) {
        const initials = (user.name || 'U')
            .split(' ')
            .map(n => n[0])
            .slice(0, 2)
            .join('')
            .toUpperCase();
        avatarInitialsEl.textContent = initials;
    }

    // Medical conditions
    if (medicalEl) {
        medicalEl.textContent = user.medicalConditions && user.medicalConditions.trim() !== '' 
            ? user.medicalConditions 
            : 'No medical conditions specified';
    }

    // Emergency Contact
    if (emergencyContactEl) {
        if (user.emergencyContactName && user.emergencyContactPhone) {
            emergencyContactEl.textContent = `${user.emergencyContactName} (${user.emergencyContactPhone})`;
        } else if (user.emergencyContactName) {
            emergencyContactEl.textContent = user.emergencyContactName;
        } else if (user.emergencyContactPhone) {
            emergencyContactEl.textContent = user.emergencyContactPhone;
        } else {
            emergencyContactEl.textContent = 'None specified';
        }
    }

    // Emergency direct dial action
    if (emergencyPhoneCallBtn) {
        if (user.emergencyContactPhone && user.emergencyContactPhone.trim() !== '') {
            emergencyPhoneCallBtn.style.display = 'inline-flex';
            emergencyPhoneCallBtn.onclick = (e) => {
                e.stopPropagation();
                window.location.href = `tel:${user.emergencyContactPhone.trim()}`;
            };
        } else {
            emergencyPhoneCallBtn.style.display = 'none';
        }
    }

    // Caretaker status text
    if (caretakerStatusEl) {
        if (user.role === 'caretaker') {
            caretakerStatusEl.textContent = 'Authorized Caretaker (Managing assigned patients)';
        } else if (user.caretakerId) {
            caretakerStatusEl.textContent = 'Linked to Caretaker';
        } else {
            caretakerStatusEl.textContent = `Share email (${user.email}) to link with a caretaker`;
        }
    }
}

function openEditModal() {
    const user = currentUser || getCurrentUser();
    if (!user) return;

    const nameInput = document.getElementById('edit-name');
    const medicalInput = document.getElementById('edit-medical');
    const emergencyNameInput = document.getElementById('edit-emergency-name');
    const emergencyPhoneInput = document.getElementById('edit-emergency-phone');

    if (nameInput) nameInput.value = user.name || '';
    if (medicalInput) medicalInput.value = user.medicalConditions || '';
    if (emergencyNameInput) emergencyNameInput.value = user.emergencyContactName || '';
    if (emergencyPhoneInput) emergencyPhoneInput.value = user.emergencyContactPhone || '';

    const modal = document.getElementById('edit-profile-modal');
    if (modal) modal.classList.remove('hidden');
}

function closeEditModal() {
    const modal = document.getElementById('edit-profile-modal');
    if (modal) modal.classList.add('hidden');
}

async function saveProfile(e) {
    if (e) e.preventDefault();
    const user = currentUser || getCurrentUser();
    if (!user) return;

    const userId = user.id || user._id;
    const nameVal = document.getElementById('edit-name')?.value?.trim();
    const medicalVal = document.getElementById('edit-medical')?.value?.trim();
    const emergencyNameVal = document.getElementById('edit-emergency-name')?.value?.trim();
    const emergencyPhoneVal = document.getElementById('edit-emergency-phone')?.value?.trim();

    if (!nameVal) {
        if (typeof showToast !== 'undefined') showToast("Name cannot be empty", "warning");
        return;
    }

    const updateData = {
        name: nameVal,
        medicalConditions: medicalVal,
        emergencyContactName: emergencyNameVal,
        emergencyContactPhone: emergencyPhoneVal
    };

    const saveBtn = document.getElementById('btn-save-profile');
    if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';
    }

    try {
        const response = await updateProfile(userId, updateData);
        if (response && response.success && response.user) {
            currentUser = response.user;
            if (window.OfflineStore) window.OfflineStore.saveUser(currentUser);
            localStorage.setItem('user', JSON.stringify(currentUser));
            renderProfileUI(currentUser);
            closeEditModal();
            if (typeof showToast !== 'undefined') showToast("Profile updated successfully!", "success");
        } else {
            // Local offline fallback
            user.name = nameVal;
            user.medicalConditions = medicalVal;
            user.emergencyContactName = emergencyNameVal;
            user.emergencyContactPhone = emergencyPhoneVal;
            currentUser = user;
            if (window.OfflineStore) window.OfflineStore.saveUser(user);
            localStorage.setItem('user', JSON.stringify(user));
            renderProfileUI(user);
            closeEditModal();
            if (typeof showToast !== 'undefined') showToast("Profile saved locally (Offline mode)", "info");
        }
    } catch (err) {
        console.error("Save profile error:", err);
        if (typeof showToast !== 'undefined') showToast("Failed to save profile updates", "error");
    } finally {
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Save Changes';
        }
    }
}

// Password Reset workflow directly from profile
async function openPasswordReset() {
    const user = currentUser || getCurrentUser();
    if (!user || !user.email) {
        if (typeof showToast !== 'undefined') showToast("User email not found", "error");
        return;
    }

    if (confirm(`Send password reset request for ${user.email}?`)) {
        try {
            const res = await requestPasswordReset(user.email);
            if (res && res.success) {
                alert("Password reset link has been sent to your email. Please follow the instructions in the email to reset your password.");
            } else {
                if (typeof showToast !== 'undefined') showToast(res ? res.message : "Failed to request password reset", "error");
            }
        } catch (e) {
            console.error(e);
        }
    }
}

// Account Deletion
async function confirmDeleteAccount() {
    const confirmMsg = "⚠️ DANGER: Are you sure you want to permanently delete your account?\n\nAll your medication schedules, dose histories, and health records will be erased.";
    if (confirm(confirmMsg)) {
        const doubleCheck = prompt("Type 'DELETE' to confirm permanent account deletion:");
        if (doubleCheck === 'DELETE') {
            try {
                const res = await deleteUserAccount();
                if (res && res.success) {
                    alert("Account successfully deleted.");
                    if (window.setAuthToken) window.setAuthToken(null);
                    if (window.OfflineStore) window.OfflineStore.clearAllData();
                    window.location.href = "login.html";
                } else {
                    alert(res ? res.message : "Error deleting account");
                }
            } catch (err) {
                alert("Server error deleting account");
            }
        } else if (doubleCheck !== null) {
            alert("Account deletion canceled. Confirmation text did not match.");
        }
    }
}

function goBack() {
    if (window.history.length > 1) {
        window.history.back();
    } else {
        window.location.href = "dashboard.html";
    }
}

// Initializer
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadProfile);
} else {
    loadProfile();
}
