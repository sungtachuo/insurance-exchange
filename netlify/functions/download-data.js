// netlify/functions/download-data.js (v2)
// 從 Notion 讀取全部資料，輸出為 Excel（含新欄位：保險公司、業績月份、金額單位）

const { Client } = require("@notionhq/client");
const XLSX        = require("xlsx");

const notion      = new Client({ auth: process.env.NOTION_API_KEY });
const DATABASE_ID = process.env.NOTION_DATABASE_ID;

function getProp(prop) {
  if (!prop) return "";
  switch (prop.type) {
    case "title":     return prop.title?.map(t => t.plain_text).join("") || "";
    case "rich_text": return prop.rich_text?.map(t => t.plain_text).join("") || "";
    case "number":    return prop.number ?? "";
    case "select":    return prop.select?.name || "";
    case "date":
      return prop.date?.start
        ? new Date(prop.date.start).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })
        : "";
    default:          return "";
  }
}

exports.handler = async (event) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin":  "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
  };

  if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers: corsHeaders, body: "" };
  if (event.httpMethod !== "GET")
    return { statusCode: 405, headers: { ...corsHeaders, "Content-Type": "application/json" }, body: JSON.stringify({ error: "Method not allowed" }) };

  try {
    if (!process.env.NOTION_API_KEY || !DATABASE_ID)
      return { statusCode: 500, headers: { ...corsHeaders, "Content-Type": "application/json" }, body: JSON.stringify({ error: "Notion 設定未完成" }) };

    // 分頁取得所有資料
    const records = [];
    let cursor    = undefined;

    do {
      const res = await notion.databases.query({
        database_id: DATABASE_ID,
        start_cursor: cursor,
        page_size: 100,
        sorts: [{ property: "上傳時間", direction: "descending" }],
      });

      for (const page of res.results) {
        const p = page.properties;
        records.push({
          保險公司: getProp(p["保險公司"]),
          業績月份: getProp(p["業績月份"]),
          商品名稱: getProp(p["商品名稱"]),
          年期:     getProp(p["年期"]),
          保費:     getProp(p["保費"]),
          幣別:     getProp(p["幣別"]),
          金額單位: getProp(p["金額單位"]),
          上傳時間: getProp(p["上傳時間"]),
        });
      }

      cursor = res.has_more ? res.next_cursor : undefined;
    } while (cursor);

    if (records.length === 0)
      return { statusCode: 404, headers: { ...corsHeaders, "Content-Type": "application/json" }, body: JSON.stringify({ error: "資料庫目前無資料" }) };

    // ── 建立 Excel ──────────────────────────────
    const wb       = XLSX.utils.book_new();
    const COLS     = ["保險公司","業績月份","商品名稱","年期","保費","幣別","金額單位","上傳時間"];

    // 主資料工作表
    const wsData   = XLSX.utils.json_to_sheet(records, { header: COLS });
    wsData["!cols"] = [
      { wch: 16 }, // 保險公司
      { wch: 12 }, // 業績月份
      { wch: 32 }, // 商品名稱
      { wch: 12 }, // 年期
      { wch: 16 }, // 保費
      { wch: 8  }, // 幣別
      { wch: 10 }, // 金額單位
      { wch: 22 }, // 上傳時間
    ];
    XLSX.utils.book_append_sheet(wb, wsData, "保險商品資料");

    // 統計摘要工作表
    const now      = new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei" });
    const companies = [...new Set(records.map(r => r["保險公司"]).filter(Boolean))];
    const products  = [...new Set(records.map(r => r["商品名稱"]).filter(Boolean))];

    const statsRows = [
      { 項目: "總筆數",     數值: records.length },
      { 項目: "保險公司數", 數值: companies.length },
      { 項目: "商品種類數", 數值: products.length },
      { 項目: "匯出時間",   數值: now },
    ];
    const wsStats = XLSX.utils.json_to_sheet(statsRows);
    wsStats["!cols"] = [{ wch: 14 }, { wch: 30 }];
    XLSX.utils.book_append_sheet(wb, wsStats, "統計摘要");

    // 輸出 base64
    const excelBase64 = XLSX.write(wb, { type: "base64", bookType: "xlsx" });
    const dateStr     = new Date().toLocaleDateString("zh-TW", { timeZone: "Asia/Taipei" }).replace(/\//g, "");
    const fileName    = `保險商品資料庫_${dateStr}.xlsx`;

    return {
      statusCode: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "Content-Transfer-Encoding": "base64",
      },
      body: excelBase64,
      isBase64Encoded: true,
    };
  } catch (err) {
    console.error("Download error:", err);
    return {
      statusCode: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ error: "下載失敗：" + err.message }),
    };
  }
};
