async function addPatient(e){
    if(e) e.preventDefault();

    const email = document.getElementById('patientEmail')?.value?.trim();

    if(!email){
        showToast('Please enter patient email', 'warning');
        return;
    }

    const user = JSON.parse(localStorage.getItem('user') || 'null');
    if(!user || user.role !== 'caretaker'){
        showToast('Only caretakers can link patients.', 'error');
        return;
    }

    const result = await linkPatient(email, user.id || user.uid);

    if(result && result.success){
        showToast(result.message || 'Patient linked successfully', 'success');
        const formEl = document.getElementById('addPatientForm');
        if (formEl) formEl.reset();

        const p = result.patient || result.user;
        if(p){
            // Auto-select the newly linked patient
            localStorage.setItem('selectedPatient', JSON.stringify({
                id: p.id || p.uid,
                name: p.name,
                email: p.email
            }));
        }

        setTimeout(() => {
            window.location.href = 'dashboard.html';
        }, 1000);
    } else {
        showToast(result?.message || 'Failed to link patient', 'error');
    }
}

function ensureCaretaker(){
    const user = JSON.parse(localStorage.getItem('user') || 'null');
    const role = user?.role || localStorage.getItem('userRole');

    if(role !== 'caretaker'){
        showToast('Access denied: caretaker only', 'error');
        setTimeout(() => {
            window.location.href = 'dashboard.html';
        }, 1000);
        return;
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        ensureCaretaker();
        const form = document.getElementById('addPatientForm');
        if(form) form.addEventListener('submit', addPatient);
    });
} else {
    ensureCaretaker();
    const form = document.getElementById('addPatientForm');
    if(form) form.addEventListener('submit', addPatient);
}
