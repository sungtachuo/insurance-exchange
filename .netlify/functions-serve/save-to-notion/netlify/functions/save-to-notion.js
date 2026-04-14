// netlify/functions/save-to-notion.js
var { Client } = require("@notionhq/client");
var notion = new Client({ auth: process.env.NOTION_API_KEY });
var DATABASE_ID = process.env.NOTION_DATABASE_ID;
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
    const {
      productName,
      paymentTerm,
      premium,
      currency,
      companyName,
      perfMonth,
      amountUnit,
      fileHash
    } = JSON.parse(event.body);
    if (!productName || !paymentTerm || !premium || !companyName || !perfMonth || !amountUnit || !fileHash) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: "\u7F3A\u5C11\u5FC5\u8981\u6B04\u4F4D" }) };
    }
    if (!process.env.NOTION_API_KEY || !DATABASE_ID) {
      return { statusCode: 500, headers, body: JSON.stringify({ error: "Notion \u8A2D\u5B9A\u672A\u5B8C\u6210" }) };
    }
    const existing = await notion.databases.query({
      database_id: DATABASE_ID,
      filter: {
        property: "\u6A94\u6848\u96DC\u6E4A",
        rich_text: { equals: fileHash }
      }
    });
    if (existing.results.length > 0) {
      return { statusCode: 409, headers, body: JSON.stringify({ error: "\u6B64\u5716\u7247\u5DF2\u4E0A\u50B3\u904E\uFF0C\u8ACB\u52FF\u91CD\u8907\u63D0\u4EA4" }) };
    }
    const premiumNumber = parseFloat(String(premium).replace(/,/g, ""));
    await notion.pages.create({
      parent: { database_id: DATABASE_ID },
      properties: {
        // Title 欄位（必須是 title 類型）
        \u5546\u54C1\u540D\u7A31: {
          title: [{ text: { content: productName } }]
        },
        \u5E74\u671F: {
          rich_text: [{ text: { content: paymentTerm } }]
        },
        \u4FDD\u8CBB: {
          number: isNaN(premiumNumber) ? 0 : premiumNumber
        },
        \u5E63\u5225: {
          select: { name: currency || "TWD" }
        },
        \u4FDD\u96AA\u516C\u53F8: {
          rich_text: [{ text: { content: companyName } }]
        },
        \u696D\u7E3E\u6708\u4EFD: {
          rich_text: [{ text: { content: perfMonth } }]
        },
        \u91D1\u984D\u55AE\u4F4D: {
          select: { name: amountUnit }
        },
        \u4E0A\u50B3\u6642\u9593: {
          date: { start: (/* @__PURE__ */ new Date()).toISOString() }
        },
        // 保留 hash 用於防重複，但不在 Excel 欄位中輸出
        \u6A94\u6848\u96DC\u6E4A: {
          rich_text: [{ text: { content: fileHash } }]
        }
      }
    });
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ success: true, message: "\u8CC7\u6599\u5DF2\u6210\u529F\u5132\u5B58\u81F3\u8CC7\u6599\u5EAB" })
    };
  } catch (err) {
    console.error("Notion save error:", err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: "\u5132\u5B58\u5931\u6557\uFF1A" + err.message }) };
  }
};
//# sourceMappingURL=save-to-notion.js.map
