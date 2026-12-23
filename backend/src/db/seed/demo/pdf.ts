import assert from "node:assert/strict"

function buildPdf(stream: string) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ]
  let content = "%PDF-1.4\n"
  const offsets = [0]
  for (const [i, object] of objects.entries()) {
    offsets.push(content.length)
    content += `${i + 1} 0 obj\n${object}\nendobj\n`
  }
  const xref = content.length
  content += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((n) => `${String(n).padStart(10, "0")} 00000 n \n`)
    .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return content
}

export function samplePdf(code: string, attachment: number) {
  const stream = `BT /F1 16 Tf 50 760 Td (SWMS DEMONSTRATION CONTRACT) Tj 0 -30 Td /F1 11 Tf (${code} - attachment ${attachment}) Tj 0 -25 Td (Fictional test data. Not a signed contract.) Tj ET`
  return buildPdf(stream)
}

export function pdf(label: string) {
  assert.match(label, /^[a-zA-Z0-9 -]+$/)
  const stream = "BT /F1 14 Tf 60 720 Td (" + label + " - fictional SWMS data) Tj ET"
  return new File([buildPdf(stream)], label + ".pdf", { type: "application/pdf" })
}
