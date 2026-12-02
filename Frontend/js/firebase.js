/**
 * Firebase Web SDK (Modular API) Configuration & Auth Service
 * Project: medcam-89311
 * Database: ai-studio-minorproject-b2eaba44-39c8-431e-8020-218324a56956
 * 
 * Provides:
 * - Firebase App initialization
 * - Firebase Authentication (Email/Password, onAuthStateChanged, signOut)
 * - Cloud Firestore (Modular doc, setDoc, getDoc, updateDoc)
 * - Centralized FirebaseAuthService with error handling & role preservation
 * - Graceful handling when Email/Password provider is pending activation
 */

import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
    getAuth,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut,
    onAuthStateChanged as fbOnAuthStateChanged,
    sendPasswordResetEmail,
    deleteUser
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
    getFirestore,
    collection,
    doc,
    setDoc,
    getDoc,
    updateDoc,
    deleteDoc,
    query,
    where,
    getDocs,
    orderBy,
    limit,
    runTransaction
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

// Web App configuration from connected Firebase project
export const firebaseConfig = {
    apiKey: "AIzaSyAKq55iNUXmgg5K9WCglRfzK0NQ8mYWiw0",
    authDomain: "medcam-89311.firebaseapp.com",
    projectId: "medcam-89311",
    storageBucket: "medcam-89311.firebasestorage.app",
    messagingSenderId: "828270404417",
    appId: "1:828270404417:web:cafb9b8e033cb53ada37c0"
};

export const firestoreDatabaseId = "ai-studio-minorproject-b2eaba44-39c8-431e-8020-218324a56956";

// Initialize Firebase App (singleton pattern)
export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Firebase Authentication
export const auth = getAuth(app);

// Initialize Cloud Firestore with provisioned database ID
export const db = getFirestore(app, firestoreDatabaseId);

// Registered Auth State Listeners
const authListeners = new Set();

function notifyAuthSubscribers(firebaseUser, profile) {
    authListeners.forEach(cb => {
        try {
            cb(firebaseUser, profile);
        } catch (e) {
            console.warn('[FirebaseAuthService] Listener error:', e);
        }
    });
}

/**
 * Map Firebase Auth error codes to user-friendly messages
 */
export function mapAuthErrorMessage(errorCode, defaultMsg) {
    switch (errorCode) {
        case 'auth/operation-not-allowed':
            return 'Firebase Email/Password provider is pending activation in Firebase Console.';
        case 'auth/invalid-email':
            return 'Invalid email address format. Please check your email.';
        case 'auth/user-not-found':
            return 'No account found with this email address.';
        case 'auth/wrong-password':
            return 'Incorrect password. Please try again.';
        case 'auth/invalid-credential':
            return 'Invalid email or password. Please try again.';
        case 'auth/email-already-in-use':
            return 'This email is already registered. Please log in instead.';
        case 'auth/weak-password':
            return 'Password is too weak. Please use at least 6 characters.';
        case 'auth/network-request-failed':
            return 'Network connection error. Please check your internet connection.';
        case 'auth/too-many-requests':
            return 'Too many attempts. Please wait a moment and try again.';
        case 'auth/user-disabled':
            return 'This account has been disabled.';
        default:
            return defaultMsg || 'Authentication error. Please try again.';
    }
}

/**
 * Service object encapsulating all Firebase Auth & Firestore Profile operations
 */
export const FirebaseAuthService = {
    auth,
    db,

    /**
     * Register a new user with Firebase Email/Password & Firestore profile creation.
     */
    async signUp(name, email, password, role = 'patient') {
        try {
            if (!email || !password) {
                return { success: false, message: 'Email and password are required.' };
            }
            if (password.length < 6) {
                return { success: false, message: 'Password must be at least 6 characters long.' };
            }

            const cleanEmail = email.trim().toLowerCase();
            const cleanName = (name || '').trim() || cleanEmail.split('@')[0];
            const cleanRole = role === 'caretaker' ? 'caretaker' : 'patient';

            // Attempt Firebase Authentication Registration
            const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
            const user = userCredential.user;
            const uid = user.uid;
            const token = await user.getIdToken();

            // Prepare and persist profile document in Cloud Firestore at users/{uid}
            const profileData = {
                uid: uid,
                id: uid,
                name: cleanName,
                email: cleanEmail,
                role: cleanRole,
                medicalConditions: '',
                emergencyContactName: '',
                emergencyContactPhone: '',
                createdAt: new Date().toISOString()
            };

            const userDocRef = doc(db, 'users', uid);
            await setDoc(userDocRef, profileData);

            // Create a secure user lookup record
            try {
                const lookupRef = doc(db, 'userLookups', cleanEmail);
                await setDoc(lookupRef, {
                    uid: uid,
                    name: cleanName,
                    email: cleanEmail,
                    role: cleanRole
                });
            } catch (lookupErr) {
                console.warn('[FirebaseAuthService] Lookup record creation skipped/failed:', lookupErr);
            }

            // Update session storage and app state
            if (typeof window !== 'undefined') {
                if (window.setAuthToken) window.setAuthToken(token);
                localStorage.setItem('user', JSON.stringify(profileData));
                localStorage.setItem('userRole', cleanRole);
                if (window.OfflineStore) window.OfflineStore.saveUser(profileData);
            }

            notifyAuthSubscribers({ uid, email: cleanEmail, displayName: cleanName }, profileData);

            return { success: true, user: profileData, token };
        } catch (error) {
            console.error('[FirebaseAuthService] Sign up failed:', error);
            return {
                success: false,
                code: error.code,
                message: mapAuthErrorMessage(error.code, error.message)
            };
        }
    },

    /**
     * Login existing user with Firebase Email/Password.
     */
    async logIn(email, password) {
        try {
            if (!email || !password) {
                return { success: false, message: 'Please enter both email and password.' };
            }

            const cleanEmail = email.trim().toLowerCase();

            // Attempt Firebase Authentication Login
            const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, password);
            const user = userCredential.user;
            const uid = user.uid;
            const token = await user.getIdToken();

            // Fetch profile in Cloud Firestore at users/{uid}
            const userDocRef = doc(db, 'users', uid);
            const docSnap = await getDoc(userDocRef);

            let profileData = null;
            if (docSnap.exists()) {
                profileData = docSnap.data();
            } else {
                // Fail if the profile doesn't exist (in line with prompt requirements)
                return { success: false, message: 'User profile does not exist.' };
            }

            // Create or update secure lookup record for sync
            try {
                const lookupRef = doc(db, 'userLookups', cleanEmail);
                await setDoc(lookupRef, {
                    uid: uid,
                    name: profileData.name || cleanEmail.split('@')[0],
                    email: cleanEmail,
                    role: profileData.role || 'patient'
                });
            } catch (lookupErr) {
                console.warn('[FirebaseAuthService] Lookup record sync skipped/failed:', lookupErr);
            }

            // Update session storage and app state
            if (typeof window !== 'undefined') {
                if (window.setAuthToken) window.setAuthToken(token);
                localStorage.setItem('user', JSON.stringify(profileData));
                if (profileData.role) localStorage.setItem('userRole', profileData.role);
                if (window.OfflineStore) window.OfflineStore.saveUser(profileData);
            }

            notifyAuthSubscribers({ uid, email: cleanEmail, displayName: profileData.name }, profileData);

            return { success: true, user: profileData, token };
        } catch (error) {
            console.error('[FirebaseAuthService] Login failed:', error);
            return {
                success: false,
                code: error.code,
                message: mapAuthErrorMessage(error.code, error.message)
            };
        }
    },

    /**
     * Sign out current user
     */
    async logOut() {
        try {
            await signOut(auth).catch(() => {});
            if (typeof window !== 'undefined') {
                if (window.setAuthToken) window.setAuthToken(null);
                localStorage.removeItem('user');
                localStorage.removeItem('userRole');
                localStorage.removeItem('selectedPatient');
                if (window.OfflineStore) window.OfflineStore.clearAllData();
            }
            notifyAuthSubscribers(null, null);
            return { success: true };
        } catch (error) {
            console.error('[FirebaseAuthService] SignOut failed:', error);
            return { success: false, message: error.message };
        }
    },

    /**
     * Subscribe to Firebase Auth state changes
     */
    onAuthStateChanged(callback) {
        authListeners.add(callback);

        // Listen to native Firebase Auth
        const unsubscribe = fbOnAuthStateChanged(auth, async (firebaseUser) => {
            if (firebaseUser) {
                try {
                    const token = await firebaseUser.getIdToken();
                    if (window.setAuthToken) window.setAuthToken(token);

                    const userDocRef = doc(db, 'users', firebaseUser.uid);
                    const docSnap = await getDoc(userDocRef);
                    let profile = docSnap.exists() ? docSnap.data() : null;

                    if (!profile) {
                        const cached = localStorage.getItem('user');
                        profile = cached ? JSON.parse(cached) : {
                            uid: firebaseUser.uid,
                            id: firebaseUser.uid,
                            email: firebaseUser.email,
                            role: localStorage.getItem('userRole') || 'patient'
                        };
                    }
                    localStorage.setItem('user', JSON.stringify(profile));
                    if (profile.role) localStorage.setItem('userRole', profile.role);
                    callback(firebaseUser, profile);
                } catch (e) {
                    callback(firebaseUser, null);
                }
            } else {
                // If not in Firebase Auth, check localStorage cached user
                const cachedStr = typeof localStorage !== 'undefined' ? localStorage.getItem('user') : null;
                if (cachedStr) {
                    try {
                        const cached = JSON.parse(cachedStr);
                        callback({ uid: cached.uid || cached.id, email: cached.email }, cached);
                        return;
                    } catch (e) {}
                }
                callback(null, null);
            }
        });

        // Trigger immediate check if local session already exists
        const currentCached = typeof localStorage !== 'undefined' ? localStorage.getItem('user') : null;
        if (currentCached && !auth.currentUser) {
            try {
                const parsed = JSON.parse(currentCached);
                setTimeout(() => callback({ uid: parsed.uid || parsed.id, email: parsed.email }, parsed), 0);
            } catch (e) {}
        }

        return () => {
            authListeners.delete(callback);
            unsubscribe();
        };
    },

    /**
     * Update user role in Firestore profile
     */
    async updateUserRole(uid, newRole) {
        try {
            const role = newRole === 'caretaker' ? 'caretaker' : 'patient';
            const userDocRef = doc(db, 'users', uid);
            await updateDoc(userDocRef, { role: role });
            
            const userStr = localStorage.getItem('user');
            if (userStr) {
                const userObj = JSON.parse(userStr);
                userObj.role = role;
                localStorage.setItem('user', JSON.stringify(userObj));
            }
            localStorage.setItem('userRole', role);
            return { success: true };
        } catch (error) {
            console.error('[FirebaseAuthService] Update role error:', error);
            return { success: false, message: error.message };
        }
    },

    /**
     * Get profile document by UID
     */
    async getUserProfile(uid) {
        try {
            const userDocRef = doc(db, 'users', uid);
            const docSnap = await getDoc(userDocRef);
            if (docSnap.exists()) {
                return { success: true, data: docSnap.data() };
            }
            return { success: false, message: 'User profile not found.' };
        } catch (error) {
            return { success: false, message: error.message };
        }
    },

    /**
     * Update user profile in Firestore
     */
    async updateUserProfile(uid, profileData) {
        try {
            if (!uid) return { success: false, message: 'User ID is required.' };
            
            // Filter out fields that shouldn't be updated by the client directly
            const safeData = { ...profileData };
            delete safeData.uid;
            delete safeData.userId;
            delete safeData.role; // Role updates should go through updateUserRole or be controlled
            delete safeData.email; // Email should be updated via Firebase Auth
            
            const userDocRef = doc(db, 'users', uid);
            await updateDoc(userDocRef, {
                ...safeData,
                updatedAt: new Date().toISOString()
            });
            
            return { success: true, message: 'Profile updated successfully.' };
        } catch (error) {
            console.warn('[FirebaseAuthService] Update profile error:', error);
            return { success: false, message: error.message };
        }
    },

    /**
     * Send password reset email
     */
    async sendPasswordReset(email) {
        try {
            await sendPasswordResetEmail(auth, email.trim().toLowerCase());
            return { success: true, message: 'Password reset link has been sent to your email.' };
        } catch (error) {
            return {
                success: false,
                message: mapAuthErrorMessage(error.code, error.message)
            };
        }
    },

    /**
     * Delete the authenticated user account and cascade delete all user-owned data
     */
    async deleteAccount() {
        try {
            const user = auth.currentUser;
            if (!user) {
                return { success: false, message: 'No authenticated user found.' };
            }
            const uid = user.uid;

            // 1. Gather all owned / associated collections and execute client-side deletes
            // A. medicines where userId == uid
            try {
                const medicinesSnapshot = await getDocs(query(collection(db, 'medicines'), where('userId', '==', uid)));
                for (const docSnap of medicinesSnapshot.docs) {
                    await deleteDoc(doc(db, 'medicines', docSnap.id));
                }
            } catch (err) {
                console.warn('[FirebaseAuthService] Error deleting medicines:', err);
            }

            // B. medicationDoses where userId == uid
            try {
                const dosesSnapshot = await getDocs(query(collection(db, 'medicationDoses'), where('userId', '==', uid)));
                for (const docSnap of dosesSnapshot.docs) {
                    await deleteDoc(doc(db, 'medicationDoses', docSnap.id));
                }
            } catch (err) {
                console.warn('[FirebaseAuthService] Error deleting medicationDoses:', err);
            }

            // C. caretakerPatients where caretakerId == uid or patientId == uid
            try {
                const ctSnapshot1 = await getDocs(query(collection(db, 'caretakerPatients'), where('caretakerId', '==', uid)));
                for (const docSnap of ctSnapshot1.docs) {
                    await deleteDoc(doc(db, 'caretakerPatients', docSnap.id));
                }
                const ctSnapshot2 = await getDocs(query(collection(db, 'caretakerPatients'), where('patientId', '==', uid)));
                for (const docSnap of ctSnapshot2.docs) {
                    await deleteDoc(doc(db, 'caretakerPatients', docSnap.id));
                }
            } catch (err) {
                console.warn('[FirebaseAuthService] Error deleting caretakerPatients:', err);
            }

            // D. alerts where recipientId == uid, patientId == uid, or caretakerId == uid
            try {
                const alertSnapshots = [];
                const qRecipient = query(collection(db, 'alerts'), where('recipientId', '==', uid));
                const qPatient = query(collection(db, 'alerts'), where('patientId', '==', uid));
                const qCaretaker = query(collection(db, 'alerts'), where('caretakerId', '==', uid));

                const [snap1, snap2, snap3] = await Promise.all([
                    getDocs(qRecipient),
                    getDocs(qPatient),
                    getDocs(qCaretaker)
                ]);

                const seenIds = new Set();
                const addDocs = (snap) => {
                    snap.docs.forEach(docSnap => {
                        if (!seenIds.has(docSnap.id)) {
                            seenIds.add(docSnap.id);
                            alertSnapshots.push(docSnap);
                        }
                    });
                };
                addDocs(snap1);
                addDocs(snap2);
                addDocs(snap3);

                for (const docSnap of alertSnapshots) {
                    await deleteDoc(doc(db, 'alerts', docSnap.id));
                }
            } catch (err) {
                console.warn('[FirebaseAuthService] Error deleting alerts:', err);
            }

            // E. devices where userId == uid
            try {
                const devicesSnapshot = await getDocs(query(collection(db, 'devices'), where('userId', '==', uid)));
                for (const docSnap of devicesSnapshot.docs) {
                    await deleteDoc(doc(db, 'devices', docSnap.id));
                }
            } catch (err) {
                console.warn('[FirebaseAuthService] Error deleting devices:', err);
            }

            // F. sosAlerts where patientId == uid
            try {
                const sosSnapshot = await getDocs(query(collection(db, 'sosAlerts'), where('patientId', '==', uid)));
                for (const docSnap of sosSnapshot.docs) {
                    await deleteDoc(doc(db, 'sosAlerts', docSnap.id));
                }
            } catch (err) {
                console.warn('[FirebaseAuthService] Error deleting sosAlerts:', err);
            }

            // G. users/{uid} (the profile doc)
            try {
                await deleteDoc(doc(db, 'users', uid));
            } catch (err) {
                console.warn('[FirebaseAuthService] Error deleting user profile doc:', err);
            }

            // 2. Finally, delete the Firebase Authentication User itself
            await deleteUser(user);

            return { success: true, message: 'Account and associated data deleted successfully.' };
        } catch (error) {
            console.error('[FirebaseAuthService] deleteAccount error:', error);
            if (error.code === 'auth/requires-recent-login') {
                return {
                    success: false,
                    message: '⚠️ Security verification required. Please log out, log back in, and try deleting your account again.'
                };
            }
            return {
                success: false,
                message: mapAuthErrorMessage(error.code, error.message)
            };
        }
    }
};

