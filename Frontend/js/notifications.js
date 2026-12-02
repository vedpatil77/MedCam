// MedCam Android Native Notification & FCM Push Engine
const AppNotificationManager = {
  isCapacitor: false,
  CapacitorLocalNotifications: null,
  CapacitorHaptics: null,

  async init() {
    if (window.Capacitor && window.Capacitor.Plugins) {
      this.isCapacitor = true;
      this.CapacitorLocalNotifications = window.Capacitor.Plugins.LocalNotifications;
      this.CapacitorHaptics = window.Capacitor.Plugins.Haptics;

      try {
        if (this.CapacitorLocalNotifications) {
          await this.CapacitorLocalNotifications.requestPermissions();
        if (this.CapacitorLocalNotifications.createChannel) {
          await this.CapacitorLocalNotifications.createChannel({
            id: 'medication-reminders',
            name: 'Medication reminders',
            description: 'Scheduled medicine dose reminders',
            importance: 5,
            visibility: 1,
            sound: 'beep.wav'
          });
        }
          
          // Register actionable notification types
          await this.CapacitorLocalNotifications.registerActionTypes({
            types: [
              {
                id: 'MEDICINE_ACTIONS',
                actions: [
                  { id: 'TAKEN', title: 'TAKEN', destructive: false },
                  { id: 'SKIP', title: 'SKIP', destructive: true },
                  { id: 'SNOOZE', title: 'SNOOZE', input: true }
                ]
              }
            ]
          });
          // Listener for notification action buttons (PDF Section 33)
          this.CapacitorLocalNotifications.addListener('localNotificationActionPerformed', async (action) => {
            if (action.notification.extra && action.notification.extra.doseId) {
              const doseId = action.notification.extra.doseId;
              if (action.actionId === 'TAKEN' && window.App) {
                await window.App.handleTakeDose(doseId);
              } else if (action.actionId === 'TAKEN' && typeof takeMedicationDose !== 'undefined') {
                await takeMedicationDose(doseId);
              } else if (action.actionId === 'SKIP' && typeof skipMedicationDose === 'function') {
                await skipMedicationDose(doseId);
              } else if (action.actionId === 'SNOOZE' && typeof snoozeMedicationDose === 'function') {
                await snoozeMedicationDose(doseId, 10);
              }
            }
          });
        }
      } catch (e) {
        console.warn('LocalNotifications permission request warning:', e);
      }
    } else if ('Notification' in window && Notification.permission !== 'granted' && Notification.permission !== 'denied') {
      try {
        await Notification.requestPermission();
      } catch (e) {}
    }
  },

  // Deterministic unique integer notification ID based on string doseId (PDF Section 14)
  getDeterministicId(doseId) {
    if (!doseId) return Math.floor(Math.random() * 100000);
    let hash = 0;
    for (let i = 0; i < doseId.length; i++) {
      hash = (hash << 5) - hash + doseId.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash % 2147483647);
  },

  async vibrate(type = 'medium') {
    if (this.isCapacitor && this.CapacitorHaptics) {
      try {
        if (type === 'heavy' || type === 'error' || type === 'sos') {
          await this.CapacitorHaptics.vibrate({ duration: 500 });
        } else {
          await this.CapacitorHaptics.impact({ style: 'MEDIUM' });
        }
      } catch (e) {}
    } else if (navigator.vibrate) {
      if (type === 'sos') {
        navigator.vibrate([200, 100, 200, 100, 400]);
      } else {
        navigator.vibrate(100);
      }
    }
  },

  // Schedule a patient reminder notification for a dose (PDF Section 7 & 14)
  async scheduleDoseReminder(dose) {
    if (!dose || !dose.scheduledAt) return;

    const medicine = dose.medicineId;
    const medName = medicine ? `${medicine.name} ${medicine.dosage}` : 'your medicine';
    const instruction = medicine
      ? (medicine.customInstructions || {
        before: 'Before food',
        after: 'After food',
        with_food: 'With food',
        empty_stomach: 'Empty stomach',
        bedtime: 'At bedtime',
        as_directed: 'As directed'
      }[medicine.meal] || '')
      : '';
    const title = `Medicine Reminder`;
    const body = `Time to take ${medName}${instruction ? ` — ${instruction}` : ''}`;
    const notifId = this.getDeterministicId(dose._id || dose.id);
    const scheduledTime = new Date(dose.scheduledAt);

    if (scheduledTime.getTime() <= Date.now()) return; // Don't schedule past times

    if (this.isCapacitor && this.CapacitorLocalNotifications) {
      try {
        await this.CapacitorLocalNotifications.schedule({
          notifications: [
            {
              title: title,
              body: body,
              id: notifId,
              schedule: { at: scheduledTime },
              sound: 'beep.wav',
              channelId: 'medication-reminders',
              actionTypeId: 'MEDICINE_ACTIONS',
              extra: { doseId: dose._id || dose.id, medicineName: dose.medicineId?.name || 'Medicine' }
            }
          ]
        });
      } catch (err) {
        console.warn('Native notification scheduling fallback:', err);
      }
    }
  },

  // Cancel scheduled notification if dose taken or deleted
  async cancelDoseReminder(doseId) {
    if (this.isCapacitor && this.CapacitorLocalNotifications && doseId) {
      try {
        const notifId = this.getDeterministicId(doseId);
        await this.CapacitorLocalNotifications.cancel({ notifications: [{ id: notifId }] });
      } catch (e) {}
    }
  },

  // Show immediate notification
  async showInstantAlert(title, message, isEmergency = false) {
    this.vibrate(isEmergency ? 'sos' : 'heavy');

    if (this.isCapacitor && this.CapacitorLocalNotifications) {
      try {
        await this.CapacitorLocalNotifications.schedule({
          notifications: [
            {
              title: title,
              body: message,
              id: Math.floor(Math.random() * 100000),
              schedule: { at: new Date(Date.now() + 500) },
              sound: 'beep.wav'
            }
          ]
        });
      } catch (e) {}
    } else if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body: message });
    }
  }
};

window.AppNotificationManager = AppNotificationManager;
document.addEventListener('DOMContentLoaded', () => AppNotificationManager.init());
