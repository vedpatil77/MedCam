// MedCam Authentic Adherence & Reports Engine (PDF Section 18)
const periodConfig = {
    weekly: { label: 'Weekly', days: 7 },
    monthly: { label: 'Monthly', days: 30 },
    yearly: { label: 'Yearly', days: 365 }
};

let currentPeriod = 'weekly';

function formatPercent(value) {
    return `${Math.round(value)}%`;
}

function formatChange(value) {
    const sign = value >= 0 ? '+' : '';
    return `${sign}${value.toFixed(1)}%`;
}

function getPeriodRange(period) {
    const now = new Date();
    const days = periodConfig[period]?.days ?? 7;

    const end = new Date(now);
    end.setHours(23, 59, 59, 999);

    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (days - 1));

    return { start, end };
}

function setActivePeriod(period) {
    currentPeriod = period;

    const buttons = {
        weekly: document.getElementById('periodWeekly'),
        monthly: document.getElementById('periodMonthly'),
        yearly: document.getElementById('periodYearly')
    };

    Object.entries(buttons).forEach(([key, btn]) => {
        if (!btn) return;
        const active = key === period;
        btn.classList.toggle('bg-white', active);
        btn.classList.toggle('dark:bg-slate-700', active);
        btn.classList.toggle('text-primary', active);
        btn.classList.toggle('text-slate-500', !active);
        btn.classList.toggle('font-bold', active);
    });

    loadReports();
}

async function loadReports() {
    const periodMeta = periodConfig[currentPeriod] || periodConfig.weekly;
    const periodTitle = document.getElementById('periodTitle');
    const graphTitle = document.getElementById('periodGraphTitle');

    if (periodTitle) periodTitle.innerText = `${periodMeta.label} Adherence Rate`;
    if (graphTitle) graphTitle.innerText = `${periodMeta.label} Performance`;

    const user = window.OfflineStore ? window.OfflineStore.getUser() : JSON.parse(localStorage.getItem('user') || 'null');
    const userId = user ? (user.uid || user.id || user._id) : undefined;

    // Fetch authentic MedicationDose records from backend API (PDF Section 18)
    const doseRes = await getMedicationDoses(userId);
    const doses = (doseRes && doseRes.doses) ? doseRes.doses : [];
    const adherence = (doseRes && doseRes.adherence) ? doseRes.adherence : null;

    const { start, end } = getPeriodRange(currentPeriod);

    // Filter doses within period range
    const periodDoses = doses.filter(d => {
        const sched = new Date(d.scheduledAt);
        return sched >= start && sched <= end;
    });

    const scheduled = periodDoses.length;
    const taken = periodDoses.filter(d => d.status === 'TAKEN').length;
    const missed = periodDoses.filter(d => d.status === 'MISSED').length;
    const skipped = periodDoses.filter(d => d.status === 'SKIPPED').length;
    const adherenceRate = scheduled > 0 ? Math.round((taken / scheduled) * 100) : 100;

    const adherenceEl = document.getElementById('adherenceRate');
    const adherenceChangeEl = document.getElementById('adherenceChange');
    const takenEl = document.getElementById('takenDoses');
    const scheduledEl = document.getElementById('scheduledDoses');
    const missedEl = document.getElementById('missedDoses');
    const avgDelayEl = document.getElementById('avgDelayMins');

    if (adherenceEl) adherenceEl.innerText = formatPercent(adherenceRate);
    if (adherenceChangeEl) adherenceChangeEl.innerText = formatChange(adherenceRate - 80);
    if (takenEl) takenEl.innerText = taken;
    if (scheduledEl) scheduledEl.innerText = `Scheduled: ${scheduled}`;
    if (missedEl) missedEl.innerText = missed;
    if (avgDelayEl && adherence) avgDelayEl.innerText = `${adherence.avgDelayMinutes} mins avg delay`;

    renderPerformanceChart(periodDoses, start, end);
}

function renderPerformanceChart(doses, start, end) {
    const container = document.getElementById('performanceBars');
    if (!container) return;

    container.innerHTML = '';

    const daysMap = {};
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const dateKey = d.toISOString().split('T')[0];
        daysMap[dateKey] = { taken: 0, total: 0, label: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }) };
    }

    doses.forEach(d => {
        const dateKey = new Date(d.scheduledAt).toISOString().split('T')[0];
        if (daysMap[dateKey]) {
            daysMap[dateKey].total += 1;
            if (d.status === 'TAKEN') daysMap[dateKey].taken += 1;
        }
    });

    Object.values(daysMap).forEach(dayData => {
        const takenPercent = dayData.total === 0 ? 0 : Math.round((dayData.taken / dayData.total) * 100);
        const missedPercent = dayData.total === 0 ? 0 : 100 - takenPercent;

        container.innerHTML += `
            <div class="flex flex-col items-center w-10">
                <div class="relative w-full rounded-xl bg-primary/20 overflow-hidden h-32">
                    <div class="absolute left-0 right-0 bottom-0 bg-emerald-500" style="height: ${takenPercent}%;"></div>
                    <div class="absolute left-0 right-0 bg-red-400" style="bottom: ${takenPercent}%; height: ${missedPercent}%;"></div>
                </div>
                <div class="text-[10px] text-slate-500 mt-1 text-center">${dayData.label}</div>
                <div class="text-[10px] text-slate-400 font-bold">${dayData.taken}/${dayData.total}</div>
            </div>
        `;
    });
}

function initReports() {
    const weeklyBtn = document.getElementById('periodWeekly');
    const monthlyBtn = document.getElementById('periodMonthly');
    const yearlyBtn = document.getElementById('periodYearly');

    if (weeklyBtn) weeklyBtn.addEventListener('click', () => setActivePeriod('weekly'));
    if (monthlyBtn) monthlyBtn.addEventListener('click', () => setActivePeriod('monthly'));
    if (yearlyBtn) yearlyBtn.addEventListener('click', () => setActivePeriod('yearly'));

    setActivePeriod(currentPeriod);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initReports);
} else {
    initReports();
}
