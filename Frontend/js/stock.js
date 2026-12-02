// MedCam Interactive Inventory & Stock Management Engine (PDF Section 16)
async function loadStock() {
    const container = document.getElementById('stockList');
    if (!container) return;

    container.innerHTML = `<p class="text-slate-400 text-sm text-center py-4">Loading inventory...</p>`;

    const user = window.OfflineStore ? window.OfflineStore.getUser() : JSON.parse(localStorage.getItem('user') || 'null');
    const selectedPatient = JSON.parse(localStorage.getItem('selectedPatient') || 'null');
    const userRole = user?.role || localStorage.getItem('userRole');
    const userId = (userRole === 'caretaker' && selectedPatient && selectedPatient.id) ? selectedPatient.id : (user ? (user.uid || user.id || user._id) : undefined);

    const medicines = await getMedicines(userId);

    if (!medicines || medicines.length === 0) {
        container.innerHTML = `<p class="text-slate-400 text-sm text-center py-4">No active medications added yet.</p>`;
        return;
    }

    const itemsHtml = medicines.map(med => {
        const medId = med._id || med.id;
        const initial = (med.initialStock && med.initialStock > 0) ? med.initialStock : 30;
        const current = (med.currentStock !== undefined) ? med.currentStock : initial;
        const stockPercent = Math.min(100, Math.round((current / initial) * 100));
        const isLow = current <= 3 || stockPercent < 20;

        return `
            <div class="rounded-xl shadow-sm border bg-white dark:bg-slate-900 p-4 mb-4 ${isLow ? 'border-amber-500' : 'border-slate-200'}">
                <div class="flex justify-between items-center">
                    <div>
                        <p class="text-lg font-bold">${escapeHtml(med.name)}</p>
                        <p class="text-xs text-slate-500">${escapeHtml(med.dosage)} • Time: ${med.time || "09:00"}</p>
                        <p class="text-[12px] font-bold ${isLow ? 'text-amber-500' : 'text-slate-400'} mt-1">
                            ${current} dose(s) remaining ${isLow ? '⚠️ LOW STOCK' : ''}
                        </p>
                    </div>
                    <div class="flex flex-col items-end gap-2">
                        <span class="text-sm font-bold ${isLow ? 'text-red-600' : 'text-emerald-600'}">
                            ${stockPercent}%
                        </span>
                        <button onclick="handleRefill('${medId}', '${escapeHtml(med.name)}')" class="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow-sm">
                            + Refill
                        </button>
                    </div>
                </div>
                <div class="mt-3">
                    <div class="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800">
                        <div class="h-full rounded-full transition-all duration-500 ${isLow ? 'bg-amber-500' : 'bg-primary'}" style="width: ${stockPercent}%;"></div>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    container.innerHTML = itemsHtml;
}

async function handleRefill(medId, medName) {
    const qty = prompt(`Refill stock for ${medName}:`, '30');
    if (qty && !isNaN(qty) && Number(qty) > 0) {
        const res = await refillMedicine(medId, Number(qty));
        if (res && res.success) {
            if (typeof showToast !== 'undefined') showToast(`Refilled ${qty} units for ${medName}!`, 'success');
            loadStock();
        }
    }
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

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadStock);
} else {
    loadStock();
}
