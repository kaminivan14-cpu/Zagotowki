import { supabase } from "../supabase";
// Task attachments (РБ-014 → РБ-066 / У-061): one 5 MB limit per new file — the same number as the private bucket and
// file_register on the server; the types of the existing allow-list. Upload → storage (own folder) → file_register.
export { BUCKET, ATTACHMENT_LIMIT, ATTACHMENT_ACCEPT, ALLOWED_TYPES, fileProblem, namedScreenshot } from "./attachmentRules.js";
import { BUCKET } from "./attachmentRules.js";
// upload with real progress (XHR to the Storage REST endpoint with the user's own session); falls back to supabase-js
export async function uploadObject(file, objectKey, onProgress) {
  const url = import.meta.env?.VITE_SUPABASE_URL,
    key = import.meta.env?.VITE_SUPABASE_ANON_KEY || import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY;
  const session = (await supabase.auth.getSession())?.data?.session;
  if (!url || !key || !session?.access_token || typeof XMLHttpRequest === "undefined") {
    const { error } = await supabase.storage.from(BUCKET).upload(objectKey, file, { upsert: false, contentType: file.type });
    if (error) throw error;
    onProgress?.(1);
    return;
  }
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${url}/storage/v1/object/${BUCKET}/${objectKey.split("/").map(encodeURIComponent).join("/")}`);
    xhr.setRequestHeader("Authorization", `Bearer ${session.access_token}`);
    xhr.setRequestHeader("apikey", key);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("cache-control", "max-age=3600");
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve();
      } else {
        let body = null;
        try {
          body = JSON.parse(xhr.responseText);
        } catch {
          /* not JSON */
        }
        reject(Object.assign(new Error(body?.message || body?.error || `HTTP ${xhr.status}`), { status: xhr.status, tooLarge: xhr.status === 413 || /size|large/i.test(body?.message || "") }));
      }
    };
    xhr.onerror = () => reject(new Error("NETWORK"));
    xhr.send(file);
  });
}
export async function currentUserId() {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id;
}
// РБ-067: an attachment of the source is copied into the actor's own folder and registered for the copy (file_copy)
export async function copyAttachment({ sourceFileId, taskId, run }) {
  const { data, error } = await supabase.rpc("tasks_file", { p_id: sourceFileId });
  if (error || !data?.object_key) throw error || new Error("INVALID_ATTACHMENT");
  const uid = await currentUserId(),
    id = crypto.randomUUID(),
    objectKey = `${uid}/${id}`;
  const { error: copyError } = await supabase.storage.from(BUCKET).copy(data.object_key, objectKey);
  if (copyError) throw copyError;
  const saved = await run("file_copy", { source_file_id: sourceFileId, task_id: taskId, id, object_key: objectKey });
  if (!saved) throw new Error("FILE_COPY_FAILED");
  return saved;
}

// Open and download both pass the server read check (tasks_file) before a short-lived signed URL is issued.
export async function openTaskFile(file, download = false) {
  const { data, error } = await supabase.rpc("tasks_file", { p_id: file.id });
  if (error || !data) throw new Error("UNAVAILABLE");
  const { data: signed, error: signError } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(data.object_key, 60, download ? { download: file.name || data.name } : undefined);
  if (signError) throw signError;
  window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
}
