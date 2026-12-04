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
        const time = (r) => (r.date ? r.date.getTime() : null);
    return out.sort((a, b) => {
      const ta = time(a), tb = time(b);
      if (ta !== tb) {
        if (ta === null) return 1;   // rows without a date always last
        if (tb === null) return -1;
        return ta - tb; // oldest -> newest
      }
      const t = a.title.localeCompare(b.title);
      if (t !== 0) return t;
      return String(a.billNumber).localeCompare(String(b.billNumber));
    });
  }, [data, basicPrice, fromDate, toDate, financialYear, selectedUnit, selectedWorkType]);

  const sectionCount = new Set(rows.map((r) => r.title)).size;
  const showUnit = selectedUnit === "Group";
  const showWorkType = selectedWorkType === "Group";
  const fmt = (v) => Math.round(Number(v) || 0).toLocaleString("en-IN");

  const fmtQty = (v) => (Number(v) || 0).toFixed(2);

  // Totals shown at the bottom of the table / PDF / Excel
  const totalQty = Math.round(rows.reduce((sum, r) => sum + r.qty, 0) * 100) / 100;
  const totalPrice = rows.reduce((sum, r) => sum + r.rate, 0);
  // number of columns before "Qty (MT)" (used for the "Total" label)
  const labelSpan = 4 + (showUnit ? 1 : 0) + (showWorkType ? 1 : 0);

  const headers = () => {
    const h = ["S.No", "Received On"];
    if (showUnit) h.push("Unit");
    if (showWorkType) h.push("Work Type");
    h.push("Supplier", "Section", "Qty (MT)", "Bill No", "Basic Price (₹/MT)");
    return h;
  };
  const body = (formatted) =>
    rows.map((r, i) => {
      const x = [i + 1, r.dateText];
      if (showUnit) x.push(r.unit);
      if (showWorkType) x.push(r.workType);
      x.push(r.supplier, r.title, formatted ? fmtQty(r.qty) : r.qty, r.billNumber, formatted ? fmt(r.rate) : r.rate);
      return x;
    });
  const subtitle = () => {
    const p = [];
    if (hasPrice) p.push(`Basic Price: ${fmt(priceNum)}`);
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
    const sub = subtitle();
    const top = sub ? [["Basic Price Report"], [sub], []] : [["Basic Price Report"], []];
    const totalRow = h.map(() => "");
    totalRow[0] = "Total";
    totalRow[h.indexOf("Qty (MT)")] = totalQty;
    totalRow[h.indexOf("Basic Price (₹/MT)")] = totalPrice;
    const ws = XLSX.utils.aoa_to_sheet([...top, h, ...body(false), totalRow]);
    // Qty column shows two decimals (0.00) in Excel
    const qc = h.indexOf("Qty (MT)");
    for (let r = top.length + 1; r < top.length + 2 + rows.length; r++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c: qc })];
      if (cell) cell.z = "0.00";
    }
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
    const margin = 14;

    doc.setFontSize(16);
    doc.text("Basic Price Report", margin, 28);
    const sub = subtitle();
    if (sub) {
      doc.setFontSize(10);
      doc.text(sub, margin, 44);
    }

    // Each column is sized to its own content (header or longest value) so nothing is stretched
    const hdrs = headers().map((h) => (h === "Basic Price (₹/MT)" ? "Basic Price\n(Rs/MT)" : h));
    const bodyRows = body(true).map((r) => r.map((c) => String(c ?? "")));
    const fontSize = 7.5;
    const pad = 3;
    const left = ["Supplier", "Section"];
    const right = ["Qty (MT)", "Basic Price\n(Rs/MT)"];
    const maxWidth = { Supplier: 80, Section: 125 };
    const widthOf = (txt, style) => {
      doc.setFont("helvetica", style);
      doc.setFontSize(fontSize);
      return doc.getTextWidth(txt);
    };
    const widths = hdrs.map((h, i) => {
      const headW = Math.max(...h.split("\n").map((t) => widthOf(t, "bold")));
      const cellW = bodyRows.reduce((m, r) => Math.max(m, widthOf(r[i], "normal")), 0);
      const totalTxt = h === "Qty (MT)" ? fmtQty(totalQty) : right.includes(h) ? fmt(totalPrice) : "";
      const totalW = totalTxt ? widthOf(totalTxt, "bold") : 0;
      const w = Math.ceil(Math.max(headW, cellW, totalW) + pad * 2 + 1);
      // Cap long text columns so one long name can't widen the whole column; longer names wrap
      const cap = maxWidth[h];
      return cap ? Math.min(w, cap) : w;
    });
    // If the table is wider than the page, shrink only the text columns (they wrap)
    const avail = doc.internal.pageSize.getWidth() - margin * 2;
    let total = widths.reduce((a, b) => a + b, 0);
    if (total > avail) {
      const flexIdx = hdrs.map((h, i) => (left.includes(h) ? i : -1)).filter((i) => i >= 0);
      const flexTotal = flexIdx.reduce((a, i) => a + widths[i], 0);
      const target = Math.max(flexTotal - (total - avail), flexIdx.length * 40);
      flexIdx.forEach((i) => { widths[i] = Math.floor((widths[i] / flexTotal) * target); });
      total = widths.reduce((a, b) => a + b, 0);
    }
    const columnStyles = {};
    hdrs.forEach((h, i) => {
      columnStyles[i] = {
        cellWidth: widths[i],
        halign: left.includes(h) ? "left" : right.includes(h) ? "right" : "center",
      };
    });

    autoTable(doc, {
      head: [hdrs],
      body: bodyRows,
      foot: [[
        { content: "Total", colSpan: labelSpan, styles: { halign: "right" } },
        { content: fmtQty(totalQty), styles: { halign: "right" } },
        "",
        { content: fmt(totalPrice), styles: { halign: "right" } },
      ]],
      showFoot: "lastPage",
      footStyles: {
        fillColor: [230, 240, 255], textColor: [20, 40, 80], fontStyle: "bold",
        fontSize, valign: "middle",
      },
      startY: sub ? 54 : 40,
      margin: { left: margin, right: margin },
      tableWidth: total,
      theme: "grid",
      styles: {
        fontSize, cellPadding: { top: 2.5, bottom: 2.5, left: pad, right: pad },
        valign: "middle", overflow: "linebreak",
        lineColor: [200, 210, 225], lineWidth: 0.4, textColor: [30, 30, 30],
      },
      headStyles: {
        fillColor: [230, 240, 255], textColor: [20, 40, 80], fontStyle: "bold",
        fontSize, valign: "middle", halign: "center",
      },
      columnStyles,
      // keep header text centred over left/right aligned columns
      didParseCell: (d) => {
        if (d.section === "head") d.cell.styles.halign = "center";
      },
      rowPageBreak: "avoid",
      showHead: "everyPage",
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
                <th className="bp-col-date">Received On</th>
                {showUnit && <th>Unit</th>}
                {showWorkType && <th>Work Type</th>}
                <th>Supplier</th>
                <th className="bp-col-section">Section</th>
                <th>Qty (MT)</th>
                <th>Bill No</th>
                <th className="bp-col-price">Basic Price (₹/MT)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key}>
                  <td className="bp-center">{i + 1}</td>
                  <td className="bp-center">{r.dateText}</td>
                  {showUnit && <td className="bp-center">{r.unit}</td>}
                  {showWorkType && <td className="bp-center">{r.workType}</td>}
                  <td className="bp-center">{r.supplier}</td>
                  <td className="bp-left bp-section-cell">{r.title}</td>
                  <td className="bp-right">{fmtQty(r.qty)}</td>
                  <td className="bp-center">{r.billNumber}</td>
                  <td className="bp-right bp-price-cell">{fmt(r.rate)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bp-total-row">
                <td colSpan={labelSpan} className="bp-right">Total</td>
                <td className="bp-right">{fmtQty(totalQty)}</td>
                <td></td>
                <td className="bp-right">{fmt(totalPrice)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>
    </div>
  );
}