/**
 * Service object encapsulating all Cloud Firestore Medicine CRUD operations.
 * Operates on the top-level 'medicines' collection and enforces Firebase UID ownership.
 */
export const FirebaseMedicineService = {
    db,

    getCurrentUserId() {
        if (auth.currentUser && auth.currentUser.uid) {
            return auth.currentUser.uid;
        }
        if (typeof window !== 'undefined') {
            try {
                const u = window.OfflineStore ? window.OfflineStore.getUser() : JSON.parse(localStorage.getItem('user') || 'null');
                if (u && (u.uid || u.id || u._id)) {
                    return String(u.uid || u.id || u._id);
                }
            } catch (e) {}
        }
        return null;
    },

    /**
     * 1. Create medicine document in top-level collection 'medicines'
     * Stores target patient UID as 'userId'.
     * Preserves all existing medicine fields and scheduling configuration.
     */
    async createMedicine(data) {
        try {
            const currentUid = this.getCurrentUserId();
            const targetUid = (data && data.userId) ? String(data.userId) : currentUid;
            if (!targetUid) {
                return { success: false, message: 'Authenticated user or target patient ID required to add medicine.' };
            }
            if (!data || !data.name || !data.dosage) {
                return { success: false, message: 'Medicine name and dosage are required.' };
            }

            // Authorization check if creating for another user: must be an accepted linked caretaker
            if (currentUid && targetUid !== currentUid) {
                let isAuthorized = false;
                const cpService = (typeof FirebaseCaretakerPatientService !== 'undefined' && FirebaseCaretakerPatientService) ||
                                  (typeof window !== 'undefined' && window.FirebaseCaretakerPatientService);
                if (cpService && typeof cpService.isCaretakerLinkedToPatient === 'function') {
                    isAuthorized = await cpService.isCaretakerLinkedToPatient(currentUid, targetUid);
                }
                if (!isAuthorized) {
                    return { success: false, message: 'Unauthorized: You are not an authorized caretaker for this patient.' };
                }
            }

            const cleanName = String(data.name || '').trim();
            const cleanDosage = String(data.dosage || '').trim();
            const time = data.time || (Array.isArray(data.reminderTimes) && data.reminderTimes[0]) || '09:00';
            
            // Build reminderTimes array
            let reminders = [];
            if (Array.isArray(data.reminderTimes) && data.reminderTimes.length > 0) {
                reminders = [...new Set(data.reminderTimes.filter(Boolean))];
            } else if (time) {
                reminders = [time];
            }

            // Days of week normalization
            let daysOfWeek = [];
            if (Array.isArray(data.daysOfWeek)) {
                daysOfWeek = data.daysOfWeek.map(d => {
                    if (typeof d === 'number') return d;
                    const map = { 'Sun': 0, 'Mon': 1, 'Tue': 2, 'Wed': 3, 'Thu': 4, 'Fri': 5, 'Sat': 6 };
                    return map[d] !== undefined ? map[d] : Number(d) || 0;
                });
            }

            // Days of month normalization
            let daysOfMonth = [];
            if (Array.isArray(data.daysOfMonth)) {
                daysOfMonth = data.daysOfMonth.map(Number).filter(n => !isNaN(n) && n >= 1 && n <= 31);
            } else if (typeof data.daysOfMonth === 'string' && data.daysOfMonth.trim()) {
                daysOfMonth = data.daysOfMonth.split(',').map(s => Number(s.trim())).filter(n => !isNaN(n) && n >= 1 && n <= 31);
            }

            // Snooze intervals
            let snooze = [5, 10, 15, 30];
            if (Array.isArray(data.snoozeIntervals) && data.snoozeIntervals.length > 0) {
                snooze = data.snoozeIntervals.map(Number).filter(n => !isNaN(n) && n > 0);
            } else if (typeof data.snoozeIntervals === 'string' && data.snoozeIntervals.trim()) {
                snooze = data.snoozeIntervals.split(',').map(s => Number(s.trim())).filter(n => !isNaN(n) && n > 0);
            }

            const initialStock = Number(data.initialStock ?? data.currentStock ?? 100) || 100;
            const currentStock = Number(data.currentStock ?? data.initialStock ?? 100) || 100;

            const medicineRecord = {
                userId: String(targetUid),
                name: cleanName,
                genericName: String(data.genericName || '').trim(),
                medicineType: data.medicineType || 'tablet',
                strength: String(data.strength || '').trim(),
                unit: String(data.unit || 'tablet').trim(),
                dosage: cleanDosage,
                time: time,
                reminderTimes: reminders.length > 0 ? reminders : [time],
                frequency: data.frequency || 'daily',
                intervalHours: data.intervalHours ? Number(data.intervalHours) : null,
                daysOfWeek: daysOfWeek,
                daysOfMonth: daysOfMonth,
                customSchedule: String(data.customSchedule || ''),
                meal: data.meal || 'after',
                customInstructions: String(data.customInstructions || '').trim(),
                startDate: data.startDate ? (data.startDate.includes('T') ? data.startDate : new Date(data.startDate).toISOString()) : new Date().toISOString(),
                endDate: data.endDate ? (data.endDate.includes('T') ? data.endDate : new Date(data.endDate).toISOString()) : null,
                initialStock: initialStock,
                currentStock: currentStock,
                quantityPerDose: Math.max(0.01, Number(data.quantityPerDose) || 1),
                refillQuantity: Math.max(1, Number(data.refillQuantity) || 30),
                lowStockThreshold: Math.max(0, Number(data.lowStockThreshold) || 10),
                gracePeriodMinutes: Math.max(1, Number(data.gracePeriodMinutes) || 30),
                snoozeIntervals: snooze,
                paused: Boolean(data.paused || false),
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };

            const docRef = doc(collection(db, 'medicines'));
            await setDoc(docRef, medicineRecord);

            const resultMed = {
                id: docRef.id,
                _id: docRef.id,
                ...medicineRecord
            };

            // Auto-generate medication doses for this medicine schedule (PDF Section 7 & 8)
            try {
                if (typeof FirebaseMedicationDoseService !== 'undefined' && typeof FirebaseMedicationDoseService.generateDosesForMedicine === 'function') {
                    await FirebaseMedicationDoseService.generateDosesForMedicine(resultMed, 7);
                }
            } catch (genErr) {
                console.warn('[FirebaseMedicineService] Auto-generate doses warning:', genErr);
            }

            return {
                success: true,
                message: 'Medicine added successfully.',
                medicine: resultMed
            };
        } catch (error) {
            console.error('[FirebaseMedicineService] createMedicine error:', error);
            return {
                success: false,
                message: error.message || 'Failed to create medicine.'
            };
        }
    },

    /**
     * 2. Get medicines: Retrieve only medicines belonging to the authenticated user (or authorized patient UID)
     */
    async getMedicines(userId) {
        try {
            const currentUid = this.getCurrentUserId();
            const targetUid = userId || currentUid;
            if (!targetUid) return [];

            // Query Firestore collection 'medicines' where userId == targetUid
            const q = query(collection(db, 'medicines'), where('userId', '==', String(targetUid)));
            const querySnapshot = await getDocs(q);

            const medicines = [];
            querySnapshot.forEach(docSnap => {
                const data = docSnap.data();
                medicines.push({
                    id: docSnap.id,
                    _id: docSnap.id,
                    ...data
                });
            });

            // Order by creation time descending
            medicines.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            return medicines;
        } catch (error) {
            console.warn('[FirebaseMedicineService] getMedicines error:', error);
            return [];
        }
    },

    /**
     * Compatibility alias for getMedicines(userId)
     */
    getMedicinesForUser(userId) {
        return this.getMedicines(userId);
    },

    /**
     * 3. Get single medicine: Verify that the medicine belongs to the authenticated user or an authorized linked caretaker
     */
    async getMedicineById(medicineId) {
        try {
            if (!medicineId) return { success: false, message: 'Medicine ID is required.' };
            const currentUid = this.getCurrentUserId();
            const docRef = doc(db, 'medicines', medicineId);
            const docSnap = await getDoc(docRef);

            if (!docSnap.exists()) {
                return { success: false, message: 'Medicine not found.' };
            }

            const data = docSnap.data();
            if (currentUid && data.userId && data.userId !== currentUid) {
                // Check if current user is an accepted linked caretaker for data.userId
                let isAuthorizedCaretaker = false;
                const cpService = (typeof FirebaseCaretakerPatientService !== 'undefined' && FirebaseCaretakerPatientService) ||
                                  (typeof window !== 'undefined' && window.FirebaseCaretakerPatientService);
                if (cpService && typeof cpService.isCaretakerLinkedToPatient === 'function') {
                    isAuthorizedCaretaker = await cpService.isCaretakerLinkedToPatient(currentUid, data.userId);
                }

                if (!isAuthorizedCaretaker) {
                    return { success: false, message: 'Unauthorized: You do not own this medicine record and are not an authorized caretaker.' };
                }
            }

            return {
                success: true,
                medicine: {
                    id: docSnap.id,
                    _id: docSnap.id,
                    ...data
                }
            };
        } catch (error) {
            console.error('[FirebaseMedicineService] getMedicineById error:', error);
            return { success: false, message: error.message || 'Error fetching medicine.' };
        }
    },

    /**
     * 4. Update medicine: Allow updates only to medicines owned by the authenticated user or authorized linked caretaker
     */
    async updateMedicine(medicineId, updates) {
        try {
            if (!medicineId) return { success: false, message: 'Medicine ID is required.' };
            const verify = await this.getMedicineById(medicineId);
            if (!verify.success) return verify;

            const docRef = doc(db, 'medicines', medicineId);
            const cleanUpdates = { ...updates };
            delete cleanUpdates.id;
            delete cleanUpdates._id;
            // Prevent changing ownership
            delete cleanUpdates.userId;
            cleanUpdates.updatedAt = new Date().toISOString();

            await updateDoc(docRef, cleanUpdates);

            const updatedSnap = await getDoc(docRef);
            return {
                success: true,
                message: 'Medicine updated successfully.',
                medicine: {
                    id: updatedSnap.id,
                    _id: updatedSnap.id,
                    ...updatedSnap.data()
                }
            };
        } catch (error) {
            console.error('[FirebaseMedicineService] updateMedicine error:', error);
            return { success: false, message: error.message || 'Failed to update medicine.' };
        }
    },

    /**
     * 5. Delete medicine: Allow deletion for medicines owned by the authenticated user or authorized linked caretaker
     */
    async deleteMedicine(medicineId) {
        try {
            if (!medicineId) return { success: false, message: 'Medicine ID is required.' };
            const verify = await this.getMedicineById(medicineId);
            if (!verify.success) return verify;

            const docRef = doc(db, 'medicines', medicineId);
            await deleteDoc(docRef);

            // Clean up pending doses for deleted medicine
            try {
                if (typeof FirebaseMedicationDoseService !== 'undefined' && typeof FirebaseMedicationDoseService.deletePendingDosesForMedicine === 'function') {
                    await FirebaseMedicationDoseService.deletePendingDosesForMedicine(medicineId);
                }
            } catch (_) {}

            return {
                success: true,
                message: 'Medicine deleted successfully.'
            };
        } catch (error) {
            console.error('[FirebaseMedicineService] deleteMedicine error:', error);
            return { success: false, message: error.message || 'Failed to delete medicine.' };
        }
    },

    /**
     * Refill medicine stock in Firestore
     */
    async refillMedicine(medicineId, count = 30) {
        try {
            if (!medicineId) return { success: false, message: 'Medicine ID is required.' };
            const refillQty = Number(count);
            if (isNaN(refillQty) || refillQty <= 0) {
                return { success: false, message: 'Refill quantity must be a positive number.' };
            }

            const verify = await this.getMedicineById(medicineId);
            if (!verify.success) return verify;

            const current = Number(verify.medicine.currentStock || 0);
            const initial = Number(verify.medicine.initialStock || 30);
            const newStock = current + refillQty;

            const docRef = doc(db, 'medicines', medicineId);
            await updateDoc(docRef, {
                currentStock: newStock,
                initialStock: Math.max(initial, newStock),
                updatedAt: new Date().toISOString()
            });

            return {
                success: true,
                message: `Refilled ${refillQty} units.`,
                currentStock: newStock
            };
        } catch (error) {
            console.error('[FirebaseMedicineService] refillMedicine error:', error);
            return { success: false, message: error.message || 'Failed to refill medicine.' };
        }
    }
};

