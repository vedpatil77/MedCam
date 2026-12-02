let activeAlertId = null;
let activeDoseId = null;
let isSendingReminder = false;
let isResolvingAlert = false;

async function loadCaretakerAlert(){
    const titleEl = document.getElementById('alertTitle');
    const messageEl = document.getElementById('alertMessage');
    const metaEl = document.getElementById('alertMeta');
    const iconEl = document.getElementById('alertIcon');

    if(!titleEl || !messageEl || !metaEl || !iconEl) return;

    titleEl.innerText = 'Loading...';
    messageEl.innerText = 'Loading care alerts and medications...';
    metaEl.innerText = '';
    iconEl.innerText = 'hourglass_top';

    const user = JSON.parse(localStorage.getItem('user') || 'null');
    const selectedPatient = JSON.parse(localStorage.getItem('selectedPatient') || 'null');
    const userId = (user?.role === 'caretaker' && selectedPatient?.id) 
        ? selectedPatient.id 
        : (user ? (user.uid || user.id || user._id) : undefined);

    activeAlertId = null;
    activeDoseId = null;

    // 1. Check for real alerts from Firestore
    let latestAlert = null;
    try {
        const alerts = await getAlerts();
        if (Array.isArray(alerts) && alerts.length > 0) {
            // Prefer escalation or warning alerts
            latestAlert = alerts.find(a => (a.type === 'escalation' || a.type === 'warning') && a.status !== 'resolved') || alerts[0];
            if (latestAlert && latestAlert.status !== 'resolved') {
                activeAlertId = latestAlert.id || latestAlert._id;
                activeDoseId = latestAlert.doseId || null;
            }
        }
    } catch (alertErr) {
        console.warn('[CaretakerAlert] Alert lookup warning:', alertErr);
    }

    // 2. Check for overdue / escalated doses
    if (!activeDoseId && userId) {
        try {
            const doseRes = await getMedicationDoses(userId);
            const doses = (doseRes && doseRes.doses) ? doseRes.doses : [];
            const overdueDose = doses.find(d => d.status === 'AWAITING_CARETAKER' || d.status === 'SNOOZED');
            if (overdueDose) {
                activeDoseId = overdueDose._id || overdueDose.id;
            }
        } catch (_) {}
    }

    const meds = await getMedicines(userId);

    if (latestAlert && latestAlert.status !== 'resolved') {
        const isEscalation = latestAlert.type === 'escalation';
        titleEl.innerText = isEscalation ? 'Overdue Medication Alert' : 'Caretaker Notice';
        messageEl.innerText = latestAlert.message || 'Patient has a pending medication alert.';
        iconEl.innerText = isEscalation ? 'warning' : 'notifications_active';
        metaEl.innerText = latestAlert.createdAt ? `Alerted: ${new Date(latestAlert.createdAt).toLocaleString()}` : '';
    } else if(!meds || meds.length === 0){
        titleEl.innerText = 'No medicines added';
        messageEl.innerText = 'Add a medicine to start receiving notifications.';
        iconEl.innerText = 'check_circle';
        metaEl.innerText = 'All care systems normal';
        return;
    }

    const listContainer = document.getElementById('medsList');
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const weekdayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const todayName = weekdayNames[now.getDay()];

    // Filter medications that are active for today
    const todaysMeds = (meds || []).filter(med => {
        if(med.startDate && todayStr < med.startDate) return false;
        if(med.endDate && todayStr > med.endDate) return false;

        if(med.frequency === 'weekly' && Array.isArray(med.daysOfWeek) && med.daysOfWeek.length > 0){
            return med.daysOfWeek.includes(todayName);
        }

        return true;
    });

    if((!todaysMeds || todaysMeds.length === 0) && !latestAlert){
        titleEl.innerText = 'No medicines scheduled today';
        messageEl.innerText = 'You have no scheduled medications for today.';
        iconEl.innerText = 'check_circle';
        metaEl.innerText = '';

        if(listContainer){
            listContainer.innerHTML = `<p class="text-slate-400 text-sm text-center py-4">No scheduled medications for today</p>`;
        }

        return;
    }

    // Determine next dose for today if no active alert
    if (!latestAlert || latestAlert.status === 'resolved') {
        const withDates = todaysMeds.map(med => {
            const medDate = new Date(now);
            if(med.time){
                const [h, m] = med.time.split(":");
                medDate.setHours(parseInt(h, 10), parseInt(m, 10), 0, 0);
            } else {
                medDate.setHours(0, 0, 0, 0);
            }
            return { med, medDate };
        });

        const upcoming = withDates
            .filter(item => item.medDate >= now)
            .sort((a, b) => a.medDate - b.medDate);

        const next = upcoming[0] || withDates[0];

        const formatTime = (time) => {
            if(!time) return 'TBD';
            const [h, m] = time.split(":");
            const date = new Date();
            date.setHours(parseInt(h, 10), parseInt(m, 10));
            return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
        };

        if (next) {
            titleEl.innerText = `Next dose: ${next.med.name}`;
            messageEl.innerText = `Take ${next.med.dosage || 'your medication'} at ${formatTime(next.med.time)}`;

            if(next.med.meal){
                messageEl.innerText += ` (${next.med.meal === 'before' ? 'Before meal' : 'After meal'})`;
            }

            const when = next.medDate || now;
            metaEl.innerText = `Scheduled: ${when.toLocaleDateString()} ${when.toLocaleTimeString()}`;
            iconEl.innerText = 'medication';
        }
    }

    const formatTime = (time) => {
        if(!time) return 'TBD';
        const [h, m] = time.split(":");
        const date = new Date();
        date.setHours(parseInt(h, 10), parseInt(m, 10));
        return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
    };

    if(listContainer && todaysMeds.length > 0){
        listContainer.innerHTML = todaysMeds
            .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
            .map(med => {
                const medTime = med.time || '';
                const [h, m] = medTime.split(":");
                const medDate = new Date();
                let isTaken = false;

                if(h && m){
                    medDate.setHours(parseInt(h, 10), parseInt(m, 10), 0, 0);
                    isTaken = medDate < now;
                }

                const statusText = medTime ? (isTaken ? 'Taken' : 'Upcoming') : 'Scheduled';
                const statusClasses = isTaken ? 'text-green-600' : 'text-primary';
                const iconColor = isTaken ? 'bg-green-100 text-green-600' : 'bg-primary/10 text-primary';
                const iconName = isTaken ? 'check_circle' : 'medication';

                return `
                <div class="flex items-center gap-4 p-4 rounded-2xl bg-white dark:bg-slate-900 border shadow-sm">

                    <div class="size-12 rounded-xl ${iconColor} flex items-center justify-center">
                        <span class="material-symbols-outlined ${isTaken ? 'filled-icon' : ''}">
                            ${iconName}
                        </span>
                    </div>

                    <div class="flex-1">
                        <h3 class="font-bold">${med.name}</h3>
                        <p class="text-xs text-slate-500">
                            ${medTime ? formatTime(medTime) : 'No time set'} • ${med.dosage || ''}${med.meal ? ` • ${med.meal === 'before' ? 'Before Meal' : 'After Meal'}` : ''}
                        </p>
                    </div>

                    <span class="${statusClasses} text-xs font-bold">${statusText}</span>

                </div>
                `;
            })
            .join('');
    }
}

