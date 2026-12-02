/**
 * MedCam - AI Health Guide Client Service
 * Communicates with backend /api/ai/health-guide via authenticated Firebase ID-token.
 * Does NOT transmit PII, user IDs, emails, contact numbers, or tokens in body.
 */

const HealthGuideService = {
    ALLOWED_DURATIONS: [
        'less_than_day',
        '1_to_3_days',
        '4_to_7_days',
        '1_to_2_weeks',
        'more_than_2_weeks',
        'chronic'
    ],

    ALLOWED_SEVERITIES: [
        'mild',
        'moderate',
        'severe',
        'critical'
    ],

    /**
     * Client-side validation helper
     */
    validateInput(data) {
        if (!data || typeof data !== 'object') {
            return { valid: false, error: 'Please fill out the symptom details.' };
        }

        const symptoms = (data.symptoms || '').trim();
        if (!symptoms) {
            return { valid: false, error: 'Please describe the symptoms you are experiencing.' };
        }
        if (symptoms.length < 3) {
            return { valid: false, error: 'Symptom description must be at least 3 characters long.' };
        }
        if (symptoms.length > 500) {
            return { valid: false, error: 'Symptom description exceeds the maximum length of 500 characters.' };
        }

        const duration = (data.duration || '').trim();
        if (!this.ALLOWED_DURATIONS.includes(duration)) {
            return { valid: false, error: 'Please select a valid symptom duration.' };
        }

        const severity = (data.severity || '').trim();
        if (!this.ALLOWED_SEVERITIES.includes(severity)) {
            return { valid: false, error: 'Please select a valid symptom severity level.' };
        }

        const existingConditions = (data.existingConditions || '').trim();
        if (existingConditions && existingConditions.length > 300) {
            return { valid: false, error: 'Existing conditions text exceeds maximum length of 300 characters.' };
        }

        return {
            valid: true,
            sanitized: {
                symptoms,
                duration,
                severity,
                existingConditions
            }
        };
    },

    /**
     * Submit symptom analysis request to the backend proxy
     */
    async analyzeSymptoms(inputData) {
        // Step 1: Client Validation
        const validation = this.validateInput(inputData);
        if (!validation.valid) {
            return { success: false, error: validation.error };
        }

        // Step 2: Ensure User is Authenticated
        const auth = window.FirebaseAuth || (window.FirebaseAuthService && window.FirebaseAuthService.auth);
        const currentUser = auth ? auth.currentUser : null;
        if (!currentUser) {
            return {
                success: false,
                error: 'Your session has expired or you are not signed in. Please sign in again.'
            };
        }

        // Step 3: Acquire Fresh Firebase ID Token
        let token = null;
        try {
            token = await currentUser.getIdToken(false);
        } catch (tokenErr) {
            console.warn('[HealthGuideService] Failed to acquire ID token:', tokenErr);
            return {
                success: false,
                error: 'Unable to verify session authentication. Please sign in again.'
            };
        }

        if (!token) {
            return {
                success: false,
                error: 'Your session has expired. Please sign in again.'
            };
        }

        // Step 4: Dispatch POST to Backend Endpoint
        try {
            const response = await fetch('/api/ai/health-guide', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    symptoms: validation.sanitized.symptoms,
                    duration: validation.sanitized.duration,
                    severity: validation.sanitized.severity,
                    existingConditions: validation.sanitized.existingConditions
                })
            });

            let responseData = null;
            try {
                responseData = await response.json();
            } catch (jsonErr) {
                responseData = null;
            }

            if (!response.ok) {
                if (response.status === 401) {
                    return { success: false, error: 'Your session has expired. Please sign in again.' };
                }
                if (response.status === 400) {
                    return { success: false, error: responseData?.error || 'Please check the information you entered.' };
                }
                if (response.status === 429) {
                    return { success: false, error: 'Too many requests. Please wait a moment and try again.' };
                }
                if (response.status === 503) {
                    return { success: false, error: 'AI Health Guide is temporarily unavailable.' };
                }
                if (response.status === 504) {
                    return { success: false, error: 'The analysis took too long. Please try again.' };
                }

                return {
                    success: false,
                    error: responseData?.error || 'Unable to complete health guidance analysis. Please try again later.'
                };
            }

            if (responseData && responseData.success && responseData.data) {
                return {
                    success: true,
                    data: responseData.data
                };
            }

            return {
                success: false,
                error: responseData?.error || 'AI Health Guide received an invalid response format. Please consult a doctor.'
            };
        } catch (networkErr) {
            console.warn('[HealthGuideService] Network error during analysis:', networkErr);
            return {
                success: false,
                error: 'Unable to reach the Health Guide right now. Please check your connection.'
            };
        }
    }
};

// Expose globally on window
if (typeof window !== 'undefined') {
    window.HealthGuideService = HealthGuideService;
}
