/**
 * ============================================================================
 * MEDCAM CLIENT-SIDE MEDICATION ESCALATION ENGINE (SPARK / FREE PLAN)
 * File: Frontend/js/escalation.js
 *
 * IMPORTANT ARCHITECTURAL CONSTRAINT & SPARK PLAN COMPATIBILITY:
 * MedCam operates strictly on the Firebase Spark free plan (no billing account /
 * no Blaze pay-as-you-go). Because Cloud Functions, scheduled functions, and
 * Cloud Scheduler are unavailable under Spark, this escalation engine runs
 * client-side while a MedCam application session is open or regains activity.
 *
 * Background Execution Limitation:
 * When all client tabs and apps are completely closed, background evaluation
 * pauses until a user resumes the application. Upon dashboard load, tab switch,
 * or window focus, this engine immediately runs an evaluation pass to catch up
 * and process any overdue doses that matured while away.
 *
 * Idempotency & Concurrency:
 * Transitions (PENDING -> AWAITING_CARETAKER) are executed via atomic Firestore
 * transactions (runTransaction) in FirebaseMedicationDoseService.escalateDoseAtomic.
 * If multiple browser tabs or clients inspect the same overdue dose, exactly ONE
 * process can commit the status change; all others abort safely without generating
 * duplicate escalation alerts. Furthermore, alert IDs are generated deterministically
 * (alert_${doseId}_escalation_${recipientId}) as a secondary idempotency guard.
 * ============================================================================
 */

