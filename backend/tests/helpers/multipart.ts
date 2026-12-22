import { randomUUID } from 'node:crypto';

export interface MultipartRequest {
  payload: Buffer;
  headers: Record<string, string>;
}

export function buildMultipartFile(
  content: Buffer,
  filename = 'policy.pdf',
  mimeType = 'application/pdf',
  fieldName = 'file',
): MultipartRequest {
  const boundary = `----shadowboard-${randomUUID()}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([head, content, tail]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}
