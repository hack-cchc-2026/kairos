// Writes a text-layer PDF with one page per string, using a built-in font.
/** @param {string[]} pages @param {{page:number,hex:string}|undefined} [image] */
export function pdf(pages, image = undefined) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [" +
      pages.map((_, i) => 4 + i * 2 + " 0 R").join(" ") +
      "] /Count " +
      pages.length +
      " >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  for (const [i, text] of pages.entries()) {
    const lines = text.match(/.{1,90}(\s|$)/g) ?? [""];
    const raster =
      image?.page === i + 1
        ? " q 520 0 0 90 30 600 cm BI /W 520 /H 90 /CS /G /BPC 1 /F [/AHx /Fl] ID " +
          image.hex +
          "> EI Q"
        : "";
    const body =
      "BT /F1 11 Tf 14 TL 50 790 Td " +
      lines
        .map((line) => "(" + line.trim().replace(/[\\()]/g, "\\$&") + ") '")
        .join(" ") +
      " ET" +
      raster;
    objects.push(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents " +
        (5 + i * 2) +
        " 0 R >>",
      "<< /Length " +
        Buffer.byteLength(body, "latin1") +
        " >>\nstream\n" +
        body +
        "\nendstream",
    );
  }
  let out = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = Buffer.byteLength(out, "latin1");
    out += i + 1 + " 0 obj\n" + object + "\nendobj\n";
    return offset;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out +=
    "xref\n0 " +
    (objects.length + 1) +
    "\n0000000000 65535 f \n" +
    offsets.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") +
    "trailer\n<< /Size " +
    (objects.length + 1) +
    " /Root 1 0 R >>\nstartxref\n" +
    xref +
    "\n%%EOF\n";
  return Buffer.from(out, "latin1");
}
