/**
 * UI Utilities for MEDCAM
 * Global UI elements like toast notifications
 */

// Show modern toast notification instead of basic browser alert
function showToast(message, type = 'info') {
    // Check if toast container exists, if not create it
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.className = 'fixed top-4 left-1/2 -translate-x-1/2 z-[100] flex flex-col gap-2 pointer-events-none w-full max-w-sm px-4';
        document.body.appendChild(container);
    }

    // Set colors and icons based on type
    let bgColor = 'bg-slate-800';
    let icon = 'info';
    let iconColor = 'text-blue-400';

    if (type === 'success') {
        bgColor = 'bg-emerald-900';
        icon = 'check_circle';
        iconColor = 'text-emerald-400';
    } else if (type === 'error') {
        bgColor = 'bg-red-900';
        icon = 'error';
        iconColor = 'text-red-400';
    } else if (type === 'warning') {
        bgColor = 'bg-amber-900';
        icon = 'warning';
        iconColor = 'text-amber-400';
    }

    // Create toast element
    const toast = document.createElement('div');
    toast.className = `${bgColor} text-white px-4 py-3 rounded-xl shadow-lg border border-white/10 flex items-center gap-3 transform transition-all duration-300 translate-y-[-100%] opacity-0`;
    
    toast.innerHTML = `
        <span class="material-symbols-outlined ${iconColor}">${icon}</span>
        <p class="text-sm font-medium flex-1">${message}</p>
    `;

    // Add to container
    container.appendChild(toast);

    // Animate in
    setTimeout(() => {
        toast.classList.remove('translate-y-[-100%]', 'opacity-0');
        toast.classList.add('translate-y-0', 'opacity-100');
    }, 10);

    // Remove after 3 seconds
    setTimeout(() => {
        toast.classList.remove('translate-y-0', 'opacity-100');
        toast.classList.add('translate-y-[-100%]', 'opacity-0');
        
        // Remove from DOM after animation finishes
        setTimeout(() => {
            if (toast.parentNode === container) {
                container.removeChild(toast);
            }
        }, 300);
    }, 3000);
}
