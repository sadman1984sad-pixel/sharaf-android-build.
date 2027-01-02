const DEFAULT_MODEL = "gpt-6.3-astra";
const DEFAULT_ORIGINS = [
  "https://sadman1984sad-pixel.github.io",
  "capacitor://localhost",
  "https://localhost",
  "http://localhost"
];

const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          row_index: { type: "integer", minimum: 1 },
          table_side: { type: "string", enum: ["left", "right", "center", "unknown"] },
          product_name: { type: "string" },
          raw_text: { type: "string" },
          price_text: { type: "string" },
          price_value: { type: ["number", "null"] },
          confidence: { type: "number", minimum: 0, maximum: 1 },
          notes: { type: "string" }
        },
        required: [
          "row_index", "table_side", "product_name", "raw_text",
          "price_text", "price_value", "confidence", "notes"
        ]
      }
    },
    unreadable_rows: { type: "integer", minimum: 0 },
    table_notes: { type: "string" }
  },
  required: ["items", "unreadable_rows", "table_notes"]
};

function allowedOrigins(env) {
  const configured = String(env.ALLOWED_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean);
  return configured.length ? configured : DEFAULT_ORIGINS;
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = allowedOrigins(env);
  const originAllowed = !origin || allowed.includes(origin);
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Authorization,Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "Cache-Control": "no-store"
  });
  if (!origin) headers.set("Access-Control-Allow-Origin", "*");
  else if (originAllowed) headers.set("Access-Control-Allow-Origin", origin);
  return { headers, originAllowed };
}

function json(request, env, status, data) {
  const { headers } = corsHeaders(request, env);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(data), { status, headers });
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

function extractOutputText(response) {
  if (typeof response?.output_text === "string") return response.output_text;
  const parts = [];
  for (const item of response?.output || []) {
    if (item?.type !== "message") continue;
    for (const content of item.content || []) {
      if (content?.type === "output_text" && typeof content.text === "string") parts.push(content.text);
    }
  }
  return parts.join("\n");
}

function buildInstructions(catalog) {
  const catalogText = catalog.length
    ? "\nقائمة أسماء الأصناف الموجودة في التطبيق (استعملها للتعرف على التهجئات فقط، ولا تضف صنفاً لم يظهر في الصورة):\n" + catalog.map((name, i) => (i + 1) + ". " + name).join("\n")
    : "";
  return [
    "أنت محلل بصري محترف لقوائم أسعار عربية مطبوعة أو مصورة. مهمتك قراءة الجدول من الصورة نفسها، وليس تخمين ما يفترض أن يكون مكتوباً.",
    "اقرأ كل صف مرئي من أعلى إلى أسفل. قد تحتوي الصورة جدولين متجاورين. في هذا التنسيق الشائع يكون ترتيب الخلايا المكاني من اليسار إلى اليمين: سعر الجدول الأيسر، اسم صنف الجدول الأيسر، سعر الجدول الأيمن، اسم صنف الجدول الأيمن. اربط كل سعر بكتلة الاسم الواقعة مباشرة إلى يمين خلية السعر داخل مجموعته، ولا تربط السعر الأوسط باسم الصنف في المجموعة اليسرى.",
    "كل سجل يجب أن يحتوي اسم الصنف كما يظهر والسعر الموجود في الخلية نفسها. حافظ على ترتيب الصفوف، وعلى الألوان والأحجام والعبارات التي تميّز النوع ضمن اسم الصنف.",
    "لا تجعل رقم الموديل أو الوزن أو حجم العبوة سعراً. السعر هو الخلية الرقمية المقابلة للصنف في عمود السعر. لا تنقل سعراً من صف مجاور.",
    "استخدم تكبيراً بصرياً ذهنياً للنص الصغير. أعد قراءة الأرقام العربية والهندية والفواصل وفواصل الآلاف بعناية. price_value رقم فقط، ولا تضع فواصل آلاف فيه.",
    "إذا لم تستطع قراءة الاسم أو السعر بثقة، لا تخترع قيمة: اترك price_value null، واشرح موضع الشك في notes، وزد unreadable_rows.",
    "لا تحذف الصفوف المتكررة إذا كانت فعلاً صفوفاً منفصلة في الصورة. لا تدمج صفين. لا تضف أسماء أو أسعاراً من قائمة الأصناف ما لم تكن ظاهرة في الصورة.",
    "confidence رقم بين 0 و1 يعكس ثقتك في قراءة الاسم والسعر معاً. اجعلها منخفضة عند الشك في حرف أو رقم.",
    "أخرج جميع الصفوف المقروءة في items. table_side تحدد المجموعة المرئية: left أو right أو center أو unknown. row_index ترتيب الصف المرئي من أعلى إلى أسفل داخل جانبه.",
    "أعد JSON فقط وفق البنية المطلوبة."
  ].join("\n") + catalogText;
}

