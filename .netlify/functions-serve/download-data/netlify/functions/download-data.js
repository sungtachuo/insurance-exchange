// netlify/functions/download-data.js
var { Client } = require("@notionhq/client");
var XLSX = require("xlsx");
var notion = new Client({ auth: process.env.NOTION_API_KEY });
var DATABASE_ID = process.env.NOTION_DATABASE_ID;
function getProp(prop) {
  if (!prop) return "";
  switch (prop.type) {
    case "title":
      return prop.title?.map((t) => t.plain_text).join("") || "";
    case "rich_text":
      return prop.rich_text?.map((t) => t.plain_text).join("") || "";
    case "number":
      return prop.number ?? "";
    case "select":
      return prop.select?.name || "";
    case "date":
      return prop.date?.start ? new Date(prop.date.start).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" }) : "";
    default:
      return "";
  }
}
exports.handler = async (event) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, OPTIONS"
  };
  if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers: corsHeaders, body: "" };
  if (event.httpMethod !== "GET")
    return { statusCode: 405, headers: { ...corsHeaders, "Content-Type": "application/json" }, body: JSON.stringify({ error: "Method not allowed" }) };
  try {
    if (!process.env.NOTION_API_KEY || !DATABASE_ID)
      return { statusCode: 500, headers: { ...corsHeaders, "Content-Type": "application/json" }, body: JSON.stringify({ error: "Notion \u8A2D\u5B9A\u672A\u5B8C\u6210" }) };
    const records = [];
    let cursor = void 0;
    do {
      const res = await notion.databases.query({
        database_id: DATABASE_ID,
        start_cursor: cursor,
        page_size: 100,
        sorts: [{ property: "\u4E0A\u50B3\u6642\u9593", direction: "descending" }]
      });
      for (const page of res.results) {
        const p = page.properties;
        records.push({
          \u4FDD\u96AA\u516C\u53F8: getProp(p["\u4FDD\u96AA\u516C\u53F8"]),
          \u696D\u7E3E\u6708\u4EFD: getProp(p["\u696D\u7E3E\u6708\u4EFD"]),
          \u5546\u54C1\u540D\u7A31: getProp(p["\u5546\u54C1\u540D\u7A31"]),
          \u5E74\u671F: getProp(p["\u5E74\u671F"]),
          \u4FDD\u8CBB: getProp(p["\u4FDD\u8CBB"]),
          \u5E63\u5225: getProp(p["\u5E63\u5225"]),
          \u91D1\u984D\u55AE\u4F4D: getProp(p["\u91D1\u984D\u55AE\u4F4D"]),
          \u4E0A\u50B3\u6642\u9593: getProp(p["\u4E0A\u50B3\u6642\u9593"])
        });
      }
      cursor = res.has_more ? res.next_cursor : void 0;
    } while (cursor);
    if (records.length === 0)
      return { statusCode: 404, headers: { ...corsHeaders, "Content-Type": "application/json" }, body: JSON.stringify({ error: "\u8CC7\u6599\u5EAB\u76EE\u524D\u7121\u8CC7\u6599" }) };
    const wb = XLSX.utils.book_new();
    const COLS = ["\u4FDD\u96AA\u516C\u53F8", "\u696D\u7E3E\u6708\u4EFD", "\u5546\u54C1\u540D\u7A31", "\u5E74\u671F", "\u4FDD\u8CBB", "\u5E63\u5225", "\u91D1\u984D\u55AE\u4F4D", "\u4E0A\u50B3\u6642\u9593"];
    const wsData = XLSX.utils.json_to_sheet(records, { header: COLS });
    wsData["!cols"] = [
      { wch: 16 },
      // 保險公司
      { wch: 12 },
      // 業績月份
      { wch: 32 },
      // 商品名稱
      { wch: 12 },
      // 年期
      { wch: 16 },
      // 保費
      { wch: 8 },
      // 幣別
      { wch: 10 },
      // 金額單位
      { wch: 22 }
      // 上傳時間
    ];
    XLSX.utils.book_append_sheet(wb, wsData, "\u4FDD\u96AA\u5546\u54C1\u8CC7\u6599");
    const now = (/* @__PURE__ */ new Date()).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" });
    const companies = [...new Set(records.map((r) => r["\u4FDD\u96AA\u516C\u53F8"]).filter(Boolean))];
    const products = [...new Set(records.map((r) => r["\u5546\u54C1\u540D\u7A31"]).filter(Boolean))];
    const statsRows = [
      { \u9805\u76EE: "\u7E3D\u7B46\u6578", \u6578\u503C: records.length },
      { \u9805\u76EE: "\u4FDD\u96AA\u516C\u53F8\u6578", \u6578\u503C: companies.length },
      { \u9805\u76EE: "\u5546\u54C1\u7A2E\u985E\u6578", \u6578\u503C: products.length },
      { \u9805\u76EE: "\u532F\u51FA\u6642\u9593", \u6578\u503C: now }
    ];
    const wsStats = XLSX.utils.json_to_sheet(statsRows);
    wsStats["!cols"] = [{ wch: 14 }, { wch: 30 }];
    XLSX.utils.book_append_sheet(wb, wsStats, "\u7D71\u8A08\u6458\u8981");
    const excelBase64 = XLSX.write(wb, { type: "base64", bookType: "xlsx" });
    const dateStr = (/* @__PURE__ */ new Date()).toLocaleDateString("zh-TW", { timeZone: "Asia/Taipei" }).replace(/\//g, "");
    const fileName = `\u4FDD\u96AA\u5546\u54C1\u8CC7\u6599\u5EAB_${dateStr}.xlsx`;
    return {
      statusCode: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "Content-Transfer-Encoding": "base64"
      },
      body: excelBase64,
      isBase64Encoded: true
    };
  } catch (err) {
    console.error("Download error:", err);
    return {
      statusCode: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ error: "\u4E0B\u8F09\u5931\u6557\uFF1A" + err.message })
    };
  }
};
//# sourceMappingURL=download-data.js.map
