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

/**
 * Fotos von der Fahrt: Seitenverhältnis behalten, längste Seite höchstens `maxSeite` px, als JPEG.
 * Wird so lange stärker komprimiert, bis es unter `maxBytes` liegt (Speicher-Grenze 512 KB).
 */
export async function fotoVerkleinern(datei: Blob, maxSeite = 1280, maxBytes = 480 * 1024): Promise<Blob> {
  const bild = await createImageBitmap(datei);
  let faktor = Math.min(1, maxSeite / Math.max(bild.width, bild.height));
  try {
    for (let versuch = 0; versuch < 6; versuch++) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bild.width * faktor));
      canvas.height = Math.max(1, Math.round(bild.height * faktor));
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bild, 0, 0, canvas.width, canvas.height);
      const qualitaet = Math.max(0.5, 0.82 - versuch * 0.08);
      const blob = await new Promise<Blob>((ok, fehler) =>
        canvas.toBlob((b) => (b ? ok(b) : fehler(new Error('Bild konnte nicht erstellt werden'))), 'image/jpeg', qualitaet),
      );
      if (blob.size <= maxBytes) return blob;
      faktor *= 0.8;
    }
    throw new Error('Das Foto ist zu groß.');
  } finally {
    bild.close();
  }
}
