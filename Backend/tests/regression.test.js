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
          resolve({ status: res.statusCode, data: json, headers: res.headers });
        } catch (e) {
          resolve({ status: res.statusCode, raw: body, headers: res.headers });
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

  // Acquire tokens
  const adminRes = await makeRequest('/api/auth/login', 'POST', { identifier: 'admin', password: 'Admin@123' });
  adminToken = adminRes.data.token;

  const revRes = await makeRequest('/api/auth/login', 'POST', { identifier: 'reviewer', password: 'Review@123' });
  reviewerToken = revRes.data.token;

  const audRes = await makeRequest('/api/auth/login', 'POST', { identifier: 'auditor', password: 'Audit@123' });
  auditorToken = audRes.data.token;
});

test.after(async () => {
  if (server) server.close();
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test('REG-1: Invalid and Missing Request Field Validations', async () => {
  // Ingest without violationType
  const badIngest = await makeRequest('/api/challans/ingest', 'POST', {
    plate: 'KA01AB1234'
  });
  assert.equal(badIngest.status, 400);
  assert.equal(badIngest.data.success, false);

  // Rejection with empty reason
  const badReject = await makeRequest('/api/challans/CH-NONEXISTENT/reject', 'POST', {
    reason: ''
  }, { Authorization: `Bearer ${reviewerToken}` });
  assert.equal(badReject.status, 400);

  // Plate correction with invalid/empty plate
  const badCorrect = await makeRequest('/api/challans/CH-NONEXISTENT/correct-plate', 'POST', {
    correctedPlate: '',
    reason: 'Valid substantive reason'
  }, { Authorization: `Bearer ${reviewerToken}` });
  assert.equal(badCorrect.status, 400);
});

test('REG-2: JWT Token Security - Expired, Forged, and Missing Tokens', async () => {
  // Missing token
  const noToken = await makeRequest('/api/challans');
  assert.equal(noToken.status, 401);

  // Malformed header
  const malformed = await makeRequest('/api/challans', 'GET', null, {
    Authorization: 'Basic 123456'
  });
  assert.equal(malformed.status, 401);

  // Forged signature
  const forged = await makeRequest('/api/challans', 'GET', null, {
    Authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.fake_signature'
  });
  assert.equal(forged.status, 401);
});

test('REG-3: Role Authorization - Auditor Restrictions & Privilege Boundaries', async () => {
  // Ingest a test case
  const ingest = await makeRequest('/api/challans/ingest', 'POST', {
    violationType: 'NO_HELMET',
    plate: 'UP16AB9876',
    ocrConfidence: 0.90,
    detectionConfidence: 0.85
  });
  assert.equal(ingest.status, 201);
  const caseId = ingest.data.challan.challanId;

  // 1. Auditor cannot approve
  const audApprove = await makeRequest(`/api/challans/${caseId}/approve`, 'POST', {
    reason: 'Auditor unauthorized approve attempt.'
  }, { Authorization: `Bearer ${auditorToken}` });
  assert.equal(audApprove.status, 403);

  // 2. Auditor cannot correct plate
  const audCorrect = await makeRequest(`/api/challans/${caseId}/correct-plate`, 'POST', {
    correctedPlate: 'UP16AB9999',
    reason: 'Auditor plate correction attempt.'
  }, { Authorization: `Bearer ${auditorToken}` });
  assert.equal(audCorrect.status, 403);

  // 3. Auditor cannot reject
  const audReject = await makeRequest(`/api/challans/${caseId}/reject`, 'POST', {
    reason: 'Auditor rejection attempt.'
  }, { Authorization: `Bearer ${auditorToken}` });
  assert.equal(audReject.status, 403);

  // 4. Reviewer cannot void an approved challan (Super Admin only)
  // First approve with reviewer
  const revApprove = await makeRequest(`/api/challans/${caseId}/approve`, 'POST', {
    reason: 'Reviewer legitimate approval.'
  }, { Authorization: `Bearer ${reviewerToken}` });
  assert.equal(revApprove.status, 200);

  // Now reviewer attempts to void
  const revVoid = await makeRequest(`/api/challans/${caseId}/void`, 'POST', {
    reason: 'Reviewer void attempt.'
  }, { Authorization: `Bearer ${reviewerToken}` });
  assert.equal(revVoid.status, 403);

  // Super Admin successfully voids with mandatory reason
  const adminVoid = await makeRequest(`/api/challans/${caseId}/void`, 'POST', {
    reason: 'Court order dismissal exemption documented.'
  }, { Authorization: `Bearer ${adminToken}` });
  assert.equal(adminVoid.status, 200);
  assert.equal(adminVoid.data.challan.status, 'VOIDED');
});

test('REG-4: Invalid State Transitions & Repeated Actions', async () => {
  // Create test case
  const ingest = await makeRequest('/api/challans/ingest', 'POST', {
    violationType: 'TRIPLE_RIDING',
    plate: 'HR26DQ5555',
    ocrConfidence: 0.88,
    detectionConfidence: 0.80
  });
  const caseId = ingest.data.challan.challanId;

  // Reject the case
  const reject = await makeRequest(`/api/challans/${caseId}/reject`, 'POST', {
    reason: 'Defective camera angle, impossible to ascertain third rider.'
  }, { Authorization: `Bearer ${reviewerToken}` });
  assert.equal(reject.status, 200);
  assert.equal(reject.data.challan.status, 'REJECTED');

  // Attempt to approve a REJECTED case (illegal transition)
  const illegalApprove = await makeRequest(`/api/challans/${caseId}/approve`, 'POST', {
    reason: 'Attempting to approve rejected record.'
  }, { Authorization: `Bearer ${reviewerToken}` });
  assert.equal(illegalApprove.status, 400);

  // Attempt to reject an already REJECTED case
  const repeatReject = await makeRequest(`/api/challans/${caseId}/reject`, 'POST', {
    reason: 'Second rejection attempt.'
  }, { Authorization: `Bearer ${reviewerToken}` });
  assert.equal(repeatReject.status, 400);
});

test('REG-5: Duplicate Violation Event Suppression', async () => {
  const uniquePlate = 'TS09UB' + Math.floor(1000 + Math.random() * 9000);

  // First ingestion
  const first = await makeRequest('/api/challans/ingest', 'POST', {
    violationType: 'NO_HELMET',
    plate: uniquePlate,
    ocrConfidence: 0.80,
    detectionConfidence: 0.78,
    source: 'CCTV Camera 1'
  });
  assert.equal(first.status, 201);
  assert.ok(first.data.challan.challanId);

  // Immediate second ingestion of identical violation for same plate
  const second = await makeRequest('/api/challans/ingest', 'POST', {
    violationType: 'NO_HELMET',
    plate: uniquePlate,
    ocrConfidence: 0.82,
    detectionConfidence: 0.81,
    source: 'CCTV Camera 1'
  });
  assert.equal(second.status, 200);
  assert.equal(second.data.duplicateSuppressed, true);
  assert.equal(second.data.challan.challanId, first.data.challan.challanId);
});

test('REG-6: Unreadable Plate Cannot Be Approved Without Correction', async () => {
  const ingest = await makeRequest('/api/challans/ingest', 'POST', {
    violationType: 'NO_HELMET',
    plate: 'UNREADABLE',
    ocrConfidence: 0.10,
    detectionConfidence: 0.70
  });
  assert.equal(ingest.status, 201);
  const caseId = ingest.data.challan.challanId;
  assert.equal(ingest.data.challan.requiresManualVerification, true);

  // Attempt approval while still unreadable
  const unreadableApprove = await makeRequest(`/api/challans/${caseId}/approve`, 'POST', {
    reason: 'Premature approval attempt.'
  }, { Authorization: `Bearer ${reviewerToken}` });
  assert.equal(unreadableApprove.status, 400);
  assert.ok(unreadableApprove.data.error.includes('unreadable'));

  // Correct plate to valid number
  const correct = await makeRequest(`/api/challans/${caseId}/correct-plate`, 'POST', {
    correctedPlate: 'MH02CL7788',
    reason: 'Enhanced frame analysis confirms plate digits 7788.'
  }, { Authorization: `Bearer ${reviewerToken}` });
  assert.equal(correct.status, 200);
  assert.equal(correct.data.challan.verifiedPlate, 'MH02CL7788');

  // Now approval succeeds
  const finalApprove = await makeRequest(`/api/challans/${caseId}/approve`, 'POST', {
    reason: 'Approved after plate verification.'
  }, { Authorization: `Bearer ${reviewerToken}` });
  assert.equal(finalApprove.status, 200);
  assert.equal(finalApprove.data.challan.status, 'APPROVED');
});

test('REG-7: Evidence Retrieval & Placeholder Fallback', async () => {
  // Missing file returns SVG placeholder gracefully without error
  const fallbackRes = await makeRequest('/api/evidence/file/nonexistent_sample_asset.jpg');
  assert.equal(fallbackRes.status, 200);
  assert.ok(fallbackRes.raw.includes('<svg') || (fallbackRes.headers['content-type'] && fallbackRes.headers['content-type'].includes('svg')));
});
