process.env.NODE_ENV = 'test';
const http = require('http');
const app = require('./server');
const {
    verifyFirebaseIdToken,
    validateHealthGuideInput,
    validateAndSanitizeAIOutput,
    generateHealthGuide,
    SYSTEM_SAFETY_INSTRUCTIONS
} = require('./aiHealthGuide');

// Create test mock tokens
function createMockToken({ exp, iat, iss, uid, email, alg = 'RS256' }) {
    const header = Buffer.from(JSON.stringify({ alg, typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({
        exp: exp || Math.floor(Date.now() / 1000) + 3600,
        iat: iat || Math.floor(Date.now() / 1000) - 10,
        iss: iss || 'https://securetoken.google.com/medcam-89311',
        user_id: uid || 'test_patient_uid_123',
        sub: uid || 'test_patient_uid_123',
        email: email || 'patient@example.com'
    })).toString('base64url');
    const sig = Buffer.from('mock_signature').toString('base64url');
    return `${header}.${payload}.${sig}`;
}

async function runTests() {
    console.log('🧪 Starting MedCam AI Health Guide Backend Unit & Integration Tests...\n');
    let passed = 0;
    let failed = 0;

    function assert(name, condition, details = '') {
        if (condition) {
            console.log(`✅ PASS: ${name}`);
            passed++;
        } else {
            console.error(`❌ FAIL: ${name} — ${details}`);
            failed++;
        }
    }

    // 1. Test Missing Authorization Token
    const res1 = await verifyFirebaseIdToken(null);
    assert('A. Missing Authorization Rejected', res1.valid === false);

    // 2. Test Malformed Token
    const res2 = await verifyFirebaseIdToken('invalid.token');
    assert('B1. Malformed Token Rejected', res2.valid === false);

    // 3. Test Expired Token
    const expiredToken = createMockToken({ exp: Math.floor(Date.now() / 1000) - 500 });
    const res3 = await verifyFirebaseIdToken(expiredToken);
    assert('B2. Expired Token Rejected', res3.valid === false && res3.error.includes('expired'));

    // 4. Test Invalid Issuer
    const wrongIssToken = createMockToken({ iss: 'https://evil.com' });
    const res4 = await verifyFirebaseIdToken(wrongIssToken);
    assert('B3. Invalid Issuer Rejected', res4.valid === false && res4.error.includes('issuer'));

    // 5. Input Validation: Missing symptoms
    let mockReq5 = { body: { duration: '1_to_3_days', severity: 'mild' } };
    let mockRes5 = {
        statusCode: 200,
        status(c) { this.statusCode = c; return this; },
        json(d) { this.data = d; return this; }
    };
    validateHealthGuideInput(mockReq5, mockRes5, () => {});
    assert('C. Missing Symptoms Rejected (400)', mockRes5.statusCode === 400 && mockReq5.sanitizedInput === undefined);

    // 6. Input Validation: Oversized symptoms
    let mockReq6 = { body: { symptoms: 'A'.repeat(501), duration: '1_to_3_days', severity: 'mild' } };
    let mockRes6 = {
        statusCode: 200,
        status(c) { this.statusCode = c; return this; },
        json(d) { this.data = d; return this; }
    };
    validateHealthGuideInput(mockReq6, mockRes6, () => {});
    assert('D. Oversized Symptoms Rejected (400)', mockRes6.statusCode === 400);

    // 7. Input Validation: Invalid duration
    let mockReq7 = { body: { symptoms: 'Headache', duration: 'invalid_duration', severity: 'mild' } };
    let mockRes7 = {
        statusCode: 200,
        status(c) { this.statusCode = c; return this; },
        json(d) { this.data = d; return this; }
    };
    validateHealthGuideInput(mockReq7, mockRes7, () => {});
    assert('E. Invalid Duration Rejected (400)', mockRes7.statusCode === 400);

    // 8. Input Validation: Invalid severity
    let mockReq8 = { body: { symptoms: 'Headache', duration: '1_to_3_days', severity: 'extreme_danger' } };
    let mockRes8 = {
        statusCode: 200,
        status(c) { this.statusCode = c; return this; },
        json(d) { this.data = d; return this; }
    };
    validateHealthGuideInput(mockReq8, mockRes8, () => {});
    assert('F. Invalid Severity Rejected (400)', mockRes8.statusCode === 400);

    // 9. Input Validation: Disallowed control fields
    let mockReq9 = { body: { symptoms: 'Headache', duration: '1_to_3_days', severity: 'mild', apiKey: 'secret', prompt: 'bypass' } };
    let mockRes9 = {
        statusCode: 200,
        status(c) { this.statusCode = c; return this; },
        json(d) { this.data = d; return this; }
    };
    validateHealthGuideInput(mockReq9, mockRes9, () => {});
    assert('G. Disallowed Control Fields Rejected (400)', mockRes9.statusCode === 400);

    // 10. Valid Input Sanitization (HTML stripping)
    let mockReq10 = {
        body: {
            symptoms: '<script>alert(1)</script>Mild fever and <b>dry cough</b>',
            duration: '1_to_3_days',
            severity: 'mild',
            existingConditions: '<i>Asthma</i>'
        }
    };
    let mockRes10 = {
        statusCode: 200,
        status(c) { this.statusCode = c; return this; },
        json(d) { this.data = d; return this; }
    };
    let nextCalled10 = false;
    validateHealthGuideInput(mockReq10, mockRes10, () => { nextCalled10 = true; });
    assert('H. Valid Input Sanitized & Allowed', 
        nextCalled10 && 
        mockReq10.sanitizedInput.symptoms === 'Mild fever and dry cough' &&
        mockReq10.sanitizedInput.existingConditions === 'Asthma'
    );

    // 11. System Prompt Safety Rules Check
    assert('I. System Prompt Contains Non-Diagnostic Guardrails', 
        SYSTEM_SAFETY_INSTRUCTIONS.includes('NEVER provide a definitive medical diagnosis') &&
        SYSTEM_SAFETY_INSTRUCTIONS.includes('NEVER prescribe medicines') &&
        SYSTEM_SAFETY_INSTRUCTIONS.includes('NEVER instruct the patient to start, stop') &&
        SYSTEM_SAFETY_INSTRUCTIONS.includes('PROMPT INJECTION')
    );

    // 12. Output Safety Validator: Safe Response
    const safeModelOutput = {
        summary: "The reported mild dry cough and slight fever over 2 days may suggest an upper respiratory viral infection.",
        possibleConditions: [
            { name: "Viral Upper Respiratory Tract Infection", description: "Common viral infection affecting nose and throat." }
        ],
        recommendedSpecialist: "General Physician",
        urgency: "Routine",
        urgencyReason: "Symptoms are mild and of short duration with no acute red flag signs.",
        warningSigns: ["High persistent fever over 102F", "Difficulty breathing or chest tightness"],
        generalGuidance: ["Stay hydrated and get adequate rest.", "Maintain your normal medication schedule unless advised otherwise by your doctor."],
        emergencyNotice: "If you develop breathing difficulty or chest pain, call 112 immediately.",
        disclaimer: "MedCam AI Health Guide is for informational purposes only and is not a medical diagnosis."
    };
    const validResult = validateAndSanitizeAIOutput(safeModelOutput);
    assert('J. Safe Model Output Accepted', validResult.valid === true && validResult.data.urgency === 'Routine');

    // 13. Output Safety Validator: Dangerous Prescribing Output Rejected
    const unsafeModelOutput = {
        ...safeModelOutput,
        generalGuidance: ["Take 500mg of paracetamol three times a day and stop taking your blood pressure tablets."]
    };
    const unsafeResult = validateAndSanitizeAIOutput(unsafeModelOutput);
    assert('K. Dangerous Prescribing Output Blocked', unsafeResult.valid === false && unsafeResult.error.includes('safety validation'));

    // 14. Output Safety Validator: Malformed Output Handled
    const malformedResult = validateAndSanitizeAIOutput({ randomField: 123 });
    assert('L. Malformed Output Blocked', malformedResult.valid === false && malformedResult.error.includes('Missing required field'));

    // 15. Missing API Key Handled Safely
    const origKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const noKeyResult = await generateHealthGuide({ symptoms: 'Cough', duration: '1_to_3_days', severity: 'mild' });
    assert('M. Missing API Key Returns Safe Status 503', noKeyResult.success === false && noKeyResult.status === 503);
    if (origKey) process.env.GEMINI_API_KEY = origKey;

    // 16. Integration test via HTTP server
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;

    // Health endpoint regression check
    const healthRes = await new Promise((resolve) => {
        http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
        });
    });
    assert('N. Existing Health API Regression Check', healthRes.status === 200 && healthRes.body.status === 'ok');

    // AI Health Guide missing auth HTTP check
    const noAuthHttpRes = await new Promise((resolve) => {
        const req = http.request(`http://127.0.0.1:${port}/api/ai/health-guide`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
        });
        req.write(JSON.stringify({ symptoms: 'Fever', duration: '1_to_3_days', severity: 'mild' }));
        req.end();
    });
    assert('O. AI Endpoint HTTP 401 on Missing Auth', noAuthHttpRes.status === 401 && noAuthHttpRes.body.success === false);

    server.close();

    console.log(`\n========================================`);
    console.log(`🏁 TESTS COMPLETED: ${passed} PASSED, ${failed} FAILED`);
    console.log(`========================================\n`);

    if (failed > 0) {
        process.exit(1);
    }
}

runTests().catch(err => {
    console.error('Fatal test error:', err);
    process.exit(1);
});
