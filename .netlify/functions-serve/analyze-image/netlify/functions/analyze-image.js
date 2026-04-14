// netlify/functions/analyze-image.js
var https = require("https");
var ANALYSIS_PROMPT = `
\u4F60\u662F\u4E00\u4F4D\u53F0\u7063\u4FDD\u96AA\u5546\u54C1\u5206\u6790\u5C08\u5BB6\u3002\u8ACB\u4ED4\u7D30\u5206\u6790\u9019\u5F35\u622A\u5716\u3002

\u4F60\u7684\u4EFB\u52D9\u662F\u5F9E\u622A\u5716\u4E2D\u63D0\u53D6\u4EE5\u4E0B\u4E09\u9805\u95DC\u9375\u8CC7\u8A0A\uFF1A
1. \u5546\u54C1\u540D\u7A31 (productName)\uFF1A\u5B8C\u6574\u7684\u4FDD\u96AA\u5546\u54C1\u540D\u7A31
2. \u7E73\u8CBB\u5E74\u671F (paymentTerm)\uFF1A\u4F8B\u5982 "6\u5E74"\u3001"10\u5E74"\u3001"20\u5E74"\u3001"\u7E73\u8CBB\u81F365\u6B72" \u7B49
3. \u4FDD\u8CBB\u91D1\u984D (premium)\uFF1A\u6578\u5B57\u91D1\u984D\uFF08\u4E0D\u542B\u5E63\u5225\u7B26\u865F\uFF09

\u5224\u65B7\u898F\u5247\uFF1A
- \u5982\u679C\u622A\u5716\u4E0D\u662F\u4FDD\u96AA\u5546\u54C1\u76F8\u95DC\u6587\u4EF6\uFF0CisValid = false
- \u5982\u679C\u622A\u5716\u6A21\u7CCA\u3001\u7121\u6CD5\u8FA8\u8B58\u95DC\u9375\u8CC7\u8A0A\uFF0CisValid = false
- \u5982\u679C\u4E09\u9805\u8CC7\u8A0A\u5176\u4E2D\u4EFB\u4E00\u7121\u6CD5\u8B58\u5225\uFF0CisValid = false\uFF0C\u4E26\u5728 invalidReason \u8AAA\u660E\u7F3A\u5C11\u54EA\u9805
- \u5982\u679C\u4E09\u9805\u8CC7\u8A0A\u90FD\u80FD\u6E05\u695A\u8B58\u5225\uFF0CisValid = true

\u8ACB\u53EA\u56DE\u50B3\u4EE5\u4E0B JSON \u683C\u5F0F\uFF0C\u4E0D\u8981\u52A0\u4EFB\u4F55\u8AAA\u660E\u6587\u5B57\uFF1A
{
  "isValid": true \u6216 false,
  "productName": "\u5546\u54C1\u540D\u7A31\uFF08\u82E5\u7121\u6CD5\u8B58\u5225\u586B null\uFF09",
  "paymentTerm": "\u7E73\u8CBB\u5E74\u671F\uFF08\u82E5\u7121\u6CD5\u8B58\u5225\u586B null\uFF09",
  "premium": "\u4FDD\u8CBB\u6578\u5B57\uFF08\u82E5\u7121\u6CD5\u8B58\u5225\u586B null\uFF0C\u7D14\u6578\u5B57\u4E0D\u542B\u5E63\u5225\uFF09",
  "currency": "TWD \u6216 USD\uFF08\u6839\u64DA\u622A\u5716\u5224\u65B7\uFF0C\u9810\u8A2D TWD\uFF09",
  "invalidReason": "\u82E5 isValid \u70BA false\uFF0C\u8ACB\u7528\u7E41\u9AD4\u4E2D\u6587\u8AAA\u660E\u7121\u6CD5\u8B58\u5225\u7684\u539F\u56E0"
}
`;
function httpsPost(url, payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const urlObj = new URL(url);
    const options = {
      hostname: urlObj.hostname,
      path: urlObj.pathname + urlObj.search,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body)
      }
    };
    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => data += chunk);
      res.on("end", () => resolve({ status: res.statusCode, body: data }));
    });
    req.on("error", reject);
    req.setTimeout(3e4, () => {
      req.destroy();
      reject(new Error("\u8ACB\u6C42\u903E\u6642\uFF0830\u79D2\uFF09"));
    });
    req.write(body);
    req.end();
  });
}
exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json"
  };
  if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers, body: "" };
  if (event.httpMethod !== "POST")
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };
  try {
    const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
    if (!GEMINI_API_KEY) {
      return {
        statusCode: 500,
        headers,
        body: JSON.stringify({ error: "\u4F3A\u670D\u5668\u8A2D\u5B9A\u932F\u8AA4\uFF1AGEMINI_API_KEY \u672A\u8A2D\u5B9A" })
      };
    }
    const { imageBase64, mimeType, fileName, fileHash } = JSON.parse(event.body);
    if (!imageBase64 || !fileHash) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: "\u7F3A\u5C11\u5FC5\u8981\u53C3\u6578\uFF1AimageBase64 \u6216 fileHash" })
      };
    }
    const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`;
    const payload = {
      contents: [
        {
          parts: [
            { inline_data: { mime_type: mimeType || "image/png", data: imageBase64 } },
            { text: ANALYSIS_PROMPT }
          ]
        }
      ],
      generationConfig: { temperature: 0.1, maxOutputTokens: 512 }
    };
    const response = await httpsPost(GEMINI_URL, payload);
    if (response.status !== 200) {
      console.error("Gemini error:", response.body);
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({ error: "Gemini API \u547C\u53EB\u5931\u6557\uFF08HTTP " + response.status + "\uFF09\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66" })
      };
    }
    const geminiData = JSON.parse(response.body);
    const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const cleanText = rawText.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    let parsed;
    try {
      parsed = JSON.parse(cleanText);
    } catch (e) {
      console.error("JSON parse error:", cleanText);
      return {
        statusCode: 422,
        headers,
        body: JSON.stringify({ error: "AI \u5206\u6790\u7D50\u679C\u683C\u5F0F\u932F\u8AA4\uFF0C\u8ACB\u91CD\u8A66" })
      };
    }
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        ...parsed,
        fileName: fileName || "unknown",
        fileHash,
        analyzedAt: (/* @__PURE__ */ new Date()).toISOString()
      })
    };
  } catch (err) {
    console.error("Function error:", err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "\u4F3A\u670D\u5668\u932F\u8AA4\uFF1A" + err.message })
    };
  }
};
//# sourceMappingURL=analyze-image.js.map
