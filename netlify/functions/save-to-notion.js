// netlify/functions/save-to-notion.js (v2)
// Notion 欄位：商品名稱、年期、保費、幣別、保險公司、業績月份、金額單位、上傳時間

const { Client } = require("@notionhq/client");

const notion     = new Client({ auth: process.env.NOTION_API_KEY });
const DATABASE_ID = process.env.NOTION_DATABASE_ID;

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin":  "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };

  if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers, body: "" };
  if (event.httpMethod !== "POST")
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };

  try {
    const {
      productName, paymentTerm, premium, currency,
      companyName, perfMonth, amountUnit,
      fileHash,
    } = JSON.parse(event.body);

    // 必填欄位檢查
    if (!productName || !paymentTerm || !premium || !companyName || !perfMonth || !amountUnit || !fileHash) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: "缺少必要欄位" }) };
    }

    if (!process.env.NOTION_API_KEY || !DATABASE_ID) {
      return { statusCode: 500, headers, body: JSON.stringify({ error: "Notion 設定未完成" }) };
    }

    // 用 fileHash 防重複（以上傳時間倒序查詢，找相同 hash）
    const existing = await notion.databases.query({
      database_id: DATABASE_ID,
      filter: {
        property: "檔案雜湊",
        rich_text: { equals: fileHash },
      },
    });

    if (existing.results.length > 0) {
      return { statusCode: 409, headers, body: JSON.stringify({ error: "此圖片已上傳過，請勿重複提交" }) };
    }

    const premiumNumber = parseFloat(String(premium).replace(/,/g, ""));

    await notion.pages.create({
      parent: { database_id: DATABASE_ID },
      properties: {
        // Title 欄位（必須是 title 類型）
        商品名稱: {
          title: [{ text: { content: productName } }],
        },
        年期: {
          rich_text: [{ text: { content: paymentTerm } }],
        },
        保費: {
          number: isNaN(premiumNumber) ? 0 : premiumNumber,
        },
        幣別: {
          select: { name: currency || "TWD" },
        },
        保險公司: {
          rich_text: [{ text: { content: companyName } }],
        },
        業績月份: {
          rich_text: [{ text: { content: perfMonth } }],
        },
        金額單位: {
          select: { name: amountUnit },
        },
        上傳時間: {
          date: { start: new Date().toISOString() },
        },
        // 保留 hash 用於防重複，但不在 Excel 欄位中輸出
        檔案雜湊: {
          rich_text: [{ text: { content: fileHash } }],
        },
      },
    });

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ success: true, message: "資料已成功儲存至資料庫" }),
    };
  } catch (err) {
    console.error("Notion save error:", err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: "儲存失敗：" + err.message }) };
  }
};