async function sendReminder(){
    if (isSendingReminder) return;
    isSendingReminder = true;

    try {
        const user = JSON.parse(localStorage.getItem('user') || 'null');
        const selectedPatient = JSON.parse(localStorage.getItem('selectedPatient') || 'null');
        const patientId = (user?.role === 'caretaker' && selectedPatient?.id) ? selectedPatient.id : (user ? (user.uid || user.id) : null);

        if (activeDoseId) {
            const res = await remindMedicationDose(activeDoseId);
            if (res && (res.success || res.message)) {
                if (typeof showToast !== 'undefined') {
                    showToast("Smart reminder sent to patient!", "success");
                }
            } else {
                if (typeof showToast !== 'undefined') {
                    showToast(res ? res.message : "Smart reminder sent", "info");
                }
            }
        } else if (patientId) {
            await sendAlert(patientId, "Caretaker Reminder — Please remember to take your scheduled medications.", "warning");
            if (typeof showToast !== 'undefined') {
                showToast("Smart reminder sent to patient!", "success");
            }
        } else {
            if (typeof showToast !== 'undefined') {
                showToast("Please select a patient first.", "error");
            }
        }

        await loadCaretakerAlert();
    } catch (err) {
        console.error('[CaretakerAlert] sendReminder error:', err);
        if (typeof showToast !== 'undefined') {
            showToast("Failed to send reminder. Please try again.", "error");
        }
    } finally {
        isSendingReminder = false;
    }
}

async function resolveAlertAction(){
    if (isResolvingAlert) return;
    isResolvingAlert = true;

    try {
        if (activeAlertId) {
            await resolveAlert(activeAlertId);
            activeAlertId = null;
            if (typeof showToast !== 'undefined') {
                showToast("Alert marked as resolved ✓", "success");
            }
        } else {
            if (typeof showToast !== 'undefined') {
                showToast("All care alerts are current.", "info");
            }
        }
        await loadCaretakerAlert();
    } catch (err) {
        console.error('[CaretakerAlert] resolveAlert error:', err);
    } finally {
        isResolvingAlert = false;
    }
}

window.sendReminder = sendReminder;
window.resolveAlert = resolveAlertAction;
window.loadCaretakerAlert = loadCaretakerAlert;

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadCaretakerAlert);
} else {
    loadCaretakerAlert();
}
