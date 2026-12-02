// MedCam Dashboard Engine with Authentic Dose Confirmation (PDF Section 7 & 8)

window.onload = function () {
    if (typeof checkAuth === 'function') checkAuth();
    loadDashboardDoses();
    loadAlerts();
    showUser();
};

function getActiveUserId() {
    const user = window.OfflineStore ? window.OfflineStore.getUser() : JSON.parse(localStorage.getItem("user") || 'null');
    const role = user?.role || localStorage.getItem('userRole');

    if (role === 'caretaker') {
        const selectedPatient = JSON.parse(localStorage.getItem('selectedPatient') || 'null');
        if (selectedPatient && selectedPatient.id) {
            return selectedPatient.id;
        }
    }

    return user ? (user.uid || user.id || user._id) : undefined;
}

function showUser() {
    try {
        const user = window.OfflineStore ? window.OfflineStore.getUser() : JSON.parse(localStorage.getItem("user"));
        const userRole = user?.role || localStorage.getItem('userRole');

        if (user) {
            const userName = document.getElementById("username");
            if (userName) userName.innerText = user.name;
        }

        const caretakerAction = document.getElementById('caretakerAction');
        if (caretakerAction) {
            caretakerAction.classList.toggle('hidden', userRole !== 'caretaker');
        }

        if (userRole === 'caretaker') {
            loadPatients();
        } else {
            loadPatientRequests();
        }
    } catch (e) {}
}

async function loadPatientRequests() {
    const container = document.getElementById('patientRequestsSection');
    const list = document.getElementById('patientRequestsContainer');
    if (!container || !list) return;

    try {
        const reqRes = typeof getPendingRequests === 'function' ? await getPendingRequests() : { requests: [] };
        const requests = (reqRes && reqRes.requests) ? reqRes.requests : [];

        if (!requests || requests.length === 0) {
            container.classList.add('hidden');
            list.innerHTML = '';
            return;
        }

        container.classList.remove('hidden');
        list.innerHTML = requests.map(r => `
            <div class="rounded-2xl bg-blue-50 dark:bg-slate-900 border border-blue-200 dark:border-slate-800 p-4 shadow-sm">
                <div class="flex items-start gap-3">
                    <span class="material-symbols-outlined text-primary text-2xl">supervisor_account</span>
                    <div class="flex-1">
                        <p class="font-bold text-sm text-slate-800 dark:text-slate-100">Caretaker Request</p>
                        <p class="text-xs text-slate-600 dark:text-slate-400 mt-1">
                            <span class="font-semibold">${escapeHtml(r.caretakerName || 'A Caretaker')}</span> (${escapeHtml(r.caretakerEmail || '')}) wants to connect to monitor your medicine schedule.
                        </p>
                        <div class="flex gap-2 mt-3">
                            <button onclick="handleAcceptRequest('${r.id}')" class="px-3 py-1.5 bg-primary text-white text-xs font-bold rounded-lg shadow-sm hover:bg-primary/90">
                                Accept
                            </button>
                            <button onclick="handleRejectRequest('${r.id}')" class="px-3 py-1.5 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-lg hover:bg-slate-300">
                                Decline
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `).join('');
    } catch (e) {
        console.warn('Error loading patient caretaker requests:', e);
    }
}

window.handleAcceptRequest = async function(reqId) {
    if (typeof acceptCaretakerRequest === 'function') {
        const res = await acceptCaretakerRequest(reqId);
        if (res && res.success) {
            if (typeof showToast !== 'undefined') showToast('Caretaker linked successfully!', 'success');
            loadPatientRequests();
        }
    }
};

window.handleRejectRequest = async function(reqId) {
    if (typeof rejectCaretakerRequest === 'function') {
        const res = await rejectCaretakerRequest(reqId);
        if (res && res.success) {
            if (typeof showToast !== 'undefined') showToast('Caretaker request declined', 'info');
            loadPatientRequests();
        }
    }
};

