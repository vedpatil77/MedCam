// MedCam Secure Offline Engine & Synchronization Manager
const OfflineStore = {
  USER_KEY: 'medproject_user',
  MEDS_KEY: 'medproject_meds',
  DOSES_KEY: 'medproject_doses',
  ALERTS_KEY: 'medproject_alerts',
  SYNC_QUEUE_KEY: 'medproject_sync_queue',

  // Save current user locally
  saveUser(user) {
    if (!user) {
      localStorage.removeItem(this.USER_KEY);
      return;
    }
    // Scrub sensitive fields before local cache
    const safeUser = {
      id: user.id || user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      medicalConditions: user.medicalConditions,
      emergencyContactName: user.emergencyContactName,
      emergencyContactPhone: user.emergencyContactPhone
    };
    localStorage.setItem(this.USER_KEY, JSON.stringify(safeUser));
  },

  getUser() {
    try {
      const data = localStorage.getItem(this.USER_KEY);
      return data ? JSON.parse(data) : null;
    } catch (e) {
      return null;
    }
  },

  // Cache MedicationDoses locally
  cacheDoses(doses) {
    localStorage.setItem(this.DOSES_KEY, JSON.stringify(doses || []));
  },

  getCachedDoses() {
    try {
      const data = localStorage.getItem(this.DOSES_KEY);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  updateLocalDoseStatus(doseId, newStatus) {
    const doses = this.getCachedDoses();
    const updated = doses.map(d => {
      if ((d._id === doseId || d.id === doseId)) {
        return { ...d, status: newStatus, takenAt: new Date().toISOString() };
      }
      return d;
    });
    this.cacheDoses(updated);
  },

  // Cache medicines locally
  cacheMedicines(medicines) {
    localStorage.setItem(this.MEDS_KEY, JSON.stringify(medicines || []));
  },

  getCachedMedicines() {
    try {
      const data = localStorage.getItem(this.MEDS_KEY);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  // Cache alerts locally
  cacheAlerts(alerts) {
    localStorage.setItem(this.ALERTS_KEY, JSON.stringify(alerts || []));
  },

  getCachedAlerts() {
    try {
      const data = localStorage.getItem(this.ALERTS_KEY);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  // Sync Queue Handling (PDF Section 19)
  enqueueSync(action) {
    const queue = this.getSyncQueue();
    // Prevent duplicate actions in queue
    const isDuplicate = queue.some(item => 
      item.type === action.type && 
      (item.doseId === action.doseId || JSON.stringify(item.data) === JSON.stringify(action.data))
    );
    if (!isDuplicate) {
      queue.push({ ...action, timestamp: Date.now() });
      localStorage.setItem(this.SYNC_QUEUE_KEY, JSON.stringify(queue));
    }
  },

  getSyncQueue() {
    try {
      const data = localStorage.getItem(this.SYNC_QUEUE_KEY);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      return [];
    }
  },

  clearSyncQueue() {
    localStorage.removeItem(this.SYNC_QUEUE_KEY);
  },

  async processSyncQueue() {
    const queue = this.getSyncQueue();
    if (queue.length === 0) return;

    const remaining = [];
    for (const item of queue) {
      try {
        if (item.type === 'TAKE_DOSE' && item.doseId) {
          const res = await takeMedicationDose(item.doseId);
          if (!res || !res.success) remaining.push(item);
        } else if (item.type === 'ADD_MEDICINE' && item.data) {
          const res = await addMedicine(item.data);
          if (!res || !res.success) remaining.push(item);
        }
      } catch (e) {
        remaining.push(item);
      }
    }
    localStorage.setItem(this.SYNC_QUEUE_KEY, JSON.stringify(remaining));
  },

  // Clear all cached sensitive user data on logout (PDF Section 20)
  clearAllData() {
    localStorage.removeItem(this.USER_KEY);
    localStorage.removeItem(this.MEDS_KEY);
    localStorage.removeItem(this.DOSES_KEY);
    localStorage.removeItem(this.ALERTS_KEY);
    localStorage.removeItem(this.SYNC_QUEUE_KEY);
    sessionStorage.clear();
  }
};

window.OfflineStore = OfflineStore;
// Automatically attempt sync when network comes online
window.addEventListener('online', () => OfflineStore.processSyncQueue());