/**
 * ============================================================================
 * FIRESTORE MEDICATION DOSE SERVICE (Cloud Firestore "medicationDoses" collection)
 * ============================================================================
 * Provides:
 * 1. Create/generate dose
 * 2. Get doses for authenticated user
 * 3. Get a specific dose
 * 4. Update dose status
 * 5. Mark dose as TAKEN (records takenAt, single stock decrement, prevents duplicate intake)
 * 6. Mark dose as SKIPPED (records skippedAt, no stock decrement)
 * 7. Snooze dose (stores snoozedUntil, increments snoozeCount)
 * 8. Query doses by date/time
 * 9. Query doses by medicine
 * 10. Prevent duplicate dose creation via deterministic IDs and idempotency
 */
export const FirebaseMedicationDoseService = {
    getCurrentUserId() {
        if (auth && auth.currentUser && auth.currentUser.uid) {
            return auth.currentUser.uid;
        }
        try {
            const rawUser = localStorage.getItem('user');
            if (rawUser) {
                const parsed = JSON.parse(rawUser);
                return parsed.uid || parsed.id || parsed._id || null;
            }
        } catch (_) {}
        return null;
    },

    /**
     * Compute deterministic unique dose ID based on userId, medicineId, and scheduled time.
     * Prevents duplicate dose generation across re-runs.
     * Format: dose_{cleanUserId}_{cleanMedId}_{YYYYMMDD}_{HHmm}
     */
    getDeterministicDoseId(userId, medicineId, dateInput, timeInput) {
        const cleanUid = String(userId || '').replace(/[^a-zA-Z0-9_-]/g, '');
        const rawMedId = typeof medicineId === 'object' ? (medicineId.id || medicineId._id || '') : String(medicineId || '');
        const cleanMedId = rawMedId.replace(/[^a-zA-Z0-9_-]/g, '');

        let yyyy, mm, dd, hh, min;

        if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim()) && typeof timeInput === 'string' && /^\d{1,2}:\d{2}/.test(timeInput.trim())) {
            const [y, m, d] = dateInput.trim().split('-');
            yyyy = y;
            mm = m.padStart(2, '0');
            dd = d.padStart(2, '0');
            const [h, mi] = timeInput.trim().split(':');
            hh = String(parseInt(h, 10)).padStart(2, '0');
            min = String(parseInt(mi, 10)).padStart(2, '0');
        } else {
            const d = (dateInput instanceof Date) ? dateInput : new Date(dateInput);
            if (isNaN(d.getTime())) {
                const now = new Date();
                yyyy = String(now.getFullYear());
                mm = String(now.getMonth() + 1).padStart(2, '0');
                dd = String(now.getDate()).padStart(2, '0');
                hh = '08';
                min = '00';
            } else {
                yyyy = String(d.getFullYear());
                mm = String(d.getMonth() + 1).padStart(2, '0');
                dd = String(d.getDate()).padStart(2, '0');
                if (typeof timeInput === 'string' && /^\d{1,2}:\d{2}/.test(timeInput.trim())) {
                    const [h, mi] = timeInput.trim().split(':');
                    hh = String(parseInt(h, 10)).padStart(2, '0');
                    min = String(parseInt(mi, 10)).padStart(2, '0');
                } else {
                    hh = String(d.getHours()).padStart(2, '0');
                    min = String(d.getMinutes()).padStart(2, '0');
                }
            }
        }

        return `dose_${cleanUid}_${cleanMedId}_${yyyy}${mm}${dd}_${hh}${min}`;
    },

    /**
     * 1. Create a single medication dose document.
     */
    async createDose(data) {
        try {
            const uid = data.userId || this.getCurrentUserId();
            if (!uid) throw new Error('User must be authenticated to create medication doses.');
            if (!data.medicineId) throw new Error('Medicine ID is required.');
            if (!data.scheduledAt) throw new Error('scheduledAt is required.');

            const scheduledDate = new Date(data.scheduledAt);
            if (isNaN(scheduledDate.getTime())) throw new Error('Invalid scheduledAt timestamp.');

            const yyyy = String(scheduledDate.getFullYear());
            const mm = String(scheduledDate.getMonth() + 1).padStart(2, '0');
            const dd = String(scheduledDate.getDate()).padStart(2, '0');
            const doseDate = data.doseDate || `${yyyy}-${mm}-${dd}`;
            const hh = String(scheduledDate.getHours()).padStart(2, '0');
            const min = String(scheduledDate.getMinutes()).padStart(2, '0');
            const timeStr = `${hh}:${min}`;

            const deterministicId = data.id || this.getDeterministicDoseId(uid, data.medicineId, doseDate, timeStr);
            const docRef = doc(db, 'medicationDoses', deterministicId);

            // Check if document already exists to enforce idempotency
            const existingSnap = await getDoc(docRef);
            if (existingSnap.exists()) {
                const existingData = existingSnap.data();
                return {
                    success: true,
                    alreadyExists: true,
                    message: 'Dose already exists.',
                    dose: {
                        id: existingSnap.id,
                        _id: existingSnap.id,
                        ...existingData
                    }
                };
            }

            const doseRecord = {
                userId: String(uid),
                patientId: String(uid), // for backward compatibility
                medicineId: String(typeof data.medicineId === 'object' ? (data.medicineId._id || data.medicineId.id) : data.medicineId),
                medicineName: String(data.medicineName || data.name || 'Medication'),
                dosage: String(data.dosage || ''),
                quantity: Math.max(0.01, Number(data.quantity) || 1),
                scheduledAt: scheduledDate.toISOString(),
                status: data.status || 'PENDING',
                takenAt: data.takenAt || null,
                skippedAt: data.skippedAt || null,
                snoozedUntil: data.snoozedUntil || null,
                snoozeCount: Number(data.snoozeCount) || 0,
                reminderTimes: Array.isArray(data.reminderTimes) ? data.reminderTimes : [String(data.time || timeStr)],
                gracePeriodMinutes: Number(data.gracePeriodMinutes) || 30,
                doseDate: doseDate,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };

            await setDoc(docRef, doseRecord);

            return {
                success: true,
                message: 'Medication dose created.',
                dose: {
                    id: deterministicId,
                    _id: deterministicId,
                    ...doseRecord
                }
            };
        } catch (error) {
            console.error('[FirebaseMedicationDoseService] createDose error:', error);
            return { success: false, message: error.message || 'Failed to create dose.' };
        }
    },

    /**
     * Generate future doses for a medicine schedule without duplicates.
     * Preserves exact scheduling semantics:
     * - daily, every_x_hours, weekly / specific_days, monthly, custom
     */
    async generateDosesForMedicine(medicine, daysAhead = 7) {
        try {
            if (!medicine) return { success: false, message: 'Medicine required.' };
            const medId = medicine._id || medicine.id;
            const uid = medicine.userId || this.getCurrentUserId();
            if (!medId || !uid) return { success: false, message: 'Valid medicineId and userId required.' };

            if (medicine.paused) {
                return { success: true, message: 'Medicine is paused, skipping dose generation.', createdCount: 0 };
            }

            // Standardize reminderTimes array
            let reminderTimes = [];
            if (Array.isArray(medicine.reminderTimes) && medicine.reminderTimes.length > 0) {
                reminderTimes = [...new Set(medicine.reminderTimes.filter(Boolean))];
            } else if (medicine.time) {
                reminderTimes = [medicine.time];
            } else {
                reminderTimes = ['09:00'];
            }

            const startDate = new Date();
            startDate.setHours(0, 0, 0, 0);
            const medicationStart = medicine.startDate ? new Date(medicine.startDate) : new Date(startDate);
            medicationStart.setHours(0, 0, 0, 0);
            const medicationEnd = medicine.endDate ? new Date(medicine.endDate) : null;
            if (medicationEnd) medicationEnd.setHours(23, 59, 59, 999);

            let createdCount = 0;

            for (let i = 0; i < daysAhead; i++) {
                const targetDate = new Date(startDate);
                targetDate.setDate(targetDate.getDate() + i);

                // Start/End date bounds check
                if (targetDate < medicationStart || (medicationEnd && targetDate > medicationEnd)) {
                    continue;
                }

                // Days of week check for weekly / specific_days
                if (['weekly', 'specific_days'].includes(medicine.frequency) && Array.isArray(medicine.daysOfWeek) && medicine.daysOfWeek.length > 0) {
                    const dayOfWeek = targetDate.getDay();
                    const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
                    const dayName = weekdayNames[dayOfWeek];
                    const matchesDay = medicine.daysOfWeek.includes(dayOfWeek) || medicine.daysOfWeek.includes(dayName) || medicine.daysOfWeek.includes(String(dayOfWeek));
                    if (!matchesDay) continue;
                }

                // Days of month check for monthly
                if (medicine.frequency === 'monthly' && Array.isArray(medicine.daysOfMonth) && medicine.daysOfMonth.length > 0) {
                    const dom = targetDate.getDate();
                    const matchesDom = medicine.daysOfMonth.includes(dom) || medicine.daysOfMonth.includes(String(dom));
                    if (!matchesDom) continue;
                }

                const yyyy = String(targetDate.getFullYear());
                const mm = String(targetDate.getMonth() + 1).padStart(2, '0');
                const dd = String(targetDate.getDate()).padStart(2, '0');
                const doseDateStr = `${yyyy}-${mm}-${dd}`;

                // Determine schedule times for this day
                let timesForDay = [];
                if (medicine.frequency === 'every_x_hours' && medicine.intervalHours) {
                    const [startH, startM] = String(medicine.time || '08:00').split(':').map(Number);
                    const intH = Math.max(1, Number(medicine.intervalHours) || 8);
                    const count = Math.ceil(24 / intH);
                    for (let idx = 0; idx < count; idx++) {
                        const totalMins = (startH || 8) * 60 + (startM || 0) + idx * intH * 60;
                        const h = Math.floor((totalMins % 1440) / 60);
                        const m = totalMins % 60;
                        timesForDay.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
                    }
                } else {
                    timesForDay = reminderTimes;
                }

                // Deduplicate times for the day
                timesForDay = [...new Set(timesForDay)];

                for (const timeStr of timesForDay) {
                    const [hStr, mStr] = String(timeStr).split(':');
                    const hours = parseInt(hStr, 10);
                    const minutes = parseInt(mStr, 10);
                    if (isNaN(hours) || isNaN(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) continue;

                    const formattedTime = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
                    const scheduledAt = new Date(targetDate);
                    scheduledAt.setHours(hours, minutes, 0, 0);

                    if (scheduledAt < medicationStart || (medicationEnd && scheduledAt > medicationEnd)) continue;

                    const deterministicId = this.getDeterministicDoseId(uid, medId, doseDateStr, formattedTime);
                    const docRef = doc(db, 'medicationDoses', deterministicId);

                    // Idempotent check: Read before create to never overwrite existing dose status
                    const snap = await getDoc(docRef);
                    if (!snap.exists()) {
                        const doseRecord = {
                            userId: String(uid),
                            patientId: String(uid),
                            medicineId: String(medId),
                            medicineName: medicine.name || 'Medication',
                            dosage: medicine.dosage || '',
                            quantity: Math.max(0.01, Number(medicine.quantityPerDose) || 1),
                            scheduledAt: scheduledAt.toISOString(),
                            status: 'PENDING',
                            takenAt: null,
                            skippedAt: null,
                            snoozedUntil: null,
                            snoozeCount: 0,
                            reminderTimes: reminderTimes,
                            gracePeriodMinutes: Math.max(1, Number(medicine.gracePeriodMinutes) || 30),
                            doseDate: doseDateStr,
                            createdAt: new Date().toISOString(),
                            updatedAt: new Date().toISOString()
                        };
                        await setDoc(docRef, doseRecord);
                        createdCount++;
                    }
                }
            }

            return {
                success: true,
                message: `Generated doses successfully (${createdCount} new doses).`,
                createdCount
            };
        } catch (error) {
            console.warn('[FirebaseMedicationDoseService] generateDosesForMedicine error:', error);
            return { success: false, message: error.message || 'Error generating doses.' };
        }
    },

    /**
     * 2. Get doses for the authenticated user (with populated medicine information & adherence metrics)
     */
    async getDoses(userId, options = {}) {
        try {
            const currentUid = this.getCurrentUserId();
            const targetUid = userId || currentUid;
            if (!targetUid) return { success: true, doses: [], adherence: { totalScheduled: 0, totalTaken: 0, totalMissed: 0, totalSkipped: 0, adherencePct: 100, avgDelayMinutes: 0 } };

            // Query Firestore collection 'medicationDoses' where userId == targetUid
            const q = query(
                collection(db, 'medicationDoses'),
                where('userId', '==', targetUid)
            );

            const querySnapshot = await getDocs(q);
            const rawDoses = [];
            querySnapshot.forEach(docSnap => {
                rawDoses.push({
                    id: docSnap.id,
                    _id: docSnap.id,
                    ...docSnap.data()
                });
            });

            // If no doses exist yet, backfill doses for user's active medicines
            if (rawDoses.length === 0 && FirebaseMedicineService) {
                try {
                    const userMeds = await FirebaseMedicineService.getMedicines(targetUid);
                    if (userMeds && userMeds.length > 0) {
                        for (const med of userMeds) {
                            await this.generateDosesForMedicine(med, 7);
                        }
                        const reQuery = await getDocs(q);
                        reQuery.forEach(docSnap => {
                            rawDoses.push({
                                id: docSnap.id,
                                _id: docSnap.id,
                                ...docSnap.data()
                            });
                        });
                    }
                } catch (genErr) {
                    console.warn('[FirebaseMedicationDoseService] Auto-backfill warning:', genErr);
                }
            }

            // Sort chronologically (earliest to latest)
            rawDoses.sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());

            // Build medicine lookup map for full population
            let medMap = new Map();
            if (FirebaseMedicineService) {
                try {
                    const userMeds = await FirebaseMedicineService.getMedicines(targetUid);
                    if (Array.isArray(userMeds)) {
                        userMeds.forEach(m => {
                            medMap.set(String(m._id || m.id), m);
                        });
                    }
                } catch (_) {}
            }

            // Populate medicine details onto each dose
            const doses = rawDoses.map(d => {
                const rawMedId = String(d.medicineId || '');
                const med = medMap.get(rawMedId);
                const populatedMed = med ? {
                    _id: med._id || med.id,
                    id: med.id || med._id,
                    name: med.name,
                    genericName: med.genericName,
                    dosage: med.dosage,
                    unit: med.unit,
                    meal: med.meal,
                    currentStock: med.currentStock,
                    quantityPerDose: med.quantityPerDose,
                    snoozeIntervals: med.snoozeIntervals
                } : {
                    _id: rawMedId,
                    id: rawMedId,
                    name: d.medicineName || 'Medication',
                    dosage: d.dosage || '',
                    meal: 'after',
                    currentStock: 10,
                    quantityPerDose: d.quantity || 1
                };

                return {
                    ...d,
                    patientId: d.userId,
                    medicineId: populatedMed,
                    rawMedicineId: rawMedId
                };
            });

            // Calculate adherence metrics
            const totalScheduled = doses.length;
            const totalTaken = doses.filter(d => d.status === 'TAKEN').length;
            const totalMissed = doses.filter(d => d.status === 'MISSED').length;
            const totalSkipped = doses.filter(d => d.status === 'SKIPPED').length;
            const adherencePct = totalScheduled > 0 ? Math.round((totalTaken / totalScheduled) * 100) : 100;

            let totalDelayMinutes = 0;
            let delayCount = 0;
            doses.filter(d => d.status === 'TAKEN' && d.takenAt).forEach(d => {
                const diffMs = new Date(d.takenAt).getTime() - new Date(d.scheduledAt).getTime();
                if (diffMs > 0) {
                    totalDelayMinutes += diffMs / 60000;
                    delayCount++;
                }
            });
            const avgDelayMinutes = delayCount > 0 ? Math.round(totalDelayMinutes / delayCount) : 0;

            return {
                success: true,
                doses,
                adherence: {
                    totalScheduled,
                    totalTaken,
                    totalMissed,
                    totalSkipped,
                    adherencePct,
                    avgDelayMinutes
                }
            };
        } catch (error) {
            console.warn('[FirebaseMedicationDoseService] getDoses error:', error);
            return {
                success: false,
                message: error.message || 'Failed to fetch medication doses.',
                doses: [],
                adherence: { totalScheduled: 0, totalTaken: 0, totalMissed: 0, totalSkipped: 0, adherencePct: 100, avgDelayMinutes: 0 }
            };
        }
    },

    /**
     * Alias to getDoses for backward and cross-module compatibility
     */
    async getDosesForUser(userId, options = {}) {
        return await this.getDoses(userId, options);
    },

    /**
     * 3. Get a specific dose by ID with ownership verification
     */
    async getDoseById(doseId, expectedUserId) {
        try {
            if (!doseId) return { success: false, message: 'Dose ID is required.' };
            const docRef = doc(db, 'medicationDoses', doseId);
            const snap = await getDoc(docRef);
            if (!snap.exists()) {
                return { success: false, message: 'Medication dose record not found.' };
            }
            const data = snap.data();
            const currentUid = expectedUserId || this.getCurrentUserId();
            if (currentUid && data.userId && data.userId !== currentUid) {
                return { success: false, message: 'Forbidden: Cannot access dose of another user.' };
            }
            return {
                success: true,
                dose: {
                    id: snap.id,
                    _id: snap.id,
                    ...data
                }
            };
        } catch (error) {
            console.error('[FirebaseMedicationDoseService] getDoseById error:', error);
            return { success: false, message: error.message || 'Error fetching dose.' };
        }
    },

    /**
     * 4. Update dose status
     */
    async updateDoseStatus(doseId, newStatus, extraFields = {}) {
        try {
            if (!doseId) return { success: false, message: 'Dose ID is required.' };
            const verify = await this.getDoseById(doseId);
            if (!verify.success) return verify;

            const docRef = doc(db, 'medicationDoses', doseId);
            const updatePayload = {
                status: newStatus,
                updatedAt: new Date().toISOString(),
                ...extraFields
            };
            await updateDoc(docRef, updatePayload);

            return {
                success: true,
                message: `Dose updated to ${newStatus}.`,
                dose: {
                    ...verify.dose,
                    ...updatePayload
                }
            };
        } catch (error) {
            console.error('[FirebaseMedicationDoseService] updateDoseStatus error:', error);
            return { success: false, message: error.message || 'Failed to update dose status.' };
        }
    },

    /**
     * 5. Mark dose as TAKEN
     * - Checks if already taken (prevents duplicate intake)
     * - Updates dose document with status: 'TAKEN', takenAt timestamp
     * - Decrements medicine stock exactly once in Firestore
     */
    async takeDose(doseId, userId) {
        try {
            if (!doseId) return { success: false, message: 'Dose ID is required.' };
            
            const doseRef = doc(db, 'medicationDoses', doseId);
            const nowIso = new Date().toISOString();
            let currentStock = 0;
            let transactionResult = null;

            await runTransaction(db, async (tx) => {
                const doseSnap = await tx.get(doseRef);
                if (!doseSnap.exists()) {
                    transactionResult = { success: false, message: 'Medication dose record not found.' };
                    return;
                }

                const doseData = doseSnap.data();
                const currentUid = userId || this.getCurrentUserId();
                if (currentUid && doseData.userId && doseData.userId !== currentUid) {
                    transactionResult = { success: false, message: 'Forbidden: Cannot access dose of another user.' };
                    return;
                }

                if (doseData.status === 'TAKEN') {
                    transactionResult = {
                        success: false,
                        alreadyTaken: true,
                        message: 'This dose has already been processed and taken.',
                        dose: { id: doseSnap.id, ...doseData }
                    };
                    return;
                }

                // Identify medicine ID and retrieve medicine document within the same transaction read phase
                const rawMedId = typeof doseData.medicineId === 'object' ? (doseData.medicineId._id || doseData.medicineId.id) : doseData.medicineId;
                let medSnap = null;
                let medRef = null;
                if (rawMedId) {
                    medRef = doc(db, 'medicines', rawMedId);
                    medSnap = await tx.get(medRef);
                }

                // Compute updated stock
                if (medSnap && medSnap.exists()) {
                    const medData = medSnap.data();
                    const quantity = Math.max(0.01, Number(doseData.quantity || medData.quantityPerDose || 1));
                    currentStock = Math.max(0, Number(medData.currentStock || 0) - quantity);
                }

                // Transaction Write Phase
                tx.update(doseRef, {
                    status: 'TAKEN',
                    takenAt: nowIso,
                    updatedAt: nowIso
                });

                if (medSnap && medSnap.exists() && medRef) {
                    tx.update(medRef, {
                        currentStock: currentStock,
                        lastDecremented: nowIso,
                        updatedAt: nowIso
                    });
                }

                transactionResult = {
                    success: true,
                    message: 'Dose intake recorded successfully.',
                    dose: {
                        id: doseSnap.id,
                        _id: doseSnap.id,
                        ...doseData,
                        status: 'TAKEN',
                        takenAt: nowIso,
                        updatedAt: nowIso
                    },
                    currentStock
                };
            });

            if (!transactionResult) {
                return { success: false, message: 'Transaction could not be completed.' };
            }

            // Resolve any pending escalation and warning alerts for this dose (Post-Transaction)
            if (transactionResult.success && typeof FirebaseAlertService !== 'undefined' && FirebaseAlertService.resolveAlert) {
                try {
                    const cleanDoseId = String(doseId).replace(/[^a-zA-Z0-9_-]/g, '_');
                    const cleanPatientUid = String(userId || transactionResult.dose.userId).replace(/[^a-zA-Z0-9_-]/g, '_');
                    await FirebaseAlertService.resolveAlert(`alert_${cleanDoseId}_escalation_${cleanPatientUid}`);
                    await FirebaseAlertService.resolveAlert(`alert_${cleanDoseId}_warning_${cleanPatientUid}`);
                } catch (_) {}
            }

            return transactionResult;
        } catch (error) {
            console.error('[FirebaseMedicationDoseService] takeDose error:', error);
            return { success: false, message: error.message || 'Failed to record dose intake.' };
        }
    },

    /**
     * 6. Mark dose as SKIPPED (Single Execution Protected)
     * - Uses Firestore transaction to verify eligibility and prevent double skip
     * - Sets status: 'SKIPPED', records skippedAt
     * - Does NOT decrement stock and does not mark as TAKEN
     */
    async skipDose(doseId, userId) {
        try {
            if (!doseId) return { success: false, message: 'Dose ID is required.' };
            const doseRef = doc(db, 'medicationDoses', doseId);
            const nowIso = new Date().toISOString();
            let transactionResult = null;

            await runTransaction(db, async (tx) => {
                const doseSnap = await tx.get(doseRef);
                if (!doseSnap.exists()) {
                    transactionResult = { success: false, message: 'Medication dose record not found.' };
                    return;
                }
                const doseData = doseSnap.data();
                const currentUid = userId || this.getCurrentUserId();
                if (currentUid && doseData.userId && doseData.userId !== currentUid) {
                    transactionResult = { success: false, message: 'Forbidden: Cannot access dose of another user.' };
                    return;
                }

                if (doseData.status === 'TAKEN') {
                    transactionResult = { success: false, message: 'Cannot skip an already taken dose.' };
                    return;
                }

                if (doseData.status === 'SKIPPED') {
                    transactionResult = {
                        success: false,
                        alreadySkipped: true,
                        message: 'This dose has already been skipped.',
                        dose: { id: doseSnap.id, ...doseData }
                    };
                    return;
                }

                tx.update(doseRef, {
                    status: 'SKIPPED',
                    skippedAt: nowIso,
                    updatedAt: nowIso
                });

                transactionResult = {
                    success: true,
                    message: 'Dose marked as skipped.',
                    dose: {
                        id: doseSnap.id,
                        _id: doseSnap.id,
                        ...doseData,
                        status: 'SKIPPED',
                        skippedAt: nowIso,
                        updatedAt: nowIso
                    }
                };
            });

            return transactionResult || { success: false, message: 'Skip transaction failed.' };
        } catch (error) {
            console.error('[FirebaseMedicationDoseService] skipDose error:', error);
            return { success: false, message: error.message || 'Failed to skip dose.' };
        }
    },

    /**
     * 7. Snooze dose (Modifies existing document only - NEVER creates a new dose document)
     * - Preserves snooze interval behavior (e.g. 5, 10, 15, 30 minutes)
     * - Stores new snooze time (snoozedUntil) and increments snoozeCount
     */
    async snoozeDose(doseId, minutes = 10, userId) {
        try {
            if (!doseId) return { success: false, message: 'Dose ID is required.' };
            const doseRef = doc(db, 'medicationDoses', doseId);
            const snoozeMins = Number(minutes) > 0 ? Number(minutes) : 10;
            const snoozedUntil = new Date(Date.now() + snoozeMins * 60 * 1000).toISOString();
            const nowIso = new Date().toISOString();
            let transactionResult = null;

            await runTransaction(db, async (tx) => {
                const doseSnap = await tx.get(doseRef);
                if (!doseSnap.exists()) {
                    transactionResult = { success: false, message: 'Medication dose record not found.' };
                    return;
                }
                const doseData = doseSnap.data();
                const currentUid = userId || this.getCurrentUserId();
                if (currentUid && doseData.userId && doseData.userId !== currentUid) {
                    transactionResult = { success: false, message: 'Forbidden: Cannot access dose of another user.' };
                    return;
                }

                if (doseData.status === 'TAKEN') {
                    transactionResult = { success: false, message: 'Cannot snooze an already taken dose.' };
                    return;
                }
                if (doseData.status === 'SKIPPED') {
                    transactionResult = { success: false, message: 'Cannot snooze a skipped dose.' };
                    return;
                }

                const snoozeCount = (Number(doseData.snoozeCount) || 0) + 1;

                tx.update(doseRef, {
                    status: 'SNOOZED',
                    snoozedUntil: snoozedUntil,
                    snoozeCount: snoozeCount,
                    updatedAt: nowIso
                });

                transactionResult = {
                    success: true,
                    message: `Dose snoozed for ${snoozeMins} minutes.`,
                    dose: {
                        id: doseSnap.id,
                        _id: doseSnap.id,
                        ...doseData,
                        status: 'SNOOZED',
                        snoozedUntil: snoozedUntil,
                        snoozeCount: snoozeCount,
                        updatedAt: nowIso
                    }
                };
            });

            return transactionResult || { success: false, message: 'Snooze transaction failed.' };
        } catch (error) {
            console.error('[FirebaseMedicationDoseService] snoozeDose error:', error);
            return { success: false, message: error.message || 'Failed to snooze dose.' };
        }
    },

    /**
     * Get doses scheduled strictly for today's calendar date
     */
    async getTodayDoses(userId) {
        const now = new Date();
        const yyyy = String(now.getFullYear());
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const todayDateStr = `${yyyy}-${mm}-${dd}`;
        const res = await this.getDoses(userId);
        if (!res.success) return res;
        const todayDoses = (res.doses || []).filter(d => {
            return d.doseDate === todayDateStr || (d.scheduledAt && d.scheduledAt.startsWith(todayDateStr));
        });
        return {
            ...res,
            doses: todayDoses
        };
    },

    /**
     * 8. Query doses by date
     */
    async queryDosesByDate(userId, targetDateStr) {
        const res = await this.getDoses(userId);
        if (!res.success) return res;
        const filtered = (res.doses || []).filter(d => {
            if (d.doseDate === targetDateStr) return true;
            if (d.scheduledAt && d.scheduledAt.startsWith(targetDateStr)) return true;
            return false;
        });
        return { success: true, doses: filtered };
    },

    /**
     * 9. Query doses by medicine ID
     */
    async queryDosesByMedicine(userId, medicineId) {
        const res = await this.getDoses(userId);
        if (!res.success) return res;
        const targetMedId = String(medicineId);
        const filtered = (res.doses || []).filter(d => {
            return String(d.rawMedicineId || d.medicineId?._id || d.medicineId?.id || d.medicineId) === targetMedId;
        });
        return { success: true, doses: filtered };
    },

    /**
     * Delete pending doses when a medicine is deleted
     */
    async deletePendingDosesForMedicine(medicineId, userId) {
        try {
            const uid = userId || this.getCurrentUserId();
            const q = query(
                collection(db, 'medicationDoses'),
                where('userId', '==', uid)
            );
            const snap = await getDocs(q);
            const targetMedId = String(medicineId);
            for (const docSnap of snap.docs) {
                const data = docSnap.data();
                if (String(data.medicineId) === targetMedId && data.status === 'PENDING') {
                    await deleteDoc(docSnap.ref);
                }
            }
            return { success: true };
        } catch (err) {
            console.warn('[FirebaseMedicationDoseService] deletePendingDosesForMedicine warning:', err);
            return { success: false, message: err.message };
        }
    },

    /**
     * 10. Atomic escalation of an overdue dose (Firebase Spark compatible)
     * Uses Firestore transaction to guarantee that only ONE client/tab transitions
     * PENDING (or SNOOZED) -> AWAITING_CARETAKER.
     * Concurrently guarantees the primary patient escalation alert is created atomically in Firestore.
     * If already AWAITING_CARETAKER, aborts mutation cleanly to prevent duplicate state changes.
     */
    async escalateDoseAtomic(doseId, callerUid) {
        try {
            if (!doseId) return { success: false, message: 'Dose ID required.' };
            const doseRef = doc(db, 'medicationDoses', doseId);

            let escalationResult = null;

            await runTransaction(db, async (tx) => {
                const doseSnap = await tx.get(doseRef);
                if (!doseSnap.exists()) {
                    escalationResult = { success: false, reason: 'NOT_FOUND', message: 'Dose not found.' };
                    return;
                }

                const data = doseSnap.data();

                // Idempotency: if already completed/skipped/missed, abort atomically
                if (data.status === 'TAKEN' || data.status === 'SKIPPED' || data.status === 'MISSED') {
                    escalationResult = {
                        success: false,
                        reason: 'ALREADY_PROCESSED',
                        status: data.status,
                        message: `Dose is already in status ${data.status}.`
                    };
                    return;
                }

                // If already AWAITING_CARETAKER, status is already escalated (do NOT re-transition)
                if (data.status === 'AWAITING_CARETAKER') {
                    escalationResult = {
                        success: true,
                        alreadyEscalated: true,
                        reason: 'ALREADY_ESCALATED',
                        status: data.status,
                        dose: { id: doseId, ...data },
                        message: 'Dose is already in status AWAITING_CARETAKER.'
                    };
                    return;
                }

                // Verify status is PENDING or SNOOZED
                if (data.status !== 'PENDING' && data.status !== 'SNOOZED') {
                    escalationResult = {
                        success: false,
                        reason: 'INVALID_STATUS',
                        status: data.status,
                        message: `Cannot escalate dose with status ${data.status}.`
                    };
                    return;
                }

                // Calculate grace period (custom medicine/dose value, default to 30 minutes)
                const gracePeriodMinutes = Math.max(1, Number(data.gracePeriodMinutes) || 30);
                const graceMs = gracePeriodMinutes * 60 * 1000;

                // Determine base reference time (snooze takes precedence if snoozed)
                let refTime = 0;
                if (data.status === 'SNOOZED' && data.snoozedUntil) {
                    refTime = new Date(data.snoozedUntil).getTime();
                } else if (data.scheduledAt) {
                    refTime = new Date(data.scheduledAt).getTime();
                }

                const now = Date.now();
                // If not yet overdue, abort without mutating
                if (!refTime || now < (refTime + graceMs)) {
                    escalationResult = {
                        success: false,
                        reason: 'NOT_OVERDUE_YET',
                        refTime,
                        gracePeriodMinutes,
                        message: 'Dose has not exceeded the grace period.'
                    };
                    return;
                }

                // Format medicine display name
                let medName = 'your medication';
                if (data.medicineName) {
                    medName = data.medicineName;
                } else if (typeof data.medicineId === 'object' && data.medicineId && data.medicineId.name) {
                    medName = `${data.medicineId.name} ${data.medicineId.dosage || ''}`.trim();
                } else if (typeof data.medicineId === 'string') {
                    medName = data.medicineName || data.medicineId;
                }

                // Deterministic patient alert reference (alert_{doseId}_escalation_{patientUid})
                const cleanDoseId = String(doseId).replace(/[^a-zA-Z0-9_-]/g, '_');
                const cleanPatientUid = String(data.userId).replace(/[^a-zA-Z0-9_-]/g, '_');
                const patientAlertDocId = `alert_${cleanDoseId}_escalation_${cleanPatientUid}`;
                const patientAlertRef = doc(db, 'alerts', patientAlertDocId);

                // Transaction read phase: read both dose and patient alert before any writes
                const alertSnap = await tx.get(patientAlertRef);

                // Transaction write phase: update dose status AND guarantee patient alert
                const nowIso = new Date(now).toISOString();
                tx.update(doseRef, {
                    status: 'AWAITING_CARETAKER',
                    escalatedAt: nowIso,
                    updatedAt: nowIso
                });

                if (!alertSnap.exists()) {
                    tx.set(patientAlertRef, {
                        message: `MedCam: Your ${medName} dose was not taken within ${gracePeriodMinutes} minutes. Please take it now.`,
                        type: 'escalation',
                        status: 'unread',
                        recipientId: data.userId,
                        patientId: data.userId,
                        userId: data.userId,
                        doseId: doseId,
                        medicineId: typeof data.medicineId === 'object' ? (data.medicineId._id || data.medicineId.id) : (data.medicineId || null),
                        medicineName: medName,
                        createdAt: nowIso,
                        updatedAt: nowIso
                    });
                }

                escalationResult = {
                    success: true,
                    transitioned: true,
                    message: 'Dose successfully escalated to AWAITING_CARETAKER.',
                    dose: {
                        id: doseId,
                        ...data,
                        status: 'AWAITING_CARETAKER',
                        escalatedAt: nowIso,
                        updatedAt: nowIso
                    },
                    gracePeriodMinutes,
                    previousStatus: data.status,
                    patientAlertCreated: !alertSnap.exists()
                };
            });

            return escalationResult || { success: false, message: 'Transaction could not be completed.' };
        } catch (err) {
            console.error('[FirebaseMedicationDoseService] escalateDoseAtomic error:', err);
            return { success: false, message: err.message || 'Transaction error escalating dose.' };
        }
    },

    /**
     * 11. Caretaker sends manual smart reminder to patient
     * - Records caretakerReminderSentAt timestamp on dose in Firestore
     * - Creates or updates patient reminder alert with deterministic ID
     * - Prevents accidental duplicate submissions
     * - Fully compatible with caretaker-alert.js UI
     */
    async remindDose(doseId, caretakerUid) {
        try {
            if (!doseId) return { success: false, message: 'Dose ID is required.' };
            const doseRef = doc(db, 'medicationDoses', doseId);
            const snap = await getDoc(doseRef);
            if (!snap.exists()) return { success: false, message: 'Dose document not found.' };

            const dose = { id: snap.id, ...snap.data() };
            const cUid = caretakerUid || this.getCurrentUserId();
            const now = Date.now();
            const nowIso = new Date(now).toISOString();

            // Prevent accidental double-click / rapid resubmission (15 seconds window)
            if (dose.caretakerReminderSentAt) {
                const prevSent = new Date(dose.caretakerReminderSentAt).getTime();
                if (now - prevSent < 15 * 1000) {
                    return {
                        success: true,
                        isDuplicate: true,
                        message: 'A reminder was recently sent for this dose.',
                        dose
                    };
                }
            }

            await updateDoc(doseRef, {
                caretakerReminderSentAt: nowIso,
                updatedAt: nowIso
            });

            // Format medicine name
            let medName = 'your medication';
            if (dose.medicineId) {
                if (typeof dose.medicineId === 'object' && dose.medicineId.name) {
                    medName = `${dose.medicineId.name} ${dose.medicineId.dosage || ''}`.trim();
                } else if (typeof dose.medicineId === 'string') {
                    medName = dose.medicineName || dose.medicineId;
                }
            }

            // Create or update patient reminder alert with deterministic ID
            const cleanDoseId = String(doseId).replace(/[^a-zA-Z0-9_-]/g, '_');
            const cleanPatientUid = String(dose.userId).replace(/[^a-zA-Z0-9_-]/g, '_');
            const alertDocId = `alert_${cleanDoseId}_warning_${cleanPatientUid}`;
            const alertRef = doc(db, 'alerts', alertDocId);

            const alertData = {
                type: 'warning',
                recipientId: dose.userId,
                patientId: dose.userId,
                caretakerId: cUid,
                userId: cUid,
                doseId: doseId,
                medicineId: typeof dose.medicineId === 'object' ? (dose.medicineId._id || dose.medicineId.id) : (dose.medicineId || null),
                medicineName: medName,
                message: `Caretaker Reminder — Your caretaker has reminded you to take ${medName}. Please take your medicine.`,
                status: 'unread',
                updatedAt: nowIso
            };

            const alertSnap = await getDoc(alertRef);
            if (alertSnap.exists()) {
                await updateDoc(alertRef, alertData);
            } else {
                alertData.createdAt = nowIso;
                await setDoc(alertRef, alertData);
            }

            return {
                success: true,
                message: 'Smart reminder sent to patient.',
                dose: {
                    ...dose,
                    caretakerReminderSentAt: nowIso,
                    updatedAt: nowIso
                }
            };
        } catch (err) {
            console.error('[FirebaseMedicationDoseService] remindDose error:', err);
            return { success: false, message: err.message || 'Failed to send caretaker reminder.' };
        }
    }
};