async function loadPatients() {
    const user = window.OfflineStore ? window.OfflineStore.getUser() : JSON.parse(localStorage.getItem('user') || 'null');
    const userRole = user?.role || localStorage.getItem('userRole');
    if (userRole !== 'caretaker') return;

    const container = document.getElementById('patientSelection');
    const select = document.getElementById('patientSelect');
    const clearBtn = document.getElementById('clearPatient');
    if (!container || !select) return;

    container.classList.remove('hidden');

    const patients = await getPatients();

    select.innerHTML = `<option value="">Select a patient</option>`;
    patients.forEach(p => {
        select.innerHTML += `<option value="${p.id}">${p.name} (${p.email})</option>`;
    });

    const selected = JSON.parse(localStorage.getItem('selectedPatient') || 'null');
    if (selected && selected.id) {
        select.value = selected.id;
    }

    select.onchange = () => {
        const patient = patients.find(p => p.id === select.value);
        if (patient) {
            localStorage.setItem('selectedPatient', JSON.stringify({ id: patient.id, name: patient.name, email: patient.email }));
            if (typeof showToast !== 'undefined') showToast(`Now managing ${patient.name}`, 'success');
        } else {
            localStorage.removeItem('selectedPatient');
        }
        loadDashboardDoses();
        loadAlerts();
    };

    if (clearBtn) {
        clearBtn.onclick = () => {
            localStorage.removeItem('selectedPatient');
            select.value = '';
            if (typeof showToast !== 'undefined') showToast('Stopped managing patient', 'info');
            loadDashboardDoses();
            loadAlerts();
        };
    }
}

async function loadAlerts() {
    const container = document.getElementById('alertContainer');
    if (!container) return;

    container.innerHTML = `<p class="text-slate-400 text-sm text-center py-4">Loading care alerts...</p>`;

    const alerts = await getAlerts();

    if (!alerts || alerts.length === 0) {
        container.innerHTML = `<p class="text-slate-400 text-sm text-center py-4">All care systems normal.</p>`;
        return;
    }

    const latest = alerts[0];
    const typeColor = latest.type === 'error' || latest.type === 'sos' ? 'bg-red-50 border-red-200 text-red-700' : latest.type === 'warning' || latest.type === 'escalation' ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-blue-50 border-blue-200 text-blue-700';

    container.innerHTML = `
        <div class="rounded-2xl border ${typeColor} p-4">
            <div class="flex items-start gap-3">
                <span class="material-symbols-outlined text-2xl">
                    ${latest.type === 'error' || latest.type === 'sos' ? 'error' : latest.type === 'warning' || latest.type === 'escalation' ? 'warning' : 'info'}
                </span>
                <div class="flex-1">
                    <p class="font-bold text-sm">${latest.type ? latest.type.toUpperCase() : 'ALERT'}</p>
                    <p class="text-sm text-slate-600 mt-1">${escapeHtml(latest.message || 'You have a new care alert.')}</p>
                </div>
            </div>
        </div>
    `;
}

