/* FOUNDRY-BUILT · EPUB to PDF — Foundry Tools (web). Uses ZipCore + PdfCore.
   An EPUB is a ZIP of XHTML. We unzip (our own INFLATE), follow the OPF spine for reading
   order, extract text, and lay it into a PDF (our own writer). All in the browser. */
(function () {
  "use strict";
  const { el, download, dropzone, readFile } = RW;
  const app = document.getElementById("app");

  function render() {
    const dz = el("div.rw-drop", null, "Drop an .epub file, or click to choose. ",
      el("div.rw-note", { style: { marginTop: ".3rem" } }, "Converted locally — never uploaded."));
    dropzone(dz, convert, { accept: ".epub" });
    app.replaceChildren(el("div.rw-card", null, dz,
      el("div.rw-row", { style: { marginTop: ".8rem" } },
        el("label.rw-label", { style: { margin: 0 } }, "Font size:"),
        el("input", { id: "fs", type: "number", value: "11", min: "8", max: "18", style: { maxWidth: "90px" } }),
        sel("size", [["a4", "A4"], ["letter", "Letter"]], "a4")),
      el("p.rw-note", { id: "status", style: { marginTop: ".7rem" } }, "Drop an EPUB to convert.")));
    document.getElementById("rw-year").textContent = new Date().getFullYear();
  }
  function sel(id, opts, val) { const s = el("select", { id }); opts.forEach(([v, t]) => s.append(el("option", { value: v, selected: v === val ? "" : null }, t))); return s; }

  const dec = b => new TextDecoder().decode(b);
  function stripHtml(html) {
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<\/(p|div|h[1-6]|li|br|tr)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  }

  async function convert(files) {
    const status = document.getElementById("status");
    status.textContent = "Unzipping…";
    let zip;
    try { zip = ZipCore.readZip(new Uint8Array(await readFile(files[0], "buffer"))); }
    catch (e) { status.innerHTML = `<span class="rw-err">${e.message}</span>`; return; }
    const byName = {}; zip.entries.forEach(e => byName[e.name] = e);

    // find OPF via container.xml, then spine order; fall back to sorted html
    let htmlFiles = [];
    try {
      const container = dec(zip.read(byName["META-INF/container.xml"]));
      const opfPath = (container.match(/full-path="([^"]+)"/) || [])[1];
      const opf = dec(zip.read(byName[opfPath]));
      const base = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";
      const manifest = {};
      opf.replace(/<item\b[^>]*id="([^"]+)"[^>]*href="([^"]+)"[^>]*>/gi, (_, id, href) => { manifest[id] = base + decodeURIComponent(href); return ""; });
      opf.replace(/<item\b[^>]*href="([^"]+)"[^>]*id="([^"]+)"[^>]*>/gi, (_, href, id) => { manifest[id] = base + decodeURIComponent(href); return ""; });
      const spine = [];
      opf.replace(/<itemref\b[^>]*idref="([^"]+)"/gi, (_, id) => { if (manifest[id]) spine.push(manifest[id]); return ""; });
      htmlFiles = spine.filter(n => byName[n]);
    } catch { /* fall through */ }
    if (!htmlFiles.length) htmlFiles = zip.entries.map(e => e.name).filter(n => /\.x?html?$/i.test(n)).sort();
    if (!htmlFiles.length) { status.innerHTML = `<span class="rw-err">No readable content found.</span>`; return; }

    status.textContent = `Extracting ${htmlFiles.length} sections & rendering PDF…`;
    const fs = +document.getElementById("fs").value || 11;
    const size = document.getElementById("size").value;
    const doc = PdfCore.create({ size });
    const [pw, ph] = size === "letter" ? PdfCore.LETTER : PdfCore.A4;
    const M = 50, lh = fs * 1.4, maxW = pw - M * 2;
    doc.addPage(size); let y = M;
    const writeLine = (text, bold) => {
      const words = text.split(/\s+/); let line = "";
      const flush = () => { if (y + lh > ph - M) { doc.addPage(size); y = M; } if (line) { doc.text(M, y, line, { size: fs, font: bold ? "Times-Bold" : "Times-Roman" }); y += lh; } line = ""; };
      for (const w of words) { const t = line ? line + " " + w : w; if (doc.widthOfText(t, fs) > maxW && line) flush(), line = w; else line = t; }
      flush();
    };
    for (const name of htmlFiles) {
      const text = stripHtml(dec(zip.read(byName[name])));
      for (const para of text.split("\n")) { if (!para.trim()) { y += lh * 0.5; continue; } writeLine(para.trim()); }
      y += lh; // gap between sections
    }
    download(new Blob([doc.save()], { type: "application/pdf" }), files[0].name.replace(/\.epub$/i, "") + ".pdf");
    status.innerHTML = `<span class="rw-ok">✓ Converted ${htmlFiles.length} sections to PDF.</span>`;
  }
  render();
})();
