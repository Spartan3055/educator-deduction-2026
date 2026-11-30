/* Educator Deduction Splitter (tax year 2026). Runs only in this browser tab. Nothing is saved, sent, or stored. */
(function (root) {
  "use strict";

  // 2026 figures. Sources (retrieved Nov 30, 2026):
  //  - Rev. Proc. 2025-32 sec. 3.12: $350 limit for the Schedule 1 educator deduction (final).
  //  - Draft 2026 Instructions for Form 1040, Schedule 1 line 11: $700 if MFJ and both eligible, neither spouse over $350 (DRAFT).
  //  - Notice 2026-10: 72.5 cents per mile business standard mileage rate (final).
  //  - Rev. Proc. 2025-32 sec. 3.14: standard deduction $16,100 single/MFS, $24,150 HoH, $32,200 MFJ/QSS; +$1,650 / $2,050 aged or blind (final).
  //  - P.L. 119-21 sec. 70110 (IRC 67(b)(13), 67(g)): itemized educator expenses, no dollar limit, coaches added, PE/health nonathletic and
  //    "as part of instructional activity" allowed. P.L. 119-111 Div. B (IRC 62(d)): early childhood educators added (enacted Sept 18, 2026).
  var F = {
    taxYear: 2026,
    sch1Cap: 350,
    sch1CapBoth: 700,
    mileRate: 0.725,
    hours: 900,
    std: { single: 16100, mfs: 16100, hoh: 24150, mfj: 32200, qss: 32200 },
    agedBlind: 1650,
    agedBlindUnmarried: 2050
  };

  // Receipt categories: s1 = can count toward Schedule 1 (line 11); a = can count toward Schedule A (line 17k).
  var CATS = {
    classroom: { label: "Books, supplies, and materials used in the classroom", s1: true, a: true },
    tech: { label: "Computer equipment, software, or services used in the classroom", s1: true, a: true },
    pd: { label: "Professional development course (related to what or whom you teach)", s1: true, a: true },
    pe: { label: "Nonathletic supplies for a health or PE course", s1: false, a: true,
      s1why: "Schedule 1 excludes nonathletic supplies for health or physical education courses. The itemized layer allows them." },
    outside: { label: "Instructional materials used outside the classroom", s1: false, a: true,
      s1why: "Schedule 1 covers items used in the classroom. The itemized layer covers items used as part of instructional activity, not only in the classroom." },
    team: { label: "Team or sports program supplies (coaching, not a PE class)", s1: false, a: true, ask: true,
      s1why: "Schedule 1 covers items used in the classroom, so this tool keeps team or sports program items off Schedule 1." },
    homeschool: { label: "Home schooling", s1: false, a: false,
      why: "Expenses for home schooling don't qualify for either educator deduction." },
    personal: { label: "Personal, or not used for teaching", s1: false, a: false,
      why: "Only ordinary and necessary expenses connected with your work as an educator can qualify." },
    other: { label: "Not sure / other", s1: false, a: false, ask: true,
      why: "Not counted. Ask a tax preparer whether it qualifies." }
  };
  var TRIPS = {
    pd: { label: "Driving to or from a professional development course", count: true },
    supply: { label: "Trip to buy classroom supplies", count: false, ask: true,
      why: "Not counted. Notice 2026-10 says educators may deduct \u201ccertain\u201d unreimbursed travel but doesn't list which trips. Ask a tax preparer." },
    commute: { label: "Home to school and back (commuting)", count: false,
      why: "Commuting between home and your regular workplace is a personal expense (IRS Pub. 463)." },
    other: { label: "Other work driving", count: false, ask: true,
      why: "Not counted. Ask a tax preparer whether this trip qualifies." }
  };
  var ROLES = {
    k12: { label: "K-12 teacher, instructor, counselor, principal, or aide", s1: true },
    early: { label: "Early childhood (preschool, pre-K, or childcare) teacher, instructor, counselor, principal, or aide", s1: true },
    coach: { label: "Interscholastic sports coach or sports administrator (not also a teacher)", s1: false },
    none: { label: "None of these (for example college instructor, homeschool parent, private tutor)", s1: false }
  };

  function num(v) {
    if (v === null || v === undefined) return 0;
    var n = parseFloat(String(v).replace(/[$,\s]/g, ""));
    return isFinite(n) && n > 0 ? n : 0;
  }
  function r2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function money(n) {
    var neg = n < 0; n = Math.abs(n);
    var s = n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
    if (n % 1 && s.split(".")[1] && s.split(".")[1].length === 1) s += "0";
    return (neg ? "-$" : "$") + s;
  }

  function compute(inp) {
    inp = inp || {};
    var role = ROLES[inp.role] ? inp.role : "k12";
    var hours900 = inp.hours900 !== false;
    var facility = !!inp.facility;
    var filing = F.std[inp.filing] ? inp.filing : "single";
    var spouseEducator = !!inp.spouseEducator && (filing === "mfj");
    var otherItemized = r2(num(inp.otherItemized));
    var reductions = r2(num(inp.reductions));

    var eligible = role !== "none" && hours900 && (role !== "early" || facility);
    var roleWhy = "";
    if (role === "none") roleWhy = "Only early childhood or K-12 teachers, instructors, counselors, principals, aides, and (for the itemized layer) interscholastic coaches and sports administrators are eligible educators.";
    else if (!hours900) roleWhy = "An eligible educator must work at least 900 hours during a school year in that role.";
    else if (role === "early" && !facility) roleWhy = "For early childhood educators, the workplace must meet the \u201cschool\u201d test (see the facility question).";
    var s1Role = eligible && ROLES[role].s1;

    // Normalize rows: receipts and mileage trips become one list of items.
    var items = [];
    (inp.receipts || []).forEach(function (r, idx) {
      var amt = r2(num(r.amount));
      if (!amt && !(r.desc || "").trim()) return;
      var c = CATS[r.cat] ? r.cat : "other";
      items.push({ kind: "receipt", n: idx + 1, date: r.date || "", desc: (r.desc || "").trim(), cat: c, catLabel: CATS[c].label,
        amount: amt, reimbursed: !!r.reimbursed, miles: null });
    });
    (inp.trips || []).forEach(function (t, idx) {
      var miles = r2(num(t.miles));
      if (!miles && !(t.desc || "").trim()) return;
      var p = TRIPS[t.purpose] ? t.purpose : "other";
      items.push({ kind: "trip", n: idx + 1, date: t.date || "", desc: (t.desc || "").trim(), cat: "trip-" + p, catLabel: "Mileage: " + TRIPS[p].label,
        amount: r2(miles * F.mileRate), reimbursed: !!t.reimbursed, miles: miles, purpose: p });
    });

    var s1Pool = 0, aPool = 0, excludedTotal = 0, askItems = 0, teamItems = 0;
    items.forEach(function (it) {
      var s1 = false, a = false, why = "", s1why = "";
      if (it.kind === "receipt") {
        var c = CATS[it.cat]; s1 = c.s1; a = c.a; why = c.why || ""; s1why = c.s1why || "";
        if (c.ask) askItems++;
        if (it.cat === "team") teamItems++;
      } else {
        var t = TRIPS[it.purpose]; s1 = t.count; a = t.count; why = t.why || "";
        if (t.ask) askItems++;
      }
      if (it.reimbursed) { s1 = false; a = false; why = "Reimbursed amounts (not included in your W-2 box 1 wages) can't be deducted."; s1why = ""; }
      if (!eligible && (s1 || a)) { s1 = false; a = false; why = roleWhy; s1why = ""; }
      if (eligible && !s1Role && s1) { s1 = false; s1why = "Coaches and sports administrators qualify only for the itemized (Schedule A) layer."; }
      it.s1ok = s1; it.aok = a; it.why = why; it.s1why = s1why;
      it.status = a ? (s1 ? "Schedule 1 or Schedule A" : "Schedule A only") : "Excluded";
      if (s1) s1Pool += it.amount;
      if (a) aPool += it.amount; else excludedTotal += it.amount;
    });
    s1Pool = r2(s1Pool); aPool = r2(aPool); excludedTotal = r2(excludedTotal);

    var s1AfterRed = r2(Math.max(0, s1Pool - reductions));
    var aAfterRed = r2(Math.max(0, aPool - reductions));
    var sch1 = s1Role ? r2(Math.min(F.sch1Cap, s1AfterRed)) : 0;
    var schA = r2(Math.max(0, aAfterRed - sch1));
    var overCap = r2(Math.max(0, s1AfterRed - F.sch1Cap));

    // Row-level allocation (in the order entered): Schedule 1 is filled first from Schedule-1-eligible rows.
    var left = sch1;
    items.forEach(function (it) {
      it.toS1 = 0; it.toA = 0;
      if (it.s1ok) { it.toS1 = r2(Math.min(left, it.amount)); left = r2(left - it.toS1); }
      if (it.aok) it.toA = r2(it.amount - it.toS1);
    });
    var rowATotal = r2(items.reduce(function (s, it) { return s + it.toA; }, 0));
    var reductionApplied = r2(rowATotal - schA); // what the reductions took off the Schedule A side

    var std = F.std[filing];
    var itemizedTotal = r2(schA + otherItemized);
    var itemizeBetter = schA > 0 && itemizedTotal > std;

    var flags = [];
    flags.push({ id: "draft", level: "note", title: "Line numbers come from draft 2026 forms.",
      text: "Schedule 1 line 11 and Schedule A line 17k are from the draft 2026 forms (not for filing). Check the final forms and instructions before you file." });
    if (!eligible) flags.push({ id: "ineligible", level: "ask", title: "Not an eligible educator based on your answers. Ask a tax preparer.", text: roleWhy });
    if (role === "early") flags.push({ id: "early", level: "note", title: "Early childhood educators are newly eligible for 2026.",
      text: "Public Law 119-111 (signed Sept 18, 2026) added early childhood educators. The workplace must be a school or childcare facility that serves more than 2 children under age 6 who don't live there, and that runs at public expense or receives a fee, payment, or grant (for-profit is fine). The draft 2026 Form 1040 instructions and Pub. 529 reflect this." });
    if (role === "coach" && eligible) flags.push({ id: "coach", level: "note", title: "Coaches: Schedule A only.",
      text: "Interscholastic coaches and sports administrators were added only for the itemized deduction (IRC 67(g), from P.L. 119-21). The Schedule 1 line 11 instructions don't list them. So the whole amount goes to Schedule A line 17k, which helps only if you itemize." });
    if (teamItems && eligible) flags.push({ id: "team", level: "ask", title: "Team or sports program items. Ask a tax preparer.",
      text: "The itemized layer covers items used \u201cas part of instructional activity.\u201d The draft guidance doesn't say exactly how that applies to team or sports program supplies. This tool counts them on Schedule A only." });
    if (askItems) flags.push({ id: "unsure", level: "ask", title: "Some rows were left out as \u201cask a preparer.\u201d",
      text: "Rows marked \u201cNot sure / other,\u201d supply-run mileage, or other work driving are not in the totals. Take them to a tax preparer." });
    if (reductions > 0) flags.push({ id: "reductions", level: "ask", title: "Reductions entered. Ask a tax preparer.",
      text: "Pub. 529 says to reduce qualified expenses by excludable savings bond interest (Form 8815), nontaxable 529 plan or Coverdell earnings, and reimbursements not reported in W-2 box 1. This tool takes the amount off both layers; confirm how it applies to the itemized amount." });
    if (overCap > 0 && s1Role) flags.push({ id: "overcap", level: "note", title: money(overCap) + " of Schedule-1-type expenses is over the " + money(F.sch1Cap) + " limit.",
      text: "That part moves to Schedule A line 17k. The draft Pub. 529 example: $1,200 of expenses becomes $350 on Schedule 1 and $850 on Schedule A. The same dollar can't be claimed on both." });
    if (spouseEducator) flags.push({ id: "spouse", level: "note", title: "Both spouses are educators.",
      text: "On a joint return the Schedule 1 limit is " + money(F.sch1CapBoth) + ", but neither spouse can claim more than " + money(F.sch1Cap) + " of their own expenses. Run this page once for each spouse, add the two Schedule 1 amounts, and add your spouse's Schedule A amount to \u201cother itemized deductions.\u201d" });
    if (filing === "mfs") flags.push({ id: "mfs", level: "note", title: "Married filing separately.",
      text: "You can't take the standard deduction if your spouse itemizes (draft 2026 Form 1040 instructions)." });
    if (schA > 0) flags.push({ id: "itemize", level: itemizeBetter ? "note" : "note",
      title: itemizeBetter ? "Itemizing may give you the larger deduction." : "The standard deduction looks larger.",
      text: itemizeBetter
        ? "Your itemized total of " + money(itemizedTotal) + " (" + money(schA) + " on line 17k plus " + money(otherItemized) + " of other itemized deductions) is more than the " + money(std) + " standard deduction for your filing status. The line 17k amount counts only if you itemize."
        : "Your itemized total of " + money(itemizedTotal) + " is not more than the " + money(std) + " standard deduction for your filing status. If you take the standard deduction, the line 17k amount doesn't lower your tax. The Schedule 1 amount still counts either way." });
    if (schA > 0) flags.push({ id: "high", level: "note", title: "High incomes: a new limit on itemized deductions.",
      text: "Starting in 2026, itemized deductions are trimmed for taxpayers in the 37% bracket (P.L. 119-21 sec. 70111). If that's you, ask a preparer." });
    flags.push({ id: "records", level: "note", title: "Keep the receipts.",
      text: "Pub. 529 says to keep records (receipts, canceled checks, statements) to back up your deductions. Print or save the audit log below with them." });

    return { F: F, role: role, eligible: eligible, s1Role: s1Role, filing: filing, items: items,
      s1Pool: s1Pool, aPool: aPool, reductions: reductions, s1AfterRed: s1AfterRed, aAfterRed: aAfterRed,
      sch1: sch1, schA: schA, total: r2(sch1 + schA), overCap: overCap, excludedTotal: excludedTotal,
      reductionApplied: reductionApplied, std: std, otherItemized: otherItemized, itemizedTotal: itemizedTotal,
      itemizeBetter: itemizeBetter, flags: flags };
  }

  function csvCell(v) { var s = String(v === null || v === undefined ? "" : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function toCSV(res) {
    var head = ["Row", "Type", "Date", "Description", "Category", "Miles", "Amount", "Reimbursed", "Status", "To Schedule 1 line 11", "To Schedule A line 17k", "Reason"];
    var lines = [head.join(",")];
    res.items.forEach(function (it) {
      var reason = [it.s1why, it.why].filter(Boolean).join(" ");
      lines.push([it.kind === "trip" ? "M" + it.n : "R" + it.n, it.kind === "trip" ? "Mileage" : "Receipt", it.date, it.desc, it.catLabel,
        it.miles === null ? "" : it.miles, it.amount.toFixed(2), it.reimbursed ? "Yes" : "No", it.status, it.toS1.toFixed(2), it.toA.toFixed(2), reason].map(csvCell).join(","));
    });
    lines.push("");
    lines.push(["", "", "", "Reductions applied to Schedule A side", "", "", "", "", "", "", (-res.reductionApplied).toFixed(2), ""].map(csvCell).join(","));
    lines.push(["", "", "", "TOTAL Schedule 1 line 11 (draft form)", "", "", "", "", "", res.sch1.toFixed(2), "", ""].map(csvCell).join(","));
    lines.push(["", "", "", "TOTAL Schedule A line 17k (draft form)", "", "", "", "", "", "", res.schA.toFixed(2), ""].map(csvCell).join(","));
    lines.push(["", "", "", "Excluded", "", "", res.excludedTotal.toFixed(2), "", "", "", "", ""].map(csvCell).join(","));
    lines.push(csvCell("Educational worksheet from Educator Deduction Splitter (tax year 2026). Not tax advice. Mileage at 72.5 cents per mile (Notice 2026-10)."));
    return lines.join("\r\n") + "\r\n";
  }

  root.EducatorSplit = { compute: compute, money: money, toCSV: toCSV, F: F, CATS: CATS, TRIPS: TRIPS, ROLES: ROLES };
  if (typeof module !== "undefined") module.exports = root.EducatorSplit;

  // ---------- DOM binding ----------
  if (typeof document === "undefined") return;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function opts(map, sel) { return Object.keys(map).map(function (k) { return '<option value="' + k + '"' + (k === sel ? " selected" : "") + ">" + esc(map[k].label) + "</option>"; }).join(""); }

  function addReceipt(d) {
    d = d || {};
    var tb = $("receipts"); var tr = document.createElement("tr");
    tr.innerHTML = '<td data-l="Date"><input type="date" class="r-date" aria-label="Date" value="' + esc(d.date || "") + '"></td>' +
      '<td data-l="What"><input type="text" class="r-desc" aria-label="What you bought" placeholder="e.g. books for class library" value="' + esc(d.desc || "") + '"></td>' +
      '<td data-l="Category"><select class="r-cat" aria-label="Category">' + opts(CATS, d.cat || "classroom") + "</select></td>" +
      '<td data-l="Amount"><input type="number" class="r-amt" aria-label="Amount" inputmode="decimal" min="0" step="0.01" placeholder="0" value="' + esc(d.amount || "") + '"></td>' +
      '<td><label class="mini"><input type="checkbox" class="r-reim"' + (d.reimbursed ? " checked" : "") + '> Reimbursed</label></td>' +
      '<td><button type="button" class="x" aria-label="Remove row">\u00d7</button></td>';
    tb.appendChild(tr);
  }
  function addTrip(d) {
    d = d || {};
    var tb = $("trips"); var tr = document.createElement("tr");
    tr.innerHTML = '<td data-l="Date"><input type="date" class="t-date" aria-label="Date" value="' + esc(d.date || "") + '"></td>' +
      '<td data-l="Where"><input type="text" class="t-desc" aria-label="Trip" placeholder="e.g. district PD workshop" value="' + esc(d.desc || "") + '"></td>' +
      '<td data-l="Purpose"><select class="t-purpose" aria-label="Purpose">' + opts(TRIPS, d.purpose || "pd") + "</select></td>" +
      '<td data-l="Miles"><input type="number" class="t-miles" aria-label="Miles" inputmode="decimal" min="0" step="0.1" placeholder="0" value="' + esc(d.miles || "") + '"></td>' +
      '<td><label class="mini"><input type="checkbox" class="t-reim"' + (d.reimbursed ? " checked" : "") + '> Reimbursed</label></td>' +
      '<td><button type="button" class="x" aria-label="Remove row">\u00d7</button></td>';
    tb.appendChild(tr);
  }
  function readRows() {
    var receipts = [].map.call(document.querySelectorAll("#receipts tr"), function (tr) {
      return { date: tr.querySelector(".r-date").value, desc: tr.querySelector(".r-desc").value, cat: tr.querySelector(".r-cat").value,
        amount: tr.querySelector(".r-amt").value, reimbursed: tr.querySelector(".r-reim").checked };
    });
    var trips = [].map.call(document.querySelectorAll("#trips tr"), function (tr) {
      return { date: tr.querySelector(".t-date").value, desc: tr.querySelector(".t-desc").value, purpose: tr.querySelector(".t-purpose").value,
        miles: tr.querySelector(".t-miles").value, reimbursed: tr.querySelector(".t-reim").checked };
    });
    return { receipts: receipts, trips: trips };
  }
  var last = null;
  function render() {
    var rows = readRows();
    var role = $("role").value;
    $("facility-wrap").hidden = role !== "early";
    $("spouse-wrap").hidden = $("filing").value !== "mfj";
    var res = compute({ role: role, hours900: $("hours900").checked, facility: $("facility").checked, filing: $("filing").value,
      spouseEducator: $("spouseEducator").checked, otherItemized: $("otherItemized").value, reductions: $("reductions").value,
      receipts: rows.receipts, trips: rows.trips });
    last = res;
    var m = money;
    $("out-s1").textContent = m(res.sch1);
    $("out-a").textContent = m(res.schA);
    $("out-total").textContent = m(res.total);
    $("out-ex").textContent = m(res.excludedTotal);
    $("flags").innerHTML = res.flags.map(function (f) {
      return '<div class="flag ' + f.level + '"><strong>' + esc(f.title) + "</strong><p>" + esc(f.text) + "</p></div>";
    }).join("");
    var ex = res.items.filter(function (it) { return !it.aok || it.s1why; });
    $("excluded").innerHTML = ex.length ? "<ul>" + ex.map(function (it) {
      return "<li><strong>" + esc(it.desc || it.catLabel) + "</strong> (" + m(it.amount) + "): " + esc(it.aok ? "Schedule A only. " + it.s1why : "Excluded. " + it.why) + "</li>";
    }).join("") + "</ul>" : '<p class="tiny">Nothing excluded so far.</p>';
    // audit log
    var name = ($("who").value || "").trim() || "[Your name]";
    var body = res.items.map(function (it) {
      return "<tr><td>" + (it.kind === "trip" ? "M" : "R") + it.n + "</td><td>" + esc(it.date) + "</td><td>" + esc(it.desc) + "</td><td>" + esc(it.catLabel) +
        (it.miles !== null ? " (" + it.miles + " mi \u00d7 $0.725)" : "") + (it.reimbursed ? " \u2014 reimbursed" : "") + '</td><td class="num">' + m(it.amount) +
        '</td><td class="num">' + m(it.toS1) + '</td><td class="num">' + m(it.toA) + "</td></tr>";
    }).join("");
    $("audit").innerHTML = "<h3>Educator expense audit log \u2014 tax year 2026</h3><p><strong>Educator:</strong> " + esc(name) +
      " &nbsp; <strong>Role:</strong> " + esc(ROLES[res.role].label) + "</p>" +
      '<div class="tablewrap"><table><thead><tr><th>#</th><th>Date</th><th>Description</th><th>Category</th><th class="num">Amount</th><th class="num">Sch. 1</th><th class="num">Sch. A</th></tr></thead><tbody>' +
      (body || '<tr><td colspan="7">No rows yet.</td></tr>') +
      (res.reductionApplied > 0 ? '<tr><td colspan="6">Reductions (Form 8815 interest, 529 / Coverdell earnings, other)</td><td class="num">-' + m(res.reductionApplied) + "</td></tr>" : "") +
      '<tr class="tot"><td colspan="5">Schedule 1 (Form 1040), line 11 \u2014 draft 2026 form</td><td class="num">' + m(res.sch1) + '</td><td></td></tr>' +
      '<tr class="tot"><td colspan="6">Schedule A (Form 1040), line 17k \u2014 draft 2026 form (only if you itemize)</td><td class="num">' + m(res.schA) + "</td></tr>" +
      '<tr><td colspan="4">Excluded rows (not deducted)</td><td class="num">' + m(res.excludedTotal) + '</td><td colspan="2"></td></tr></tbody></table></div>' +
      '<p class="tiny">Prepared with the free Educator Deduction Splitter. Educational only, not tax advice. Line numbers are from draft 2026 IRS forms. Review with a tax preparer before filing. Keep the receipts.</p>';
  }

  document.addEventListener("DOMContentLoaded", function () {
    var form = $("calc"); if (!form) return;
    addReceipt(); addReceipt(); addReceipt(); addTrip();
    form.addEventListener("input", render);
    form.addEventListener("change", render);
    form.addEventListener("submit", function (e) { e.preventDefault(); render(); });
    form.addEventListener("click", function (e) {
      if (e.target.classList.contains("x")) { var tr = e.target.closest("tr"); tr.parentNode.removeChild(tr); render(); }
    });
    $("add-receipt").addEventListener("click", function () { addReceipt(); render(); });
    $("add-trip").addEventListener("click", function () { addTrip(); render(); });
    $("print").addEventListener("click", function () { render(); window.print(); });
    $("csv").addEventListener("click", function () {
      render();
      var a = document.createElement("a");
      a.href = "data:text/csv;charset=utf-8," + encodeURIComponent(toCSV(last));
      a.download = "educator-expenses-2026.csv";
      document.body.appendChild(a); a.click(); a.parentNode.removeChild(a);
    });
    $("clear").addEventListener("click", function () {
      setTimeout(function () { $("receipts").innerHTML = ""; $("trips").innerHTML = ""; addReceipt(); addReceipt(); addReceipt(); addTrip(); render(); }, 0);
    });
    $("example").addEventListener("click", function () {
      $("receipts").innerHTML = ""; $("trips").innerHTML = "";
      [{ date: "2026-08-10", desc: "Example: classroom library books", cat: "classroom", amount: 420 },
       { date: "2026-08-14", desc: "Example: art supplies", cat: "classroom", amount: 260 },
       { date: "2026-09-03", desc: "Example: reading app subscription", cat: "tech", amount: 120 },
       { date: "2026-10-01", desc: "Example: PE class pinnies and cones (nonathletic)", cat: "pe", amount: 90 },
       { date: "2026-10-20", desc: "Example: field trip materials", cat: "outside", amount: 75 },
       { date: "2026-11-05", desc: "Example: supplies paid back by PTA", cat: "classroom", amount: 50, reimbursed: true }].forEach(addReceipt);
      [{ date: "2026-07-15", desc: "Example: summer PD workshop", purpose: "pd", miles: 160 },
       { date: "2026-09-01", desc: "Example: daily drive to school", purpose: "commute", miles: 400 }].forEach(addTrip);
      render();
    });
    render();
  });
})(typeof window !== "undefined" ? window : globalThis);
