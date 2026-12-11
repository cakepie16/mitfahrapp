// Profilbilder beim Hochladen quadratisch zuschneiden und auf 256 × 256 px verkleinern.

export async function quadratischVerkleinern(datei: Blob, groesse = 256, zoom = 1, versatz = { x: 0, y: 0 }): Promise<Blob> {
  const bild = await createImageBitmap(datei);
  const seite = Math.min(bild.width, bild.height) / zoom;
  const sx = Math.max(0, Math.min(bild.width - seite, (bild.width - seite) / 2 + versatz.x * seite));
  const sy = Math.max(0, Math.min(bild.height - seite, (bild.height - seite) / 2 + versatz.y * seite));
  const canvas = document.createElement('canvas');
  canvas.width = groesse;
  canvas.height = groesse;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bild, sx, sy, seite, seite, 0, 0, groesse, groesse);
  bild.close();
  return new Promise((ok, fehler) =>
    canvas.toBlob((b) => (b ? ok(b) : fehler(new Error('Bild konnte nicht erstellt werden'))), 'image/jpeg', 0.85),
  );
}
