import React, { useEffect, useMemo, useState } from "react";
import { db } from "../../firebase";
import { collection, getDocs } from "firebase/firestore";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import "./BasicPriceReport.css";

// Accepts dd-mm-yyyy or yyyy-mm-dd, returns a Date (or null)
const parseDate = (s) => {
  if (!s) return null;
  const a = String(s).match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (a) return new Date(`${a[3]}-${a[2]}-${a[1]}`);
  const b = String(s).match(/^\d{4}-\d{2}-\d{2}$/);
  return b ? new Date(s) : null;
};
const toDDMMYYYY = (s) => {
  const d = parseDate(s);
  if (!d || isNaN(d)) return s || "";
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`;
};

export default function BasicPriceReport() {
  const [data, setData] = useState([]);
  const [workTypes, setWorkTypes] = useState([]);

  const [basicPrice, setBasicPrice] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [financialYear, setFinancialYear] = useState("all");
  const [selectedUnit, setSelectedUnit] = useState("Group");
  const [selectedWorkType, setSelectedWorkType] = useState("Group");

  useEffect(() => {
    async function fetchData() {
      try {
        const snap = await getDocs(collection(db, "entries"));
        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setData(items);
        setWorkTypes([...new Set(items.map((i) => i["Work Type"] || "Unknown"))]);
      } catch (e) {
        console.error("Error fetching data:", e);
      }
    }
    fetchData();
  }, []);

  const buildGroupLabel = (size, width, len) => {
    let label = size || "";
    if (width && len) label += ` x ${width} x ${len}`;
    else if (width) label += ` x ${width}`;
    else if (len) label += ` x ${len}`;
    return label;
  };
  const buildFullTitle = (section, size, width, len) => {
    const label = buildGroupLabel(size, width, len);
    return label ? `${section} - ${label}` : section;
  };

  const priceNum = Number(basicPrice);
  const hasPrice = basicPrice !== "" && priceNum > 0;

  // Every purchase line whose basic rate equals the typed price
  const rows = useMemo(() => {
    const from = fromDate ? new Date(fromDate) : null;
    const to = toDate ? new Date(toDate) : null;
    const out = [];
    data.forEach((entry) => {
      if (financialYear !== "all" && entry.FinancialYear !== financialYear) return;
      if (selectedUnit !== "Group" && entry.Unit !== selectedUnit) return;
      if (selectedWorkType !== "Group" && (entry["Work Type"] || "Unknown") !== selectedWorkType) return;

      const d = parseDate(entry["Received On"]);
      if (from && (!d || d < from)) return;
      if (to && (!d || d > to)) return;

      (Array.isArray(entry.items) ? entry.items : []).forEach((item) => {
        const rate = Math.round(Number(item["Item Per Rate"]) || 0);
        if (hasPrice && rate !== Math.round(priceNum)) return;
        const section = (item["Section"] || "Unknown").toString().trim();
        const size = (item["Size"] || "").toString().trim();
        const width = (item["Width"] || "").toString().trim();
        const len = (item["Item Length"] || "").toString().trim();
        out.push({
          key: `${entry.id}-${out.length}`,
          title: buildFullTitle(section, size, width, len),
          unit: entry.Unit || "",
          workType: entry["Work Type"] || "",
          supplier: entry["Name of the Supplier"] || "",
          billNumber: entry["Bill Number"] || "",
          qty: Number(item["Quantity in Metric Tons"]) || 0,
          rate,
          date: d,
          dateText: toDDMMYYYY(entry["Received On"]),
        });
      });
    });
    return out.sort((a, b) => {
      if (a.rate !== b.rate) return a.rate - b.rate; // lowest price -> highest price
      const t = a.title.localeCompare(b.title);
      if (t !== 0) return t;
      return (b.date?.getTime() || 0) - (a.date?.getTime() || 0); // latest first
    });
  }, [data, basicPrice, fromDate, toDate, financialYear, selectedUnit, selectedWorkType]);

  const sectionCount = new Set(rows.map((r) => r.title)).size;
  const showUnit = selectedUnit === "Group";
  const showWorkType = selectedWorkType === "Group";
  const fmt = (v) => Math.round(Number(v) || 0).toLocaleString("en-IN");

  const headers = () => {
    const h = ["S.No", "Section"];
    if (showUnit) h.push("Unit");
    if (showWorkType) h.push("Work Type");
    h.push("Supplier", "Bill No", "Qty (MT)", "Basic Price (₹/MT)", "Date");
    return h;
  };
  const body = (formatted) =>
    rows.map((r, i) => {
      const x = [i + 1, r.title];
      if (showUnit) x.push(r.unit);
      if (showWorkType) x.push(r.workType);
      x.push(r.supplier, r.billNumber, r.qty, formatted ? fmt(r.rate) : r.rate, r.dateText);
      return x;
    });
  const subtitle = () => {
    const p = [hasPrice ? `Basic Price: ${fmt(priceNum)}` : "All Basic Prices (Lowest to Highest)"];
    if (fromDate || toDate) p.push(`${toDDMMYYYY(fromDate) || "…"} to ${toDDMMYYYY(toDate) || "…"}`);
    if (financialYear !== "all") p.push(financialYear);
    if (selectedUnit !== "Group") p.push(selectedUnit);
    if (selectedWorkType !== "Group") p.push(selectedWorkType);
    return p.join(" | ");
  };

  const check = () => {
    if (rows.length === 0) { alert("No data to export"); return false; }
    return true;
  };

  const exportExcel = () => {
    if (!check()) return;
    const h = headers();
    const ws = XLSX.utils.aoa_to_sheet([["Basic Price Report"], [subtitle()], [], h, ...body(false)]);
    ws["!cols"] = h.map((c) => ({ wch: c === "Section" ? 30 : 16 }));
    ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: h.length - 1 } }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Basic Price");
    const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    XLSX.writeFile(wb, `basic_price_report_${ts}.xlsx`);
  };

  const exportPDF = () => {
    if (!check()) return;
    const doc = new jsPDF("p", "pt", "a4");
    doc.setFontSize(16);
    doc.text("Basic Price Report", 14, 25);
    doc.setFontSize(10);
    doc.text(subtitle(), 14, 40);
    autoTable(doc, {
      head: [headers()],
      body: body(true),
      startY: 50,
      margin: { left: 14 },
      styles: { fontSize: 6.5, cellPadding: 0.5, halign: "center" },
      headStyles: { fillColor: [230, 240, 255], textColor: [0, 0, 0], fontStyle: "bold", cellPadding: 1 },
      columnStyles: { 1: { halign: "left", cellWidth: 150 } },
      rowPageBreak: "avoid",
    });
    doc.save("Basic_Price_Report.pdf");
  };

  const clearAll = () => {
    setBasicPrice(""); setFromDate(""); setToDate("");
    setFinancialYear("all"); setSelectedUnit("Group"); setSelectedWorkType("Group");
  };

  return (
    <div className="bp-container">
      <h1 className="bp-heading">Basic Price Report</h1>

      <div className="bp-input-box">
        <div className="bp-input-field">
          <label htmlFor="bp-price">Basic Price (₹ / MT):</label>
          <input id="bp-price" type="number" min="0" step="any" className="bp-input"
             value={basicPrice} onChange={(e) => setBasicPrice(e.target.value)} />
        </div>
        <div className="bp-input-field">
          <label htmlFor="bp-from">From Date:</label>
          <input id="bp-from" type="date" className="bp-input" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </div>
        <div className="bp-input-field">
          <label htmlFor="bp-to">To Date:</label>
          <input id="bp-to" type="date" className="bp-input" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </div>
      </div>

      <div className="bp-filter-container">
        <div className="bp-filter-row">
          <label htmlFor="bp-fy">Financial Year:</label>
          <select id="bp-fy" className="bp-select" value={financialYear} onChange={(e) => setFinancialYear(e.target.value)}>
            <option value="all">All Years</option>
            <option value="2024-25">2024-25</option>
            <option value="2025-26">2025-26</option>
            <option value="2026-27">2026-27</option>
            <option value="2027-28">2027-28</option>
          </select>
          <label htmlFor="bp-unit">Select Unit:</label>
          <select id="bp-unit" className="bp-select" value={selectedUnit} onChange={(e) => setSelectedUnit(e.target.value)}>
            <option value="Group">Group</option>
            {Array.from(new Set(data.map((i) => i.Unit).filter(Boolean))).sort().map((u, i) => (
              <option key={i} value={u}>{u}</option>
            ))}
          </select>
          <label htmlFor="bp-wt">Work Type:</label>
          <select id="bp-wt" className="bp-select" value={selectedWorkType} onChange={(e) => setSelectedWorkType(e.target.value)}>
            <option value="Group">Group</option>
            {workTypes.map((t, i) => (<option key={i} value={t}>{t}</option>))}
          </select>
          <button onClick={clearAll} className="bp-btn-clear">Clear All</button>
          <div className="bp-export-group">
            <button onClick={exportExcel} className="bp-btn-export bp-excel">Export Excel</button>
            <button onClick={exportPDF} className="bp-btn-export bp-pdf">Export PDF</button>
          </div>
        </div>
      </div>

      <div className="bp-table-container">
        {rows.length === 0 ? (
          <div className="bp-empty">
            {hasPrice
              ? `No section was purchased at ₹ ${fmt(priceNum)} for the selected filters.`
              : "No data available. Please add entries first."}
          </div>
        ) : (
          <table className="bp-table">
            <thead>
              <tr>
                <th className="bp-col-sno">S.No</th>
                <th className="bp-col-section">Section</th>
                {showUnit && <th>Unit</th>}
                {showWorkType && <th>Work Type</th>}
                <th>Supplier</th>
                <th>Bill No</th>
                <th>Qty (MT)</th>
                <th className="bp-col-price">Basic Price (₹/MT)</th>
                <th className="bp-col-date">Date</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key}>
                  <td className="bp-center">{i + 1}</td>
                  <td className="bp-left bp-section-cell">{r.title}</td>
                  {showUnit && <td className="bp-center">{r.unit}</td>}
                  {showWorkType && <td className="bp-center">{r.workType}</td>}
                  <td className="bp-center">{r.supplier}</td>
                  <td className="bp-center">{r.billNumber}</td>
                  <td className="bp-right">{r.qty}</td>
                  <td className="bp-right bp-price-cell">{fmt(r.rate)}</td>
                  <td className="bp-center">{r.dateText}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}