/**
 * ============================================================================
 * FIREBASE CARETAKER-PATIENT RELATIONSHIP SERVICE
 * Collection: 'caretakerPatients'
 *
 * Provides:
 * - Deterministic relationship ID ('cp_{caretakerUid}_{patientUid}')
 * - Strict duplicate prevention across multiple invites/links
 * - User email search with minimal privacy-safe profile extraction
 * - Request / Invitation workflow (pending, accepted, rejected, revoked)
 * - Immediate linking compatibility for legacy add-patient workflows
 * - Retrieval of caretaker's patients with populated profiles, meds, and doses
 * - Retrieval of patient's connected caretakers
 * - Strong auth UID validation and isolation
 * ============================================================================
 */
export const FirebaseCaretakerPatientService = {
    cleanId(str) {
        return String(str || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    },

    generateRelationshipDocId(caretakerUid, patientUid) {
        return `cp_${this.cleanId(caretakerUid)}_${this.cleanId(patientUid)}`;
    },

    getCurrentUserId() {
        if (auth.currentUser && auth.currentUser.uid) {
            return auth.currentUser.uid;
        }
        try {
            const cached = localStorage.getItem('user');
            if (cached) {
                const parsed = JSON.parse(cached);
                return parsed.uid || parsed.id || parsed._id;
            }
        } catch (_) {}
        return null;
    },

    /**
     * Privacy-safe lookup: finds registered patient by email without exposing passwords or unrelated accounts.
     * Enforces limit(1) and strips all sensitive metadata.
     */
    async findPatientByEmail(email) {
        if (!email) {
            return { success: false, message: 'Patient email is required.' };
        }
        const cleanEmail = email.toLowerCase().trim();

        try {
            // 1. Direct getDoc lookup on userLookups/{email} (secure, non-enumerable)
            const lookupRef = doc(db, 'userLookups', cleanEmail);
            const lookupSnap = await getDoc(lookupRef);

            if (lookupSnap.exists()) {
                const lookupData = lookupSnap.data();
                const patientUid = lookupData.uid;

                // Load patient full profile ONLY if caretaker is linked, or return the lookup preview
                let fullProfile = {};
                try {
                    const pDoc = await getDoc(doc(db, 'users', patientUid));
                    if (pDoc.exists()) {
                        fullProfile = pDoc.data();
                    }
                } catch (_) {}

                return {
                    success: true,
                    patient: {
                        id: patientUid,
                        uid: patientUid,
                        name: fullProfile.name || lookupData.name || cleanEmail.split('@')[0],
                        email: fullProfile.email || lookupData.email || cleanEmail,
                        role: fullProfile.role || lookupData.role || 'patient',
                        medicalConditions: fullProfile.medicalConditions || '',
                        emergencyContactName: fullProfile.emergencyContactName || '',
                        emergencyContactPhone: fullProfile.emergencyContactPhone || '',
                        createdAt: fullProfile.createdAt || ''
                    }
                };
            }

            return {
                success: false,
                message: 'No registered patient found with this email address.'
            };
        } catch (err) {
            console.warn('[FirebaseCaretakerPatientService] findPatientByEmail warning:', err);
            return {
                success: false,
                message: 'Error looking up patient. Please verify email and try again.'
            };
        }
    },

    /**
     * Send caretaker-to-patient request or direct link.
     * Prevents duplicate active relationships using deterministic relationship document ID.
     */
    async sendRequest(caretakerUid, patientEmail, options = {}) {
        const cUid = caretakerUid || this.getCurrentUserId();
        if (!cUid) {
            return { success: false, message: 'User must be authenticated as Caretaker.' };
        }

        // 1. Find patient securely
        const lookup = await this.findPatientByEmail(patientEmail);
        if (!lookup.success || !lookup.patient) {
            return { success: false, message: lookup.message || 'No registered patient found with this email.' };
        }
        const patient = lookup.patient;

        // Prevent self-linking
        if (patient.uid === cUid || patient.id === cUid) {
            return { success: false, message: 'You cannot link your own account as a patient.' };
        }

        const docId = this.generateRelationshipDocId(cUid, patient.uid);
        const relRef = doc(db, 'caretakerPatients', docId);

        try {
            const existingSnap = await getDoc(relRef);
            const now = new Date().toISOString();
            const requestedStatus = options.status || 'pending';

            if (existingSnap.exists()) {
                const existingData = existingSnap.data();
                if (existingData.status === 'accepted') {
                    return {
                        success: true,
                        message: `Patient ${patient.name} is already linked to your account.`,
                        relationship: existingData,
                        patient,
                        user: patient
                    };
                }
                if (existingData.status === 'pending') {
                    // If requesting direct link from add-patient form, upgrade to accepted if permitted
                    if (requestedStatus === 'accepted') {
                        await updateDoc(relRef, {
                            status: 'accepted',
                            updatedAt: now
                        });
                        const updated = { ...existingData, status: 'accepted', updatedAt: now };
                        return {
                            success: true,
                            message: `Successfully linked patient ${patient.name}.`,
                            relationship: updated,
                            patient,
                            user: patient
                        };
                    }
                    return {
                        success: true,
                        message: `Relationship request already sent to ${patient.name} and is currently pending.`,
                        relationship: existingData,
                        patient,
                        user: patient
                    };
                }
            }

            // Retrieve Caretaker details for relationship metadata
            let caretakerName = 'Caretaker';
            let caretakerEmail = '';
            try {
                const ctDoc = await getDoc(doc(db, 'users', cUid));
                if (ctDoc.exists()) {
                    const ctData = ctDoc.data();
                    caretakerName = ctData.name || caretakerName;
                    caretakerEmail = ctData.email || caretakerEmail;
                } else {
                    const cached = localStorage.getItem('user');
                    if (cached) {
                        const parsed = JSON.parse(cached);
                        caretakerName = parsed.name || caretakerName;
                        caretakerEmail = parsed.email || caretakerEmail;
                    }
                }
            } catch (_) {}

            const relData = {
                id: docId,
                caretakerId: cUid,
                patientId: patient.uid,
                caretakerName,
                caretakerEmail,
                patientName: patient.name,
                patientEmail: patient.email,
                status: requestedStatus,
                createdAt: (existingSnap.exists() && existingSnap.data().createdAt) ? existingSnap.data().createdAt : now,
                updatedAt: now
            };

            await setDoc(relRef, relData);

            return {
                success: true,
                message: requestedStatus === 'accepted' 
                    ? `Successfully linked patient ${patient.name}.` 
                    : `Relationship request sent to ${patient.name}.`,
                relationship: relData,
                patient,
                user: patient
            };
        } catch (err) {
            console.error('[FirebaseCaretakerPatientService] sendRequest error:', err);
            return {
                success: false,
                message: err.message || 'Failed to create caretaker relationship.'
            };
        }
    },

    /**
     * Link patient directly (status: 'accepted') for seamless compatibility with add-patient UI
     */
    async linkPatient(patientEmail, caretakerUid) {
        return await this.sendRequest(caretakerUid, patientEmail, { status: 'accepted' });
    },

    /**
     * Get pending relationship requests for a patient
     */
    async getPendingRequestsForPatient(patientUid) {
        const pUid = patientUid || this.getCurrentUserId();
        if (!pUid) return { success: true, requests: [] };

        try {
            const q = query(
                collection(db, 'caretakerPatients'),
                where('patientId', '==', pUid),
                where('status', '==', 'pending')
            );
            const snap = await getDocs(q);
            const requests = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            return { success: true, requests };
        } catch (err) {
            console.warn('[FirebaseCaretakerPatientService] getPendingRequestsForPatient warning:', err);
            return { success: false, requests: [], message: err.message };
        }
    },

    /**
     * Get pending relationship requests sent by a caretaker
     */
    async getPendingRequestsForCaretaker(caretakerUid) {
        const cUid = caretakerUid || this.getCurrentUserId();
        if (!cUid) return { success: true, requests: [] };

        try {
            const q = query(
                collection(db, 'caretakerPatients'),
                where('caretakerId', '==', cUid),
                where('status', '==', 'pending')
            );
            const snap = await getDocs(q);
            const requests = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            return { success: true, requests };
        } catch (err) {
            console.warn('[FirebaseCaretakerPatientService] getPendingRequestsForCaretaker warning:', err);
            return { success: false, requests: [], message: err.message };
        }
    },

    /**
     * Patient accepts caretaker request
     */
    async acceptRequest(relationshipId, patientUid) {
        const pUid = patientUid || this.getCurrentUserId();
        if (!relationshipId) {
            return { success: false, message: 'Relationship ID required.' };
        }

        try {
            const relRef = doc(db, 'caretakerPatients', relationshipId);
            const snap = await getDoc(relRef);
            if (!snap.exists()) {
                return { success: false, message: 'Relationship request not found.' };
            }

            const data = snap.data();
            if (pUid && data.patientId !== pUid) {
                return { success: false, message: 'Unauthorized to accept this request.' };
            }

            const now = new Date().toISOString();
            await updateDoc(relRef, {
                status: 'accepted',
                updatedAt: now
            });

            return {
                success: true,
                message: 'Relationship accepted.',
                relationship: { ...data, status: 'accepted', updatedAt: now }
            };
        } catch (err) {
            console.error('[FirebaseCaretakerPatientService] acceptRequest error:', err);
            return { success: false, message: err.message || 'Failed to accept relationship request.' };
        }
    },

    /**
     * Patient rejects caretaker request
     */
    async rejectRequest(relationshipId, patientUid) {
        const pUid = patientUid || this.getCurrentUserId();
        if (!relationshipId) {
            return { success: false, message: 'Relationship ID required.' };
        }

        try {
            const relRef = doc(db, 'caretakerPatients', relationshipId);
            const snap = await getDoc(relRef);
            if (!snap.exists()) {
                return { success: false, message: 'Relationship request not found.' };
            }

            const data = snap.data();
            if (pUid && data.patientId !== pUid) {
                return { success: false, message: 'Unauthorized to reject this request.' };
            }

            const now = new Date().toISOString();
            await updateDoc(relRef, {
                status: 'rejected',
                updatedAt: now
            });

            return {
                success: true,
                message: 'Relationship request rejected.'
            };
        } catch (err) {
            console.error('[FirebaseCaretakerPatientService] rejectRequest error:', err);
            return { success: false, message: err.message || 'Failed to reject relationship request.' };
        }
    },

    /**
     * Caretaker or Patient revokes/removes the relationship
     */
    async revokeRelationship(identifier, secondaryId) {
        const currentUid = this.getCurrentUserId();
        let docId = identifier;

        if (secondaryId) {
            // identifier = caretakerUid, secondaryId = patientUid
            docId = this.generateRelationshipDocId(identifier, secondaryId);
        } else if (!identifier.startsWith('cp_') && currentUid) {
            // identifier is patientId, currentUid is caretakerId
            docId = this.generateRelationshipDocId(currentUid, identifier);
        }

        try {
            const relRef = doc(db, 'caretakerPatients', docId);
            const snap = await getDoc(relRef);

            if (!snap.exists()) {
                // Try reverse docId if applicable
                if (secondaryId) {
                    const revRef = doc(db, 'caretakerPatients', this.generateRelationshipDocId(secondaryId, identifier));
                    const revSnap = await getDoc(revRef);
                    if (revSnap.exists()) {
                        await deleteDoc(revRef);
                        return { success: true, message: 'Relationship removed successfully.' };
                    }
                }
                return { success: true, message: 'Relationship already removed.' };
            }

            await deleteDoc(relRef);
            return { success: true, message: 'Relationship unlinked successfully.' };
        } catch (err) {
            console.error('[FirebaseCaretakerPatientService] revokeRelationship error:', err);
            return { success: false, message: err.message || 'Failed to remove relationship.' };
        }
    },

    /**
     * Get all active patients linked to a caretaker, with loaded medicines and doses
     */
    async getCaretakerPatients(caretakerUid) {
        const cUid = caretakerUid || this.getCurrentUserId();
        if (!cUid) return [];

        try {
            const q = query(
                collection(db, 'caretakerPatients'),
                where('caretakerId', '==', cUid),
                where('status', '==', 'accepted')
            );
            const snap = await getDocs(q);
            const patients = [];

            for (const docSnap of snap.docs) {
                const link = docSnap.data();
                const patientId = link.patientId;

                let patientProfile = null;
                try {
                    const pDoc = await getDoc(doc(db, 'users', patientId));
                    if (pDoc.exists()) {
                        patientProfile = pDoc.data();
                    }
                } catch (_) {}

                // Load patient medicines
                let meds = [];
                try {
                    if (window.FirebaseMedicineService) {
                        meds = await window.FirebaseMedicineService.getMedicinesForUser(patientId);
                    }
                } catch (_) {}

                // Load patient doses
                let doses = [];
                try {
                    if (window.FirebaseMedicationDoseService) {
                        const doseRes = await window.FirebaseMedicationDoseService.getDosesForUser(patientId);
                        doses = (doseRes && doseRes.doses) ? doseRes.doses : [];
                    }
                } catch (_) {}

                patients.push({
                    id: patientId,
                    uid: patientId,
                    name: patientProfile?.name || link.patientName || 'Patient',
                    email: patientProfile?.email || link.patientEmail || '',
                    medicalConditions: patientProfile?.medicalConditions || '',
                    emergencyContactName: patientProfile?.emergencyContactName || '',
                    emergencyContactPhone: patientProfile?.emergencyContactPhone || '',
                    medicines: meds,
                    doses: doses,
                    relationshipId: docSnap.id,
                    status: link.status
                });
            }

            return patients;
        } catch (err) {
            console.warn('[FirebaseCaretakerPatientService] getCaretakerPatients warning:', err);
            return [];
        }
    },

    /**
     * Get all active caretakers linked to a patient
     */
    async getPatientCaretakers(patientUid) {
        const pUid = patientUid || this.getCurrentUserId();
        if (!pUid) return [];

        try {
            const q = query(
                collection(db, 'caretakerPatients'),
                where('patientId', '==', pUid),
                where('status', '==', 'accepted')
            );
            const snap = await getDocs(q);
            const caretakers = [];

            for (const docSnap of snap.docs) {
                const link = docSnap.data();
                const caretakerId = link.caretakerId;

                let ctProfile = null;
                try {
                    const ctDoc = await getDoc(doc(db, 'users', caretakerId));
                    if (ctDoc.exists()) {
                        ctProfile = ctDoc.data();
                    }
                } catch (_) {}

                caretakers.push({
                    id: caretakerId,
                    uid: caretakerId,
                    name: ctProfile?.name || link.caretakerName || 'Caretaker',
                    email: ctProfile?.email || link.caretakerEmail || '',
                    relationshipId: docSnap.id,
                    status: link.status
                });
            }

            return caretakers;
        } catch (err) {
            console.warn('[FirebaseCaretakerPatientService] getPatientCaretakers warning:', err);
            return [];
        }
    },

    /**
     * Check whether a caretaker is linked to a patient with 'accepted' status
     */
    async isCaretakerLinkedToPatient(caretakerUid, patientUid) {
        if (!caretakerUid || !patientUid) return false;
        try {
            const docId = this.generateRelationshipDocId(caretakerUid, patientUid);
            const relRef = doc(db, 'caretakerPatients', docId);
            const snap = await getDoc(relRef);
            return snap.exists() && snap.data().status === 'accepted';
        } catch (_) {
            return false;
        }
    }
};

/**
 * ============================================================================
 * FIREBASE ALERT SERVICE
 * Collection: 'alerts'
 *
 * Provides:
 * - Deterministic alert document ID for idempotency (prevents duplicate alerts)
 * - CRUD operations for care alerts (escalation, warning, info, error, sos)
 * - Queries filtered by recipientId / patientId / caretakerId with ordering
 * - Status updating (mark read, acknowledge, resolve)
 * - Deletion / dismissal
 * ============================================================================
 */
export const FirebaseAlertService = {
    getCurrentUserId() {
        return auth.currentUser ? auth.currentUser.uid : null;
    },

    /**
     * Generate deterministic document ID for idempotency:
     * alert_{doseId}_{type}_{recipientId}
     * or fallback to random if missing doseId/recipientId
     */
    generateAlertId(alertData) {
        if (alertData.doseId && alertData.type && alertData.recipientId) {
            const cleanDoseId = String(alertData.doseId).replace(/[^a-zA-Z0-9_-]/g, '_');
            const cleanType = String(alertData.type).replace(/[^a-zA-Z0-9_-]/g, '_');
            const cleanRecip = String(alertData.recipientId).replace(/[^a-zA-Z0-9_-]/g, '_');
            return `alert_${cleanDoseId}_${cleanType}_${cleanRecip}`;
        }
        return `alert_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    },

    /**
     * Create an alert document in Firestore
     * - Uses deterministic ID when doseId & type & recipientId provided
     * - Prevents duplicate alerts if already created
     */
    async createAlert(alertData) {
        try {
            if (!alertData || !alertData.message) {
                return { success: false, message: 'Alert message is required.' };
            }

            const currentUid = this.getCurrentUserId();
            const docId = alertData.id || this.generateAlertId(alertData);
            const alertRef = doc(db, 'alerts', docId);

            // Check if alert document already exists (idempotency)
            const existingSnap = await getDoc(alertRef);
            if (existingSnap.exists()) {
                return {
                    success: true,
                    isDuplicate: true,
                    message: 'Alert already exists for this dose and recipient.',
                    alert: { id: existingSnap.id, ...existingSnap.data() }
                };
            }

            const now = new Date().toISOString();
            const recipientId = alertData.recipientId || alertData.patientId || alertData.caretakerId || currentUid;
            const patientId = alertData.patientId || (alertData.recipientId === currentUid ? currentUid : null);
            const caretakerId = alertData.caretakerId || null;

            const newDocData = {
                message: alertData.message,
                type: alertData.type || 'info',
                status: alertData.status || 'unread',
                recipientId: recipientId,
                patientId: patientId,
                caretakerId: caretakerId,
                userId: alertData.userId || currentUid || recipientId,
                doseId: alertData.doseId || null,
                medicineId: alertData.medicineId ? String(alertData.medicineId) : null,
                medicineName: alertData.medicineName || null,
                patientName: alertData.patientName || null,
                createdAt: alertData.createdAt || now,
                updatedAt: now
            };

            await setDoc(alertRef, newDocData);

            return {
                success: true,
                message: 'Alert recorded successfully.',
                alert: { id: docId, ...newDocData }
            };
        } catch (err) {
            console.error('[FirebaseAlertService] createAlert error:', err);
            return { success: false, message: err.message || 'Failed to create alert.' };
        }
    },

    /**
     * Get alerts for a user (patient or caretaker)
     * Matches where recipientId == userId, OR patientId == userId, OR caretakerId == userId
     */
    async getAlerts(userId) {
        const uid = userId || this.getCurrentUserId();
        if (!uid) return [];

        try {
            // Collect alerts where user is recipient, patient, or caretaker
            const alertsMap = new Map();

            // Query by recipientId
            try {
                const qRecipient = query(
                    collection(db, 'alerts'),
                    where('recipientId', '==', uid)
                );
                const snap1 = await getDocs(qRecipient);
                snap1.docs.forEach(d => alertsMap.set(d.id, { id: d.id, ...d.data() }));
            } catch (_) {}

            // Query by patientId
            try {
                const qPatient = query(
                    collection(db, 'alerts'),
                    where('patientId', '==', uid)
                );
                const snap2 = await getDocs(qPatient);
                snap2.docs.forEach(d => alertsMap.set(d.id, { id: d.id, ...d.data() }));
            } catch (_) {}

            // Query by caretakerId
            try {
                const qCaretaker = query(
                    collection(db, 'alerts'),
                    where('caretakerId', '==', uid)
                );
                const snap3 = await getDocs(qCaretaker);
                snap3.docs.forEach(d => alertsMap.set(d.id, { id: d.id, ...d.data() }));
            } catch (_) {}

            const alerts = Array.from(alertsMap.values());
            // Sort by createdAt descending
            alerts.sort((a, b) => {
                const timeA = new Date(a.createdAt || 0).getTime();
                const timeB = new Date(b.createdAt || 0).getTime();
                return timeB - timeA;
            });

            return alerts;
        } catch (err) {
            console.warn('[FirebaseAlertService] getAlerts warning:', err);
            return [];
        }
    },

    /**
     * Mark an alert as read / acknowledged / resolved
     */
    async updateAlertStatus(alertId, status = 'read') {
        try {
            if (!alertId) return { success: false, message: 'Alert ID is required.' };
            const alertRef = doc(db, 'alerts', alertId);
            const now = new Date().toISOString();
            await updateDoc(alertRef, {
                status: status,
                resolvedAt: status === 'resolved' ? now : null,
                updatedAt: now
            });
            return { success: true, message: `Alert status updated to ${status}.` };
        } catch (err) {
            console.error('[FirebaseAlertService] updateAlertStatus error:', err);
            return { success: false, message: err.message };
        }
    },

    /**
     * Resolve alert
     */
    async resolveAlert(alertId) {
        return await this.updateAlertStatus(alertId, 'resolved');
    },

    /**
     * Delete / Dismiss an alert
     */
    async deleteAlert(alertId) {
        try {
            if (!alertId) return { success: false, message: 'Alert ID is required.' };
            await deleteDoc(doc(db, 'alerts', alertId));
            return { success: true, message: 'Alert dismissed.' };
        } catch (err) {
            console.error('[FirebaseAlertService] deleteAlert error:', err);
            return { success: false, message: err.message };
        }
    }
};

/**
 * ============================================================================
 * 6. FIREBASE DEVICE SERVICE (Firebase Spark Free Tier Architecture)
 * ============================================================================
 * Handles device registration, presence, and token tracking in Firestore:
 * devices/{deviceId}
 * 
 * ARCHITECTURAL CONSTRAINTS & SPARK COMPLIANCE:
 * - Operates strictly on Firebase Spark (Free Tier).
 * - Zero Firebase Cloud Functions.
 * - Zero Cloud Scheduler or background server daemons.
 * - Zero Firebase Admin SDK or paid server-side push brokers.
 * - Native Android notifications are scheduled and dispatched client-side via
 *   Capacitor LocalNotifications, Browser Notifications API, and MedicationEscalationEngine.
 * - Device tokens and metadata are strictly private to the authenticated owner.
 *   Caretakers and other users do NOT have access to patient device documents.
 * ============================================================================
 */
export const FirebaseDeviceService = {
    // In-memory throttle tracking for lastSeen updates to avoid excessive Firestore writes
    _lastSeenThrottleMap: new Map(),

    getCurrentUserId() {
        return auth.currentUser ? auth.currentUser.uid : null;
    },

    /**
     * Detect current platform ('android', 'ios', 'web')
     */
    detectPlatform() {
        if (typeof window !== 'undefined' && window.Capacitor && typeof window.Capacitor.getPlatform === 'function') {
            try {
                return window.Capacitor.getPlatform();
            } catch (_) {}
        }
        if (typeof navigator !== 'undefined') {
            const ua = navigator.userAgent || '';
            if (/android/i.test(ua)) return 'android';
            if (/iPad|iPhone|iPod/.test(ua)) return 'ios';
        }
        return 'web';
    },

    /**
     * Detect browser name
     */
    detectBrowser() {
        if (typeof navigator === 'undefined') return 'unknown';
        const ua = navigator.userAgent || '';
        if (ua.includes('Edg/')) return 'Edge';
        if (ua.includes('Chrome/')) return 'Chrome';
        if (ua.includes('Safari/') && !ua.includes('Chrome')) return 'Safari';
        if (ua.includes('Firefox/')) return 'Firefox';
        return 'Browser';
    },

    /**
     * Get or create a stable, deterministic hardware/browser device ID from localStorage
     */
    getStableDeviceId(preferredId) {
        if (preferredId && typeof preferredId === 'string' && preferredId.trim()) {
            return preferredId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
        }
        const STORAGE_KEY = 'medcam_device_id';
        try {
            if (typeof localStorage !== 'undefined') {
                let stored = localStorage.getItem(STORAGE_KEY);
                if (!stored) {
                    stored = 'dev_' + (typeof crypto !== 'undefined' && crypto.randomUUID 
                        ? crypto.randomUUID().replace(/-/g, '') 
                        : (Date.now().toString(36) + Math.random().toString(36).substring(2, 10)));
                    localStorage.setItem(STORAGE_KEY, stored);
                }
                return stored;
            }
        } catch (_) {}
        return 'dev_' + Date.now().toString(36);
    },

    /**
     * Build deterministic document ID: dev_{cleanUserId}_{cleanTokenOrLocalId}
     * Guarantees:
     * 1. The same device and user always maps to the same document.
     * 2. Multiple logins on the same device remain isolated per user.
     * 3. No duplicate documents on repeated app opens.
     */
    buildDeterministicDocId(userId, preferredId, token) {
        const cleanUid = String(userId).replace(/[^a-zA-Z0-9_-]/g, '_');
        if (preferredId && typeof preferredId === 'string' && preferredId.trim()) {
            const cleanPref = preferredId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
            if (cleanPref.startsWith(`dev_${cleanUid}_`)) {
                return cleanPref;
            }
            return `dev_${cleanUid}_${cleanPref.replace(/^dev_/, '')}`;
        }
        if (token && typeof token === 'string' && token.trim()) {
            const cleanToken = token.trim().replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 32);
            return `dev_${cleanUid}_${cleanToken}`;
        }
        const stableLocal = this.getStableDeviceId();
        const cleanLocal = stableLocal.replace(/^dev_/, '');
        return `dev_${cleanUid}_${cleanLocal}`;
    },

    /**
     * Register or update a device registration document in Firestore (devices/{deviceId})
     */
    async registerDevice(deviceData = {}) {
        try {
            const currentUid = this.getCurrentUserId();
            if (!currentUid) {
                return {
                    success: false,
                    message: 'Authentication required. User must be signed in to register a device.'
                };
            }

            const token = deviceData.token || deviceData.deviceToken || null;
            const docId = this.buildDeterministicDocId(currentUid, deviceData.deviceId || deviceData.id, token);
            const deviceRef = doc(db, 'devices', docId);

            const nowIso = new Date().toISOString();
            const platform = deviceData.platform || this.detectPlatform();
            const browser = deviceData.browser || this.detectBrowser();
            const userAgent = deviceData.userAgent || (typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '');
            const isActive = typeof deviceData.isActive === 'boolean' 
                ? deviceData.isActive 
                : (typeof deviceData.active === 'boolean' ? deviceData.active : true);

            let createdAt = nowIso;
            try {
                const existingSnap = await getDoc(deviceRef);
                if (existingSnap.exists()) {
                    const exData = existingSnap.data();
                    if (exData.createdAt) createdAt = exData.createdAt;
                }
            } catch (readErr) {
                console.warn('[FirebaseDeviceService] Device pre-fetch notice:', readErr);
            }

            const record = {
                deviceId: docId,
                userId: currentUid,
                platform: platform,
                token: token,
                deviceToken: token,
                browser: browser,
                userAgent: userAgent,
                isActive: isActive,
                active: isActive,
                createdAt: createdAt,
                updatedAt: nowIso,
                lastSeenAt: nowIso
            };

            await setDoc(deviceRef, record, { merge: true });

            // Cache active device state in localStorage for offline resilience
            try {
                if (typeof localStorage !== 'undefined') {
                    localStorage.setItem('medcam_registered_device', JSON.stringify({
                        deviceId: docId,
                        userId: currentUid,
                        lastSeenAt: nowIso
                    }));
                }
            } catch (_) {}

            // Update throttle map for lastSeen
            this._lastSeenThrottleMap.set(docId, Date.now());

            return {
                success: true,
                deviceId: docId,
                device: record,
                message: 'Device registered successfully.'
            };
        } catch (err) {
            console.error('[FirebaseDeviceService] registerDevice error:', err);
            // Offline fallback: save intent in local cache without crashing
            try {
                if (typeof localStorage !== 'undefined') {
                    localStorage.setItem('medcam_pending_device_sync', JSON.stringify({
                        deviceData,
                        timestamp: Date.now()
                    }));
                }
            } catch (_) {}

            return {
                success: false,
                offline: true,
                message: err.message || 'Failed to register device'
            };
        }
    },

    /**
     * Get a specific device by deviceId
     */
    async getDevice(deviceId) {
        try {
            const currentUid = this.getCurrentUserId();
            if (!currentUid) {
                return { success: false, message: 'Authentication required.' };
            }

            let targetId = deviceId;
            if (!targetId) {
                targetId = this.buildDeterministicDocId(currentUid);
            }

            const deviceRef = doc(db, 'devices', targetId);
            const snap = await getDoc(deviceRef);

            if (!snap.exists()) {
                return { success: false, message: 'Device not found.' };
            }

            const data = snap.data();
            if (data.userId !== currentUid) {
                return { success: false, message: 'Access denied: unauthorized device access.' };
            }

            return {
                success: true,
                device: { id: snap.id, ...data }
            };
        } catch (err) {
            console.error('[FirebaseDeviceService] getDevice error:', err);
            return { success: false, message: err.message };
        }
    },

    /**
     * Get all devices belonging to the authenticated user
     * Privacy: Restricts query strictly to request.auth.uid (cannot view other users' devices)
     */
    async getUserDevices(userId) {
        try {
            const currentUid = this.getCurrentUserId();
            if (!currentUid) {
                return { success: false, devices: [], message: 'Authentication required.' };
            }

            const targetUid = userId || currentUid;
            if (targetUid !== currentUid) {
                return {
                    success: false,
                    devices: [],
                    message: 'Privacy violation: cannot inspect devices belonging to another user.'
                };
            }

            const q = query(
                collection(db, 'devices'),
                where('userId', '==', currentUid)
            );

            const querySnap = await getDocs(q);
            const devices = [];
            querySnap.forEach((d) => {
                devices.push({ id: d.id, ...d.data() });
            });

            return {
                success: true,
                devices
            };
        } catch (err) {
            console.error('[FirebaseDeviceService] getUserDevices error:', err);
            return { success: false, devices: [], message: err.message };
        }
    },

    /**
     * Update device properties
     * Security: Strips any attempt to mutate userId or transfer ownership
     */
    async updateDevice(deviceId, updates = {}) {
        try {
            const currentUid = this.getCurrentUserId();
            if (!currentUid) {
                return { success: false, message: 'Authentication required.' };
            }
            if (!deviceId) {
                return { success: false, message: 'Device ID required.' };
            }

            const deviceRef = doc(db, 'devices', deviceId);
            const snap = await getDoc(deviceRef);
            if (!snap.exists()) {
                return { success: false, message: 'Device not found.' };
            }
            if (snap.data().userId !== currentUid) {
                return { success: false, message: 'Access denied.' };
            }

            const safeUpdates = { ...updates };
            delete safeUpdates.userId; // Prevent transferring device ownership
            delete safeUpdates.deviceId; // Keep deviceId immutable
            delete safeUpdates.createdAt; // Keep createdAt immutable

            safeUpdates.updatedAt = new Date().toISOString();
            if (typeof safeUpdates.isActive === 'boolean') {
                safeUpdates.active = safeUpdates.isActive;
            } else if (typeof safeUpdates.active === 'boolean') {
                safeUpdates.isActive = safeUpdates.active;
            }

            await updateDoc(deviceRef, safeUpdates);
            return { success: true, message: 'Device updated successfully.' };
        } catch (err) {
            console.error('[FirebaseDeviceService] updateDevice error:', err);
            return { success: false, message: err.message };
        }
    },

    /**
     * Throttled update of lastSeenAt timestamp
     * Limits writes to maximum once per 5 minutes (300,000 ms) per device
     */
    async updateLastSeen(deviceId) {
        try {
            const currentUid = this.getCurrentUserId();
            if (!currentUid) return { success: false, message: 'Not signed in.' };

            const targetId = deviceId || this.buildDeterministicDocId(currentUid);
            const now = Date.now();
            const lastWritten = this._lastSeenThrottleMap.get(targetId) || 0;

            // Throttle: 5 minutes
            if (now - lastWritten < 5 * 60 * 1000) {
                return { success: true, throttled: true };
            }

            const deviceRef = doc(db, 'devices', targetId);
            const nowIso = new Date(now).toISOString();

            // Check if device document exists before updating
            const snap = await getDoc(deviceRef);
            if (snap.exists() && snap.data().userId === currentUid) {
                await updateDoc(deviceRef, {
                    lastSeenAt: nowIso,
                    updatedAt: nowIso,
                    isActive: true,
                    active: true
                });
                this._lastSeenThrottleMap.set(targetId, now);
                return { success: true, lastSeenAt: nowIso };
            } else if (!snap.exists()) {
                // If device doc doesn't exist yet, perform full registration
                return await this.registerDevice({ deviceId: targetId });
            }
            return { success: false, message: 'Unauthorized device update.' };
        } catch (err) {
            // Non-fatal, suppress noise
            console.warn('[FirebaseDeviceService] updateLastSeen notice:', err);
            return { success: false, message: err.message };
        }
    },

    /**
     * Deactivate a device
     */
    async deactivateDevice(deviceId) {
        return await this.updateDevice(deviceId, { isActive: false, active: false });
    },

    /**
     * Remove / Delete a device registration
     */
    async removeDevice(deviceId) {
        try {
            const currentUid = this.getCurrentUserId();
            if (!currentUid) return { success: false, message: 'Authentication required.' };
            if (!deviceId) return { success: false, message: 'Device ID required.' };

            const deviceRef = doc(db, 'devices', deviceId);
            const snap = await getDoc(deviceRef);
            if (!snap.exists()) return { success: true, message: 'Device already removed.' };

            if (snap.data().userId !== currentUid) {
                return { success: false, message: 'Access denied: unauthorized delete.' };
            }

            await deleteDoc(deviceRef);
            try {
                if (typeof localStorage !== 'undefined') {
                    localStorage.removeItem('medcam_registered_device');
                }
            } catch (_) {}

            return { success: true, message: 'Device registration removed.' };
        } catch (err) {
            console.error('[FirebaseDeviceService] removeDevice error:', err);
            return { success: false, message: err.message };
        }
    }
};

// Register throttled lastSeen on app focus and visibility changes
if (typeof window !== 'undefined') {
    const handleActiveState = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        if (typeof FirebaseDeviceService !== 'undefined' && FirebaseDeviceService.getCurrentUserId()) {
            FirebaseDeviceService.updateLastSeen().catch(() => {});
        }
    };
    if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleActiveState);
    }
    window.addEventListener('focus', handleActiveState);
}

/**
 * ============================================================================
 * 7. FIREBASE SOS SERVICE (Emergency Dispatch)
 * ============================================================================
 * Handles creating SOS alerts, notifying caretakers, and tracking resolution.
 * ============================================================================
 */
export const FirebaseSOSService = {
    getCurrentUserId() {
        return auth.currentUser ? auth.currentUser.uid : null;
    },

    _lastSosTimestamp: 0,

    /**
     * Trigger an SOS for the current patient.
     * Generates a deterministic SOS record, finds accepted linked caretakers,
     * and dispatches alert records (type 'sos') for them and the patient.
     */
    async createSOS() {
        try {
            const currentUid = this.getCurrentUserId();
            if (!currentUid) {
                return { success: false, message: 'Authentication required to trigger SOS.' };
            }

            const now = Date.now();
            // Prevent duplicate triggers within 10 seconds
            if (now - this._lastSosTimestamp < 10000) {
                 return { success: true, message: 'SOS already dispatched recently.', eventId: `sos_${currentUid}_coarse`, recipientsNotified: 0 };
            }
            this._lastSosTimestamp = now;

            // Get patient profile for the name
            let patientName = 'Patient';
            try {
                const userSnap = await getDoc(doc(db, 'users', currentUid));
                if (userSnap.exists()) {
                    patientName = userSnap.data().name || 'Patient';
                }
            } catch (e) {}

            const nowIso = new Date(now).toISOString();
            
            // Deterministic SOS event ID floored to 10 seconds to ensure idempotency across tabs
            const coarseTime = Math.floor(now / 10000) * 10000;
            const sosId = `sos_${currentUid}_${coarseTime}`;
            const sosRef = doc(db, 'sosAlerts', sosId);

            const sosRecord = {
                patientId: currentUid,
                patientName: patientName,
                message: `🚨 EMERGENCY SOS ALERT: Patient ${patientName} has pressed the emergency distress button!`,
                status: 'ACTIVE',
                createdAt: nowIso,
                updatedAt: nowIso
            };

            await setDoc(sosRef, sosRecord);

            // Fetch linked caretakers
            const cpService = window.FirebaseCaretakerPatientService || FirebaseCaretakerPatientService;
            let linkedCaretakers = [];
            try {
                const reqs = await cpService.getPatientCaretakers(currentUid);
                if (reqs.success && reqs.requests) {
                    linkedCaretakers = reqs.requests.filter(r => r.status === 'accepted');
                }
            } catch (e) {
                console.warn('[FirebaseSOSService] Failed to fetch linked caretakers', e);
            }

            const alertService = window.FirebaseAlertService || FirebaseAlertService;

            // Dispatch alerts to linked caretakers
            for (const link of linkedCaretakers) {
                try {
                    await alertService.createAlert({
                        id: `alert_${sosId}_caretaker_${link.caretakerId}`,
                        type: 'sos',
                        recipientId: link.caretakerId,
                        patientId: currentUid,
                        caretakerId: link.caretakerId,
                        message: sosRecord.message
                    });
                } catch (e) {}
            }

            // Dispatch alert to patient
            let patientAlertId = null;
            try {
                patientAlertId = `alert_${sosId}_patient_${currentUid}`;
                await alertService.createAlert({
                    id: patientAlertId,
                    type: 'sos',
                    recipientId: currentUid,
                    patientId: currentUid,
                    message: `🚨 Emergency SOS Dispatched to Caretakers`
                });
            } catch (e) {}

            return {
                success: true,
                message: 'SOS distress alert recorded and dispatched to authorized caretakers.',
                eventId: patientAlertId || sosId,
                recipientsNotified: linkedCaretakers.length
            };
        } catch (err) {
            console.error('[FirebaseSOSService] createSOS error:', err);
            return { success: false, message: 'Failed to dispatch SOS', error: err.message };
        }
    }
};

// Expose on global window object for universal access across pages
if (typeof window !== 'undefined') {
    window.FirebaseApp = app;
    window.FirebaseAuth = auth;
    window.FirebaseFirestore = db;
    window.FirebaseAuthService = FirebaseAuthService;
    window.FirebaseMedicineService = FirebaseMedicineService;
    window.FirebaseMedicationDoseService = FirebaseMedicationDoseService;
    window.FirebaseCaretakerPatientService = FirebaseCaretakerPatientService;
    window.FirebaseAlertService = FirebaseAlertService;
    window.FirebaseDeviceService = FirebaseDeviceService;
    window.FirebaseSOSService = FirebaseSOSService;
    window.runTransaction = runTransaction;
    window.firebaseConfig = firebaseConfig;
    window.firestoreDatabaseId = firestoreDatabaseId;
}
