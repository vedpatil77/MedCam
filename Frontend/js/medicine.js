let selectedFrequency = 'daily';
let selectedDays = [];
let selectedDaysOfMonth = [];
let customSchedule = '';
let selectedInstruction = 'after';
let reminderTimes = ['08:00'];

function initAddMedicinePage() {
    const start = document.getElementById('start');
    if (start && !start.value) start.value = new Date().toISOString().slice(0, 10);
    setFrequency(document.getElementById('frequency')?.value || selectedFrequency);
    renderReminderTimes();
    toggleEndDate(document.getElementById('ongoing')?.checked !== false);
    setInstruction(selectedInstruction);
    document.querySelectorAll('.instruction-btn').forEach(button => {
        button.addEventListener('click', () => setInstruction(button.dataset.value));
    });
    document.querySelectorAll('#medicineForm input, #medicineForm select').forEach(input => {
        input.addEventListener('input', updateSaveButtonState);
        input.addEventListener('change', updateSaveButtonState);
    });
    updateSaveButtonState();
}

function setFrequency(frequency) {
    selectedFrequency = frequency;
    const options = document.getElementById('frequencyOptions');
    if (!options) return;

    if (frequency === 'every_x_hours') {
        options.innerHTML = '<label class="block"><span class="field-label">Repeat every (hours)</span><input id="intervalHours" type="number" min="1" max="24" value="8" class="form-input w-full rounded-xl"></label>';
    } else if (frequency === 'specific_days' || frequency === 'weekly') {
        options.innerHTML = `<div class="flex flex-wrap gap-2">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, index) =>
            `<button type="button" data-day="${index}" onclick="toggleDay(${index})" class="day-btn rounded-xl border px-3 py-2 text-sm">${day}</button>`).join('')}</div>
            <p class="text-xs text-slate-500">Select the days this medicine is taken.</p>`;
        selectedDays.forEach(day => updateDayButton(day));
    } else if (frequency === 'monthly') {
        options.innerHTML = '<label class="block"><span class="field-label">Days of month</span><input id="daysOfMonth" type="text" class="form-input w-full rounded-xl" placeholder="e.g. 1, 15"></label>';
        document.getElementById('daysOfMonth').value = selectedDaysOfMonth.join(', ');
    } else if (frequency === 'custom') {
        options.innerHTML = '<label class="block"><span class="field-label">Custom schedule</span><input id="customSchedule" class="form-input w-full rounded-xl" placeholder="e.g. Every other day"></label>';
        document.getElementById('customSchedule').value = customSchedule;
        document.getElementById('customSchedule').addEventListener('input', event => {
            customSchedule = event.target.value;
            updateSaveButtonState();
        });
    } else {
        options.innerHTML = '';
    }
    updateSaveButtonState();
}

function toggleDay(day) {
    selectedDays = selectedDays.includes(day) ? selectedDays.filter(value => value !== day) : [...selectedDays, day];
    updateDayButton(day);
    updateSaveButtonState();
}

function updateDayButton(day) {
    const button = document.querySelector(`[data-day="${day}"]`);
    if (button) button.classList.toggle('active', selectedDays.includes(day));
}

function addReminderTime() {
    reminderTimes.push('12:00');
    renderReminderTimes();
}

function removeReminderTime(index) {
    if (reminderTimes.length === 1) return;
    reminderTimes.splice(index, 1);
    renderReminderTimes();
    updateSaveButtonState();
}

function renderReminderTimes() {
    const container = document.getElementById('reminderTimes');
    if (!container) return;
    container.innerHTML = '';
    reminderTimes.forEach((time, index) => {
        const row = document.createElement('div');
        row.className = 'flex items-center gap-2';
        row.innerHTML = `<input type="time" class="reminder-time form-input flex-1 rounded-xl" value="${time}">
            <button type="button" class="rounded-xl border px-3 py-2 text-sm text-red-600" ${reminderTimes.length === 1 ? 'disabled' : ''}>Remove</button>`;
        row.querySelector('input').addEventListener('input', event => {
            reminderTimes[index] = event.target.value;
            updateSaveButtonState();
        });
        row.querySelector('button').addEventListener('click', () => removeReminderTime(index));
        container.appendChild(row);
    });
}

function setInstruction(instruction) {
    selectedInstruction = instruction;
    document.querySelectorAll('.instruction-btn').forEach(button => button.classList.toggle('active', button.dataset.value === instruction));
    const custom = document.getElementById('customInstructions');
    if (custom) custom.classList.toggle('hidden', instruction !== 'custom');
}

function toggleEndDate(ongoing) {
    const end = document.getElementById('end');
    if (end) {
        end.disabled = ongoing;
        if (ongoing) end.value = '';
    }
    updateSaveButtonState();
}