async function loadDashboardDoses() {
    const container = document.getElementById("scheduleList");
    if (!container) return;

    container.innerHTML = `<p class="text-slate-400 text-sm text-center py-4">Loading schedule...</p>`;

    const userId = getActiveUserId();
    const doseRes = await getMedicationDoses(userId);
    const allDoses = (doseRes && doseRes.doses) ? doseRes.doses : [];

    const now = new Date();
    const yyyy = String(now.getFullYear());
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const todayDateStr = `${yyyy}-${mm}-${dd}`;
    const doses = allDoses.filter(d => d.doseDate === todayDateStr || (d.scheduledAt && d.scheduledAt.startsWith(todayDateStr)));

    container.innerHTML = "";

    if (!doses || doses.length === 0) {
        container.innerHTML = `<p class="text-slate-400 text-sm text-center py-4">No scheduled medication doses found for today.</p>`;
        return;
    }

    const formatTime = (isoStr) => {
        if (!isoStr) return "-";
        return new Date(isoStr).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
    };

    doses.slice(0, 10).forEach(dose => {
        const med = dose.medicineId || {};
        const doseId = dose._id || dose.id;
        const isTaken = dose.status === 'TAKEN';
        const isEscalated = dose.status === 'AWAITING_CARETAKER';
        const isMissed = dose.status === 'MISSED';
        const isSnoozed = dose.status === 'SNOOZED';
        const isSkipped = dose.status === 'SKIPPED';

        let statusText = "PENDING";
        let statusClasses = "text-primary";
        let iconColor = "bg-primary/10 text-primary";
        let iconName = "medication";

        if (isTaken) {
            statusText = "TAKEN ✓";
            statusClasses = "text-emerald-600";
            iconColor = "bg-emerald-100 text-emerald-600";
            iconName = "check_circle";
        } else if (isEscalated) {
            statusText = "AWAITING CARETAKER";
            statusClasses = "text-amber-600";
            iconColor = "bg-amber-100 text-amber-600";
            iconName = "warning";
        } else if (isMissed) {
            statusText = "MISSED";
            statusClasses = "text-red-600";
            iconColor = "bg-red-100 text-red-600";
            iconName = "cancel";
        } else if (isSnoozed) {
            const snoozedTimeStr = dose.snoozedUntil ? ` (Until ${formatTime(dose.snoozedUntil)})` : '';
            statusText = `SNOOZED${snoozedTimeStr}`;
            statusClasses = "text-amber-600";
            iconColor = "bg-amber-50 text-amber-600";
            iconName = "snooze";
        } else if (isSkipped) {
            statusText = "SKIPPED";
            statusClasses = "text-slate-400";
            iconColor = "bg-slate-100 text-slate-500";
            iconName = "cancel";
        }

        container.innerHTML += `
        <div class="flex items-center gap-4 p-4 rounded-2xl bg-white dark:bg-slate-900 border shadow-sm ${isTaken ? 'opacity-75' : ''}">

            <div class="size-12 rounded-xl ${iconColor} flex items-center justify-center">
                <span class="material-symbols-outlined">
                    ${iconName}
                </span>
            </div>

            <div class="flex-1">
                <h3 class="font-bold text-base">${escapeHtml(med.name || 'Medication')}</h3>
                <p class="text-xs text-slate-500">
                    ⏰ ${formatTime(dose.scheduledAt)} • ${escapeHtml(med.dosage || '')}${med.meal ? ` • ${med.meal === 'before' ? 'Before Meal' : 'After Meal'}` : ''}
                </p>
                <p class="text-[11px] ${statusClasses} font-semibold mt-1">
                    ${statusText}
                </p>
            </div>

            <div class="flex flex-col items-end gap-1.5">
                ${!isTaken && !isMissed && !isSkipped ? `
                    <button onclick="handleTakeDoseAction('${doseId}')" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm">
                        ✓ TAKE
                    </button>
                    <div class="flex items-center gap-1">
                        <button onclick="handleSnoozeDoseAction('${doseId}')" class="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold text-[10px] rounded-lg border border-slate-200 dark:border-slate-700">
                            Snooze
                        </button>
                        <button onclick="handleSkipDoseAction('${doseId}')" class="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-500 hover:text-red-600 dark:text-slate-400 font-semibold text-[10px] rounded-lg border border-slate-200 dark:border-slate-700">
                            Skip
                        </button>
                    </div>
                ` : `
                    <span class="${statusClasses} text-xs font-bold">${isTaken ? 'Taken ✓' : isSkipped ? 'Skipped' : 'Missed'}</span>
                `}
            </div>

        </div>
        `;
    });
}

async function handleTakeDoseAction(doseId) {
    const res = await takeMedicationDose(doseId);
    if (res && res.success) {
        if (typeof showToast !== 'undefined') showToast("Dose intake recorded successfully ✓", "success");
        loadDashboardDoses();
    } else {
        if (typeof showToast !== 'undefined') showToast(res ? res.message : "Dose queued for offline sync", "info");
    }
}

async function handleSnoozeDoseAction(doseId) {
    const res = await snoozeMedicationDose(doseId, 10);
    if (res && res.success) {
        if (typeof showToast !== 'undefined') showToast("Dose snoozed for 10 minutes", "info");
        loadDashboardDoses();
    } else {
        if (typeof showToast !== 'undefined') showToast(res ? res.message : "Error snoozing dose", "error");
    }
}

async function handleSkipDoseAction(doseId) {
    if (!confirm('Are you sure you want to skip this dose?')) return;
    const res = await skipMedicationDose(doseId);
    if (res && res.success) {
        if (typeof showToast !== 'undefined') showToast("Dose marked as skipped", "info");
        loadDashboardDoses();
    } else {
        if (typeof showToast !== 'undefined') showToast(res ? res.message : "Error skipping dose", "error");
    }
}

if (typeof window !== 'undefined') {
    window.handleTakeDoseAction = handleTakeDoseAction;
    window.handleSnoozeDoseAction = handleSnoozeDoseAction;
    window.handleSkipDoseAction = handleSkipDoseAction;
}

function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>"']/g, m => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    })[m]);
}

function refreshDashboard() {
    loadDashboardDoses();
}