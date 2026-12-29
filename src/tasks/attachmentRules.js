// Attachment rules shared by the upload UI and the tests (no Supabase client here).
export const BUCKET = "tasks-private";
export const ATTACHMENT_LIMIT = 5242880; // 5 MB = 5 × 1024 × 1024 bytes
export const ATTACHMENT_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.xlsx,.xls,.docx,.doc";
export const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "application/vnd.ms-excel",
];
const EXT = {
  "application/pdf": /\.pdf$/i,
  "image/jpeg": /\.(jpg|jpeg)$/i,
  "image/png": /\.png$/i,
  "image/webp": /\.webp$/i,
  "text/plain": /\.(txt|csv)$/i,
  "text/csv": /\.csv$/i,
  "application/msword": /\.doc$/i,
  "application/vnd.ms-excel": /\.(xls|csv)$/i,
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": /\.docx$/i,
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": /\.xlsx$/i,
};
// null = fine, otherwise the reason shown next to the file
export function fileProblem(file) {
  if (!file || file.size < 1) return "empty";
  if (file.size > ATTACHMENT_LIMIT) return "too_large";
  if (!ALLOWED_TYPES.includes(file.type) || !EXT[file.type]?.test(file.name || "")) return "type";
  return null;
}
// a screenshot from the clipboard has no useful name («image.png»): name it by the moment it was pasted
export function namedScreenshot(file, now = new Date()) {
  if (!file?.type?.startsWith("image/")) return file;
  if (file.name && !/^image\.(png|jpe?g|webp)$/i.test(file.name)) return file;
  const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[file.type] || "png";
  const p = (n) => String(n).padStart(2, "0");
  const name = `screenshot-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}.${ext}`;
  try {
    return new File([file], name, { type: file.type, lastModified: now.getTime() });
  } catch {
    return Object.assign(file.slice(0, file.size, file.type), { name });
  }
}
