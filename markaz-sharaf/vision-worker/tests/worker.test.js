import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.mjs";

const env = {
  OPENAI_API_KEY: "server-side-test-key",
  SHARAF_VISION_ACCESS_TOKEN: "user-access-test-token",
  OPENAI_VISION_MODEL: "gpt-6.3-astra",
  ALLOWED_ORIGINS: "https://sadman1984sad-pixel.github.io,capacitor://localhost"
};

function request(path, { method = "GET", token = env.SHARAF_VISION_ACCESS_TOKEN, body, origin = "https://sadman1984sad-pixel.github.io" } = {}) {
  const headers = new Headers({ Origin: origin });
  if (token) headers.set("Authorization", "Bearer " + token);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  return new Request("https://worker.test" + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

test("health endpoint requires the private access token", async () => {
  const denied = await worker.fetch(request("/health", { token: "" }), env);
  assert.equal(denied.status, 401);
  const ok = await worker.fetch(request("/health"), env);
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).model, "gpt-6.3-astra");
});

test("rejects requests from unapproved web origins", async () => {
  const response = await worker.fetch(request("/health", { origin: "https://not-allowed.example" }), env);
  assert.equal(response.status, 403);
});

test("rejects invalid image data before calling OpenAI", async () => {
  const response = await worker.fetch(request("/api/vision-read", { method: "POST", body: { image: "not-an-image", catalog: [] } }), env);
  assert.equal(response.status, 400);
});

test("requires a valid access token before proxying any image", async () => {
  const response = await worker.fetch(request("/api/vision-read", {
    method: "POST", token: "wrong-token",
    body: { image: "data:image/jpeg;base64,aGVsbG8=", catalog: [] }
  }), env);
  assert.equal(response.status, 401);
});

test("proxies a high-detail image request and returns validated structured rows", async () => {
  const originalFetch = globalThis.fetch;
  let upstreamBody;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(options.headers.Authorization, "Bearer server-side-test-key");
    upstreamBody = JSON.parse(options.body);
    const result = {
      items: [{
        row_index: 1, table_side: "right", product_name: "برو طويل أزرق",
        raw_text: "برو طويل أزرق 525", price_text: "525", price_value: 525,
        confidence: 0.96, notes: ""
      }],
      unreadable_rows: 0,
      table_notes: "صف واحد واضح"
    };
    return new Response(JSON.stringify({
      status: "completed",
      output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(result) }] }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const response = await worker.fetch(request("/api/vision-read", {
      method: "POST",
      body: { image: "data:image/jpeg;base64,aGVsbG8=", catalog: ["برو طويل أزرق"] }
    }), env);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].price_value, 525);
    assert.equal(upstreamBody.model, "gpt-6.3-astra");
    assert.equal(upstreamBody.store, false);
    assert.equal(upstreamBody.input[0].content[1].detail, "original");
    assert.equal(upstreamBody.text.format.type, "json_schema");
    assert.equal(upstreamBody.text.format.strict, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
