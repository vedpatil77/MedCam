// MedCam Secure Frontend API Client
let BASE_URL = window.AppConfig ? window.AppConfig.getApiBaseUrl() : (typeof window !== 'undefined' && window.location ? window.location.origin : "");

// Helper functions for secure token storage (PDF Section 20)
function getAuthToken() {
  return sessionStorage.getItem("medproject_jwt_token") || localStorage.getItem("medproject_jwt_token");
}

function setAuthToken(token, remember = true) {
  if (token) {
    if (remember) localStorage.setItem("medproject_jwt_token", token);
    sessionStorage.setItem("medproject_jwt_token", token);
  } else {
    localStorage.removeItem("medproject_jwt_token");
    sessionStorage.removeItem("medproject_jwt_token");
  }
}

function setBackendUrl() {
  // Obsolete: MedCam operates purely with direct Firebase Authentication and Firestore
}

// Authenticated API request engine
async function apiRequest(endpoint, method = "GET", data = null, retry401 = true) {
  const token = getAuthToken();
  const headers = {
    "Content-Type": "application/json"
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const userRole = localStorage.getItem("userRole") || "patient";
  headers["x-user-role"] = userRole;

  const options = {
    method: method,
    headers: headers
  };

  if (data) {
    options.body = JSON.stringify(data);
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    options.signal = controller.signal;

    const response = await fetch(BASE_URL + endpoint, options);
    clearTimeout(timeoutId);

    // Handle Token Expiration (401)
    if (response.status === 401 && retry401 && endpoint !== '/auth/login' && endpoint !== '/auth/signup') {
      setAuthToken(null);
      if (window.App) window.App.logout();
      return null;
    }

    const result = await response.json().catch(() => null);

    if (!response.ok) {
      const errMsg = (result && result.message) ? result.message : `HTTP Error ${response.status}`;
      if (typeof showToast !== 'undefined' && response.status !== 401) {
        showToast(errMsg, "error");
      }
      return { success: false, status: response.status, message: errMsg };
    }

    return result;
  } catch (error) {
    console.warn("API Offline / Connection Error:", BASE_URL + endpoint, error.message);
    return null;
  }
}

// ============================================================================
// AUTH & USER APIS (Bridged to Firebase Authentication & Firestore)
// ============================================================================

async function loginUser(email, password) {
  let attempts = 0;
  while (!window.FirebaseAuthService && attempts < 30) {
    await new Promise(r => setTimeout(r, 50));
    attempts++;
  }
  if (window.FirebaseAuthService) {
    return await window.FirebaseAuthService.logIn(email, password);
  }
  return { success: false, message: "Authentication service not loaded." };
}

async function registerUser(name, email, password, role = 'patient') {
  let attempts = 0;
  while (!window.FirebaseAuthService && attempts < 30) {
    await new Promise(r => setTimeout(r, 50));
    attempts++;
  }
  if (window.FirebaseAuthService) {
    return await window.FirebaseAuthService.signUp(name, email, password, role);
  }
  return { success: false, message: "Authentication service not loaded." };
}

async function updateRole(userId, role) {
  if (window.FirebaseAuthService) {
    const fbRes = await window.FirebaseAuthService.updateUserRole(userId, role);
    if (fbRes) return fbRes;
  }
  return { success: false, message: 'Firebase authentication service not loaded.' };
}

async function requestPasswordReset(email) {
  if (window.FirebaseAuthService) {
    const res = await window.FirebaseAuthService.sendPasswordReset(email);
    if (res) return res;
  }
  return { success: false, message: 'Firebase authentication is required for password reset.' };
}


async function getUserProfile(userId) {
  if (window.FirebaseAuthService) {
    const res = await window.FirebaseAuthService.getUserProfile(userId);
    if (res && res.success) {
        return { success: true, user: res.data };
    }
    return res;
  }
  return { success: false, message: 'Firebase authentication service not loaded.' };
}

async function updateProfile(userId, data) {
  if (window.FirebaseAuthService) {
    const res = await window.FirebaseAuthService.updateUserProfile(userId, data);
    if (res && res.success) {
      return { success: true, user: { id: userId, ...data } };
    }
    return res;
  }
  return { success: false, message: 'Firebase authentication service not loaded.' };
}

async function deleteUserAccount() {
  if (window.FirebaseAuthService) {
    const res = await window.FirebaseAuthService.deleteAccount();
    if (res && res.success) {
      setAuthToken(null);
      if (window.OfflineStore) window.OfflineStore.clearAllData();
    }
    return res;
  }
  return { success: false, message: 'Firebase authentication service not loaded.' };
}

// ============================================================================
// MEDICINE & DOSE APIS (Cloud Firestore)
// ============================================================================

async function addMedicine(data) {
  // Primary: Cloud Firestore via Firebase Web SDK
  if (window.FirebaseMedicineService) {
    try {
      const fbRes = await window.FirebaseMedicineService.createMedicine(data);
      if (fbRes && fbRes.success) {
        if (window.OfflineStore) {
          const cached = window.OfflineStore.getCachedMedicines() || [];
          window.OfflineStore.cacheMedicines([fbRes.medicine, ...cached.filter(m => (m._id || m.id) !== (fbRes.medicine._id || fbRes.medicine.id))]);
        }
        return fbRes;
      } else if (fbRes && !fbRes.success && fbRes.message) {
        // Return Firestore error message
        return fbRes;
      }
    } catch (fbErr) {
      console.error('[API] Firebase createMedicine error:', fbErr);
      return { success: false, message: fbErr.message || 'Failed to create medicine.' };
    }
  }
  return { success: false, message: 'Firebase medicine service not initialized' };
}

async function getMedicines(userId) {
  const currentUid = userId || (window.FirebaseMedicineService ? window.FirebaseMedicineService.getCurrentUserId() : null);

  // Primary: Cloud Firestore via Firebase Web SDK
  if (window.FirebaseMedicineService && currentUid) {
    try {
      const fbMeds = await window.FirebaseMedicineService.getMedicines(currentUid);
      if (Array.isArray(fbMeds)) {
        if (window.OfflineStore) window.OfflineStore.cacheMedicines(fbMeds);
        return fbMeds;
      }
    } catch (fbErr) {
      console.error('[API] Firebase getMedicines error:', fbErr);
      throw fbErr;
    }
  }

  return window.OfflineStore ? window.OfflineStore.getCachedMedicines() : [];
}

async function getMedicineById(medicineId) {
  if (window.FirebaseMedicineService) {
    try {
      return await window.FirebaseMedicineService.getMedicineById(medicineId);
    } catch (e) {
      console.error('[API] Firebase getMedicineById error:', e);
    }
  }
  return { success: false, message: 'Service not available' };
}

async function updateMedicine(medicineId, updates) {
  if (window.FirebaseMedicineService) {
    try {
      const fbRes = await window.FirebaseMedicineService.updateMedicine(medicineId, updates);
      if (fbRes && fbRes.success && window.OfflineStore) {
        const cached = (window.OfflineStore.getCachedMedicines() || []).map(m => {
          if ((m._id || m.id) === medicineId) {
            return { ...m, ...updates };
          }
          return m;
        });
        window.OfflineStore.cacheMedicines(cached);
      }
      return fbRes;
    } catch (e) {
      console.error('[API] Firebase updateMedicine error:', e);
    }
  }
  return { success: false, message: 'Update failed' };
}

async function refillMedicine(id, count = 30) {
  if (window.FirebaseMedicineService) {
    try {
      const fbRes = await window.FirebaseMedicineService.refillMedicine(id, count);
      if (fbRes && fbRes.success) {
        if (window.OfflineStore) {
          const cached = (window.OfflineStore.getCachedMedicines() || []).map(m => {
            if ((m._id || m.id) === id) {
              return { ...m, currentStock: fbRes.currentStock };
            }
            return m;
          });
          window.OfflineStore.cacheMedicines(cached);
        }
        return fbRes;
      }
    } catch (e) {
      console.error('[API] Firebase refill error:', e);
      return { success: false, message: e.message || 'Failed to refill medicine.' };
    }
  }
  return { success: false, message: 'Firebase medicine service not initialized' };
}

async function deleteMedicine(id) {
  if (window.FirebaseMedicineService) {
    try {
      const fbRes = await window.FirebaseMedicineService.deleteMedicine(id);
      if (fbRes && fbRes.success) {
        if (window.OfflineStore) {
          const cached = (window.OfflineStore.getCachedMedicines() || []).filter(m => (m._id || m.id) !== id);
          window.OfflineStore.cacheMedicines(cached);
        }
        return fbRes;
      }
    } catch (e) {
      console.error('[API] Firebase delete error:', e);
      return { success: false, message: e.message || 'Failed to delete medicine.' };
    }
  }
  return { success: false, message: 'Firebase medicine service not initialized' };
}

async function getMedicationDoses(userId) {
  // Absolute primary and single path: Firestore MedicationDose Service
  if (window.FirebaseMedicationDoseService) {
    try {
      const fbResult = await window.FirebaseMedicationDoseService.getDoses(userId);
      if (fbResult && fbResult.success) {
        if (window.OfflineStore && fbResult.doses) window.OfflineStore.cacheDoses(fbResult.doses);
        return fbResult;
      }
    } catch (fbErr) {
      console.error('[API] Firebase getDoses error:', fbErr);
      throw fbErr;
    }
  }

  const cached = window.OfflineStore ? window.OfflineStore.getCachedDoses() : [];
  return { success: false, doses: cached, adherence: { totalScheduled: cached.length, totalTaken: cached.filter(d => d.status === 'TAKEN').length, adherencePct: 0 } };
}

async function takeMedicationDose(doseId) {
  if (window.OfflineStore) {
    window.OfflineStore.updateLocalDoseStatus(doseId, 'TAKEN');
  }

  // Absolute primary and single path: Firestore MedicationDose Service
  if (window.FirebaseMedicationDoseService) {
    try {
      const fbResult = await window.FirebaseMedicationDoseService.takeDose(doseId);
      if (fbResult) {
        return fbResult;
      }
    } catch (fbErr) {
      console.error('[API] Firebase takeDose error:', fbErr);
      return { success: false, message: fbErr.message || 'Failed to record dose intake.' };
    }
  }

  return { success: false, message: 'Firebase medication dose service not initialized' };
}

async function skipMedicationDose(doseId) {
  if (window.OfflineStore) {
    window.OfflineStore.updateLocalDoseStatus(doseId, 'SKIPPED');
  }

  // Absolute primary and single path: Firestore MedicationDose Service
  if (window.FirebaseMedicationDoseService) {
    try {
      const fbResult = await window.FirebaseMedicationDoseService.skipDose(doseId);
      if (fbResult) return fbResult;
    } catch (fbErr) {
      console.error('[API] Firebase skipDose error:', fbErr);
      return { success: false, message: fbErr.message || 'Failed to skip dose.' };
    }
  }

  return { success: false, message: 'Firebase medication dose service not initialized' };
}

async function snoozeMedicationDose(doseId, minutes = 10) {
  if (window.OfflineStore) {
    window.OfflineStore.updateLocalDoseStatus(doseId, 'SNOOZED');
  }

  // Absolute primary and single path: Firestore MedicationDose Service
  if (window.FirebaseMedicationDoseService) {
    try {
      const fbResult = await window.FirebaseMedicationDoseService.snoozeDose(doseId, minutes);
      if (fbResult) return fbResult;
    } catch (fbErr) {
      console.error('[API] Firebase snoozeDose error:', fbErr);
      return { success: false, message: fbErr.message || 'Failed to snooze dose.' };
    }
  }

  return { success: false, message: 'Firebase medication dose service not initialized' };
}

async function remindMedicationDose(doseId) {
  // Absolute primary and single path: Firestore MedicationDose Service
  if (window.FirebaseMedicationDoseService) {
    try {
      const user = (window.OfflineStore && window.OfflineStore.getUser()) || JSON.parse(localStorage.getItem('user') || 'null');
      const caretakerUid = user ? (user.uid || user.id) : null;
      const fbResult = await window.FirebaseMedicationDoseService.remindDose(doseId, caretakerUid);
      if (fbResult) {
        return fbResult;
      }
    } catch (fbErr) {
      console.error('[API] Firebase remindDose error:', fbErr);
      return { success: false, message: fbErr.message || 'Failed to send reminder.' };
    }
  }

  return { success: false, message: 'Firebase medication dose service not initialized' };
}

async function remindPatientDose(doseId) {
  return await remindMedicationDose(doseId);
}

async function getDoseHistory(doseId) {
  // Absolute primary and single path: Firestore MedicationDose Service
  if (window.FirebaseMedicationDoseService) {
    try {
      const fbResult = await window.FirebaseMedicationDoseService.getDoseById(doseId);
      if (fbResult && fbResult.success) {
        return { success: true, dose: fbResult.dose };
      }
    } catch (fbErr) {
      console.error('[API] Firebase getDoseHistory error:', fbErr);
    }
  }
  return { success: false, message: 'Firebase medication dose service not initialized' };
}

// ============================================================================
// CARETAKER & PATIENT RELATIONSHIP APIS
// ============================================================================

async function linkPatient(email) {
  if (window.FirebaseCaretakerPatientService) {
    const currentUser = (window.OfflineStore && window.OfflineStore.getUser()) || JSON.parse(localStorage.getItem('user') || 'null');
    const caretakerUid = currentUser ? (currentUser.uid || currentUser.id) : null;
    return await window.FirebaseCaretakerPatientService.linkPatient(email, caretakerUid);
  }
  return { success: false, message: 'Patient linking unavailable.' };
}

async function sendCaretakerRequest(patientEmail) {
  if (window.FirebaseCaretakerPatientService) {
    const currentUser = (window.OfflineStore && window.OfflineStore.getUser()) || JSON.parse(localStorage.getItem('user') || 'null');
    const caretakerUid = currentUser ? (currentUser.uid || currentUser.id) : null;
    return await window.FirebaseCaretakerPatientService.sendRequest(caretakerUid, patientEmail, { status: 'pending' });
  }
  return { success: false, message: 'Caretaker requests are unavailable.' };
}

async function unlinkPatient(patientId) {
  if (window.FirebaseCaretakerPatientService) {
    const currentUser = (window.OfflineStore && window.OfflineStore.getUser()) || JSON.parse(localStorage.getItem('user') || 'null');
    const caretakerUid = currentUser ? (currentUser.uid || currentUser.id) : null;
    return await window.FirebaseCaretakerPatientService.revokeRelationship(caretakerUid, patientId);
  }
  return { success: false, message: 'Unlinking unavailable.' };
}

async function getPatients() {
  if (window.FirebaseCaretakerPatientService) {
    const currentUser = (window.OfflineStore && window.OfflineStore.getUser()) || JSON.parse(localStorage.getItem('user') || 'null');
    const caretakerUid = currentUser ? (currentUser.uid || currentUser.id) : null;
    if (caretakerUid) {
      return await window.FirebaseCaretakerPatientService.getCaretakerPatients(caretakerUid);
    }
  }
  return [];
}

async function getPendingRequests() {
  if (window.FirebaseCaretakerPatientService) {
    const currentUser = (window.OfflineStore && window.OfflineStore.getUser()) || JSON.parse(localStorage.getItem('user') || 'null');
    const uid = currentUser ? (currentUser.uid || currentUser.id) : null;
    const role = currentUser?.role || localStorage.getItem('userRole');
    if (role === 'caretaker') {
      return await window.FirebaseCaretakerPatientService.getPendingRequestsForCaretaker(uid);
    } else {
      return await window.FirebaseCaretakerPatientService.getPendingRequestsForPatient(uid);
    }
  }
  return { success: true, requests: [] };
}

async function acceptCaretakerRequest(relationshipId) {
  if (window.FirebaseCaretakerPatientService) {
    const currentUser = (window.OfflineStore && window.OfflineStore.getUser()) || JSON.parse(localStorage.getItem('user') || 'null');
    const uid = currentUser ? (currentUser.uid || currentUser.id) : null;
    return await window.FirebaseCaretakerPatientService.acceptRequest(relationshipId, uid);
  }
  return { success: false, message: 'Accept request unavailable.' };
}

async function rejectCaretakerRequest(relationshipId) {
  if (window.FirebaseCaretakerPatientService) {
    const currentUser = (window.OfflineStore && window.OfflineStore.getUser()) || JSON.parse(localStorage.getItem('user') || 'null');
    const uid = currentUser ? (currentUser.uid || currentUser.id) : null;
    return await window.FirebaseCaretakerPatientService.rejectRequest(relationshipId, uid);
  }
  return { success: false, message: 'Reject request unavailable.' };
}

async function getPatientCaretakers() {
  if (window.FirebaseCaretakerPatientService) {
    const currentUser = (window.OfflineStore && window.OfflineStore.getUser()) || JSON.parse(localStorage.getItem('user') || 'null');
    const uid = currentUser ? (currentUser.uid || currentUser.id) : null;
    return await window.FirebaseCaretakerPatientService.getPatientCaretakers(uid);
  }
  return [];
}

async function findPatientByEmail(email) {
  if (window.FirebaseCaretakerPatientService) {
    return await window.FirebaseCaretakerPatientService.findPatientByEmail(email);
  }
  return { success: false, message: 'Patient lookup unavailable.' };
}

// ============================================================================
// ALERT, SOS, AND DEVICE APIS
// ============================================================================

async function getAlerts() {
  // Absolute primary and single path: Firestore Alert Service
  if (window.FirebaseAlertService) {
    try {
      const user = (window.OfflineStore && window.OfflineStore.getUser()) || JSON.parse(localStorage.getItem('user') || 'null');
      const uid = user ? (user.uid || user.id) : null;
      const fbAlerts = await window.FirebaseAlertService.getAlerts(uid);
      if (Array.isArray(fbAlerts)) {
        if (window.OfflineStore) window.OfflineStore.cacheAlerts(fbAlerts);
        return fbAlerts;
      }
    } catch (fbErr) {
      console.error('[API] Firebase getAlerts error:', fbErr);
      throw fbErr;
    }
  }

  const cached = window.OfflineStore ? window.OfflineStore.getCachedAlerts() : [];
  return cached || [];
}

async function sendAlert(recipientId, message, type = 'info') {
  // Absolute primary and single path: Firestore Alert Service
  if (window.FirebaseAlertService) {
    try {
      const user = (window.OfflineStore && window.OfflineStore.getUser()) || JSON.parse(localStorage.getItem('user') || 'null');
      const senderUid = user ? (user.uid || user.id) : null;
      const isCaretaker = user?.role === 'caretaker';
      const fbResult = await window.FirebaseAlertService.createAlert({
        recipientId,
        message,
        type,
        caretakerId: isCaretaker ? senderUid : null,
        patientId: isCaretaker ? recipientId : senderUid,
        userId: senderUid
      });
      return fbResult;
    } catch (fbErr) {
      console.error('[API] Firebase sendAlert error:', fbErr);
      return { success: false, message: fbErr.message || 'Failed to send alert.' };
    }
  }

  return { success: false, message: 'Firebase alert service not initialized.' };
}

async function resolveAlert(alertId) {
  // Absolute primary and single path: Firestore Alert Service
  if (window.FirebaseAlertService) {
    try {
      return await window.FirebaseAlertService.resolveAlert(alertId);
    } catch (fbErr) {
      console.error('[API] Firebase resolveAlert error:', fbErr);
      return { success: false, message: fbErr.message || 'Failed to resolve alert.' };
    }
  }
  return { success: false, message: 'Firebase alert service not initialized.' };
}

async function triggerSOS() {
  if (window.FirebaseSOSService) {
    try {
      return await window.FirebaseSOSService.createSOS();
    } catch (fbErr) {
      console.warn('[API] Firebase triggerSOS error:', fbErr);
    }
  }
  return { success: false, message: 'SOS service unavailable.' };
}

async function registerDeviceToken(deviceToken, platform = 'android') {
  if (window.FirebaseDeviceService) {
    try {
      const res = await window.FirebaseDeviceService.registerDevice({ token: deviceToken, deviceToken, platform });
      return res;
    } catch (fbErr) {
      console.warn('[API] Firebase registerDevice error:', fbErr);
    }
  }
  return { success: false, message: 'Device registration service unavailable.' };
}

window.getAuthToken = getAuthToken;
window.setAuthToken = setAuthToken;
window.setBackendUrl = setBackendUrl;
window.getMedicationDoses = getMedicationDoses;
window.takeMedicationDose = takeMedicationDose;
window.skipMedicationDose = skipMedicationDose;
window.snoozeMedicationDose = snoozeMedicationDose;
window.remindMedicationDose = remindMedicationDose;
window.remindPatientDose = remindPatientDose;
window.getDoseHistory = getDoseHistory;
window.linkPatient = linkPatient;
window.sendCaretakerRequest = sendCaretakerRequest;
window.unlinkPatient = unlinkPatient;
window.getPatients = getPatients;
window.getPendingRequests = getPendingRequests;
window.acceptCaretakerRequest = acceptCaretakerRequest;
window.rejectCaretakerRequest = rejectCaretakerRequest;
window.getPatientCaretakers = getPatientCaretakers;
window.findPatientByEmail = findPatientByEmail;
window.getAlerts = getAlerts;
window.sendAlert = sendAlert;
window.resolveAlert = resolveAlert;
window.triggerSOS = triggerSOS;
window.registerDeviceToken = registerDeviceToken;
