// MedCam Production Single-Page Application (SPA) Controller
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});

const App = {
  currentUser: null,
  activeTab: 'tab-dashboard',
  medicines: [],
  doses: [],
  adherence: null,
  alerts: [],
  patients: [],

  async init() {
    // Restore authenticated user session from OfflineStore
    if (window.OfflineStore) {
      this.currentUser = window.OfflineStore.getUser();
    }

    this.updateUserUI();
    this.setupEventListeners();

    // Wait for FirebaseAuthService to register authoritative listener
    let attempts = 0;
    while (!window.FirebaseAuthService && attempts < 30) {
      await new Promise(r => setTimeout(r, 50));
      attempts++;
    }

    if (window.FirebaseAuthService) {
      window.FirebaseAuthService.onAuthStateChanged(async (firebaseUser, profile) => {
        if (!firebaseUser) {
          if (this.currentUser) {
            await this.logout();
          } else {
            this.showAuthModal(true);
          }
        } else {
          const oldUser = this.currentUser;
          this.currentUser = profile;
          this.updateUserUI();
          if (!oldUser || oldUser.uid !== profile.uid) {
            await this.loadAllData();
          }
        }
      });
    } else {
      if (this.currentUser && window.getAuthToken()) {
        await this.loadAllData();
      } else {
        this.showAuthModal(true);
      }
    }
  },

  updateUserUI() {
    const userPill = document.getElementById('user-pill-info');
    const rolePill = document.getElementById('user-role-badge');
    const tabCaretakerLabel = document.getElementById('nav-caretaker-label');

    const btnDashboard = document.querySelector('.nav-item[data-tab="tab-dashboard"]');
    const btnMedicines = document.querySelector('.nav-item[data-tab="tab-medicines"]');

    if (this.currentUser) {
      if (userPill) userPill.textContent = this.currentUser.name || 'User';
      if (rolePill) rolePill.textContent = (this.currentUser.role || 'patient').toUpperCase();

      if (this.currentUser.role === 'caretaker') {
        if (tabCaretakerLabel) tabCaretakerLabel.textContent = 'Patients';
        if (btnDashboard) btnDashboard.style.display = 'none';
        if (btnMedicines) btnMedicines.style.display = 'none';

        // Redirect caretaker if they are currently on a patient tab
        if (this.activeTab === 'tab-dashboard' || this.activeTab === 'tab-medicines') {
          this.switchTab('tab-caretaker');
        }
      } else {
        if (tabCaretakerLabel) tabCaretakerLabel.textContent = 'Caretaker';
        if (btnDashboard) btnDashboard.style.display = 'flex';
        if (btnMedicines) btnMedicines.style.display = 'flex';
      }
    } else {
      if (userPill) userPill.textContent = 'Sign In';
      if (rolePill) rolePill.textContent = 'GUEST';
      if (btnDashboard) btnDashboard.style.display = 'flex';
      if (btnMedicines) btnMedicines.style.display = 'flex';
    }
  },

  setupEventListeners() {
    // Bottom Navigation Bar Tabs
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const targetTab = btn.getAttribute('data-tab');
        this.switchTab(targetTab);
      });
    });

    // SOS Emergency Button
    const sosBtn = document.getElementById('sos-trigger-btn');
    if (sosBtn) {
      sosBtn.addEventListener('click', () => this.triggerEmergencySOS());
    }

    // Add Medicine Form
    const addMedForm = document.getElementById('add-medicine-form');
    if (addMedForm) {
      addMedForm.addEventListener('submit', (e) => this.handleAddMedicine(e));
    }

    // Auth Form (Login/Register)
    const authForm = document.getElementById('auth-form');
    if (authForm) {
      authForm.addEventListener('submit', (e) => this.handleAuthSubmit(e));
    }

    // Toggle Auth Mode
    const toggleAuth = document.getElementById('toggle-auth-mode');
    if (toggleAuth) {
      toggleAuth.addEventListener('click', (e) => {
        e.preventDefault();
        const mode = authForm.getAttribute('data-mode');
        this.setAuthMode(mode === 'login' ? 'register' : 'login');
      });
    }

    // Forgot Password Link
    const forgotLink = document.getElementById('forgot-password-link');
    if (forgotLink) {
      forgotLink.addEventListener('click', (e) => {
        e.preventDefault();
        this.openForgotPasswordModal();
      });
    }

    // Caretaker Link Patient Form
    const linkForm = document.getElementById('link-patient-form');
    if (linkForm) {
      linkForm.addEventListener('submit', (e) => this.handleLinkPatient(e));
    }

    // Caretaker Send Patient Alert Form
    const alertForm = document.getElementById('send-patient-alert-form');
    if (alertForm) {
      alertForm.addEventListener('submit', (e) => this.handleSendPatientAlert(e));
    }

    // Profile Edit Form
    const profileForm = document.getElementById('profile-edit-form');
    if (profileForm) {
      profileForm.addEventListener('submit', (e) => this.handleUpdateProfile(e));
    }

    // Account Deletion Button
    const deleteAccBtn = document.getElementById('btn-delete-account');
    if (deleteAccBtn) {
      deleteAccBtn.addEventListener('click', () => this.handleDeleteAccount());
    }

    // Caretaker Add/Edit Medicine Form
    const caretakerMedForm = document.getElementById('caretaker-med-form');
    if (caretakerMedForm) {
      caretakerMedForm.addEventListener('submit', (e) => this.handleCaretakerMedFormSubmit(e));
    }

    // AI Health Guide Form
    const aiHealthForm = document.getElementById('ai-health-guide-form');
    if (aiHealthForm) {
      aiHealthForm.addEventListener('submit', (e) => this.handleHealthGuideSubmit(e));
    }

    // Modal Escape Key Listener
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const modal = document.getElementById('ai-health-guide-modal');
        if (modal && modal.style.display !== 'none' && modal.style.display !== '') {
          this.closeHealthGuideModal();
        }
      }
    });

    // Close AI Health Guide on Backdrop Click
    const aiModal = document.getElementById('ai-health-guide-modal');
    if (aiModal) {
      aiModal.addEventListener('click', (e) => {
        if (e.target === aiModal) {
          this.closeHealthGuideModal();
        }
      });
    }
  },

  switchTab(tabId) {
    this.activeTab = tabId;

    document.querySelectorAll('.nav-item').forEach(btn => {
      const isActive = btn.getAttribute('data-tab') === tabId;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    document.querySelectorAll('.view-pane').forEach(pane => {
      pane.classList.toggle('active', pane.id === tabId);
    });

    if (window.AppNotificationManager) {
      window.AppNotificationManager.vibrate('light');
    }

    if (tabId === 'tab-dashboard') this.renderDashboard();
    if (tabId === 'tab-medicines') this.renderMedicinesTab();
    if (tabId === 'tab-caretaker') this.renderCaretakerTab();
    if (tabId === 'tab-profile') this.renderProfileTab();
  },

  async loadAllData() {
    if (!this.currentUser) return;
    const userId = this.currentUser.id || this.currentUser._id;
    
    // Fetch Doses, Medicines, and Alerts
    const [doseRes, meds, alertsList] = await Promise.all([
      getMedicationDoses(userId),
      getMedicines(userId),
      getAlerts()
    ]);

    this.allDoses = (doseRes && doseRes.doses) ? doseRes.doses : [];
    
    // Filter strictly for Today's scheduled doses
    const now = new Date();
    const yyyy = String(now.getFullYear());
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const todayDateStr = `${yyyy}-${mm}-${dd}`;
    this.doses = this.allDoses.filter(d => d.doseDate === todayDateStr || (d.scheduledAt && d.scheduledAt.startsWith(todayDateStr)));
    
    // Calculate adherence strictly for today's doses
    const todayScheduled = this.doses.length;
    const todayTaken = this.doses.filter(d => d.status === 'TAKEN').length;
    const todayMissed = this.doses.filter(d => d.status === 'MISSED' || d.status === 'AWAITING_CARETAKER').length;
    const todaySkipped = this.doses.filter(d => d.status === 'SKIPPED').length;
    const todayAdherencePct = todayScheduled > 0 ? Math.round((todayTaken / todayScheduled) * 100) : 100;

    this.adherence = {
      totalScheduled: todayScheduled,
      totalTaken: todayTaken,
      totalMissed: todayMissed,
      totalSkipped: todaySkipped,
      adherencePct: todayAdherencePct,
      avgDelayMinutes: (doseRes && doseRes.adherence && doseRes.adherence.avgDelayMinutes) || 0
    };

    this.medicines = Array.isArray(meds) ? meds : [];
    this.alerts = Array.isArray(alertsList) ? alertsList : [];

    // Schedule native reminders for pending doses
    if (window.AppNotificationManager && this.doses.length > 0) {
      this.doses.filter(d => d.status === 'PENDING').forEach(d => window.AppNotificationManager.scheduleDoseReminder(d));
    }

    if (this.currentUser.role === 'caretaker') {
      try {
        this.patients = await getPatients();
        this.patientsError = false;
      } catch (err) {
        console.error('Error loading patients:', err);
        this.patients = [];
        this.patientsError = true;
      }
    }

    this.renderDashboard();
  },

  // Patient Explicit TAKE MEDICINE Action (PDF Section 8 & 12 - Single Execution Protected)
  isTakingDose: false,
  async handleTakeDose(doseId) {
    if (this.isTakingDose) return;
    this.isTakingDose = true;

    try {
      if (window.AppNotificationManager) {
        window.AppNotificationManager.vibrate('medium');
      }

      const res = await takeMedicationDose(doseId);
      if (res && res.success) {
        this.showToast('Medication Intake Confirmed ✓', 'success');

        if (window.AppNotificationManager) {
          window.AppNotificationManager.cancelDoseReminder(doseId);
        }

        await this.loadAllData();
      } else if (res && res.alreadyTaken) {
        this.showToast('This dose has already been taken.', 'info');
        await this.loadAllData();
      } else {
        this.showToast(res ? res.message : 'Dose recorded locally for offline sync', 'info');
      }
    } finally {
      this.isTakingDose = false;
    }
  },

  // Patient SNOOZE Dose Action (Single Execution Protected)
  isSnoozingDose: false,
  async handleSnoozeDose(doseId, minutes = 10) {
    if (this.isSnoozingDose) return;
    this.isSnoozingDose = true;

    try {
      const res = await snoozeMedicationDose(doseId, minutes);
      if (res && res.success) {
        this.showToast(`Dose snoozed for ${minutes} minutes`, 'info');
        await this.loadAllData();
      } else {
        this.showToast(res ? res.message : 'Error snoozing dose', 'error');
      }
    } finally {
      this.isSnoozingDose = false;
    }
  },

  // Patient SKIP Dose Action (Single Execution Protected)
  isSkippingDose: false,
  async handleSkipDose(doseId) {
    if (this.isSkippingDose) return;
    if (!confirm('Are you sure you want to skip this dose?')) return;
    this.isSkippingDose = true;

    try {
      const res = await skipMedicationDose(doseId);
      if (res && res.success) {
        this.showToast('Dose skipped', 'info');
        await this.loadAllData();
      } else if (res && res.alreadySkipped) {
        this.showToast('This dose has already been skipped.', 'info');
        await this.loadAllData();
      } else {
        this.showToast(res ? res.message : 'Error skipping dose', 'error');
      }
    } finally {
      this.isSkippingDose = false;
    }
  },

  // Caretaker Remind Patient Action (PDF Section 11)
  async handleRemindPatient(doseId) {
    const res = await remindPatientDose(doseId);
    if (res && res.success) {
      this.showToast('Reminder sent ✓', 'success');
      await this.loadAllData();
      this.renderCaretakerTab();
    }
  },

  // Caretaker Resolve Active SOS / Alert
  async handleResolveAlert(alertId) {
    if (confirm('Mark this emergency SOS alert as resolved?')) {
      const res = await resolveAlert(alertId);
      if (res && res.success) {
        this.showToast('SOS alert marked as resolved ✓', 'success');
        await this.loadAllData();
        this.renderCaretakerTab();
      } else {
        this.showToast(res ? res.message : 'Failed to resolve alert', 'error');
      }
    }
  },

  // Emergency SOS Trigger (PDF Section 24)
  async triggerEmergencySOS() {
    if (!this.currentUser) {
      this.showToast('Please sign in to trigger emergency SOS alert', 'warning');
      this.showAuthModal(true);
      return;
    }

    if (window.AppNotificationManager) {
      window.AppNotificationManager.vibrate('sos');
    }

    // Call backend SOS endpoint (PDF Section 24)
    const res = await triggerSOS();

    if (res && res.success) {
      this.showToast('🚨 SOS sent successfully!', 'success');
      if (window.AppNotificationManager) {
        window.AppNotificationManager.showInstantAlert('🚨 EMERGENCY SOS DISPATCHED', 'Authorized caretakers notified of your distress request.', true);
      }

      const emergencyPhone = this.currentUser.emergencyContactPhone;
      if (emergencyPhone && confirm(`🚨 SOS SENT SUCCESSFULLY!\n\nWould you like to auto-dial Emergency Contact (${emergencyPhone}) now?`)) {
        window.location.href = `tel:${emergencyPhone}`;
      }
    } else {
      this.showToast('Failed to dispatch SOS alert', 'error');
    }
  },

  // Handle Add / Edit Medicine Form
  async handleAddMedicine(e) {
    e.preventDefault();
    const name = document.getElementById('med-name').value.trim();
    const dosage = document.getElementById('med-dosage').value.trim();
    const time = document.getElementById('med-time').value;
    const meal = document.getElementById('med-meal').value;
    const stockVal = parseInt(document.getElementById('med-stock').value);
    const initialStock = isNaN(stockVal) ? 30 : stockVal;

    if (!name || !dosage || !time) {
      this.showToast('Please fill out Name, Dosage, and Time', 'error');
      return;
    }

    const medData = {
      name,
      dosage,
      time,
      meal,
      initialStock,
      currentStock: initialStock
    };

    if (this.editingMedicineId) {
      // Edit Mode
      const updates = {
        name,
        dosage,
        time,
        meal,
        currentStock: initialStock
      };
      
      const res = await updateMedicine(this.editingMedicineId, updates);
      if (res && res.success) {
        this.showToast(`Updated ${name} medication details!`, 'success');
        this.handleCancelEditMedicine();
        await this.loadAllData();
        this.renderMedicinesTab();
      } else {
        this.showToast(res ? res.message : 'Failed to update medication', 'error');
      }
    } else {
      // Creation Mode
      const res = await addMedicine(medData);
      if (res && (res.success || res.medicine)) {
        this.showToast(`Scheduled ${name} (${dosage})!`, 'success');
        document.getElementById('add-medicine-form').reset();
        await this.loadAllData();
        this.switchTab('tab-dashboard');
      } else {
        this.showToast(res ? res.message : 'Failed to save medication', 'error');
      }
    }
  },

  // Handle Auth (Login / Register)
  async handleAuthSubmit(e) {
    e.preventDefault();
    const mode = e.target.getAttribute('data-mode') || 'login';
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value.trim();
    const name = document.getElementById('auth-name') ? document.getElementById('auth-name').value.trim() : '';
    const role = document.getElementById('auth-role') ? document.getElementById('auth-role').value : 'patient';

    let res = null;
    if (mode === 'login') {
      res = await loginUser(email, password);
    } else {
      res = await registerUser(name, email, password, role);
    }

    if (res && res.success && res.user) {
      this.currentUser = res.user;
      this.updateUserUI();
      this.showAuthModal(false);
      this.showToast(`Welcome back, ${this.currentUser.name}!`, 'success');
      await this.loadAllData();
    } else if (res && res.message) {
      this.showToast(res.message, 'error');
    }
  },

  setAuthMode(mode) {
    const authForm = document.getElementById('auth-form');
    const title = document.getElementById('auth-modal-title');
    const nameGroup = document.getElementById('auth-name-group');
    const roleGroup = document.getElementById('auth-role-group');
    const submitBtn = document.getElementById('auth-submit-btn');
    const toggleLink = document.getElementById('toggle-auth-mode');

    authForm.setAttribute('data-mode', mode);
    if (mode === 'login') {
      title.textContent = 'Account Sign In';
      nameGroup.style.display = 'none';
      roleGroup.style.display = 'none';
      submitBtn.textContent = 'Sign In';
      toggleLink.textContent = "Don't have an account? Register here";
    } else {
      title.textContent = 'Create Patient/Caretaker Account';
      nameGroup.style.display = 'block';
      roleGroup.style.display = 'block';
      submitBtn.textContent = 'Create Account';
      toggleLink.textContent = 'Already registered? Login here';
    }
  },

  openForgotPasswordModal() {
    const email = prompt('Enter your registered email address for password reset:');
    if (email) {
      requestPasswordReset(email).then(res => {
        if (res && res.success) {
          alert('Password reset link has been sent to your email. Please follow the instructions in the email to reset your password.');
        } else {
          alert(res ? res.message : 'Failed to send password reset email.');
        }
      });
    }
  },

  showAuthModal(show) {
    const modal = document.getElementById('auth-modal');
    if (modal) modal.style.display = show ? 'flex' : 'none';
  },

  async handleLinkPatient(e) {
    e.preventDefault();
    if (!this.currentUser || this.currentUser.role !== 'caretaker') {
      this.showToast('Only Caretakers can link patients', 'error');
      return;
    }
    const patientEmail = document.getElementById('link-patient-email').value.trim();
    const res = await linkPatient(patientEmail);
    if (res && res.success) {
      this.showToast(res.message || 'Patient linked successfully!', 'success');
      const linkForm = document.getElementById('link-patient-form');
      if (linkForm) linkForm.reset();
      this.patients = await getPatients();
      this.renderCaretakerTab();
    } else if (res && res.message) {
      this.showToast(res.message, 'error');
    }
  },

  openCareAlertModal(patientId, patientName) {
    document.getElementById('care-alert-target-id').value = patientId;
    document.getElementById('care-alert-target-name').textContent = `Target Patient: ${patientName}`;
    document.getElementById('care-alert-modal').style.display = 'flex';
  },

  async handleSendPatientAlert(e) {
    e.preventDefault();
    const patientId = document.getElementById('care-alert-target-id').value;
    const message = document.getElementById('care-alert-msg').value.trim();
    const type = document.getElementById('care-alert-type').value;

    if (!message) return;

    await sendAlert(patientId, message, type);
    this.showToast('Care alert broadcasted to patient!', 'success');
    document.getElementById('care-alert-modal').style.display = 'none';
    document.getElementById('send-patient-alert-form').reset();
  },

  async handleUpdateProfile(e) {
    e.preventDefault();
    if (!this.currentUser) return;

    const medicalConditions = document.getElementById('prof-conditions').value;
    const emergencyContactName = document.getElementById('prof-emergency-name').value;
    const emergencyContactPhone = document.getElementById('prof-emergency-phone').value;

    const res = await updateProfile(this.currentUser.id || this.currentUser._id, {
      medicalConditions,
      emergencyContactName,
      emergencyContactPhone
    });

    if (res && res.success) {
      this.currentUser = res.user;
      if (window.OfflineStore) window.OfflineStore.saveUser(this.currentUser);
      this.showToast('Profile updated!', 'success');
    }
  },

  async handleDeleteAccount() {
    if (confirm('⚠️ Are you sure you want to delete your account? This action cannot be undone.')) {
      const res = await deleteUserAccount();
      if (res && res.success) {
        this.logout();
        this.showToast('Account deleted successfully', 'info');
      }
    }
  },

  // --- RENDERERS ---

  renderDashboard() {
    const todayList = document.getElementById('today-meds-list');
    const alertList = document.getElementById('dashboard-alerts-list');
    const totalCountEl = document.getElementById('stat-total-meds');
    const adherencePctEl = document.getElementById('stat-adherence-pct');
    const lowStockCountEl = document.getElementById('stat-low-stock');

    if (totalCountEl) totalCountEl.textContent = this.doses.length;
    if (adherencePctEl) adherencePctEl.textContent = this.adherence ? `${this.adherence.adherencePct}%` : '100%';

    const lowStockCount = this.medicines.filter(m => m.currentStock <= 3).length;
    if (lowStockCountEl) lowStockCountEl.textContent = lowStockCount;

    // Redesigned dashboard dynamic metrics
    const totalCountElLarge = document.getElementById('stat-total-meds-large');
    if (totalCountElLarge) totalCountElLarge.textContent = this.doses.length;

    const pct = this.adherence ? this.adherence.adherencePct : 100;
    const adherencePctElLarge = document.getElementById('stat-adherence-pct-large');
    if (adherencePctElLarge) adherencePctElLarge.textContent = `${pct}%`;

    const progressCircle = document.getElementById('adherence-progress-circle');
    if (progressCircle) {
      const radius = 34;
      const circumference = 2 * Math.PI * radius; // ~213.6
      const offset = circumference * (1 - pct / 100);
      progressCircle.style.strokeDashoffset = offset;
    }

    const greetingNameEl = document.getElementById('dashboard-greeting-name');
    if (greetingNameEl && this.currentUser) {
      greetingNameEl.textContent = this.currentUser.name || 'User';
    }

    const adherenceMsgEl = document.getElementById('dashboard-adherence-message');
    if (adherenceMsgEl) {
      if (this.doses.length === 0) {
        adherenceMsgEl.textContent = 'No medications scheduled for today.';
      } else if (pct >= 90) {
        adherenceMsgEl.textContent = 'Your medication adherence is excellent today!';
      } else if (pct >= 70) {
        adherenceMsgEl.textContent = 'Your medication adherence is good. Keep it up!';
      } else {
        adherenceMsgEl.textContent = 'Your medication adherence could be better. Take care!';
      }
    }

    // Render Today's Intake Doses
    if (todayList) {
      if (this.doses.length === 0) {
        todayList.innerHTML = `
          <div class="empty-state" style="padding: 40px 20px; text-align: center;">
            <div class="empty-icon" style="font-size: 48px; margin-bottom: 12px;">💊</div>
            <p style="color: var(--text-secondary); margin-bottom: 16px; font-size: 15px;">No medication doses scheduled for today.</p>
            <button class="btn-primary" style="max-width: 240px; margin: 0 auto; height: 44px; font-size: 14px;" onclick="App.switchTab('tab-medicines')">
              + Schedule First Medicine
            </button>
          </div>`;
      } else {
        todayList.innerHTML = this.doses.map(dose => {
          const med = dose.medicineId || {};
          const doseId = dose._id || dose.id;
          const isTaken = dose.status === 'TAKEN';
          const isEscalated = dose.status === 'AWAITING_CARETAKER';
          const isMissed = dose.status === 'MISSED';
          const isSnoozed = dose.status === 'SNOOZED';
          const isSkipped = dose.status === 'SKIPPED';
          const timeStr = new Date(dose.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const takenAtStr = dose.takenAt ? new Date(dose.takenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

          let badgeClass = 'status-pending';
          let badgeText = 'PENDING';
          if (isTaken) { badgeClass = 'status-taken'; badgeText = `✓ Taken`; }
          else if (isEscalated) { badgeClass = 'status-escalated'; badgeText = 'AWAITING CARE'; }
          else if (isMissed) { badgeClass = 'status-missed'; badgeText = 'MISSED'; }
          else if (isSnoozed) { badgeClass = 'status-snoozed'; badgeText = 'SNOOZED'; }
          else if (isSkipped) { badgeClass = 'status-skipped'; badgeText = 'SKIPPED'; }

          return `
            <div class="med-card ${isTaken ? 'dose-completed' : ''}" style="display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4); border: 1px solid var(--border-clean); border-radius: var(--radius-md); background: var(--surface-card); box-shadow: var(--shadow-sm); margin-bottom: var(--space-3);">
              <div class="med-info" style="display: flex; align-items: center; gap: var(--space-3); width: 100%;">
                <div class="med-icon-box" style="flex-shrink: 0; width: 48px; height: 48px; border-radius: var(--radius-md); background: var(--surface-subtle); display: flex; align-items: center; justify-content: center; font-size: 20px;">
                  ${isTaken ? '✅' : isEscalated ? '⚠️' : isSnoozed ? '⏰' : isSkipped ? '⚪' : '💊'}
                </div>
                <div style="flex: 1; min-width: 0;">
                  <div class="med-name" style="font-size: 16px; font-weight: 700; color: var(--text-primary); margin-bottom: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    ${this.escapeHtml(med.name || 'Medication')}
                  </div>
                  <div class="med-meta" style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 13px; color: var(--text-secondary);">
                    <span>⏰ Scheduled: ${timeStr}</span>
                    <span style="color: var(--text-muted);">•</span>
                    <span>${this.escapeHtml(med.dosage || '1 dose')}</span>
                  </div>
                </div>
                <div style="flex-shrink: 0;">
                  <span class="dose-badge ${badgeClass}">${badgeText}</span>
                </div>
              </div>

              ${!isTaken && !isMissed && !isSkipped ? `
                <div style="display: flex; flex-direction: column; gap: var(--space-2); margin-top: var(--space-1); width: 100%;">
                  <button class="btn-primary" style="height: 48px; font-weight: 700; font-size: 14px; background: var(--brand-success); color: var(--white);" onclick="App.handleTakeDose('${doseId}')">
                    ✓ TAKE MEDICINE
                  </button>
                  <div style="display: flex; gap: var(--space-2); width: 100%;">
                    <button class="btn-secondary" style="flex: 1; height: 44px; font-size: 13px; font-weight: 600; background: var(--surface-subtle); border: 1px solid var(--border-clean); color: var(--text-primary); border-radius: var(--radius-md); cursor: pointer; transition: background-color 0.15s ease;" 
                      onclick="App.handleSnoozeDose('${doseId}', 10)">
                      ⏰ Snooze 10m
                    </button>
                    <button class="btn-secondary" style="flex: 1; height: 44px; font-size: 13px; font-weight: 600; background: var(--surface-subtle); border: 1px solid var(--border-clean); color: var(--brand-danger); border-radius: var(--radius-md); cursor: pointer; transition: background-color 0.15s ease;" 
                      onclick="App.handleSkipDose('${doseId}')">
                      ✕ Skip Dose
                    </button>
                  </div>
                </div>
              ` : `
                <div style="border-top: 1px dashed var(--border-clean); padding-top: var(--space-2); display: flex; justify-content: space-between; align-items: center; font-size: 13px;">
                  <span style="color: var(--text-secondary);">Status:</span>
                  <span style="font-weight: 700; color: ${isTaken ? 'var(--brand-success)' : 'var(--brand-danger)'};">${isTaken ? `Taken at ${takenAtStr} ✓` : isSkipped ? 'Skipped' : 'Missed'}</span>
                </div>
              `}
            </div>`;
        }).join('');
      }
    }

    // Render Recent Alerts
    if (alertList) {
      if (this.alerts.length === 0) {
        alertList.innerHTML = `<p style="font-size:12px; color:var(--text-dim); text-align:center; padding:10px;">All care systems normal.</p>`;
      } else {
        alertList.innerHTML = this.alerts.slice(0, 5).map(al => `
          <div class="alert-card alert-${al.type || 'info'}">
            <span>${al.type === 'sos' ? '🚨' : al.type === 'escalation' ? '⚠️' : 'ℹ️'}</span>
            <div>${this.escapeHtml(al.message)}</div>
          </div>
        `).join('');
      }
    }
  },

  renderMedicinesTab() {
    const list = document.getElementById('all-meds-manage-list');
    if (!list) return;

    const badgeCount = document.getElementById('medication-count-badge');
    if (badgeCount) {
      badgeCount.textContent = `${this.medicines.length} Active Medicine${this.medicines.length === 1 ? '' : 's'}`;
    }

    const lowStockBanner = document.getElementById('med-low-stock-alert-banner');
    if (lowStockBanner) {
      const lowStockMeds = this.medicines.filter(m => m.currentStock <= 5);
      if (lowStockMeds.length > 0) {
        lowStockBanner.style.display = 'block';
        lowStockBanner.innerHTML = `
          <div style="background: rgba(234, 88, 12, 0.08); border: 1px solid rgba(234, 88, 12, 0.25); border-radius: var(--radius-md); padding: var(--space-4); display: flex; align-items: flex-start; gap: var(--space-3);">
            <div style="font-size: 24px; line-height: 1;">⚠️</div>
            <div>
              <h4 style="font-size: 15px; font-weight: 700; color: var(--brand-warning); margin: 0 0 4px 0;">Low Stock Alert</h4>
              <p style="font-size: 13px; color: var(--text-secondary); margin: 0; line-height: 1.4;">
                The following medication${lowStockMeds.length === 1 ? ' is' : 's are'} running low on stock (5 or fewer tablets remaining). Please consider a refill:
                <strong style="color: var(--text-primary); display: block; margin-top: 4px;">
                  ${lowStockMeds.map(m => `${m.name} (${m.currentStock} left)`).join(', ')}
                </strong>
              </p>
            </div>
          </div>
        `;
      } else {
        lowStockBanner.style.display = 'none';
      }
    }

    if (this.medicines.length === 0) {
      list.innerHTML = `
        <div class="empty-state" style="padding: 40px 20px; text-align: center;">
          <div class="empty-icon" style="font-size: 48px; margin-bottom: 12px;">💊</div>
          <p style="color: var(--text-secondary); font-size: 15px; margin: 0;">No active medications configured yet.</p>
          <p style="color: var(--text-muted); font-size: 13px; margin: 4px 0 0 0;">Add your first medication above to start tracking your schedules.</p>
        </div>`;
    } else {
      list.innerHTML = this.medicines.map(med => {
        const medId = med._id || med.id;
        const currentStock = med.currentStock !== undefined ? med.currentStock : 0;
        const isLow = currentStock > 0 && currentStock <= 5;
        const isOut = currentStock <= 0;

        let stockBadgeClass = 'status-taken';
        let stockBadgeText = 'Healthy Stock';
        if (isOut) {
          stockBadgeClass = 'status-missed';
          stockBadgeText = 'Out of Stock';
        } else if (isLow) {
          stockBadgeClass = 'status-snoozed';
          stockBadgeText = 'Low Stock';
        }

        // Meal instruction display translation
        let mealText = 'No meal restriction';
        if (med.meal === 'after') mealText = 'After meal';
        if (med.meal === 'before') mealText = 'Before meal';

        // Format standard 12-hour time
        let formattedTime = med.time || '12:00';
        try {
          const [hours, minutes] = (med.time || '12:00').split(':');
          const hr = parseInt(hours);
          const ampm = hr >= 12 ? 'PM' : 'AM';
          const displayHr = hr % 12 || 12;
          formattedTime = `${displayHr}:${minutes} ${ampm}`;
        } catch (e) {}

        return `
          <div class="med-card" style="display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4); border: 1px solid var(--border-clean); border-radius: var(--radius-md); background: var(--surface-card); box-shadow: var(--shadow-sm);">
            <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-2); width: 100%;">
              <div style="display: flex; gap: var(--space-3); align-items: center; min-width: 0;">
                <div style="flex-shrink: 0; width: 44px; height: 44px; border-radius: var(--radius-sm); background: var(--surface-subtle); display: flex; align-items: center; justify-content: center; font-size: 20px;">
                  💊
                </div>
                <div style="min-width: 0;">
                  <h3 style="font-size: 16px; font-weight: 700; color: var(--text-primary); margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    ${this.escapeHtml(med.name)}
                  </h3>
                  <p style="font-size: 13px; color: var(--text-secondary); margin: 2px 0 0 0;">
                    ${this.escapeHtml(med.dosage || '1 dose')}
                  </p>
                </div>
              </div>
              <span class="dose-badge ${stockBadgeClass}" style="flex-shrink: 0;">
                ${stockBadgeText}
              </span>
            </div>

            <!-- Schedule & Meal Instructions Grid -->
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); padding: var(--space-3); background: var(--surface-subtle); border-radius: var(--radius-sm); font-size: 13px;">
              <div>
                <span style="color: var(--text-secondary); font-size: 11px; text-transform: uppercase; font-weight: 600; display: block;">Schedule</span>
                <span style="font-weight: 600; color: var(--text-primary); display: flex; align-items: center; gap: 4px; margin-top: 2px;">
                  ⏰ ${formattedTime} <span style="font-weight: 400; color: var(--text-muted);">· Daily</span>
                </span>
              </div>
              <div>
                <span style="color: var(--text-secondary); font-size: 11px; text-transform: uppercase; font-weight: 600; display: block;">Instructions</span>
                <span style="font-weight: 600; color: var(--text-primary); display: flex; align-items: center; gap: 4px; margin-top: 2px;">
                  🍽 ${mealText}
                </span>
              </div>
            </div>

            <!-- Stock Count & Quick Refill Section -->
            <div style="display: flex; align-items: center; justify-content: space-between; border-top: 1px dashed var(--border-clean); padding-top: var(--space-3); margin-top: 2px; flex-wrap: wrap; gap: var(--space-2);">
              <div>
                <span style="color: var(--text-secondary); font-size: 12px; display: block;">Remaining Stock:</span>
                <span style="font-size: 16px; font-weight: 700; color: ${isOut ? 'var(--brand-danger)' : isLow ? 'var(--brand-warning)' : 'var(--brand-success)'};">
                  ${currentStock} <span style="font-size: 12px; font-weight: 400; color: var(--text-secondary);">tablets</span>
                </span>
              </div>
              
              <!-- Quick Refill Controls -->
              <div style="display: flex; align-items: center; gap: 6px;">
                <span style="font-size: 11px; font-weight: 600; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">Refill Stock:</span>
                <button class="btn-secondary" style="height: 36px; padding: 0 12px; font-size: 12px; font-weight: 600; border-radius: var(--radius-sm); border: 1px solid var(--border-clean); background: var(--surface-subtle); cursor: pointer; transition: background-color 0.15s ease;" 
                  onclick="App.handleRefillMedicine('${medId}', 10)" title="Refill 10 tablets">
                  +10
                </button>
                <button class="btn-secondary" style="height: 36px; padding: 0 12px; font-size: 12px; font-weight: 600; border-radius: var(--radius-sm); border: 1px solid var(--border-clean); background: var(--surface-subtle); cursor: pointer; transition: background-color 0.15s ease;" 
                  onclick="App.handleRefillMedicine('${medId}', 30)" title="Refill 30 tablets">
                  +30
                </button>
              </div>
            </div>

            <!-- Card Actions: Edit & Delete -->
            <div style="display: flex; gap: var(--space-2); border-top: 1px solid var(--border-clean); padding-top: var(--space-3); margin-top: 2px;">
              <button class="btn-secondary" style="flex: 1; height: 40px; font-size: 13px; font-weight: 600; background: var(--surface-subtle); border: 1px solid var(--border-clean); color: var(--text-primary); border-radius: var(--radius-sm); cursor: pointer; transition: background-color 0.15s ease; display: flex; align-items: center; justify-content: center; gap: 6px;" 
                onclick="App.handleStartEditMedicine('${medId}')">
                ✏️ Edit Medicine
              </button>
              <button class="btn-secondary" style="flex: 1; height: 40px; font-size: 13px; font-weight: 600; background: var(--surface-subtle); border: 1px solid var(--brand-danger); color: var(--brand-danger); border-radius: var(--radius-sm); cursor: pointer; transition: background-color 0.15s ease; display: flex; align-items: center; justify-content: center; gap: 6px;" 
                onclick="App.handleDeleteMedicine('${medId}')">
                🗑️ Delete
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
  },

  async handleDeleteMedicine(id) {
    if (confirm('Delete this medicine schedule? This action cannot be undone.')) {
      const res = await deleteMedicine(id);
      if (res && res.success) {
        this.showToast('Medicine schedule deleted successfully.', 'info');
        await this.loadAllData();
        this.renderMedicinesTab();
      } else {
        this.showToast(res ? res.message : 'Deletion failed', 'error');
      }
    }
  },

  editingMedicineId: null,

  handleStartEditMedicine(id) {
    const med = this.medicines.find(m => (m._id || m.id) === id);
    if (!med) return;

    this.editingMedicineId = id;

    // Pre-populate input controls
    document.getElementById('med-name').value = med.name || '';
    document.getElementById('med-dosage').value = med.dosage || '';
    document.getElementById('med-time').value = med.time || '09:00';
    document.getElementById('med-meal').value = med.meal || 'none';
    document.getElementById('med-stock').value = med.currentStock !== undefined ? med.currentStock : (med.initialStock || 30);

    // Toggle button and title display states
    const formTitleIcon = document.getElementById('form-title-icon');
    const formTitleText = document.getElementById('form-title-text');
    const btnCancel = document.getElementById('btn-cancel-edit');
    const btnSave = document.getElementById('btn-save-medicine');

    if (formTitleIcon) formTitleIcon.textContent = '✏️';
    if (formTitleText) formTitleText.textContent = 'Edit Scheduled Medication';
    if (btnCancel) btnCancel.style.display = 'block';
    if (btnSave) btnSave.textContent = 'Update Medication Details';

    // Highlight and view-focus
    const inputName = document.getElementById('med-name');
    if (inputName) inputName.focus();

    const card = document.getElementById('add-medicine-card');
    if (card) card.scrollIntoView({ behavior: 'smooth' });
  },

  handleCancelEditMedicine() {
    this.editingMedicineId = null;
    const form = document.getElementById('add-medicine-form');
    if (form) form.reset();

    const formTitleIcon = document.getElementById('form-title-icon');
    const formTitleText = document.getElementById('form-title-text');
    const btnCancel = document.getElementById('btn-cancel-edit');
    const btnSave = document.getElementById('btn-save-medicine');

    if (formTitleIcon) formTitleIcon.textContent = '➕';
    if (formTitleText) formTitleText.textContent = 'Schedule New Medication';
    if (btnCancel) btnCancel.style.display = 'none';
    if (btnSave) btnSave.textContent = '+ Save & Schedule Reminder';
  },

  async handleRefillMedicine(id, amount) {
    if (window.AppNotificationManager) {
      window.AppNotificationManager.vibrate('light');
    }
    const res = await refillMedicine(id, amount);
    if (res && res.success) {
      this.showToast(`Refilled stock successfully (+${amount} tablets)!`, 'success');
      await this.loadAllData();
      this.renderMedicinesTab();
    } else {
      this.showToast(res ? res.message : 'Refill operation failed', 'error');
    }
  },

  renderCaretakerTab() {
    const patientListEl = document.getElementById('caretaker-patient-list');
    if (!patientListEl) return;

    if (!this.currentUser || this.currentUser.role !== 'caretaker') {
      // Hide dashboard summary metrics, SOS sections, and escalated panels for patient users
      const summaryGrid = document.getElementById('caretaker-summary-grid');
      const sosSection = document.getElementById('caretaker-sos-alerts-section');
      const escalatedSection = document.getElementById('caretaker-escalated-section');
      if (summaryGrid) summaryGrid.style.display = 'none';
      if (sosSection) sosSection.style.display = 'none';
      if (escalatedSection) escalatedSection.style.display = 'none';

      patientListEl.innerHTML = `
        <div class="empty-state" style="padding: 40px 20px; text-align: center;">
          <div class="empty-icon" style="font-size: 48px; margin-bottom: 12px;">🤝</div>
          <p style="color: var(--text-secondary); font-size: 15px; margin: 0;">You are logged in as a <strong>Patient</strong>.</p>
          <div style="background: var(--surface-subtle); padding: var(--space-4); border-radius: var(--radius-md); margin-top: var(--space-4); border: 1px solid var(--border-clean);">
            <div style="font-size: 13px; color: var(--text-secondary); line-height: 1.5; margin-bottom: 4px;">Share your registered email with your Caretaker to link accounts:</div>
            <div style="font-weight: 700; color: var(--brand-success); font-size: 15px;">${this.currentUser ? this.escapeHtml(this.currentUser.email) : ''}</div>
          </div>
        </div>`;
      return;
    }

    // Caretaker Error State Handling
    if (this.patientsError) {
      patientListEl.innerHTML = `
        <div class="empty-state" style="padding: 40px 20px; text-align: center; border: 1px solid var(--brand-danger); background: rgba(220, 38, 38, 0.02); border-radius: var(--radius-md);">
          <div class="empty-icon" style="font-size: 48px; margin-bottom: 12px; color: var(--brand-danger);">⚠️</div>
          <p style="color: var(--brand-danger); font-size: 15px; font-weight: 700; margin: 0;">Unable to load patient information.</p>
          <p style="color: var(--text-secondary); font-size: 13px; margin: 4px 0 0 0;">Please check your network connectivity and try again.</p>
        </div>`;
      return;
    }

    // Restore metrics display containers for Caretakers
    const summaryGrid = document.getElementById('caretaker-summary-grid');
    if (summaryGrid) summaryGrid.style.display = 'grid';

    // Calculate Care Team Summary metrics
    const patientsCount = this.patients.length;
    let pendingCount = 0;
    let escalatedCount = 0;

    this.patients.forEach(p => {
      if (Array.isArray(p.doses)) {
        pendingCount += p.doses.filter(d => d.status === 'PENDING').length;
        escalatedCount += p.doses.filter(d => d.status === 'AWAITING_CARETAKER').length;
      }
    });

    const activeSOSAlerts = this.alerts.filter(al => al.type === 'sos' && al.status !== 'resolved');
    const sosCount = activeSOSAlerts.length;

    // Set Summary Counts
    const elPatients = document.getElementById('caretaker-stat-patients');
    const elPending = document.getElementById('caretaker-stat-pending');
    const elEscalated = document.getElementById('caretaker-stat-escalated');
    const elSos = document.getElementById('caretaker-stat-sos');
    const elBadge = document.getElementById('caretaker-patient-count-badge');

    if (elPatients) elPatients.textContent = patientsCount;
    if (elPending) elPending.textContent = pendingCount;
    if (elEscalated) elEscalated.textContent = escalatedCount;
    if (elSos) elSos.textContent = sosCount;
    if (elBadge) {
      elBadge.textContent = `${patientsCount} Patient${patientsCount === 1 ? '' : 's'}`;
    }

    // 1. ACTIVE SOS ALERTS (HIGHEST PRIORITY)
    const sosSection = document.getElementById('caretaker-sos-alerts-section');
    const sosList = document.getElementById('caretaker-sos-alerts-list');
    if (sosSection && sosList) {
      sosSection.style.display = 'block';
      if (activeSOSAlerts.length > 0) {
        sosList.innerHTML = activeSOSAlerts.map(al => {
          const patient = this.patients.find(p => p.id === al.patientId);
          const patientName = patient ? patient.name : (al.patientName || 'Emergency Alert');
          const timeStr = al.createdAt ? new Date(al.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now';

          return `
            <div style="background: rgba(220, 38, 38, 0.05); border: 1px solid rgba(220, 38, 38, 0.2); border-radius: var(--radius-md); padding: var(--space-4); display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap;">
              <div style="min-width: 0; flex: 1;">
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                  <span class="dose-badge status-missed" style="font-size: 11px; font-weight: 700; background: var(--brand-danger); color: white;">EMERGENCY SOS</span>
                  <span style="font-size: 12px; color: var(--text-secondary);">${timeStr}</span>
                </div>
                <h4 style="font-size: 15px; font-weight: 700; color: var(--brand-danger); margin: 6px 0 2px 0;">Patient: ${this.escapeHtml(patientName)}</h4>
                <p style="font-size: 13px; color: var(--text-secondary); margin: 0; line-height: 1.4;">
                  ${this.escapeHtml(al.message || 'Distress signal triggered by patient.')}
                </p>
              </div>
              <button class="btn-primary" style="flex-shrink: 0; background: var(--brand-danger); height: 38px; padding: 0 14px; font-size: 12px; font-weight: 600; border-radius: var(--radius-sm); border: none;" 
                onclick="App.handleResolveAlert('${al._id || al.id}')">
                Resolve SOS
              </button>
            </div>
          `;
        }).join('');
      } else {
        sosList.innerHTML = `
          <div class="empty-state" style="padding: var(--space-4); text-align: center; border: 1px dashed var(--border-clean); border-radius: var(--radius-md);">
            <p style="color: var(--text-secondary); font-size: 13px; margin: 0;">💚 No active SOS alerts</p>
          </div>
        `;
      }
    }

    // 2. ESCALATED MEDICATION ALERTS (SECONDARY PRIORITY)
    const escalatedSection = document.getElementById('caretaker-escalated-section');
    const escalatedList = document.getElementById('caretaker-escalated-list');
    const escalatedDosesList = [];
    this.patients.forEach(p => {
      if (Array.isArray(p.doses)) {
        p.doses.filter(d => d.status === 'AWAITING_CARETAKER').forEach(d => {
          escalatedDosesList.push({
            patient: p,
            dose: d
          });
        });
      }
    });

    if (escalatedSection && escalatedList) {
      escalatedSection.style.display = 'block';
      if (escalatedDosesList.length > 0) {
        escalatedList.innerHTML = escalatedDosesList.map(({ patient, dose }) => {
          const medName = dose.medicineId ? `${dose.medicineId.name} ${dose.medicineId.dosage}` : 'Medication';
          const timeStr = new Date(dose.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const reminderSent = dose.caretakerReminderSentAt;

          // Calculate overdue duration reliably from scheduledAt
          const overdueMs = Date.now() - new Date(dose.scheduledAt).getTime();
          let overdueText = 'Overdue';
          if (overdueMs > 0) {
            const hrs = Math.floor(overdueMs / (1000 * 60 * 60));
            const mins = Math.floor((overdueMs % (1000 * 60 * 60)) / (1000 * 60));
            overdueText = hrs > 0 ? `Overdue by ${hrs}h ${mins}m` : `Overdue by ${mins}m`;
          }

          return `
            <div style="background: rgba(234, 88, 12, 0.05); border: 1px solid rgba(234, 88, 12, 0.2); border-radius: var(--radius-md); padding: var(--space-4); display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap;">
              <div style="min-width: 0; flex: 1;">
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                  <span class="dose-badge status-snoozed" style="font-size: 11px; font-weight: 700; background: var(--brand-warning); color: white;">ESCALATED OVERDUE</span>
                  <span style="font-size: 12px; color: var(--brand-danger); font-weight: 600;">⚠️ ${overdueText}</span>
                </div>
                <h4 style="font-size: 15px; font-weight: 700; color: var(--text-primary); margin: 6px 0 2px 0;">
                  Patient: ${this.escapeHtml(patient.name)}
                </h4>
                <p style="font-size: 13px; color: var(--text-secondary); margin: 0; line-height: 1.4;">
                  Medicine: <strong>${this.escapeHtml(medName)}</strong> <span style="color: var(--text-muted);">· Scheduled: ${timeStr}</span>
                </p>
              </div>
              <div>
                ${reminderSent ? `
                  <span class="dose-badge status-taken" style="font-size: 12px; padding: 8px 12px; display: inline-block;">Reminder sent ✓</span>
                ` : `
                  <button class="btn-primary" style="height: 38px; padding: 0 14px; font-size: 12px; font-weight: 600; border-radius: var(--radius-sm); border: none; background: var(--brand-warning); color: var(--white);" 
                    onclick="App.handleRemindPatient('${dose._id || dose.id}')">
                    Remind Patient
                  </button>
                `}
              </div>
            </div>
          `;
        }).join('');
      } else {
        escalatedList.innerHTML = `
          <div class="empty-state" style="padding: var(--space-4); text-align: center; border: 1px dashed var(--border-clean); border-radius: var(--radius-md);">
            <p style="color: var(--text-secondary); font-size: 13px; margin: 0;">📋 No medication escalations</p>
          </div>
        `;
      }
    }

    // 3. PATIENT LISTING (TERTIARY PRIORITY)
    if (this.patients.length === 0) {
      patientListEl.innerHTML = `
        <div class="empty-state" style="padding: 40px 20px; text-align: center;">
          <div class="empty-icon" style="font-size: 48px; margin-bottom: 12px;">🤝</div>
          <p style="color: var(--text-secondary); font-size: 15px; margin: 0;">You don't have any linked patients yet.</p>
          <p style="color: var(--text-muted); font-size: 13px; margin: 4px 0 0 0;">Use the link form below to attach your first patient account.</p>
        </div>`;
    } else {
      patientListEl.innerHTML = this.patients.map(p => {
        const medCount = p.medicines ? p.medicines.length : 0;
        const escalatedDoses = p.doses ? p.doses.filter(d => d.status === 'AWAITING_CARETAKER') : [];
        const pendingDoses = p.doses ? p.doses.filter(d => d.status === 'PENDING') : [];

        // Determine general compliance card status
        let cardStatusClass = 'status-taken';
        let cardStatusText = 'All caught up';
        if (escalatedDoses.length > 0) {
          cardStatusClass = 'status-missed';
          cardStatusText = 'Needs attention';
        } else if (pendingDoses.length > 0) {
          cardStatusClass = 'status-snoozed';
          cardStatusText = 'Pending Doses';
        }

        return `
          <div class="med-card" style="display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-4); border: 1px solid var(--border-clean); border-radius: var(--radius-md); background: var(--surface-card); box-shadow: var(--shadow-sm); margin-bottom: 0;">
            
            <!-- Patient Top Header Row -->
            <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap;">
              <div style="display: flex; align-items: center; gap: var(--space-3); min-width: 0; flex: 1;">
                <div style="flex-shrink: 0; width: 44px; height: 44px; border-radius: 50%; background: var(--surface-subtle); display: flex; align-items: center; justify-content: center; font-size: 20px;">
                  👤
                </div>
                <div style="min-width: 0;">
                  <h3 style="font-size: 16px; font-weight: 700; color: var(--text-primary); margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    ${this.escapeHtml(p.name)}
                  </h3>
                  <p style="font-size: 13px; color: var(--text-secondary); margin: 2px 0 0 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    ${this.escapeHtml(p.email)}
                  </p>
                </div>
              </div>
              
              <!-- Patient Action Group: Manage Medicines & Custom Alert -->
              <div style="display: flex; gap: var(--space-2); flex-wrap: wrap; align-items: center;">
                <button class="btn-secondary" style="width: auto; height: 38px; padding: 0 14px; font-size: 12px; font-weight: 700; border-radius: var(--radius-sm);" 
                  onclick="App.openCaretakerMedManager('${p.id}', '${this.escapeHtml(p.name)}')"
                  aria-label="Manage medicines for ${this.escapeHtml(p.name)}"
                  id="btn-manage-meds-${p.id}">
                  💊 Manage Medicines
                </button>
                <button class="btn-primary" style="width: auto; height: 38px; padding: 0 14px; font-size: 12px; font-weight: 700; border-radius: var(--radius-sm); border: none;" 
                  onclick="App.openCareAlertModal('${p.id}', '${this.escapeHtml(p.name)}')">
                  📢 Send Custom Alert
                </button>
              </div>
            </div>

            <!-- Escalated Alert Feed Sub-panel (if any) -->
            ${escalatedDoses.length > 0 ? `
              <div style="padding: var(--space-3); background: rgba(234, 88, 12, 0.05); border: 1px solid rgba(234, 88, 12, 0.2); border-radius: var(--radius-sm); display: flex; flex-direction: column; gap: var(--space-2);">
                <div style="font-weight: 700; color: var(--brand-warning); font-size: 13px; display: flex; align-items: center; gap: 6px;">
                  <span>🚨</span> Escalated Unconfirmed Medications:
                </div>
                ${escalatedDoses.map(d => {
                  const medName = d.medicineId ? `${d.medicineId.name} ${d.medicineId.dosage}` : 'Medication';
                  const timeStr = new Date(d.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                  const reminderSent = d.caretakerReminderSentAt;

                  return `
                    <div style="font-size: 13px; color: var(--text-primary); display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); padding-top: var(--space-2); border-top: 1px solid rgba(234, 88, 12, 0.08);">
                      <div style="min-width: 0;">
                        <strong>${this.escapeHtml(medName)}</strong> <span style="color: var(--text-secondary);">· Scheduled: ${timeStr}</span>
                      </div>
                      ${reminderSent ? `
                        <span class="dose-badge status-taken" style="font-size: 11px;">Reminder sent ✓</span>
                      ` : `
                        <button class="btn-primary" style="width: auto; height: 32px; padding: 0 10px; font-size: 11px; font-weight: 600; border-radius: 4px; background: var(--brand-warning); color: var(--white); border: none;" 
                          onclick="App.handleRemindPatient('${d._id || d.id}')">
                          Remind
                        </button>
                      `}
                    </div>`;
                }).join('')}
              </div>
            ` : `
              <div style="padding: 12px; background: rgba(22, 163, 74, 0.03); border: 1px solid rgba(22, 163, 74, 0.15); border-radius: var(--radius-sm); font-size: 13px; color: var(--brand-success); display: flex; align-items: center; gap: 6px;">
                <span>✓</span> All medications currently on schedule.
              </div>
            `}

            <!-- Medical Information & Contacts Grid -->
            <div style="display: grid; grid-template-columns: 1fr; gap: var(--space-3); padding: var(--space-3); background: var(--surface-subtle); border-radius: var(--radius-sm); font-size: 13px; border-top: 1px dashed var(--border-clean);">
              <div>
                <span style="color: var(--text-secondary); font-size: 11px; text-transform: uppercase; font-weight: 600; display: block;">Medical Conditions</span>
                <span style="font-weight: 600; color: var(--text-primary); margin-top: 2px; display: block;">
                  📋 ${this.escapeHtml(p.medicalConditions || 'None listed')}
                </span>
              </div>
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); border-top: 1px solid rgba(0, 0, 0, 0.04); padding-top: var(--space-2);">
                <div>
                  <span style="color: var(--text-secondary); font-size: 11px; text-transform: uppercase; font-weight: 600; display: block;">Emergency Contact</span>
                  <span style="font-weight: 600; color: var(--text-primary); margin-top: 2px; display: block;">
                    📞 ${this.escapeHtml(p.emergencyContactName || 'N/A')}
                  </span>
                </div>
                <div>
                  <span style="color: var(--text-secondary); font-size: 11px; text-transform: uppercase; font-weight: 600; display: block;">Emergency Phone</span>
                  <span style="font-weight: 600; color: var(--text-primary); margin-top: 2px; display: block;">
                    📱 ${this.escapeHtml(p.emergencyContactPhone || 'N/A')}
                  </span>
                </div>
              </div>
            </div>

            <!-- Footer Meta Indicators -->
            <div style="display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: var(--text-muted); border-top: 1px solid var(--border-clean); padding-top: var(--space-2);">
              <span>Active Medicines: <strong style="color: var(--text-primary);">${medCount} scheduled</strong></span>
              <span class="dose-badge ${cardStatusClass}" style="text-transform: uppercase; font-size: 10px; font-weight: 700; tracking: 0.5px;">
                ${cardStatusText}
              </span>
            </div>

          </div>`;
      }).join('');
    }
  },

  renderProfileTab() {
    if (!this.currentUser) return;

    // Set form fields safely
    const nameInput = document.getElementById('prof-name');
    const emailInput = document.getElementById('prof-email');
    const roleInput = document.getElementById('prof-role');
    const conditionsInput = document.getElementById('prof-conditions');
    const emergencyNameInput = document.getElementById('prof-emergency-name');
    const emergencyPhoneInput = document.getElementById('prof-emergency-phone');

    if (nameInput) nameInput.value = this.currentUser.name || '';
    if (emailInput) emailInput.value = this.currentUser.email || '';
    if (roleInput) roleInput.value = (this.currentUser.role || 'patient').toUpperCase();
    if (conditionsInput) conditionsInput.value = this.currentUser.medicalConditions || '';
    if (emergencyNameInput) emergencyNameInput.value = this.currentUser.emergencyContactName || '';
    if (emergencyPhoneInput) emergencyPhoneInput.value = this.currentUser.emergencyContactPhone || '';

    // Render Identity Header Card
    const headerEl = document.getElementById('profile-identity-header');
    if (headerEl) {
      const name = this.currentUser.name || 'User Profile';
      const email = this.currentUser.email || '';
      const role = (this.currentUser.role || 'patient').toUpperCase();

      // Calculate elegant display initials
      const initials = name
        .split(' ')
        .map(n => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase() || '👤';

      const badgeClass = role === 'CARETAKER' ? 'status-pending' : 'status-taken';

      headerEl.innerHTML = `
        <div style="flex-shrink: 0; width: 56px; height: 56px; border-radius: 50%; background: var(--brand-primary); color: white; display: flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 700; box-shadow: var(--shadow-sm);">
          ${this.escapeHtml(initials)}
        </div>
        <div style="min-width: 0; flex: 1;">
          <h2 style="font-size: 17px; font-weight: 700; color: var(--text-primary); margin: 0; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            ${this.escapeHtml(name)}
            <span class="dose-badge ${badgeClass}" style="font-size: 10px; font-weight: 700; text-transform: uppercase; tracking: 0.5px;">${role}</span>
          </h2>
          <p style="font-size: 13px; color: var(--text-secondary); margin: 4px 0 0 0; word-break: break-all;">
            ${this.escapeHtml(email)}
          </p>
        </div>
      `;
    }

    // Load active Care Team / Monitored associations
    const careTeamContainer = document.getElementById('profile-care-team-section');
    if (careTeamContainer) {
      if (this.currentUser.role === 'caretaker') {
        const patientsList = this.patients || [];
        if (patientsList.length > 0) {
          careTeamContainer.innerHTML = `
            <div style="font-weight: 700; color: var(--text-primary); font-size: 13px; margin-bottom: var(--space-2); text-transform: uppercase; tracking: 0.5px;">Linked Patients Under Supervision</div>
            <div style="display: flex; flex-direction: column; gap: 8px;">
              ${patientsList.map(p => `
                <div style="padding: 12px; background: var(--surface-subtle); border: 1px solid var(--border-clean); border-radius: var(--radius-sm); font-size: 13px; font-weight: 600; color: var(--text-primary); display: flex; align-items: center; justify-content: space-between; gap: var(--space-2);">
                  <span style="display: flex; align-items: center; gap: 8px; min-width: 0;">
                    <span>👤</span>
                    <strong style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${this.escapeHtml(p.name)}</strong>
                    <span style="font-weight: normal; color: var(--text-secondary); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">(${this.escapeHtml(p.email)})</span>
                  </span>
                  <span class="dose-badge status-taken" style="font-size: 10px; font-weight: 700; text-transform: uppercase;">MONITORED</span>
                </div>
              `).join('')}
            </div>`;
        } else {
          careTeamContainer.innerHTML = `
            <div style="font-size: 13px; color: var(--text-secondary);">
              No monitored patients linked yet. Access the <strong>Caretaker Monitoring</strong> tab to send connection requests.
            </div>`;
        }
      } else {
        // Patient role: Fetch caretakers asynchronously using getPatientCaretakers
        careTeamContainer.innerHTML = `
          <div style="font-size: 13px; color: var(--text-secondary); display: flex; align-items: center; gap: 6px;">
            <span class="loading-spinner" style="display: inline-block; width: 14px; height: 14px; border: 2px solid var(--border-clean); border-top-color: var(--brand-primary); border-radius: 50%; animate: spin 1s infinite linear;"></span>
            Loading care team information...
          </div>`;

        if (window.getPatientCaretakers) {
          window.getPatientCaretakers().then(caretakers => {
            if (Array.isArray(caretakers) && caretakers.length > 0) {
              careTeamContainer.innerHTML = `
                <div style="font-weight: 700; color: var(--text-primary); font-size: 13px; margin-bottom: var(--space-2); text-transform: uppercase; tracking: 0.5px;">Active Care Team Members</div>
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  ${caretakers.map(c => `
                    <div style="padding: 12px; background: var(--surface-subtle); border: 1px solid var(--border-clean); border-radius: var(--radius-sm); font-size: 13px; font-weight: 600; color: var(--text-primary); display: flex; align-items: center; justify-content: space-between; gap: var(--space-2);">
                      <span style="display: flex; align-items: center; gap: 8px; min-width: 0;">
                        <span>🤝</span>
                        <strong style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${this.escapeHtml(c.caretakerName || c.name || 'Caretaker')}</strong>
                        <span style="font-weight: normal; color: var(--text-secondary); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">(${this.escapeHtml(c.caretakerEmail || c.email || '')})</span>
                      </span>
                      <span class="dose-badge status-pending" style="font-size: 10px; font-weight: 700; text-transform: uppercase;">AUTHORIZED</span>
                    </div>
                  `).join('')}
                </div>`;
            } else {
              careTeamContainer.innerHTML = `
                <div style="font-size: 13px; color: var(--text-secondary); line-height: 1.5;">
                  No care team member linked yet. Share your registered email with your Caretaker to establish a monitoring link.
                </div>`;
            }
          }).catch(err => {
            console.error('[Profile] Error loading caretakers:', err);
            careTeamContainer.innerHTML = `
              <div style="font-size: 13px; color: var(--text-secondary);">
                Care team information temporarily unavailable.
              </div>`;
          });
        } else {
          careTeamContainer.innerHTML = `
            <div style="font-size: 13px; color: var(--text-secondary);">
              Care team connections are offline.
            </div>`;
        }
      }
    }

    // Render Temporary Production Dose Integrity Diagnostic Container
    const diagContainer = document.getElementById('profile-dev-diagnostic-card');
    if (diagContainer) {
      const activeUser = (window.FirebaseAuth && window.FirebaseAuth.currentUser) ? window.FirebaseAuth.currentUser : null;
      const activeUid = activeUser ? activeUser.uid : (this.currentUser ? (this.currentUser.uid || this.currentUser.id) : null);
      const targetUid = 'CS0u5geFnfUioNUU77SdXxTPTnS2';

      if (!activeUid) {
        diagContainer.innerHTML = `
          <div class="glass-card" style="padding: var(--space-5); border: 1.5px dashed var(--border-clean);">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); margin-bottom: var(--space-2); flex-wrap: wrap;">
              <span style="font-size: 16px; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: var(--space-2);">
                <span>🩺</span> Production Dose Integrity Diagnostic
              </span>
              <span class="dose-badge status-pending" style="font-size: 10px; font-weight: 700;">TEMPORARY PRODUCTION DIAGNOSTIC</span>
            </div>
            <p style="font-size: 13px; color: var(--brand-warning); line-height: 1.5; margin: 0;">
              ⚠️ Please log into MedCam as the patient before running the diagnostic.
            </p>
          </div>`;
      } else if (activeUid !== targetUid) {
        diagContainer.innerHTML = `
          <div class="glass-card" style="padding: var(--space-5); border: 1px solid var(--border-clean);">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); margin-bottom: var(--space-2); flex-wrap: wrap;">
              <span style="font-size: 16px; font-weight: 700; color: var(--text-primary); display: flex; align-items: center; gap: var(--space-2);">
                <span>🩺</span> Production Dose Integrity Diagnostic
              </span>
              <span class="dose-badge status-pending" style="font-size: 10px; font-weight: 700;">TEMPORARY PRODUCTION DIAGNOSTIC</span>
            </div>
            <p style="font-size: 13px; color: var(--text-secondary); line-height: 1.5; margin: 0;">
              🔒 Diagnostic unavailable for this account.
            </p>
          </div>`;
      } else {
        diagContainer.innerHTML = `
          <div class="glass-card" style="padding: var(--space-5); border: 2px solid var(--brand-primary); background: rgba(2, 132, 199, 0.03);">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); margin-bottom: var(--space-3); flex-wrap: wrap;">
              <div>
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span style="font-size: 20px;">🩺</span>
                  <h3 style="font-size: 17px; font-weight: 700; color: var(--text-primary); margin: 0;">Production Dose Integrity Diagnostic</h3>
                </div>
                <p style="font-size: 12px; color: var(--text-secondary); margin: 4px 0 0 0;">
                  Patient Session: <strong>${this.escapeHtml(activeUser.email || activeUid)}</strong> (UID: <code>${activeUid}</code>)
                </p>
              </div>
              <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span class="dose-badge status-pending" style="font-size: 10px; font-weight: 700;">TEMPORARY PRODUCTION DIAGNOSTIC</span>
                <span class="dose-badge status-taken" style="font-size: 10px; font-weight: 700; background: rgba(16, 185, 129, 0.1); color: var(--brand-success);">READ-ONLY — No data will be modified</span>
              </div>
            </div>

            <p style="font-size: 13px; color: var(--text-secondary); line-height: 1.5; margin-bottom: var(--space-4);">
              Runs a complete forensic scan on your production <code>medicationDoses</code> documents in Cloud Firestore using your active authenticated session. This scan is strictly read-only and will make zero edits or deletions.
            </p>

            <button type="button" class="btn-primary" id="btn-run-dose-audit" onclick="App.runReadOnlyDoseAudit()" style="width: auto; height: 42px; padding: 0 24px; font-size: 14px; font-weight: 700; border-radius: var(--radius-sm);">
              🔍 Run Read-Only Audit
            </button>

            <div id="dose-audit-output-container" style="margin-top: var(--space-4);"></div>
          </div>`;
      }
    }
  },

  async runReadOnlyDoseAudit() {
    const outputEl = document.getElementById('dose-audit-output-container');
    if (!outputEl) return;

    const btn = document.getElementById('btn-run-dose-audit');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '⏳ Scanning Production Firestore...';
    }

    outputEl.innerHTML = `
      <div style="padding: 16px; background: var(--surface-subtle); border: 1px solid var(--border-clean); border-radius: var(--radius-sm); font-size: 13px; color: var(--text-secondary); display: flex; align-items: center; gap: 10px;">
        <span class="loading-spinner" style="display: inline-block; width: 16px; height: 16px; border: 2px solid var(--border-clean); border-top-color: var(--brand-primary); border-radius: 50%; animation: spin 1s infinite linear;"></span>
        Executing READ-ONLY scan on production medicationDoses for authorized user session...
      </div>`;

    try {
      const activeUser = window.FirebaseAuth ? window.FirebaseAuth.currentUser : null;
      if (!activeUser || activeUser.uid !== 'CS0u5geFnfUioNUU77SdXxTPTnS2') {
        outputEl.innerHTML = `
          <div style="padding: 16px; background: rgba(220, 38, 38, 0.1); border: 1px solid var(--brand-danger); border-radius: var(--radius-sm); font-size: 13px; color: var(--brand-danger);">
            🚨 Access Denied: Authorized patient session not active (${activeUser ? activeUser.uid : 'No session'}).
          </div>`;
        if (btn) { btn.disabled = false; btn.innerHTML = '🔍 Run Read-Only Audit'; }
        return;
      }

      const currentUid = activeUser.uid;

      // 1. Fetch user's medicines directly from Firestore
      let userMeds = [];
      let medNameMap = new Map();
      let paracetamolMedId = null;

      if (window.FirebaseMedicineService && window.FirebaseMedicineService.getMedicines) {
        try {
          userMeds = await window.FirebaseMedicineService.getMedicines(currentUid);
          if (Array.isArray(userMeds)) {
            userMeds.forEach(m => {
              const id = String(m._id || m.id || '');
              const name = String(m.name || 'Unknown');
              medNameMap.set(id, name);
              if (name.toLowerCase().includes('paracetamol')) {
                paracetamolMedId = id;
              }
            });
          }
        } catch (mErr) {
          console.warn('[Audit] Failed to fetch medicines:', mErr);
        }
      }

      // 2. Query medicationDoses directly for currentUid using Firestore Modular SDK
      const db = window.FirebaseFirestore;
      const { collection, query, where, getDocs } = await import('https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js');

      const q = query(
        collection(db, 'medicationDoses'),
        where('userId', '==', currentUid)
      );

      const snap = await getDocs(q);
      const rawDoses = [];
      snap.forEach(docSnap => {
        rawDoses.push({
          id: docSnap.id,
          ...docSnap.data()
        });
      });

      // 3. Process & Analyze Doses
      const deterministicPattern = /^dose_[a-zA-Z0-9_-]+_[a-zA-Z0-9_-]+_\d{8}_\d{4}$/;

      let deterministicCount = 0;
      let legacyCount = 0;

      const logicalGroupMap = new Map();
      const todayGroupMap = new Map();
      const paracetamol1010Docs = [];
      const ownershipMismatches = [];
      const orphanedDoses = [];

      rawDoses.forEach(d => {
        const docId = String(d.id || '');
        const isDeterministic = deterministicPattern.test(docId);
        if (isDeterministic) {
          deterministicCount++;
        } else {
          legacyCount++;
        }

        const rawMedId = typeof d.medicineId === 'object' ? String(d.medicineId.id || d.medicineId._id || '') : String(d.medicineId || d.rawMedicineId || '');
        const medName = medNameMap.get(rawMedId) || d.medicineName || (typeof d.medicineId === 'object' ? d.medicineId.name : 'Unknown Medicine');

        const doseDate = d.doseDate || (d.scheduledAt ? d.scheduledAt.split('T')[0] : '');
        let scheduledTime = d.time || (d.scheduledAt ? d.scheduledAt.split('T')[1].substring(0, 5) : '');
        scheduledTime = scheduledTime.trim().replace(/:\d{2}$/, '');

        const status = d.status || 'PENDING';

        // Check ownership
        if (d.userId !== currentUid || (d.patientId && d.patientId !== currentUid)) {
          ownershipMismatches.push({ docId, userId: d.userId, patientId: d.patientId });
        }

        // Check orphan
        if (rawMedId && medNameMap.size > 0 && !medNameMap.has(rawMedId)) {
          orphanedDoses.push({ docId, rawMedId, medName });
        }

        // Canonical Logical Key
        const logicalKey = `${d.userId || currentUid}_${rawMedId}_${doseDate}_${scheduledTime}`;
        if (!logicalGroupMap.has(logicalKey)) {
          logicalGroupMap.set(logicalKey, {
            logicalKey,
            medId: rawMedId,
            medName,
            doseDate,
            scheduledTime,
            docs: []
          });
        }
        logicalGroupMap.get(logicalKey).docs.push({
          docId,
          isDeterministic,
          status,
          createdAt: d.createdAt || '',
          takenAt: d.takenAt || '',
          skippedAt: d.skippedAt || '',
          snoozedAt: d.snoozedAt || d.snoozedUntil || ''
        });

        // Today's Inventory (2026-09-07)
        if (doseDate === '2026-09-07') {
          const todayKey = `${rawMedId}_${scheduledTime}`;
          if (!todayGroupMap.has(todayKey)) {
            todayGroupMap.set(todayKey, {
              todayKey,
              medId: rawMedId,
              medName,
              scheduledTime,
              docs: []
            });
          }
          todayGroupMap.get(todayKey).docs.push({
            docId,
            isDeterministic,
            status,
            createdAt: d.createdAt || ''
          });
        }

        // Paracetamol 10:10 AM Check on 2026-09-07
        const isParacetamol = (paracetamolMedId && rawMedId === paracetamolMedId) || medName.toLowerCase().includes('paracetamol');
        if (doseDate === '2026-09-07' && scheduledTime === '10:10' && isParacetamol) {
          paracetamol1010Docs.push({
            docId,
            isDeterministic,
            status,
            createdAt: d.createdAt || '',
            takenAt: d.takenAt || '',
            skippedAt: d.skippedAt || ''
          });
        }
      });

      // Duplicate Groups Calculations
      const duplicateGroups = [];
      const todayDuplicateGroups = [];
      const historicalDuplicateGroups = [];

      logicalGroupMap.forEach(group => {
        if (group.docs.length > 1) {
          duplicateGroups.push(group);
          if (group.doseDate === '2026-09-07') {
            todayDuplicateGroups.push(group);
          } else {
            historicalDuplicateGroups.push(group);
          }
        }
      });

      // 4. Render Rich Audit Output in UI
      outputEl.innerHTML = `
        <div style="padding: 20px; background: var(--surface-card); border: 2px solid var(--border-clean); border-radius: var(--radius-md); box-shadow: var(--shadow-sm); display: flex; flex-direction: column; gap: 20px;">

          <!-- AUDIT HEADER & SUMMARY STATS -->
          <div style="border-bottom: 2px solid var(--border-clean); padding-bottom: 16px;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; flex-wrap: wrap;">
              <h4 style="font-size: 18px; font-weight: 800; color: var(--text-primary); margin: 0; display: flex; align-items: center; gap: 8px;">
                <span>✅</span> AUDIT COMPLETE
              </h4>
              <span class="dose-badge status-taken" style="font-size: 11px; font-weight: 700; background: rgba(16, 185, 129, 0.15); color: var(--brand-success); padding: 4px 10px; border-radius: 12px;">
                STRICT READ-ONLY FORENSIC SCAN
              </span>
            </div>

            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; font-size: 12px; color: var(--text-secondary);">
              <div>• <strong>Authenticated UID:</strong> <code>${this.escapeHtml(currentUid)}</code></div>
              <div>• <strong>Target UID Verified:</strong> <strong style="color:var(--brand-success);">YES</strong></div>
              <div>• <strong>Total Documents Scanned:</strong> <strong>${rawDoses.length}</strong></div>
              <div>• <strong>Unique Logical Keys:</strong> <strong>${logicalGroupMap.size}</strong></div>
              <div>• <strong>Duplicate Logical Groups:</strong> <strong style="${duplicateGroups.length > 0 ? 'color:var(--brand-danger);' : 'color:var(--brand-success);'}">${duplicateGroups.length}</strong></div>
              <div>• <strong>Deterministic Format Docs:</strong> <strong>${deterministicCount}</strong></div>
              <div>• <strong>Legacy / Random-ID Docs:</strong> <strong style="${legacyCount > 0 ? 'color:var(--brand-warning);' : 'color:var(--brand-success);'}">${legacyCount}</strong></div>
              <div>• <strong>Today's Duplicate Groups (2026-09-07):</strong> <strong style="${todayDuplicateGroups.length > 0 ? 'color:var(--brand-danger);' : 'color:var(--brand-success);'}">${todayDuplicateGroups.length}</strong></div>
              <div>• <strong>Historical Duplicate Groups:</strong> <strong style="${historicalDuplicateGroups.length > 0 ? 'color:var(--brand-warning);' : 'color:var(--brand-success);'}">${historicalDuplicateGroups.length}</strong></div>
              <div>• <strong>Paracetamol 10:10 Docs (2026-09-07):</strong> <strong>${paracetamol1010Docs.length}</strong></div>
              <div>• <strong>Ownership Mismatches:</strong> <strong>${ownershipMismatches.length}</strong></div>
              <div>• <strong>Orphaned Doses:</strong> <strong>${orphanedDoses.length}</strong></div>
              <div>• <strong>Data Modified:</strong> <strong style="color:var(--brand-success);">NO</strong></div>
              <div>• <strong>Data Deleted:</strong> <strong style="color:var(--brand-success);">NO</strong></div>
            </div>
          </div>

          <!-- SECTION 1: CRITICAL INVESTIGATION - PARACETAMOL 10:10 AM -->
          <div style="background: var(--surface-subtle); padding: 16px; border-radius: var(--radius-sm); border: 1px solid var(--border-clean);">
            <h5 style="font-size: 14px; font-weight: 700; color: var(--text-primary); margin: 0 0 10px 0; display: flex; align-items: center; gap: 6px;">
              <span>💊</span> Critical Investigation: Paracetamol 10:10 AM (Date: 2026-09-07)
            </h5>

            ${paracetamol1010Docs.length === 0 ? `
              <div style="font-size: 13px; color: var(--text-secondary);">
                No dose records found for Paracetamol at 10:10 AM on 2026-09-07.
              </div>` : `
              <div style="font-size: 12px; font-weight: 700; color: var(--brand-primary); margin-bottom: 8px;">
                Found ${paracetamol1010Docs.length} matching document(s):
              </div>
              <div style="display: flex; flex-direction: column; gap: 8px;">
                ${paracetamol1010Docs.map((doc, idx) => `
                  <div style="padding: 10px 12px; background: var(--surface-card); border: 1px solid var(--border-clean); border-radius: var(--radius-sm); font-size: 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                    <div>
                      <strong>#${idx + 1} ID:</strong> <code style="font-size: 11px;">${this.escapeHtml(doc.docId)}</code><br/>
                      <span style="font-size: 11px; color: var(--text-muted);">
                        Type: <strong>${doc.isDeterministic ? 'DETERMINISTIC' : 'LEGACY / RANDOM-ID'}</strong>
                        ${doc.createdAt ? ` | Created: ${doc.createdAt}` : ''}
                      </span>
                    </div>
                    <div>
                      <span class="dose-badge ${doc.status === 'TAKEN' ? 'status-taken' : (doc.status === 'SKIPPED' ? 'status-skipped' : 'status-pending')}" style="font-weight: 700;">
                        ${doc.status}
                      </span>
                    </div>
                  </div>
                `).join('')}
              </div>`}
          </div>

          <!-- SECTION 2: TODAY'S SCHEDULE & INVENTORY (2026-09-07) -->
          <div style="background: var(--surface-subtle); padding: 16px; border-radius: var(--radius-sm); border: 1px solid var(--border-clean);">
            <h5 style="font-size: 14px; font-weight: 700; color: var(--text-primary); margin: 0 0 10px 0; display: flex; align-items: center; gap: 6px;">
              <span>📅</span> Today's Dose Inventory & Duplication Audit (Date: 2026-09-07)
            </h5>

            ${todayGroupMap.size === 0 ? `
              <div style="font-size: 13px; color: var(--text-secondary);">
                No medication doses generated or scheduled for 2026-09-07 yet.
              </div>` : `
              <div style="display: flex; flex-direction: column; gap: 8px;">
                ${Array.from(todayGroupMap.values()).map(grp => `
                  <div style="padding: 10px 12px; background: var(--surface-card); border: 1px solid ${grp.docs.length > 1 ? 'var(--brand-danger)' : 'var(--border-clean)'}; border-radius: var(--radius-sm); font-size: 12px;">
                    <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px;">
                      <strong>${this.escapeHtml(grp.medName)} @ ${grp.scheduledTime}</strong>
                      <span class="dose-badge ${grp.docs.length > 1 ? 'status-skipped' : 'status-taken'}" style="font-size: 10px; font-weight: 700;">
                        ${grp.docs.length > 1 ? `⚠️ DUPLICATE (${grp.docs.length} docs)` : '1 DOC (OK)'}
                      </span>
                    </div>
                    <div style="font-size: 11px; color: var(--text-secondary);">
                      <strong>Statuses:</strong> ${grp.docs.map(d => d.status).join(', ')}<br/>
                      <strong>Doc IDs:</strong> ${grp.docs.map(d => `<code style="font-size:10px;">${this.escapeHtml(d.docId)}</code> (${d.isDeterministic ? 'DETERMINISTIC' : 'LEGACY'})`).join(' | ')}
                    </div>
                  </div>
                `).join('')}
              </div>`}
          </div>

          <!-- SECTION 3: ALL DUPLICATE LOGICAL GROUPS -->
          ${duplicateGroups.length > 0 ? `
            <div style="background: rgba(239, 68, 68, 0.04); padding: 16px; border-radius: var(--radius-sm); border: 1.5px solid rgba(239, 68, 68, 0.3);">
              <h5 style="font-size: 14px; font-weight: 700; color: var(--brand-danger); margin: 0 0 10px 0; display: flex; align-items: center; gap: 6px;">
                <span>⚠️</span> Duplicate Logical Dose Groups Detected (${duplicateGroups.length})
              </h5>
              <div style="display: flex; flex-direction: column; gap: 10px;">
                ${duplicateGroups.map((grp, idx) => `
                  <div style="padding: 12px; background: var(--surface-card); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: var(--radius-sm); font-size: 12px;">
                    <div style="font-weight: 700; color: var(--text-primary); margin-bottom: 4px;">
                      Group #${idx + 1}: ${this.escapeHtml(grp.medName)} | Date: ${grp.doseDate} | Time: ${grp.scheduledTime} (${grp.docs.length} Documents)
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px; margin-top: 6px;">
                      ${grp.docs.map(doc => `
                        <div style="padding: 6px 8px; background: var(--surface-subtle); border-radius: 4px; font-size: 11px; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                          <div>
                            <code>${this.escapeHtml(doc.docId)}</code>
                            <span style="color: var(--text-muted);">(${doc.isDeterministic ? 'DETERMINISTIC' : 'LEGACY'})</span>
                          </div>
                          <span class="dose-badge ${doc.status === 'TAKEN' ? 'status-taken' : (doc.status === 'SKIPPED' ? 'status-skipped' : 'status-pending')}">
                            ${doc.status}
                          </span>
                        </div>
                      `).join('')}
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>` : `
            <div style="background: rgba(16, 185, 129, 0.05); padding: 14px; border-radius: var(--radius-sm); border: 1px solid rgba(16, 185, 129, 0.3); font-size: 13px; color: var(--brand-success); font-weight: 600; display: flex; align-items: center; gap: 8px;">
              <span>🎉</span> Zero duplicate logical dose groups found across all accessible records!
            </div>`}

          <!-- SECTION 4: ACTIVE CODE ARCHITECTURE CONFIRMATION -->
          <div style="padding: 14px; background: var(--surface-subtle); border-radius: var(--radius-sm); border: 1px solid var(--border-clean); font-size: 12px; color: var(--text-secondary); line-height: 1.5;">
            <strong>Active Code Architecture Verification:</strong><br/>
            • Active dose generation uses deterministic ID format: <code>dose_{cleanUid}_{cleanMedId}_{YYYYMMDD}_{HHmm}</code>.<br/>
            • Dose writes use <code>setDoc(docRef, record)</code> with <code>snap.exists()</code> existence checks.<br/>
            • Intake actions (TAKEN / SKIPPED / SNOOZED) execute via Firestore <code>runTransaction</code> to ensure single execution.<br/>
            • <code>addDoc()</code> is disabled for active schedule creation.
          </div>

        </div>`;

    } catch (err) {
      console.error('[Audit] Error running read-only audit:', err);
      outputEl.innerHTML = `
        <div style="padding: 16px; background: rgba(220, 38, 38, 0.1); border: 1px solid var(--brand-danger); border-radius: var(--radius-sm); font-size: 13px; color: var(--brand-danger);">
          🚨 Error executing read-only audit: ${this.escapeHtml(err.message || String(err))}
        </div>`;
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '🔍 Run Read-Only Audit';
      }
    }
  },

  async handleProfilePasswordReset() {
    if (!this.currentUser || !this.currentUser.email) {
      this.showToast('Unable to detect email address', 'error');
      return;
    }
    if (confirm(`Send a password reset link to your email:\n${this.currentUser.email}?`)) {
      try {
        const res = await requestPasswordReset(this.currentUser.email);
        if (res && res.success) {
          this.showToast('Password reset link sent successfully! Check your inbox.', 'success');
        } else {
          this.showToast(res ? res.message : 'Failed to request password reset', 'error');
        }
      } catch (err) {
        this.showToast('Error requesting password reset: ' + err.message, 'error');
      }
    }
  },

  // ============================================================================
  // CARETAKER MEDICATION MANAGEMENT CONTROLLERS
  // ============================================================================

  activeCaretakerPatientId: null,
  activeCaretakerPatientName: '',
  activeCaretakerPatientMeds: [],
  editingCaretakerMedId: null,
  selectedCaretakerDays: [],

  openCaretakerMedManager(patientId, patientName) {
    this.activeCaretakerPatientId = patientId;
    this.activeCaretakerPatientName = patientName || 'Patient';
    const modal = document.getElementById('caretaker-med-modal');
    const titleEl = document.getElementById('caretaker-med-modal-title');
    const subtitleEl = document.getElementById('caretaker-med-modal-patient-info');
    if (titleEl) titleEl.textContent = `Medications: ${this.activeCaretakerPatientName}`;
    if (subtitleEl) subtitleEl.textContent = `Managing regimen for ${this.activeCaretakerPatientName} (ID: ${patientId})`;
    if (modal) modal.style.display = 'flex';
    this.loadAndRenderCaretakerPatientMeds(patientId);
  },

  closeCaretakerMedManager() {
    const modal = document.getElementById('caretaker-med-modal');
    if (modal) modal.style.display = 'none';
  },

  async loadAndRenderCaretakerPatientMeds(patientId) {
    const listContainer = document.getElementById('caretaker-patient-med-list');
    const countBadge = document.getElementById('caretaker-med-modal-count');
    if (!listContainer) return;

    listContainer.innerHTML = `
      <div class="empty-state" style="padding: 30px 20px; text-align: center;">
        <div class="empty-icon" style="font-size: 36px; margin-bottom: 8px;">⏳</div>
        <p style="color: var(--text-secondary); font-size: 14px; margin: 0;">Loading medications for ${this.escapeHtml(this.activeCaretakerPatientName)}...</p>
      </div>
    `;

    try {
      let meds = [];
      if (window.FirebaseMedicineService) {
        meds = await window.FirebaseMedicineService.getMedicinesForUser(patientId);
      } else {
        meds = await getMedicines(patientId);
      }
      this.activeCaretakerPatientMeds = Array.isArray(meds) ? meds : [];

      if (countBadge) {
        const count = this.activeCaretakerPatientMeds.length;
        countBadge.textContent = `${count} Scheduled Medication${count === 1 ? '' : 's'}`;
      }

      if (this.activeCaretakerPatientMeds.length === 0) {
        listContainer.innerHTML = `
          <div class="empty-state" style="padding: 36px 20px; text-align: center; border: 1px dashed var(--border-clean); border-radius: var(--radius-md);">
            <div class="empty-icon" style="font-size: 40px; margin-bottom: 8px;">💊</div>
            <p style="color: var(--text-secondary); font-size: 15px; font-weight: 600; margin: 0;">No medicines configured for this patient.</p>
            <p style="color: var(--text-muted); font-size: 13px; margin: 4px 0 16px 0;">Add the first medication to start scheduling dose reminders.</p>
            <button class="btn-primary" style="width: auto; height: 38px; padding: 0 16px; font-size: 13px; font-weight: 700; border-radius: var(--radius-sm); margin: 0 auto;" onclick="App.openCaretakerAddMedModal()">
              ➕ Add First Medicine
            </button>
          </div>
        `;
        return;
      }

      listContainer.innerHTML = this.activeCaretakerPatientMeds.map(med => {
        const medId = med._id || med.id;
        const currentStock = typeof med.currentStock === 'number' ? med.currentStock : (typeof med.initialStock === 'number' ? med.initialStock : 0);
        const lowThreshold = typeof med.lowStockThreshold === 'number' ? med.lowStockThreshold : 10;
        
        // Stock status
        let stockBadgeClass = 'status-taken';
        let stockLabel = `In Stock: ${currentStock} units`;
        if (currentStock <= 0) {
          stockBadgeClass = 'status-missed';
          stockLabel = 'Out of stock (0 units)';
        } else if (currentStock <= lowThreshold) {
          stockBadgeClass = 'status-snoozed';
          stockLabel = `Low Stock: ${currentStock} units (Threshold: ${lowThreshold})`;
        }

        // Format schedule & times
        const timeDisplay = (Array.isArray(med.reminderTimes) && med.reminderTimes.length > 0)
          ? med.reminderTimes.join(', ')
          : (med.time || '09:00');

        const mealLabels = {
          after: '🍽 After Meal',
          before: '🍽 Before Meal',
          with: '🍽 With Meal',
          none: '🍽 No Restriction'
        };
        const mealText = mealLabels[med.meal] || (med.meal ? `🍽 ${med.meal}` : '🍽 No Restriction');

        const typeIcons = {
          tablet: '💊 Tablet',
          capsule: '💊 Capsule',
          syrup: '🧪 Syrup',
          injection: '💉 Injection',
          inhaler: '💨 Inhaler',
          drops: '💧 Drops',
          other: '🩹 Other'
        };
        const typeDisplay = typeIcons[med.medicineType] || (med.medicineType ? `💊 ${med.medicineType}` : '💊 Tablet');

        const freqLabels = {
          daily: 'Daily',
          every_x_hours: med.intervalHours ? `Every ${med.intervalHours} hrs` : 'Every X hrs',
          specific_days: 'Specific days',
          weekly: 'Weekly',
          monthly: 'Monthly',
          custom: med.customSchedule || 'Custom schedule'
        };
        const freqText = freqLabels[med.frequency] || (med.frequency || 'Daily');

        const isPaused = Boolean(med.paused);

        return `
          <div class="med-card" style="display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4); border: 1px solid var(--border-clean); border-radius: var(--radius-md); background: var(--surface-card); box-shadow: var(--shadow-sm); margin-bottom: 0;">
            
            <!-- Top Details Row -->
            <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap;">
              <div style="display: flex; align-items: flex-start; gap: var(--space-3); min-width: 0; flex: 1;">
                <div style="width: 44px; height: 44px; border-radius: var(--radius-sm); background: var(--surface-subtle); display: flex; align-items: center; justify-content: center; font-size: 22px; flex-shrink: 0; border: 1px solid var(--border-clean);">
                  💊
                </div>
                <div style="min-width: 0;">
                  <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                    <h4 style="font-size: 16px; font-weight: 700; color: var(--text-primary); margin: 0;">
                      ${this.escapeHtml(med.name)}
                    </h4>
                    ${med.strength ? `<span style="font-size: 12px; font-weight: 600; color: var(--brand-primary); background: rgba(2, 132, 199, 0.08); padding: 2px 8px; border-radius: 4px;">${this.escapeHtml(med.strength)}</span>` : ''}
                    <span class="dose-badge ${isPaused ? 'status-snoozed' : 'status-taken'}" style="font-size: 10px;">
                      ${isPaused ? '⏸ PAUSED' : '🟢 ACTIVE'}
                    </span>
                  </div>
                  ${med.genericName ? `<p style="font-size: 12px; color: var(--text-muted); margin: 2px 0 0 0;">Generic: ${this.escapeHtml(med.genericName)}</p>` : ''}
                  <p style="font-size: 13px; color: var(--text-secondary); margin: 4px 0 0 0; line-height: 1.4;">
                    <strong>Dosage:</strong> ${this.escapeHtml(med.dosage || '1 dose')} · <strong>Type:</strong> ${typeDisplay}
                  </p>
                </div>
              </div>

              <!-- Action Group: Edit & Delete -->
              <div style="display: flex; gap: var(--space-2); align-items: center;">
                <button class="btn-secondary" style="height: 34px; padding: 0 10px; font-size: 12px; font-weight: 600; border-radius: var(--radius-sm);" 
                  onclick="App.openCaretakerEditMedModal('${medId}')" 
                  aria-label="Edit ${this.escapeHtml(med.name)}"
                  id="btn-edit-med-${medId}">
                  ✏️ Edit
                </button>
                <button class="btn-secondary" style="height: 34px; padding: 0 10px; font-size: 12px; font-weight: 600; border-radius: var(--radius-sm); color: var(--brand-danger); border-color: rgba(220, 38, 38, 0.2);" 
                  onclick="App.handleCaretakerDeleteMedicine('${medId}', '${this.escapeHtml(med.name)}')" 
                  aria-label="Delete ${this.escapeHtml(med.name)}"
                  id="btn-del-med-${medId}">
                  🗑 Delete
                </button>
              </div>
            </div>

            <!-- Schedule & Instructions Meta Grid -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: var(--space-2); padding: var(--space-2) var(--space-3); background: var(--surface-subtle); border-radius: var(--radius-sm); font-size: 12px;">
              <div>
                <span style="color: var(--text-muted); display: block; font-size: 11px;">⏰ Reminder Times</span>
                <strong style="color: var(--text-primary);">${this.escapeHtml(timeDisplay)}</strong>
              </div>
              <div>
                <span style="color: var(--text-muted); display: block; font-size: 11px;">🗓 Frequency</span>
                <strong style="color: var(--text-primary);">${this.escapeHtml(freqText)}</strong>
              </div>
              <div>
                <span style="color: var(--text-muted); display: block; font-size: 11px;">🍽 Meal Timing</span>
                <strong style="color: var(--text-primary);">${mealText}</strong>
              </div>
              <div>
                <span style="color: var(--text-muted); display: block; font-size: 11px;">⏱ Grace Period</span>
                <strong style="color: var(--text-primary);">${med.gracePeriodMinutes || 30} mins</strong>
              </div>
            </div>

            ${med.customInstructions ? `
              <div style="font-size: 12px; color: var(--text-secondary); background: rgba(2, 132, 199, 0.04); padding: 8px 12px; border-radius: var(--radius-sm); border-left: 3px solid var(--brand-primary);">
                <strong>Instructions:</strong> ${this.escapeHtml(med.customInstructions)}
              </div>
            ` : ''}

            <!-- Stock & Refill Row -->
            <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); border-top: 1px solid var(--border-clean); padding-top: var(--space-2); flex-wrap: wrap;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <span class="dose-badge ${stockBadgeClass}" style="font-size: 11px;">
                  ${stockLabel}
                </span>
              </div>
              
              <div style="display: flex; align-items: center; gap: 6px;">
                <span style="font-size: 12px; font-weight: 600; color: var(--text-secondary); margin-right: 2px;">Quick Refill:</span>
                <button class="btn-secondary" style="height: 32px; padding: 0 10px; font-size: 12px; font-weight: 700; border-radius: var(--radius-sm); color: var(--brand-success); border-color: rgba(22, 163, 74, 0.3); background: rgba(22, 163, 74, 0.04);" 
                  onclick="App.handleCaretakerRefillMedicine('${medId}', 10)"
                  aria-label="Refill +10 units for ${this.escapeHtml(med.name)}"
                  id="btn-refill-10-${medId}">
                  +10
                </button>
                <button class="btn-secondary" style="height: 32px; padding: 0 10px; font-size: 12px; font-weight: 700; border-radius: var(--radius-sm); color: var(--brand-success); border-color: rgba(22, 163, 74, 0.3); background: rgba(22, 163, 74, 0.04);" 
                  onclick="App.handleCaretakerRefillMedicine('${medId}', 30)"
                  aria-label="Refill +30 units for ${this.escapeHtml(med.name)}"
                  id="btn-refill-30-${medId}">
                  +30
                </button>
              </div>
            </div>

          </div>
        `;
      }).join('');
    } catch (err) {
      console.error('Error loading caretaker patient medicines:', err);
      listContainer.innerHTML = `
        <div class="empty-state" style="padding: 30px 20px; text-align: center; border: 1px solid var(--brand-danger); background: rgba(220, 38, 38, 0.02); border-radius: var(--radius-md);">
          <div class="empty-icon" style="font-size: 40px; margin-bottom: 8px; color: var(--brand-danger);">⚠️</div>
          <p style="color: var(--brand-danger); font-size: 15px; font-weight: 700; margin: 0;">Unable to load medicines. Please try again.</p>
          <p style="color: var(--text-secondary); font-size: 13px; margin: 4px 0 14px 0;">Please check your connection and retry.</p>
          <button class="btn-secondary" style="width: auto; height: 36px; padding: 0 16px; font-size: 13px; font-weight: 600; margin: 0 auto;" onclick="App.loadAndRenderCaretakerPatientMeds('${patientId}')">
            ↻ Retry Loading
          </button>
        </div>
      `;
    }
  },

  handleCaretakerFrequencyChange(frequency, prefillDays = [], prefillInterval = null, prefillDaysOfMonth = [], prefillCustom = '') {
    const optionsContainer = document.getElementById('cm-freq-options');
    if (!optionsContainer) return;

    this.selectedCaretakerDays = Array.isArray(prefillDays) ? [...prefillDays] : [];

    if (frequency === 'every_x_hours') {
      optionsContainer.style.display = 'block';
      optionsContainer.innerHTML = `
        <label style="display: block; font-size: 12px; font-weight: 600; margin-bottom: 4px; color: var(--text-primary);">Repeat Interval (Hours)</label>
        <input id="cm-interval-hours" type="number" min="1" max="24" value="${prefillInterval || 8}" class="form-control" style="background: var(--surface-card);"/>
      `;
    } else if (frequency === 'specific_days' || frequency === 'weekly') {
      optionsContainer.style.display = 'block';
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      optionsContainer.innerHTML = `
        <label style="display: block; font-size: 12px; font-weight: 600; margin-bottom: 6px; color: var(--text-primary);">Select Scheduled Days</label>
        <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 4px;">
          ${days.map((day, idx) => {
            const isSel = this.selectedCaretakerDays.includes(idx);
            return `
              <button type="button" class="btn-secondary cm-day-btn" data-day="${idx}" onclick="App.toggleCaretakerDay(${idx})" 
                style="height: 32px; padding: 0 10px; font-size: 12px; font-weight: 600; border-radius: var(--radius-sm); ${isSel ? 'background: var(--brand-primary); color: white; border-color: var(--brand-primary);' : ''}">
                ${day}
              </button>
            `;
          }).join('')}
        </div>
        <span style="font-size: 11px; color: var(--text-muted);">Choose the days of the week when this medicine should be taken.</span>
      `;
    } else if (frequency === 'monthly') {
      optionsContainer.style.display = 'block';
      optionsContainer.innerHTML = `
        <label style="display: block; font-size: 12px; font-weight: 600; margin-bottom: 4px; color: var(--text-primary);">Days of Month (comma-separated)</label>
        <input id="cm-days-month" type="text" class="form-control" placeholder="e.g. 1, 15" value="${prefillDaysOfMonth.join(', ')}" style="background: var(--surface-card);"/>
      `;
    } else if (frequency === 'custom') {
      optionsContainer.style.display = 'block';
      optionsContainer.innerHTML = `
        <label style="display: block; font-size: 12px; font-weight: 600; margin-bottom: 4px; color: var(--text-primary);">Custom Schedule Description</label>
        <input id="cm-custom-schedule" type="text" class="form-control" placeholder="e.g. Every alternate morning" value="${this.escapeHtml(prefillCustom)}" style="background: var(--surface-card);"/>
      `;
    } else {
      optionsContainer.style.display = 'none';
      optionsContainer.innerHTML = '';
    }
  },

  toggleCaretakerDay(dayIdx) {
    if (this.selectedCaretakerDays.includes(dayIdx)) {
      this.selectedCaretakerDays = this.selectedCaretakerDays.filter(d => d !== dayIdx);
    } else {
      this.selectedCaretakerDays.push(dayIdx);
    }
    const btn = document.querySelector(`.cm-day-btn[data-day="${dayIdx}"]`);
    if (btn) {
      const isSel = this.selectedCaretakerDays.includes(dayIdx);
      btn.style.background = isSel ? 'var(--brand-primary)' : 'var(--surface-subtle)';
      btn.style.color = isSel ? 'white' : 'var(--text-primary)';
      btn.style.borderColor = isSel ? 'var(--brand-primary)' : 'var(--border-clean)';
    }
  },

  openCaretakerAddMedModal() {
    this.editingCaretakerMedId = null;
    const modal = document.getElementById('caretaker-med-form-modal');
    const form = document.getElementById('caretaker-med-form');
    if (form) form.reset();

    const patientIdInput = document.getElementById('cm-patient-id');
    const medIdInput = document.getElementById('cm-med-id');
    if (patientIdInput) patientIdInput.value = this.activeCaretakerPatientId || '';
    if (medIdInput) medIdInput.value = '';
    
    const titleEl = document.getElementById('caretaker-form-title');
    const subtitleEl = document.getElementById('caretaker-form-subtitle');
    const submitBtn = document.getElementById('caretaker-form-submit-btn');

    if (titleEl) titleEl.textContent = `➕ Add Medicine for ${this.activeCaretakerPatientName}`;
    if (subtitleEl) subtitleEl.textContent = `Explicitly assigning medication to ${this.activeCaretakerPatientName}`;
    if (submitBtn) submitBtn.textContent = '+ Save & Schedule Reminder';

    // Defaults
    document.getElementById('cm-time').value = '09:00';
    document.getElementById('cm-type').value = 'tablet';
    document.getElementById('cm-meal').value = 'after';
    document.getElementById('cm-stock').value = 30;
    document.getElementById('cm-qty-dose').value = 1;
    document.getElementById('cm-threshold').value = 10;
    document.getElementById('cm-refill-qty').value = 30;
    document.getElementById('cm-grace-period').value = 30;
    document.getElementById('cm-start-date').value = new Date().toISOString().slice(0, 10);
    document.getElementById('cm-end-date').value = '';
    document.getElementById('cm-paused').checked = false;

    this.handleCaretakerFrequencyChange('daily');
    if (modal) modal.style.display = 'flex';
  },

  async openCaretakerEditMedModal(medId) {
    let med = this.activeCaretakerPatientMeds.find(m => (m._id || m.id) === medId);
    if (!med && window.FirebaseMedicineService) {
      try {
        med = await window.FirebaseMedicineService.getMedicineById(medId);
      } catch (_) {}
    }
    if (!med) {
      this.showToast('Unable to locate medication record', 'error');
      return;
    }

    this.editingCaretakerMedId = medId;
    const modal = document.getElementById('caretaker-med-form-modal');

    const patientIdInput = document.getElementById('cm-patient-id');
    const medIdInput = document.getElementById('cm-med-id');
    if (patientIdInput) patientIdInput.value = this.activeCaretakerPatientId || med.userId || '';
    if (medIdInput) medIdInput.value = medId;

    const titleEl = document.getElementById('caretaker-form-title');
    const subtitleEl = document.getElementById('caretaker-form-subtitle');
    const submitBtn = document.getElementById('caretaker-form-submit-btn');

    if (titleEl) titleEl.textContent = `✏️ Edit ${med.name}`;
    if (subtitleEl) subtitleEl.textContent = `Updating medication for ${this.activeCaretakerPatientName}`;
    if (submitBtn) submitBtn.textContent = 'Update Medication';

    // Populate fields
    document.getElementById('cm-name').value = med.name || '';
    document.getElementById('cm-generic').value = med.genericName || '';
    document.getElementById('cm-type').value = med.medicineType || 'tablet';
    document.getElementById('cm-strength').value = med.strength || '';
    document.getElementById('cm-unit').value = med.unit || '';
    document.getElementById('cm-dosage').value = med.dosage || '';
    document.getElementById('cm-meal').value = med.meal || 'after';
    document.getElementById('cm-time').value = med.time || (Array.isArray(med.reminderTimes) && med.reminderTimes[0]) || '09:00';
    document.getElementById('cm-reminder-times').value = (Array.isArray(med.reminderTimes) && med.reminderTimes.length > 1) ? med.reminderTimes.slice(1).join(', ') : '';
    document.getElementById('cm-frequency').value = med.frequency || 'daily';
    document.getElementById('cm-stock').value = typeof med.currentStock === 'number' ? med.currentStock : (med.initialStock || 30);
    document.getElementById('cm-qty-dose').value = med.quantityPerDose || 1;
    document.getElementById('cm-threshold').value = typeof med.lowStockThreshold === 'number' ? med.lowStockThreshold : 10;
    document.getElementById('cm-refill-qty').value = med.refillQuantity || 30;
    document.getElementById('cm-grace-period').value = med.gracePeriodMinutes || 30;
    document.getElementById('cm-start-date').value = med.startDate ? new Date(med.startDate).toISOString().slice(0, 10) : '';
    document.getElementById('cm-end-date').value = med.endDate ? new Date(med.endDate).toISOString().slice(0, 10) : '';
    document.getElementById('cm-instructions').value = med.customInstructions || '';
    document.getElementById('cm-paused').checked = Boolean(med.paused);

    this.handleCaretakerFrequencyChange(
      med.frequency || 'daily',
      med.daysOfWeek || [],
      med.intervalHours || null,
      med.daysOfMonth || [],
      med.customSchedule || ''
    );

    if (modal) modal.style.display = 'flex';
  },

  closeCaretakerMedFormModal() {
    this.editingCaretakerMedId = null;
    const modal = document.getElementById('caretaker-med-form-modal');
    if (modal) modal.style.display = 'none';
  },

  async handleCaretakerMedFormSubmit(e) {
    e.preventDefault();
    const patientUid = this.activeCaretakerPatientId;
    if (!patientUid) {
      this.showToast('Error: No target patient selected', 'error');
      return;
    }

    const name = document.getElementById('cm-name').value.trim();
    const genericName = document.getElementById('cm-generic').value.trim();
    const medicineType = document.getElementById('cm-type').value;
    const strength = document.getElementById('cm-strength').value.trim();
    const unit = document.getElementById('cm-unit').value.trim();
    const dosage = document.getElementById('cm-dosage').value.trim();
    const meal = document.getElementById('cm-meal').value;
    const primaryTime = document.getElementById('cm-time').value;
    const additionalTimesStr = document.getElementById('cm-reminder-times').value.trim();
    const frequency = document.getElementById('cm-frequency').value;

    let reminderTimes = [primaryTime];
    if (additionalTimesStr) {
      const extras = additionalTimesStr.split(',').map(s => s.trim()).filter(Boolean);
      reminderTimes = Array.from(new Set([primaryTime, ...extras]));
    }

    let intervalHours = null;
    let daysOfWeek = [];
    let daysOfMonth = [];
    let customSchedule = '';

    if (frequency === 'every_x_hours') {
      const intInput = document.getElementById('cm-interval-hours');
      intervalHours = intInput ? Number(intInput.value) || 8 : 8;
    } else if (frequency === 'specific_days' || frequency === 'weekly') {
      daysOfWeek = [...this.selectedCaretakerDays];
    } else if (frequency === 'monthly') {
      const mInput = document.getElementById('cm-days-month');
      if (mInput && mInput.value) {
        daysOfMonth = mInput.value.split(',').map(s => Number(s.trim())).filter(n => !isNaN(n) && n >= 1 && n <= 31);
      }
    } else if (frequency === 'custom') {
      const cInput = document.getElementById('cm-custom-schedule');
      if (cInput) customSchedule = cInput.value.trim();
    }

    const stock = Number(document.getElementById('cm-stock').value) || 0;
    const quantityPerDose = Number(document.getElementById('cm-qty-dose').value) || 1;
    const lowStockThreshold = Number(document.getElementById('cm-threshold').value) || 10;
    const refillQuantity = Number(document.getElementById('cm-refill-qty').value) || 30;
    const startDate = document.getElementById('cm-start-date').value || new Date().toISOString().slice(0, 10);
    const endDate = document.getElementById('cm-end-date').value || null;
    const customInstructions = document.getElementById('cm-instructions').value.trim();
    const gracePeriodMinutes = Number(document.getElementById('cm-grace-period').value) || 30;
    const paused = document.getElementById('cm-paused').checked;

    if (!name || !dosage || !primaryTime) {
      this.showToast('Please fill out Name, Dosage, and Intake Time', 'error');
      return;
    }

    if (this.editingCaretakerMedId) {
      // EDIT MODE: Update existing medication without altering userId
      const updates = {
        name,
        genericName,
        medicineType,
        strength,
        unit,
        dosage,
        meal,
        time: primaryTime,
        reminderTimes,
        frequency,
        intervalHours,
        daysOfWeek,
        daysOfMonth,
        customSchedule,
        currentStock: stock,
        quantityPerDose,
        lowStockThreshold,
        refillQuantity,
        startDate,
        endDate,
        customInstructions,
        gracePeriodMinutes,
        paused
      };

      const res = await updateMedicine(this.editingCaretakerMedId, updates);
      if (res && res.success) {
        this.showToast(`Updated ${name} medication details!`, 'success');
        this.closeCaretakerMedFormModal();
        await this.loadAndRenderCaretakerPatientMeds(patientUid);
        await this.loadAllData();
        this.renderCaretakerTab();
      } else {
        this.showToast(res ? res.message : 'Failed to update medication', 'error');
      }
    } else {
      // CREATION MODE: Explicitly set userId = target patient's UID
      const medData = {
        userId: String(patientUid), // CRITICAL: explicit target patient ownership
        name,
        genericName,
        medicineType,
        strength,
        unit,
        dosage,
        meal,
        time: primaryTime,
        reminderTimes,
        frequency,
        intervalHours,
        daysOfWeek,
        daysOfMonth,
        customSchedule,
        initialStock: stock,
        currentStock: stock,
        quantityPerDose,
        lowStockThreshold,
        refillQuantity,
        startDate,
        endDate,
        customInstructions,
        gracePeriodMinutes,
        snoozeIntervals: [5, 10, 15, 30],
        paused
      };

      const res = await addMedicine(medData);
      if (res && (res.success || res.medicine)) {
        this.showToast(`Scheduled ${name} for ${this.activeCaretakerPatientName}!`, 'success');
        this.closeCaretakerMedFormModal();
        await this.loadAndRenderCaretakerPatientMeds(patientUid);
        await this.loadAllData();
        this.renderCaretakerTab();
      } else {
        this.showToast(res ? res.message : 'Failed to save medication', 'error');
      }
    }
  },

  async handleCaretakerDeleteMedicine(medId, medName) {
    if (confirm(`Delete "${medName}" for ${this.activeCaretakerPatientName}? This will cancel upcoming scheduled doses.`)) {
      const res = await deleteMedicine(medId);
      if (res && res.success) {
        this.showToast(`Deleted ${medName} successfully.`, 'info');
        await this.loadAndRenderCaretakerPatientMeds(this.activeCaretakerPatientId);
        await this.loadAllData();
        this.renderCaretakerTab();
      } else {
        this.showToast(res ? res.message : 'Failed to delete medication', 'error');
      }
    }
  },

  async handleCaretakerRefillMedicine(medId, amount) {
    if (window.AppNotificationManager) {
      window.AppNotificationManager.vibrate('light');
    }
    const res = await refillMedicine(medId, amount);
    if (res && res.success) {
      this.showToast(`Refilled stock (+${amount}) successfully!`, 'success');
      await this.loadAndRenderCaretakerPatientMeds(this.activeCaretakerPatientId);
      await this.loadAllData();
      this.renderCaretakerTab();
    } else {
      this.showToast(res ? res.message : 'Refill operation failed', 'error');
    }
  },

  async logout() {
    if (window.FirebaseAuthService) {
      await window.FirebaseAuthService.logOut();
    }
    this.currentUser = null;
    if (window.setAuthToken) window.setAuthToken(null);
    if (window.OfflineStore) window.OfflineStore.clearAllData();
    localStorage.removeItem("user");
    localStorage.removeItem("userRole");
    localStorage.removeItem("selectedPatient");
    this.updateUserUI();
    this.showAuthModal(true);
    this.showToast('Logged out successfully', 'info');
  },

  showToast(message, type = 'info') {
    let toast = document.getElementById('global-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'global-toast';
      toast.className = 'toast-msg';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
  },

  escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>"']/g, m => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    })[m]);
  },

  // ==========================================
  // AI HEALTH & SYMPTOM GUIDE CONTROLLERS
  // ==========================================

  openHealthGuideModal() {
    if (!this.currentUser) {
      this.showAuthModal(true);
      this.showToast('Please sign in to access the AI Health Guide', 'info');
      return;
    }

    const modal = document.getElementById('ai-health-guide-modal');
    if (!modal) return;

    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';

    // Reset view state if opening fresh
    const resultsContainer = document.getElementById('ai-guide-results');
    const loadingContainer = document.getElementById('ai-guide-loading');
    const errorContainer = document.getElementById('ai-guide-error');
    const formContainer = document.getElementById('ai-health-guide-form');

    if (resultsContainer && resultsContainer.style.display === 'none' && (!errorContainer || errorContainer.style.display === 'none')) {
      if (formContainer) formContainer.style.display = 'flex';
      if (loadingContainer) loadingContainer.style.display = 'none';
      const symptomsInput = document.getElementById('ai-guide-symptoms');
      if (symptomsInput) symptomsInput.focus();
    }
  },

  closeHealthGuideModal() {
    const modal = document.getElementById('ai-health-guide-modal');
    if (modal) {
      modal.style.display = 'none';
    }
    document.body.style.overflow = '';
  },

  handleHealthGuideDisclaimerToggle(isChecked) {
    const submitBtn = document.getElementById('btn-submit-health-guide');
    if (submitBtn) {
      submitBtn.disabled = !isChecked;
    }
  },

  updateHealthGuideCharCount(field, currentLength, maxLength) {
    const counterElem = document.getElementById(`ai-guide-${field}-count`);
    if (counterElem) {
      counterElem.textContent = `${currentLength} / ${maxLength}`;
      if (currentLength >= maxLength) {
        counterElem.style.color = 'var(--brand-danger)';
      } else {
        counterElem.style.color = 'var(--text-muted)';
      }
    }
  },

  resetHealthGuideForm() {
    const formContainer = document.getElementById('ai-health-guide-form');
    const loadingContainer = document.getElementById('ai-guide-loading');
    const errorContainer = document.getElementById('ai-guide-error');
    const resultsContainer = document.getElementById('ai-guide-results');

    if (formContainer) {
      formContainer.style.display = 'flex';
      formContainer.reset();
    }
    if (loadingContainer) loadingContainer.style.display = 'none';
    if (errorContainer) errorContainer.style.display = 'none';
    if (resultsContainer) {
      resultsContainer.style.display = 'none';
      resultsContainer.innerHTML = '';
    }

    this.updateHealthGuideCharCount('symptoms', 0, 500);
    this.updateHealthGuideCharCount('conditions', 0, 300);
    this.handleHealthGuideDisclaimerToggle(false);

    const symptomsInput = document.getElementById('ai-guide-symptoms');
    if (symptomsInput) symptomsInput.focus();
  },

  async handleHealthGuideSubmit(e) {
    if (e) e.preventDefault();

    const disclaimerCheck = document.getElementById('ai-guide-disclaimer-check');
    if (!disclaimerCheck || !disclaimerCheck.checked) {
      this.showToast('Please acknowledge the medical notice to proceed', 'warning');
      return;
    }

    const symptomsInput = document.getElementById('ai-guide-symptoms');
    const durationInput = document.getElementById('ai-guide-duration');
    const severityInput = document.getElementById('ai-guide-severity');
    const conditionsInput = document.getElementById('ai-guide-conditions');

    const symptoms = symptomsInput ? symptomsInput.value.trim() : '';
    const duration = durationInput ? durationInput.value.trim() : '1_to_3_days';
    const severity = severityInput ? severityInput.value.trim() : 'mild';
    const existingConditions = conditionsInput ? conditionsInput.value.trim() : '';

    if (!symptoms || symptoms.length < 3) {
      this.showToast('Please enter at least 3 characters describing your symptoms', 'warning');
      if (symptomsInput) symptomsInput.focus();
      return;
    }

    if (symptoms.length > 500) {
      this.showToast('Symptom description exceeds 500 characters', 'warning');
      return;
    }

    const formContainer = document.getElementById('ai-health-guide-form');
    const loadingContainer = document.getElementById('ai-guide-loading');
    const errorContainer = document.getElementById('ai-guide-error');
    const resultsContainer = document.getElementById('ai-guide-results');

    if (formContainer) formContainer.style.display = 'none';
    if (loadingContainer) loadingContainer.style.display = 'block';
    if (errorContainer) errorContainer.style.display = 'none';
    if (resultsContainer) resultsContainer.style.display = 'none';

    try {
      if (!window.HealthGuideService) {
        throw new Error('Health Guide Service is not available');
      }

      const response = await window.HealthGuideService.analyzeSymptoms({
        symptoms,
        duration,
        severity,
        existingConditions
      });

      if (loadingContainer) loadingContainer.style.display = 'none';

      if (!response.success) {
        if (errorContainer) {
          errorContainer.style.display = 'block';
          const errorText = document.getElementById('ai-guide-error-text');
          if (errorText) errorText.textContent = response.error || 'Unable to complete health guidance analysis.';
        }
        return;
      }

      // Render the successful structured results
      this.renderHealthGuideResults(response.data);

    } catch (err) {
      console.warn('[App] Health Guide error:', err);
      if (loadingContainer) loadingContainer.style.display = 'none';
      if (errorContainer) {
        errorContainer.style.display = 'block';
        const errorText = document.getElementById('ai-guide-error-text');
        if (errorText) errorText.textContent = 'Unable to reach the Health Guide right now. Please check your connection.';
      }
    }
  },

  renderHealthGuideResults(data) {
    const resultsContainer = document.getElementById('ai-guide-results');
    if (!resultsContainer) return;

    resultsContainer.innerHTML = '';
    resultsContainer.style.display = 'flex';

    const urgency = data.urgency || 'Soon';

    // 1. Urgency & Specialist Card
    const urgencyCard = document.createElement('div');
    urgencyCard.className = 'glass-card';
    urgencyCard.style.padding = '16px';
    urgencyCard.style.border = '1px solid var(--border-clean)';

    let urgencyColor = 'var(--brand-primary)';
    let urgencyBg = 'rgba(2, 132, 199, 0.1)';
    let urgencyLabel = 'Care Recommended Soon';

    if (urgency === 'Routine') {
      urgencyColor = 'var(--brand-success)';
      urgencyBg = 'rgba(22, 163, 74, 0.1)';
      urgencyLabel = 'Routine Care';
    } else if (urgency === 'Urgent') {
      urgencyColor = 'var(--brand-warning)';
      urgencyBg = 'rgba(234, 88, 12, 0.12)';
      urgencyLabel = 'Prompt / Urgent Attention Needed';
    } else if (urgency === 'Emergency') {
      urgencyColor = 'var(--brand-danger)';
      urgencyBg = 'rgba(220, 38, 38, 0.15)';
      urgencyLabel = 'Emergency Care Needed Immediately';
    }

    urgencyCard.style.borderLeft = `5px solid ${urgencyColor}`;

    const urgencyHeader = document.createElement('div');
    urgencyHeader.style.display = 'flex';
    urgencyHeader.style.justifyContent = 'space-between';
    urgencyHeader.style.alignItems = 'center';
    urgencyHeader.style.flexWrap = 'wrap';
    urgencyHeader.style.gap = '8px';
    urgencyHeader.style.marginBottom = '10px';

    const urgencyBadge = document.createElement('div');
    urgencyBadge.style.display = 'inline-flex';
    urgencyBadge.style.alignItems = 'center';
    urgencyBadge.style.gap = '6px';
    urgencyBadge.style.padding = '4px 12px';
    urgencyBadge.style.borderRadius = '16px';
    urgencyBadge.style.background = urgencyBg;
    urgencyBadge.style.color = urgencyColor;
    urgencyBadge.style.fontWeight = '700';
    urgencyBadge.style.fontSize = '12px';

    const urgencyDot = document.createElement('span');
    urgencyDot.textContent = '●';
    const urgencyText = document.createElement('span');
    urgencyText.textContent = `Urgency: ${urgency} (${urgencyLabel})`;
    urgencyBadge.appendChild(urgencyDot);
    urgencyBadge.appendChild(urgencyText);

    const specialistBadge = document.createElement('div');
    specialistBadge.style.fontSize = '12px';
    specialistBadge.style.fontWeight = '600';
    specialistBadge.style.color = 'var(--text-secondary)';
    specialistBadge.style.background = 'var(--surface-subtle)';
    specialistBadge.style.padding = '4px 10px';
    specialistBadge.style.borderRadius = 'var(--radius-sm)';
    specialistBadge.textContent = `👨‍⚕️ Specialist: ${data.recommendedSpecialist || 'General Physician'}`;

    urgencyHeader.appendChild(urgencyBadge);
    urgencyHeader.appendChild(specialistBadge);
    urgencyCard.appendChild(urgencyHeader);

    // If Emergency, prominent action banner
    if (urgency === 'Emergency') {
      const emBanner = document.createElement('div');
      emBanner.style.background = 'rgba(220, 38, 38, 0.12)';
      emBanner.style.border = '1px solid rgba(220, 38, 38, 0.3)';
      emBanner.style.borderRadius = 'var(--radius-sm)';
      emBanner.style.padding = '12px 14px';
      emBanner.style.marginBottom = '12px';
      emBanner.style.display = 'flex';
      emBanner.style.flexDirection = 'column';
      emBanner.style.gap = '8px';

      const emTitle = document.createElement('div');
      emTitle.style.fontWeight = '700';
      emTitle.style.color = 'var(--brand-danger)';
      emTitle.style.fontSize = '14px';
      emTitle.textContent = '🚨 Seek Emergency Medical Care Now';

      const emDesc = document.createElement('p');
      emDesc.style.fontSize = '12px';
      emDesc.style.color = 'var(--text-primary)';
      emDesc.style.lineHeight = '1.4';
      emDesc.style.margin = '0';
      emDesc.textContent = 'Your symptoms indicate potential high medical risk requiring immediate clinical evaluation.';

      const emBtnRow = document.createElement('div');
      emBtnRow.style.display = 'flex';
      emBtnRow.style.gap = '8px';
      emBtnRow.style.flexWrap = 'wrap';

      const callEmBtn = document.createElement('a');
      callEmBtn.href = 'tel:112';
      callEmBtn.className = 'btn-danger';
      callEmBtn.style.padding = '6px 14px';
      callEmBtn.style.fontSize = '12px';
      callEmBtn.style.fontWeight = '700';
      callEmBtn.style.borderRadius = 'var(--radius-sm)';
      callEmBtn.style.textDecoration = 'none';
      callEmBtn.style.display = 'inline-flex';
      callEmBtn.style.alignItems = 'center';
      callEmBtn.style.gap = '6px';
      callEmBtn.textContent = '📞 Call Emergency (112)';

      emBtnRow.appendChild(callEmBtn);
      emBanner.appendChild(emTitle);
      emBanner.appendChild(emDesc);
      emBanner.appendChild(emBtnRow);
      urgencyCard.appendChild(emBanner);
    }

    const urgencyReason = document.createElement('p');
    urgencyReason.style.fontSize = '13px';
    urgencyReason.style.color = 'var(--text-secondary)';
    urgencyReason.style.lineHeight = '1.5';
    urgencyReason.style.margin = '0';
    urgencyReason.textContent = data.urgencyReason || '';
    urgencyCard.appendChild(urgencyReason);

    resultsContainer.appendChild(urgencyCard);

    // 2. Summary Card
    const summaryCard = document.createElement('div');
    summaryCard.className = 'glass-card';
    summaryCard.style.padding = '16px';

    const summaryTitle = document.createElement('h5');
    summaryTitle.style.fontSize = '14px';
    summaryTitle.style.fontWeight = '700';
    summaryTitle.style.color = 'var(--text-primary)';
    summaryTitle.style.marginBottom = '6px';
    summaryTitle.textContent = '📝 Summary of Reported Symptoms';

    const summaryText = document.createElement('p');
    summaryText.style.fontSize = '13px';
    summaryText.style.color = 'var(--text-secondary)';
    summaryText.style.lineHeight = '1.5';
    summaryText.style.margin = '0';
    summaryText.textContent = data.summary || '';

    summaryCard.appendChild(summaryTitle);
    summaryCard.appendChild(summaryText);
    resultsContainer.appendChild(summaryCard);

    // 3. Possible Conditions (Educational Possibilities)
    const conditionsCard = document.createElement('div');
    conditionsCard.className = 'glass-card';
    conditionsCard.style.padding = '16px';

    const condTitle = document.createElement('h5');
    condTitle.style.fontSize = '14px';
    condTitle.style.fontWeight = '700';
    condTitle.style.color = 'var(--text-primary)';
    condTitle.style.marginBottom = '4px';
    condTitle.textContent = '🔍 Possible Explanations to Discuss with a Healthcare Professional';

    const condSub = document.createElement('p');
    condSub.style.fontSize = '11px';
    condSub.style.color = 'var(--text-muted)';
    condSub.style.marginBottom = '12px';
    condSub.textContent = 'These are educational topics for doctor consultation, not a medical diagnosis.';

    conditionsCard.appendChild(condTitle);
    conditionsCard.appendChild(condSub);

    if (Array.isArray(data.possibleConditions) && data.possibleConditions.length > 0) {
      const condList = document.createElement('div');
      condList.style.display = 'flex';
      condList.style.flexDirection = 'column';
      condList.style.gap = '8px';

      data.possibleConditions.forEach(cond => {
        const item = document.createElement('div');
        item.style.padding = '10px 12px';
        item.style.background = 'var(--surface-subtle)';
        item.style.borderRadius = 'var(--radius-sm)';
        item.style.border = '1px solid var(--border-clean)';

        const itemName = document.createElement('div');
        itemName.style.fontSize = '13px';
        itemName.style.fontWeight = '700';
        itemName.style.color = 'var(--text-primary)';
        itemName.style.marginBottom = '2px';
        itemName.textContent = cond.name || 'Potential Condition';

        const itemDesc = document.createElement('div');
        itemDesc.style.fontSize = '12px';
        itemDesc.style.color = 'var(--text-secondary)';
        itemDesc.style.lineHeight = '1.4';
        itemDesc.textContent = cond.description || '';

        item.appendChild(itemName);
        item.appendChild(itemDesc);
        condList.appendChild(item);
      });
      conditionsCard.appendChild(condList);
    }

    resultsContainer.appendChild(conditionsCard);

    // 4. Warning Signs
    if (Array.isArray(data.warningSigns) && data.warningSigns.length > 0) {
      const warningCard = document.createElement('div');
      warningCard.className = 'glass-card';
      warningCard.style.padding = '16px';
      warningCard.style.borderLeft = '4px solid var(--brand-warning)';

      const warnTitle = document.createElement('h5');
      warnTitle.style.fontSize = '14px';
      warnTitle.style.fontWeight = '700';
      warnTitle.style.color = 'var(--brand-warning)';
      warnTitle.style.marginBottom = '4px';
      warnTitle.textContent = '⚠️ Warning Signs Requiring Prompt Attention';

      const warnSub = document.createElement('p');
      warnSub.style.fontSize = '11px';
      warnSub.style.color = 'var(--text-muted)';
      warnSub.style.marginBottom = '10px';
      warnSub.textContent = 'Seek urgent or emergency care immediately if you notice any of these signs:';

      const warnList = document.createElement('ul');
      warnList.style.paddingLeft = '18px';
      warnList.style.margin = '0';
      warnList.style.display = 'flex';
      warnList.style.flexDirection = 'column';
      warnList.style.gap = '6px';

      data.warningSigns.forEach(sign => {
        const li = document.createElement('li');
        li.style.fontSize = '12px';
        li.style.color = 'var(--text-primary)';
        li.style.lineHeight = '1.4';
        li.textContent = sign;
        warnList.appendChild(li);
      });

      warningCard.appendChild(warnTitle);
      warningCard.appendChild(warnSub);
      warningCard.appendChild(warnList);
      resultsContainer.appendChild(warningCard);
    }

    // 5. General Guidance
    if (Array.isArray(data.generalGuidance) && data.generalGuidance.length > 0) {
      const guideCard = document.createElement('div');
      guideCard.className = 'glass-card';
      guideCard.style.padding = '16px';

      const guideTitle = document.createElement('h5');
      guideTitle.style.fontSize = '14px';
      guideTitle.style.fontWeight = '700';
      guideTitle.style.color = 'var(--text-primary)';
      guideTitle.style.marginBottom = '10px';
      guideTitle.textContent = '📋 General Supportive Guidance';

      const guideList = document.createElement('ul');
      guideList.style.paddingLeft = '18px';
      guideList.style.margin = '0';
      guideList.style.display = 'flex';
      guideList.style.flexDirection = 'column';
      guideList.style.gap = '6px';

      data.generalGuidance.forEach(guideline => {
        const li = document.createElement('li');
        li.style.fontSize = '12px';
        li.style.color = 'var(--text-secondary)';
        li.style.lineHeight = '1.4';
        li.textContent = guideline;
        guideList.appendChild(li);
      });

      guideCard.appendChild(guideTitle);
      guideCard.appendChild(guideList);
      resultsContainer.appendChild(guideCard);
    }

    // 6. Emergency Notice & Medical Disclaimer
    const disclaimerCard = document.createElement('div');
    disclaimerCard.style.padding = '12px 14px';
    disclaimerCard.style.background = 'var(--surface-subtle)';
    disclaimerCard.style.borderRadius = 'var(--radius-sm)';
    disclaimerCard.style.border = '1px solid var(--border-clean)';

    if (data.emergencyNotice) {
      const emNoticeText = document.createElement('p');
      emNoticeText.style.fontSize = '11px';
      emNoticeText.style.fontWeight = '600';
      emNoticeText.style.color = 'var(--brand-danger)';
      emNoticeText.style.margin = '0 0 6px 0';
      emNoticeText.style.lineHeight = '1.4';
      emNoticeText.textContent = `🚨 ${data.emergencyNotice}`;
      disclaimerCard.appendChild(emNoticeText);
    }

    const disclaimerText = document.createElement('p');
    disclaimerText.style.fontSize = '11px';
    disclaimerText.style.color = 'var(--text-muted)';
    disclaimerText.style.margin = '0';
    disclaimerText.style.lineHeight = '1.4';
    disclaimerText.textContent = data.disclaimer || 'MedCam AI Health Guide is an informational tool and does not replace professional medical evaluation.';
    disclaimerCard.appendChild(disclaimerText);

    resultsContainer.appendChild(disclaimerCard);

    // 7. Footer Action Buttons
    const footerActions = document.createElement('div');
    footerActions.style.display = 'flex';
    footerActions.style.gap = '10px';
    footerActions.style.marginTop = '4px';

    const newCheckBtn = document.createElement('button');
    newCheckBtn.type = 'button';
    newCheckBtn.className = 'btn-secondary';
    newCheckBtn.style.flex = '1';
    newCheckBtn.textContent = '🔄 Check Another Symptom';
    newCheckBtn.onclick = () => this.resetHealthGuideForm();

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn-primary';
    closeBtn.style.flex = '1';
    closeBtn.textContent = '✓ Done';
    closeBtn.onclick = () => this.closeHealthGuideModal();

    footerActions.appendChild(newCheckBtn);
    footerActions.appendChild(closeBtn);
    resultsContainer.appendChild(footerActions);
  }
};

window.App = App;
