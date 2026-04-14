// netlify/functions/analyze-image.js
// 使用 Gemini API 分析保險商品截圖（用 Node.js 內建 https 模組，相容所有環境）

const https = require("https");

const ANALYSIS_PROMPT = `
你是一位台灣保險商品分析專家。請仔細分析這張截圖。

你的任務是從截圖中提取以下三項關鍵資訊：
1. 商品名稱 (productName)：完整的保險商品名稱
2. 繳費年期 (paymentTerm)：例如 "6年"、"10年"、"20年"、"繳費至65歲" 等
3. 保費金額 (premium)：數字金額（不含幣別符號）

判斷規則：
- 如果截圖不是保險商品相關文件，isValid = false
- 如果截圖模糊、無法辨識關鍵資訊，isValid = false
- 如果三項資訊其中任一無法識別，isValid = false，並在 invalidReason 說明缺少哪項
- 如果三項資訊都能清楚識別，isValid = true

請只回傳以下 JSON 格式，不要加任何說明文字：
{
  "isValid": true 或 false,
  "productName": "商品名稱（若無法識別填 null）",
  "paymentTerm": "繳費年期（若無法識別填 null）",
  "premium": "保費數字（若無法識別填 null，純數字不含幣別）",
  "currency": "TWD 或 USD（根據截圖判斷，預設 TWD）",
  "invalidReason": "若 isValid 為 false，請用繁體中文說明無法識別的原因"
}
`;

/** 用 Node.js https 模組發送 POST 請求 */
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
        "Content-Length": Buffer.byteLength(body),
      },
    };

    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => resolve({ status: res.statusCode, body: data }));
    });

    req.on("error", reject);
    req.setTimeout(30000, () => {
      req.destroy();
      reject(new Error("請求逾時（30秒）"));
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
    "Content-Type": "application/json",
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
        body: JSON.stringify({ error: "伺服器設定錯誤：GEMINI_API_KEY 未設定" }),
      };
    }

    const { imageBase64, mimeType, fileName, fileHash } = JSON.parse(event.body);

    if (!imageBase64 || !fileHash) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: "缺少必要參數：imageBase64 或 fileHash" }),
      };
    }

    const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`;

    const payload = {
      contents: [
        {
          parts: [
            { inline_data: { mime_type: mimeType || "image/png", data: imageBase64 } },
            { text: ANALYSIS_PROMPT },
          ],
        },
      ],
      generationConfig: { temperature: 0.1, maxOutputTokens: 512 },
    };

    const response = await httpsPost(GEMINI_URL, payload);

    if (response.status !== 200) {
      console.error("Gemini error:", response.body);
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({ error: "Gemini API 呼叫失敗（HTTP " + response.status + "），請稍後再試" }),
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
        body: JSON.stringify({ error: "AI 分析結果格式錯誤，請重試" }),
      };
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        ...parsed,
        fileName: fileName || "unknown",
        fileHash,
        analyzedAt: new Date().toISOString(),
      }),
    };
  } catch (err) {
    console.error("Function error:", err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "伺服器錯誤：" + err.message }),
    };
  }
};