function updateSaveButtonState() {
    const button = document.getElementById('saveButton');
    const message = document.getElementById('formValidationMessage');
    if (!button || !message) return;
    const name = document.getElementById('name')?.value.trim();
    const dose = document.getElementById('dose')?.value.trim();
    const timesValid = reminderTimes.length > 0 && reminderTimes.every(Boolean);
    let error = !name || !dose ? 'Medicine name and dosage are required.' : '';
    if (!error && !timesValid) error = 'Add at least one reminder time.';
    if (!error && ['specific_days', 'weekly'].includes(selectedFrequency) && selectedDays.length === 0) error = 'Select at least one day.';
    if (!error && selectedFrequency === 'custom' && !customSchedule.trim()) error = 'Enter a custom schedule.';
    const start = document.getElementById('start')?.value;
    const end = document.getElementById('end')?.value;
    if (!error && start && end && end < start) error = 'End date must be on or after the start date.';
    button.disabled = Boolean(error);
    message.textContent = error;
    message.classList.toggle('hidden', !error);
}

async function saveMedicine() {
    updateSaveButtonState();
    if (document.getElementById('saveButton')?.disabled) return;

    const user = window.OfflineStore ? window.OfflineStore.getUser() : JSON.parse(localStorage.getItem('user') || 'null');
    const data = {
        name: document.getElementById('name').value.trim(),
        genericName: document.getElementById('genericName').value.trim(),
        medicineType: document.getElementById('medicineType').value,
        strength: document.getElementById('strength').value.trim(),
        dosage: document.getElementById('dose').value.trim(),
        unit: document.getElementById('unit').value.trim(),
        time: reminderTimes[0],
        reminderTimes: [...new Set(reminderTimes)],
        frequency: selectedFrequency,
        intervalHours: Number(document.getElementById('intervalHours')?.value) || null,
        daysOfWeek: selectedDays,
        daysOfMonth: (document.getElementById('daysOfMonth')?.value || '').split(',').map(Number).filter(day => day >= 1 && day <= 31),
        customSchedule,
        meal: selectedInstruction,
        customInstructions: document.getElementById('customInstructions').value.trim(),
        startDate: document.getElementById('start').value,
        endDate: document.getElementById('end').value || null,
        currentStock: Number(document.getElementById('currentStock').value),
        initialStock: Number(document.getElementById('currentStock').value),
        quantityPerDose: Number(document.getElementById('quantityPerDose').value),
        refillQuantity: Number(document.getElementById('refillQuantity').value),
        lowStockThreshold: Number(document.getElementById('lowStockThreshold').value),
        gracePeriodMinutes: Number(document.getElementById('gracePeriodMinutes').value),
        snoozeIntervals: document.getElementById('snoozeIntervals').value.split(',').map(Number).filter(value => value > 0),
        userId: user ? (user.uid || user.id || user._id) : undefined
    };

    const result = await addMedicine(data);
    if (result?.success) {
        showToast('Medicine added successfully', 'success');
        setTimeout(() => { window.location.href = 'dashboard.html'; }, 700);
    } else {
        showToast(result?.message || 'Error adding medicine', 'error');
    }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAddMedicinePage);
else initAddMedicinePage();

async function loadMedicines() {
    const user = window.OfflineStore ? window.OfflineStore.getUser() : JSON.parse(localStorage.getItem('user') || 'null');
    const medicines = await getMedicines(user ? (user.uid || user.id || user._id) : undefined);
    const container = document.getElementById('medicineList');
    if (!container) return;
    container.innerHTML = '';
    if (!medicines || medicines.length === 0) {
        container.innerHTML = '<p>No medicines added</p>';
        return;
    }
    medicines.forEach(med => {
        const medId = med._id || med.id;
        container.innerHTML += `<div class="p-4 border rounded-xl mb-3 bg-white shadow-sm"><h3 class="text-lg font-semibold">${escapeHtml(med.name)}</h3><p>Dosage: ${escapeHtml(med.dosage)}</p><p>Time: ${med.time}</p><button onclick="removeMedicine('${medId}')" class="mt-2 bg-red-500 text-white px-3 py-1 rounded">Delete</button></div>`;
    });
}

async function removeMedicine(id) {
    if (!confirm('Delete this medicine?')) return;
    const deleted = await deleteMedicine(id);
    if (deleted?.success) showToast('Medicine deleted', 'success');
    loadMedicines();
}

async function editMedicine(id, updates) {
    const res = await updateMedicine(id, updates);
    if (res?.success) {
        showToast('Medicine updated successfully', 'success');
        loadMedicines();
    } else {
        showToast(res?.message || 'Error updating medicine', 'error');
    }
    return res;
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
