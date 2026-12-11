// Προετοιμασία του αρχείου πριν το ανέβασμα.
// Το Vercel δέχεται σώμα αιτήματος έως ~4,5 MB και κόβει τα μεγαλύτερα πριν
// φτάσουν στον κώδικά μας. Μια φωτογραφία κινητού συχνά το ξεπερνά, οπότε τη
// μικραίνουμε στον browser. Τα PDF δεν μικραίνουν εύκολα εδώ: μόνο όριο.

// Κοινό όριο για browser και server, με περιθώριο κάτω από τα 4,5 MB.
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_UPLOAD_LABEL = "4 MB";

// Μεγάλη πλευρά έως 2.400 px: τα γράμματα ενός λογαριασμού μένουν ευανάγνωστα,
// ενώ μια φωτογραφία 12 MP (4.000 × 3.000) πέφτει από ~4–6 MB σε ~0,5–1 MB.
const MAX_SIDE = 2400;
const JPEG_QUALITY = 0.85;
// Μικρές εικόνες (π.χ. screenshot) πάνε όπως είναι.
const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;

// Τρέχει μόνο στον browser (χρειάζεται canvas).
export async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;

  // imageOrientation: γυρίζει σωστά τις φωτογραφίες κινητού με βάση τα EXIF.
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= SHRINK_ABOVE_BYTES) {
    bitmap.close();
    return file;
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
  );
  // Αν για κάποιο λόγο δεν μίκρυνε, κρατάμε το αρχικό.
  if (!blob || blob.size >= file.size) return file;

  const name = file.name.replace(/\.\w+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg" });
}
