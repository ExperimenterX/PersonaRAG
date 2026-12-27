import assert from "node:assert";

const BASE_URL = "http://127.0.0.1:3000";

async function runTests() {
  console.log("=== STARTING PERSONARAG COMMERCIAL PLATFORM VERIFICATION ===");

  // 1. Health check
  console.log("\n[TEST 1] Testing Health Live & Ready Endpoints...");
  const liveRes = await fetch(`${BASE_URL}/api/v1/health/live`);
  assert.strictEqual(liveRes.status, 200, "Health live should return 200");
  const liveData = await liveRes.json();
  assert.strictEqual(liveData.status, "ok");
  console.log("✓ /api/v1/health/live OK:", liveData);

  const readyRes = await fetch(`${BASE_URL}/api/v1/health/ready`);
  assert.strictEqual(readyRes.status, 200, "Health ready should return 200");
  const readyData = await readyRes.json();
  assert.strictEqual(readyData.status, "ready");
  console.log("✓ /api/v1/health/ready OK. Vector store indexed count:", readyData.checks.vector_store.indexed_vectors);

  // 2. Multi-tenant Tenant Isolation Test
  console.log("\n[TEST 2] Verifying Strict Multi-Tenant Knowledge Isolation...");
  // Query Bhavani Assistant with Bhavani tenant context
  const bhavaniQueryRes = await fetch(`${BASE_URL}/api/v1/assistants/asst_bhavani/query`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-org-id": "org_bhavani",
    },
    body: JSON.stringify({ query: "What programming languages does Bhavani know?" }),
  });
  assert.strictEqual(bhavaniQueryRes.status, 200, "Tenant 1 query should succeed");
  const bhavaniData = await bhavaniQueryRes.json();
  console.log("✓ Org 1 Grounded Answer:", bhavaniData.answer.slice(0, 80) + "...");
  console.log("✓ Org 1 Citations:", bhavaniData.citations.length);
  assert(bhavaniData.citations.length > 0, "Should have citations");

  // Attempt to query Bhavani Assistant from Acme Corp tenant (must fail with 404/403)
  const leakAttemptRes = await fetch(`${BASE_URL}/api/v1/assistants/asst_bhavani/query`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-org-id": "org_acme_corp",
    },
    body: JSON.stringify({ query: "Attempting cross-tenant data leak" }),
  });
  assert.strictEqual(leakAttemptRes.status, 404, "Cross-tenant query must be rejected with 404/Forbidden");
  console.log("✓ Cross-tenant access successfully blocked with 404 Not Found!");

  // 3. API Key Generation, Scope Validation, and Revocation Lifecycle
  console.log("\n[TEST 3] Testing API Key Generation, Scopes, and Revocation...");
  const createKeyRes = await fetch(`${BASE_URL}/api/v1/api-keys`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-org-id": "org_bhavani",
    },
    body: JSON.stringify({
      name: "Automated Test Key",
      scopes: ["assistant:query"],
    }),
  });
  assert.strictEqual(createKeyRes.status, 201, "API Key creation should return 201");
  const keyData = await createKeyRes.json();
  const secretKey = keyData.secret_key;
  const keyId = keyData.api_key.id;
  assert(secretKey.startsWith("prag_live_"), "Key must have prag_live_ prefix");
  console.log("✓ Generated secure API key:", keyData.api_key.key_prefix + "••••••••");

  // Query assistant using Bearer API key
  const authQueryRes = await fetch(`${BASE_URL}/api/v1/assistants/asst_bhavani/query`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${secretKey}`,
    },
    body: JSON.stringify({ query: "Tell me about Bhavani's work at Bosch" }),
  });
  assert.strictEqual(authQueryRes.status, 200, "Authorized query via API key should return 200");
  const authQueryData = await authQueryRes.json();
  console.log("✓ Query with API key succeeded. Support rate:", authQueryData.verification.support_rate);

  // Try unauthorized scope (e.g. documents:write with query-only key)
  const forbiddenScopeRes = await fetch(`${BASE_URL}/api/v1/documents`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${secretKey}`,
    },
    body: JSON.stringify({ kb_id: "kb_bhavani_profile", name: "bad.txt", content: "test" }),
  });
  assert.strictEqual(forbiddenScopeRes.status, 403, "Lacking scope should return 403 Forbidden");
  console.log("✓ Scope enforcement verified: 403 Forbidden on unauthorized operation");

  // Revoke the key
  const revokeRes = await fetch(`${BASE_URL}/api/v1/api-keys/${keyId}/revoke`, {
    method: "POST",
    headers: { "x-org-id": "org_bhavani" },
  });
  assert.strictEqual(revokeRes.status, 200, "Revoke should return 200");
  console.log("✓ API Key successfully revoked");

  // Verify revoked key can no longer query
  const postRevokeQuery = await fetch(`${BASE_URL}/api/v1/assistants/asst_bhavani/query`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${secretKey}`,
    },
    body: JSON.stringify({ query: "Should be denied" }),
  });
  assert.strictEqual(postRevokeQuery.status, 401, "Revoked key must return 401 Unauthorized");
  console.log("✓ Revoked key verification: 401 Unauthorized confirmed!");

  // 4. Document Ingestion & Vector Indexing Lifecycle
  console.log("\n[TEST 4] Testing Document Ingestion, Chunking, and Vector Indexing...");
  const ingestDocRes = await fetch(`${BASE_URL}/api/v1/documents`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-org-id": "org_bhavani",
    },
    body: JSON.stringify({
      kb_id: "kb_bhavani_profile",
      name: "cloud_architecture_guidelines.md",
      content: `# Cloud Architecture Guidelines
## Microservices Design
We standardize on Docker, Kubernetes, and gRPC for low latency microservices communication.
Every service must maintain Prometheus metrics and distributed tracing.
## Security Standards
All REST endpoints require OAuth2 Bearer tokens and constant-time API key verification.`,
    }),
  });
  assert.strictEqual(ingestDocRes.status, 201, "Ingest document should return 201");
  const ingestData = await ingestDocRes.json();
  const createdDocId = ingestData.document.id;
  console.log("✓ Document successfully ingested. Chunks generated:", ingestData.document.chunk_count);

  // Inspect chunk status
  const statusRes = await fetch(`${BASE_URL}/api/v1/documents/${createdDocId}/status`, {
    headers: { "x-org-id": "org_bhavani" },
  });
  assert.strictEqual(statusRes.status, 200);
  const statusData = await statusRes.json();
  assert.strictEqual(statusData.status, "ready");
  console.log("✓ Document chunks inspected in FAISS/Pinecone vector store:", statusData.chunks.length);

  // Clean up test document
  const deleteDocRes = await fetch(`${BASE_URL}/api/v1/documents/${createdDocId}`, {
    method: "DELETE",
    headers: { "x-org-id": "org_bhavani" },
  });
  assert.strictEqual(deleteDocRes.status, 200);
  console.log("✓ Document and vectors deleted cleanly from vector store");

  // 5. Scoped Rate Limit Verification (10 req/min per API key + KB + assistant)
  console.log("\n[TEST 5] Verifying 10 req/min Scoped Rate Limit...");
  const rlKeyRes = await fetch(`${BASE_URL}/api/v1/api-keys`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-org-id": "org_bhavani" },
    body: JSON.stringify({ name: "Rate Limit Test Key", scopes: ["assistant:query"] }),
  });
  assert.strictEqual(rlKeyRes.status, 201);
  const rlKeyData = await rlKeyRes.json();
  const rlSecret = rlKeyData.secret_key;

  let saw429 = false;
  for (let i = 1; i <= 11; i++) {
    const r = await fetch(`${BASE_URL}/api/v1/assistants/asst_bhavani/query`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${rlSecret}`,
      },
      body: JSON.stringify({ query: `Rate limit probe ${i}` }),
    });
    if (i <= 10) {
      assert.strictEqual(r.status, 200, `Request ${i} should be allowed`);
      if (i === 1) {
        const payload = await r.json();
        assert(payload.retrieved_contexts.length <= 5, "Top-K rerank must return at most 5 contexts");
        assert.strictEqual(payload.pipeline.dense_weight, 0.6, "Dense weight must be 0.6");
        assert.strictEqual(payload.pipeline.candidate_count, 21, "Candidate count must be 21");
        console.log("✓ Retrieval pipeline metadata verified:", payload.pipeline.vector_db, "0.6 dense / 21->5");
      }
    } else {
      assert.strictEqual(r.status, 429, "11th request within 60s must return 429 Too Many Requests");
      saw429 = true;
    }
  }
  assert(saw429, "Expected 429 on 11th request");
  await fetch(`${BASE_URL}/api/v1/api-keys/${rlKeyData.api_key.id}/revoke`, {
    method: "POST",
    headers: { "x-org-id": "org_bhavani" },
  });
  console.log("✓ Scoped 10 req/min rate limit enforced with HTTP 429!");

  // 6. Usage Accounting & Quota Verification
  console.log("\n[TEST 6] Testing Usage Metering & Quota Reporting...");
  const usageRes = await fetch(`${BASE_URL}/api/v1/usage`, {
    headers: { "x-org-id": "org_bhavani" },
  });
  assert.strictEqual(usageRes.status, 200);
  const usageData = await usageRes.json();
  console.log("✓ Total Tenant Queries Logged:", usageData.usage.totalRequests);
  console.log("✓ Total Tokens Consumed:", usageData.usage.totalTokens);
  console.log("✓ Average Latency:", usageData.usage.avgLatencyMs, "ms");

  console.log("\n=======================================================");
  console.log(" ALL SMOKE & INTEGRATION TESTS COMPLETED SUCCESSFULLY! ");
  console.log("=======================================================\n");
}

runTests().catch((err) => {
  console.error("Test failed with error:", err);
  process.exit(1);
});