async function handleVision(request, env) {
  if (!env.OPENAI_API_KEY) return json(request, env, 503, { error: "خادم الرؤية غير مجهز بمفتاح API." });
  if (!env.SHARAF_VISION_ACCESS_TOKEN) return json(request, env, 503, { error: "خادم الرؤية غير مجهز برمز الوصول." });

  const authorization = request.headers.get("Authorization") || "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!constantTimeEqual(supplied, env.SHARAF_VISION_ACCESS_TOKEN)) {
    return json(request, env, 401, { error: "رمز الوصول غير صحيح." });
  }

  const rawLength = Number(request.headers.get("Content-Length") || 0);
  if (rawLength > 12 * 1024 * 1024) return json(request, env, 413, { error: "حجم الطلب أكبر من الحد المسموح." });

  let body;
  try { body = await request.json(); }
  catch { return json(request, env, 400, { error: "تعذر قراءة بيانات الصورة." }); }

  const image = typeof body?.image === "string" ? body.image : "";
  const match = image.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match || image.length > 11 * 1024 * 1024) {
    return json(request, env, 400, { error: "الصورة غير صالحة أو أكبر من 10 ميغابايت. استخدم JPEG أو PNG أو WebP." });
  }

  const catalog = Array.isArray(body.catalog)
    ? body.catalog.map(x => String(x || "").trim()).filter(Boolean).slice(0, 350).map(x => x.slice(0, 120))
    : [];
  const model = String(env.OPENAI_VISION_MODEL || DEFAULT_MODEL).trim();

  let upstream;
  try {
    upstream = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + env.OPENAI_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        store: false,
        max_output_tokens: 12000,
        input: [{
          role: "user",
          content: [
            { type: "input_text", text: buildInstructions(catalog) },
            { type: "input_image", image_url: image, detail: "original" }
          ]
        }],
        text: {
          format: {
            type: "json_schema",
            name: "sharaf_price_list",
            strict: true,
            schema: OUTPUT_SCHEMA
          }
        }
      })
    });
  } catch {
    return json(request, env, 502, { error: "تعذر الاتصال بخدمة التحليل البصري." });
  }

  if (!upstream.ok) {
    const status = upstream.status === 429 ? 429 : 502;
    return json(request, env, status, {
      error: upstream.status === 429
        ? "تجاوزت الخدمة حد الاستخدام مؤقتاً أو نفد رصيد API."
        : "رفضت خدمة التحليل الصورة أو الطلب. تحقق من إعدادات API وحاول مجدداً."
    });
  }

  let response;
  try { response = await upstream.json(); }
  catch { return json(request, env, 502, { error: "استجابة التحليل البصري غير صالحة." }); }
  if (response.status && response.status !== "completed") {
    return json(request, env, 502, { error: "لم يكتمل تحليل الصورة. جرّب صورة أصغر أو أوضح." });
  }

  const outputText = extractOutputText(response);
  let parsed;
  try { parsed = JSON.parse(outputText); }
  catch { return json(request, env, 502, { error: "تعذر تحويل نتيجة التحليل إلى جدول منظم." }); }

  const items = (Array.isArray(parsed.items) ? parsed.items : []).slice(0, 500).map((item, index) => {
    const price = item.price_value === null ? null : Number(item.price_value);
    return {
      row_index: Math.max(1, Number(item.row_index) || index + 1),
      table_side: ["left", "right", "center", "unknown"].includes(item.table_side) ? item.table_side : "unknown",
      product_name: String(item.product_name || "").trim().slice(0, 180),
      raw_text: String(item.raw_text || "").trim().slice(0, 320),
      price_text: String(item.price_text || "").trim().slice(0, 80),
      price_value: Number.isFinite(price) && price > 0 ? price : null,
      confidence: Math.min(1, Math.max(0, Number(item.confidence) || 0)),
      notes: String(item.notes || "").trim().slice(0, 240)
    };
  }).filter(item => item.product_name);

  return json(request, env, 200, {
    ok: true,
    model,
    items,
    unreadable_rows: Math.max(0, Number(parsed.unreadable_rows) || 0),
    table_notes: String(parsed.table_notes || "").slice(0, 800)
  });
}

export default {
  async fetch(request, env) {
    const { headers, originAllowed } = corsHeaders(request, env);
    if (!originAllowed) return new Response("Origin not allowed", { status: 403, headers });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      const authorization = request.headers.get("Authorization") || "";
      const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!env.SHARAF_VISION_ACCESS_TOKEN || !constantTimeEqual(supplied, env.SHARAF_VISION_ACCESS_TOKEN)) {
        return json(request, env, 401, { error: "رمز الوصول غير صحيح." });
      }
      return json(request, env, 200, { ok: true, model: env.OPENAI_VISION_MODEL || DEFAULT_MODEL });
    }
    if (url.pathname === "/api/vision-read" && request.method === "POST") return handleVision(request, env);
    return json(request, env, 404, { error: "المسار غير موجود." });
  }
};

export { OUTPUT_SCHEMA, buildInstructions, constantTimeEqual, extractOutputText, handleVision };
