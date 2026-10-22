import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import app from '../server.js';
import { connectDB } from '../config/db.js';
import mongoose from 'mongoose';

let server;
let baseUrl;
let adminToken = '';
let reviewerToken = '';
let auditorToken = '';

function makeRequest(path, method = 'GET', data = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const reqHeaders = {
      'Content-Type': 'application/json',
      ...headers
    };

    const req = http.request(url, { method, headers: reqHeaders }, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(body || '{}');
          resolve({ status: res.statusCode, data: json });
        } catch (e) {
          resolve({ status: res.statusCode, raw: body });
        }
      });
    });

    req.on('error', reject);
    if (data) {
      req.write(typeof data === 'string' ? data : JSON.stringify(data));
    }
    req.end();
  });
}


test.before(async () => {
  await connectDB();
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const port = server.address().port;
      baseUrl = `http://localhost:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    server.close();
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
});

test('1. System Health Check Endpoint', async () => {
  const res = await makeRequest('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'online');
  assert.ok(res.data.database);
});

test('2. Authentication Flow & Role Tokens', async () => {
  // Invalid login
  const failRes = await makeRequest('/api/auth/login', 'POST', {
    identifier: 'admin',
    password: 'WrongPassword'
  });
  assert.equal(failRes.status, 401);

  // Admin login
  const adminRes = await makeRequest('/api/auth/login', 'POST', {
    identifier: 'admin',
    password: 'Admin@123'
  });
  assert.equal(adminRes.status, 200);
  assert.ok(adminRes.data.token);
  assert.equal(adminRes.data.user.role, 'super_admin');
  adminToken = adminRes.data.token;

  // Reviewer login
  const reviewerRes = await makeRequest('/api/auth/login', 'POST', {
    identifier: 'reviewer',
    password: 'Review@123'
  });
  assert.equal(reviewerRes.status, 200);
  assert.equal(reviewerRes.data.user.role, 'reviewing_admin');
  reviewerToken = reviewerRes.data.token;

  // Auditor login
  const auditorRes = await makeRequest('/api/auth/login', 'POST', {
    identifier: 'auditor',
    password: 'Audit@123'
  });
  assert.equal(auditorRes.status, 200);
  assert.equal(auditorRes.data.user.role, 'auditor');
  auditorToken = auditorRes.data.token;
});

test('3. RBAC Guard Enforcement', async () => {
  // Unauthorized request without token
  const unauthRes = await makeRequest('/api/auth/users');
  assert.equal(unauthRes.status, 401);

  // Auditor attempting to access Super Admin users list
  const auditorForbidden = await makeRequest('/api/auth/users', 'GET', null, {
    Authorization: `Bearer ${auditorToken}`
  });
  assert.equal(auditorForbidden.status, 403);

  // Super Admin accessing users list
  const adminAccess = await makeRequest('/api/auth/users', 'GET', null, {
    Authorization: `Bearer ${adminToken}`
  });
  assert.equal(adminAccess.status, 200);
  assert.ok(Array.isArray(adminAccess.data.users));
});

test('4. Challan Ingestion & Low-Confidence Manual Queue Routing', async () => {
  // Ingest low-confidence / unreadable case
  const lowConfRes = await makeRequest('/api/challans/ingest', 'POST', {
    violationType: 'NO_HELMET',
    plate: 'UNREADABLE',
    ocrConfidence: 0.15,
    detectionConfidence: 0.75,
    headProofUrl: '/evidence/snapshots/test_head.jpg',
    plateCropUrl: '/evidence/plate_crops/test_plate.jpg',
    source: 'Test Video Stream'
  });

  assert.equal(lowConfRes.status, 201);
  const createdChallan = lowConfRes.data.challan;
  assert.equal(createdChallan.status, 'MANUAL_VERIFICATION_REQUIRED');
  assert.equal(createdChallan.requiresManualVerification, true);

  // Check that it shows up in manual verification queue
  const queueRes = await makeRequest('/api/challans/manual-queue', 'GET', null, {
    Authorization: `Bearer ${reviewerToken}`
  });
  assert.equal(queueRes.status, 200);
  assert.ok(queueRes.data.total >= 1);
});

test('5. Plate Correction & Human-in-the-Loop Review', async () => {
  // Create a pending review case
  const ingestRes = await makeRequest('/api/challans/ingest', 'POST', {
    violationType: 'TRIPLE_RIDING',
    plate: 'MP04ZD7116',
    ocrConfidence: 0.85,
    detectionConfidence: 0.80,
    source: 'Test Stream'
  });
  assert.equal(ingestRes.status, 201);
  const caseId = ingestRes.data.challan.challanId;

  // Reviewer corrects plate with explanation
  const correctRes = await makeRequest(`/api/challans/${caseId}/correct-plate`, 'POST', {
    correctedPlate: 'MP04ZD9999',
    reason: 'Camera angle distorted 9 into 7; high-res plate crop confirms 9999.'
  }, {
    Authorization: `Bearer ${reviewerToken}`
  });

  assert.equal(correctRes.status, 200);
  assert.equal(correctRes.data.challan.verifiedPlate, 'MP04ZD9999');
  assert.equal(correctRes.data.challan.detectedPlate, 'MP04ZD7116'); // Original preserved!
  assert.equal(correctRes.data.challan.correctionHistory.length, 1);
  assert.equal(correctRes.data.challan.correctionHistory[0].originalPlate, 'MP04ZD7116');

  // Verify approval works
  const approveRes = await makeRequest(`/api/challans/${caseId}/approve`, 'POST', {
    reason: 'Verified and approved.'
  }, {
    Authorization: `Bearer ${reviewerToken}`
  });
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.data.challan.status, 'APPROVED');

  // Verify Auditor cannot void or reject an approved record
  const auditorVoid = await makeRequest(`/api/challans/${caseId}/void`, 'POST', {
    reason: 'Attempted auditor void.'
  }, {
    Authorization: `Bearer ${auditorToken}`
  });
  assert.equal(auditorVoid.status, 403);

  // Super Admin can void with mandatory reason
  const adminVoid = await makeRequest(`/api/challans/${caseId}/void`, 'POST', {
    reason: 'Vehicle owner proved emergency medical transit exemption.'
  }, {
    Authorization: `Bearer ${adminToken}`
  });
  assert.equal(adminVoid.status, 200);
  assert.equal(adminVoid.data.challan.status, 'VOIDED');
});

test('6. Rejection Reason Mandatory Enforcement', async () => {
  const ingestRes = await makeRequest('/api/challans/ingest', 'POST', {
    violationType: 'NO_HELMET',
    plate: 'DL01AB1234',
    ocrConfidence: 0.80,
    detectionConfidence: 0.70
  });
  const caseId = ingestRes.data.challan.challanId;

  // Rejection without reason fails
  const noReasonRes = await makeRequest(`/api/challans/${caseId}/reject`, 'POST', {
    reason: 'bad' // too short (< 5 chars)
  }, {
    Authorization: `Bearer ${reviewerToken}`
  });
  assert.equal(noReasonRes.status, 400);

  // Rejection with reason succeeds
  const validRejectRes = await makeRequest(`/api/challans/${caseId}/reject`, 'POST', {
    reason: 'False positive; rider is wearing certified low-profile helmet.'
  }, {
    Authorization: `Bearer ${reviewerToken}`
  });
  assert.equal(validRejectRes.status, 200);
  assert.equal(validRejectRes.data.challan.status, 'REJECTED');
});

test('7. Immutable Audit Trail Logging', async () => {
  const auditRes = await makeRequest('/api/audit', 'GET', null, {
    Authorization: `Bearer ${auditorToken}`
  });
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.data.total >= 1);
  const actions = auditRes.data.logs.map(l => l.action);
  assert.ok(actions.includes('USER_LOGIN'));
});

test('8. Real Aggregated Analytics Data', async () => {
  const summaryRes = await makeRequest('/api/analytics/dashboard-summary', 'GET', null, {
    Authorization: `Bearer ${reviewerToken}`
  });
  assert.equal(summaryRes.status, 200);
  assert.ok(typeof summaryRes.data.summary.totalDetected === 'number');
  assert.ok(typeof summaryRes.data.summary.approvedCount === 'number');
  assert.ok(Array.isArray(summaryRes.data.reviewOutcomes));
  assert.ok(Array.isArray(summaryRes.data.dailyTrends));
});

test('9. CSV Export of Approved Register', async () => {
  const csvRes = await makeRequest('/api/challans/export/csv', 'GET', null, {
    Authorization: `Bearer ${reviewerToken}`
  });
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.raw.includes('Challan_ID,Verified_Plate'));
});