(function (window) {
    'use strict';

    const DEFAULT_GRACE_PERIOD_MINUTES = 30;
    const CHECK_INTERVAL_MS = 30 * 1000; // Check every 30 seconds

    // Track reminders delivered within the current page session to avoid audio/toast spam
    const scheduledRemindersFiredThisSession = new Set();
    const escalationRemindersFiredThisSession = new Set();
    // Track doses whose escalation alerts have been verified in Firestore this session (idempotency guard)
    const verifiedEscalatedDoses = new Set();

    const MedicationEscalationEngine = {
        isInitialized: false,
        isRunning: false,
        timerId: null,
        isChecking: false,

        /**
         * Initialize the escalation engine singleton
         */
        init() {
            if (this.isInitialized) return;
            this.isInitialized = true;

            // Start periodic timer
            this.start();

            // Run catch-up checks immediately on page load and window/tab focus
            this.checkOverdueDoses();

            if (typeof window !== 'undefined') {
                window.addEventListener('focus', () => {
                    this.checkOverdueDoses();
                });

                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'visible') {
                        this.checkOverdueDoses();
                    }
                });

                window.addEventListener('beforeunload', () => {
                    this.stop();
                });
            }

            console.log('[MedicationEscalationEngine] Initialized client-side escalation engine (Spark free tier).');
        },

        /**
         * Start periodic timer
         */
        start() {
            if (this.isRunning) return;
            this.isRunning = true;
            this.timerId = setInterval(() => {
                this.checkOverdueDoses();
            }, CHECK_INTERVAL_MS);
        },

        /**
         * Stop periodic timer
         */
        stop() {
            if (this.timerId) {
                clearInterval(this.timerId);
                this.timerId = null;
            }
            this.isRunning = false;
        },

        /**
         * Get current user profile from OfflineStore or localStorage
         */
        getCurrentUser() {
            if (typeof window.OfflineStore !== 'undefined' && window.OfflineStore.getUser) {
                const user = window.OfflineStore.getUser();
                if (user) return user;
            }
            try {
                return JSON.parse(localStorage.getItem('user') || 'null');
            } catch (_) {
                return null;
            }
        },

        /**
         * Format medicine display name
         */
        getMedicineDisplayName(dose) {
            if (!dose) return 'Medication';
            if (dose.medicineName) return dose.medicineName;
            if (dose.medicineId) {
                if (typeof dose.medicineId === 'object' && dose.medicineId.name) {
                    return `${dose.medicineId.name} ${dose.medicineId.dosage || ''}`.trim();
                }
                if (typeof dose.medicineId === 'string') {
                    return dose.medicineId;
                }
            }
            return 'Medication';
        },

        /**
         * Core evaluation: check pending and snoozed doses for current user/patients
         */
        async checkOverdueDoses() {
            // Concurrency lock to prevent overlapping runs in the same tab
            if (this.isChecking) return;
            this.isChecking = true;

            try {
                const currentUser = this.getCurrentUser();
                if (!currentUser) return;

                const currentUid = currentUser.uid || currentUser.id || currentUser._id;
                const userRole = currentUser.role || localStorage.getItem('userRole') || 'patient';

                if (userRole === 'caretaker') {
                    await this.checkOverdueDosesForCaretaker(currentUid, currentUser);
                } else {
                    await this.checkOverdueDosesForPatient(currentUid, currentUser);
                }
            } catch (err) {
                console.warn('[MedicationEscalationEngine] Error in checkOverdueDoses cycle:', err);
            } finally {
                this.isChecking = false;
            }
        },

        /**
         * Evaluate overdue doses for a PATIENT session
         */
        async checkOverdueDosesForPatient(patientUid, patientUser) {
            if (!window.FirebaseMedicationDoseService) return;

            const doseRes = await window.FirebaseMedicationDoseService.getDoses(patientUid);
            if (!doseRes || !doseRes.success || !Array.isArray(doseRes.doses)) return;

            const now = Date.now();
            const doses = doseRes.doses;

            for (const dose of doses) {
                const doseId = dose.id || dose._id;
                if (!doseId) continue;

                const status = dose.status;

                // If already AWAITING_CARETAKER: verify alerts exist (idempotent retry guard)
                if (status === 'AWAITING_CARETAKER') {
                    if (!verifiedEscalatedDoses.has(doseId)) {
                        await this.ensureAlertsForEscalatedDose(dose, patientUser);
                        verifiedEscalatedDoses.add(doseId);
                    }
                    continue;
                }

                // Only PENDING and SNOOZED doses are eligible for reminder or escalation
                if (status !== 'PENDING' && status !== 'SNOOZED') {
                    continue;
                }

                const graceMinutes = Math.max(1, Number(dose.gracePeriodMinutes) || DEFAULT_GRACE_PERIOD_MINUTES);
                const graceMs = graceMinutes * 60 * 1000;

                // Determine base reference time
                let refTime = 0;
                if (status === 'SNOOZED' && dose.snoozedUntil) {
                    refTime = new Date(dose.snoozedUntil).getTime();
                } else if (dose.scheduledAt) {
                    refTime = new Date(dose.scheduledAt).getTime();
                }

                if (!refTime || isNaN(refTime)) continue;

                const medName = this.getMedicineDisplayName(dose);

                // 1. Normal reminder at scheduled time (if now is between scheduledAt and grace period expiry)
                if (now >= refTime && now < (refTime + graceMs)) {
                    if (!scheduledRemindersFiredThisSession.has(doseId)) {
                        scheduledRemindersFiredThisSession.add(doseId);
                        this.notifyPatientScheduledDose(medName, dose);
                    }
                }

                // 2. Overdue escalation (if now has exceeded reference time + grace period)
                if (now >= (refTime + graceMs)) {
                    await this.escalateDose(dose, graceMinutes, patientUser);
                }
            }
        },

        /**
         * Evaluate overdue doses for a CARETAKER session
         */
        async checkOverdueDosesForCaretaker(caretakerUid, caretakerUser) {
            if (!window.FirebaseCaretakerPatientService || !window.FirebaseMedicationDoseService) return;

            // Retrieve all patients linked with 'accepted' status
            const linkedPatients = await window.FirebaseCaretakerPatientService.getCaretakerPatients(caretakerUid);
            if (!Array.isArray(linkedPatients) || linkedPatients.length === 0) return;

            const now = Date.now();

            for (const patient of linkedPatients) {
                const patientId = patient.id || patient.uid;
                if (!patientId) continue;

                const doseRes = await window.FirebaseMedicationDoseService.getDosesForUser(patientId);
                if (!doseRes || !doseRes.success || !Array.isArray(doseRes.doses)) continue;

                for (const dose of doseRes.doses) {
                    const doseId = dose.id || dose._id;
                    if (!doseId) continue;

                    const status = dose.status;
                    // If already AWAITING_CARETAKER: verify alerts exist (idempotent retry guard)
                    if (status === 'AWAITING_CARETAKER') {
                        if (!verifiedEscalatedDoses.has(doseId)) {
                            await this.ensureAlertsForEscalatedDose(dose, patient);
                            verifiedEscalatedDoses.add(doseId);
                        }
                        continue;
                    }

                    if (status !== 'PENDING' && status !== 'SNOOZED') continue;

                    const graceMinutes = Math.max(1, Number(dose.gracePeriodMinutes) || DEFAULT_GRACE_PERIOD_MINUTES);
                    const graceMs = graceMinutes * 60 * 1000;

                    let refTime = 0;
                    if (status === 'SNOOZED' && dose.snoozedUntil) {
                        refTime = new Date(dose.snoozedUntil).getTime();
                    } else if (dose.scheduledAt) {
                        refTime = new Date(dose.scheduledAt).getTime();
                    }

                    if (!refTime || isNaN(refTime)) continue;

                    if (now >= (refTime + graceMs)) {
                        await this.escalateDose(dose, graceMinutes, patient, caretakerUid);
                    }
                }
            }
        },

        /**
         * Perform atomic escalation of an overdue dose and dispatch alerts
         */
        async escalateDose(dose, graceMinutes, patientUser, callerUid) {
            const doseId = dose.id || dose._id;
            const patientUid = dose.userId;
            const medName = this.getMedicineDisplayName(dose);

            // Execute atomic transaction in Firestore to prevent duplicate processing
            const txResult = await window.FirebaseMedicationDoseService.escalateDoseAtomic(doseId, callerUid || patientUid);

            // If transaction did not transition the document (e.g. already processed or not overdue), exit
            if (!txResult || !txResult.success) {
                return;
            }

            // If dose was already in AWAITING_CARETAKER, ensure alerts exist and exit safely
            if (txResult.alreadyEscalated) {
                if (!verifiedEscalatedDoses.has(doseId)) {
                    await this.ensureAlertsForEscalatedDose(dose, patientUser, graceMinutes);
                    verifiedEscalatedDoses.add(doseId);
                }
                return;
            }

            console.log(`[MedicationEscalationEngine] Dose ${doseId} (${medName}) escalated to AWAITING_CARETAKER.`);

            // 1. Notify the patient (once per session)
            if (!escalationRemindersFiredThisSession.has(doseId)) {
                escalationRemindersFiredThisSession.add(doseId);
                this.notifyPatientOverdue(medName, graceMinutes);
            }

            // 2. Ensure both patient and caretaker alerts exist idempotently
            await this.ensureAlertsForEscalatedDose(dose, patientUser, graceMinutes);
            verifiedEscalatedDoses.add(doseId);

            // 3. Refresh live dashboards if active
            this.refreshActiveViews();
        },

        /**
         * Idempotently ensure escalation alert documents exist in Firestore
         * for both patient and all linked caretakers.
         * Safe against retries; does not recreate alerts or touch dose status.
         */
        async ensureAlertsForEscalatedDose(dose, patientUser, optionalGraceMinutes) {
            const doseId = dose.id || dose._id;
            const patientUid = dose.userId;
            const medName = this.getMedicineDisplayName(dose);
            const graceMinutes = optionalGraceMinutes || Math.max(1, Number(dose.gracePeriodMinutes) || DEFAULT_GRACE_PERIOD_MINUTES);
            const patientDisplayName = (patientUser && patientUser.name) || dose.patientName || 'The patient';

            // 1. Ensure Patient Alert
            if (window.FirebaseAlertService) {
                try {
                    await window.FirebaseAlertService.createAlert({
                        type: 'escalation',
                        patientId: patientUid,
                        recipientId: patientUid,
                        userId: patientUid,
                        doseId: doseId,
                        medicineId: typeof dose.medicineId === 'object' ? (dose.medicineId._id || dose.medicineId.id) : dose.medicineId,
                        medicineName: medName,
                        message: `MedCam: Your ${medName} dose was not taken within ${graceMinutes} minutes. Please take it now.`,
                        status: 'unread'
                    });
                } catch (pAlertErr) {
                    console.warn('[MedicationEscalationEngine] Patient alert guarantee warning:', pAlertErr);
                }
            }

            // 2. Ensure Caretaker Alert(s)
            let linkedCaretakers = [];
            if (window.FirebaseCaretakerPatientService) {
                try {
                    linkedCaretakers = await window.FirebaseCaretakerPatientService.getPatientCaretakers(patientUid);
                } catch (ctErr) {
                    console.warn('[MedicationEscalationEngine] Caretaker lookup warning:', ctErr);
                }
            }

            if (Array.isArray(linkedCaretakers) && linkedCaretakers.length > 0) {
                for (const ct of linkedCaretakers) {
                    const ctUid = ct.id || ct.uid;
                    if (!ctUid) continue;

                    if (window.FirebaseAlertService) {
                        try {
                            await window.FirebaseAlertService.createAlert({
                                type: 'escalation',
                                patientId: patientUid,
                                patientName: patientDisplayName,
                                caretakerId: ctUid,
                                recipientId: ctUid,
                                userId: patientUid,
                                doseId: doseId,
                                medicineId: typeof dose.medicineId === 'object' ? (dose.medicineId._id || dose.medicineId.id) : dose.medicineId,
                                medicineName: medName,
                                message: `Medicine dose for ${patientDisplayName} (${medName}) was not taken within ${graceMinutes} minutes.`,
                                status: 'unread'
                            });
                        } catch (ctAlertErr) {
                            console.warn('[MedicationEscalationEngine] Caretaker alert guarantee warning:', ctAlertErr);
                        }
                    }

                    // If caretaker application is open, trigger instant notification
                    const currentUser = this.getCurrentUser();
                    if (currentUser && (currentUser.uid === ctUid || currentUser.id === ctUid)) {
                        const sessionKey = `${doseId}_${ctUid}`;
                        if (!escalationRemindersFiredThisSession.has(sessionKey)) {
                            escalationRemindersFiredThisSession.add(sessionKey);
                            this.notifyCaretakerOverdue(patientDisplayName, medName, graceMinutes);
                        }
                    }
                }
            }
        },

        /**
         * Trigger normal scheduled reminder notification for patient
         */
        notifyPatientScheduledDose(medName, dose) {
            const title = 'Medicine Reminder';
            const body = `Time to take ${medName}.`;

            if (window.AppNotificationManager && window.AppNotificationManager.showInstantAlert) {
                window.AppNotificationManager.showInstantAlert(title, body, false);
            } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                try {
                    new Notification(title, { body });
                } catch (_) {}
            }

            if (typeof showToast !== 'undefined') {
                showToast(`Reminder: Time to take ${medName}`, 'info');
            }
        },

        /**
         * Trigger overdue escalation notification for patient
         */
        notifyPatientOverdue(medName, graceMinutes) {
            const title = 'Medication Overdue';
            const body = `MedCam: Your ${medName} dose is overdue. Please take it now.`;

            if (window.AppNotificationManager && window.AppNotificationManager.showInstantAlert) {
                window.AppNotificationManager.showInstantAlert(title, body, true);
            } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                try {
                    new Notification(title, { body, requireInteraction: true });
                } catch (_) {}
            }

            if (typeof showToast !== 'undefined') {
                showToast(`Overdue: Your ${medName} dose was not taken within ${graceMinutes}m!`, 'error');
            }
        },

        /**
         * Trigger overdue escalation notification for caretaker
         */
        notifyCaretakerOverdue(patientName, medName, graceMinutes) {
            const title = 'Patient Missed Dose';
            const body = `MedCam: A medicine dose for ${patientName} (${medName}) has not been taken for ${graceMinutes} minutes.`;

            if (window.AppNotificationManager && window.AppNotificationManager.showInstantAlert) {
                window.AppNotificationManager.showInstantAlert(title, body, true);
            } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                try {
                    new Notification(title, { body, requireInteraction: true });
                } catch (_) {}
            }

            if (typeof showToast !== 'undefined') {
                showToast(`Alert: ${patientName} missed ${medName} (${graceMinutes}m overdue)`, 'error');
            }
        },

        /**
         * Refresh dashboard/alerts UI if open
         */
        refreshActiveViews() {
            if (typeof window.loadDashboardDoses === 'function') {
                try { window.loadDashboardDoses(); } catch (_) {}
            }
            if (typeof window.loadAlerts === 'function') {
                try { window.loadAlerts(); } catch (_) {}
            }
            if (typeof window.loadCaretakerAlert === 'function') {
                try { window.loadCaretakerAlert(); } catch (_) {}
            }
        }
    };

    // Expose engine to window
    window.MedicationEscalationEngine = MedicationEscalationEngine;

    // Auto-initialize when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => MedicationEscalationEngine.init());
    } else {
        MedicationEscalationEngine.init();
    }

})(typeof window !== 'undefined' ? window : this);
