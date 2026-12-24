import type { Attachment } from '../types';

const MAX_FILE_SIZE_BYTES = 7 * 1024 * 1024; // 7 MB

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'csv', 'json', 'ts', 'tsx', 'js', 'jsx',
  'py', 'go', 'rs', 'java', 'c', 'cpp', 'h', 'css', 'html', 'xml',
  'yaml', 'yml', 'toml', 'sql', 'sh', 'env', 'log',
]);

function getExtension(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export async function processFileList(
  files: FileList | File[],
): Promise<{ attachments: Attachment[]; errors: string[] }> {
  const attachments: Attachment[] = [];
  const errors: string[] = [];

  for (const file of Array.from(files)) {
    if (file.size > MAX_FILE_SIZE_BYTES) {
      errors.push(`${file.name} is larger than 7 MB.`);
      continue;
    }

    const ext = getExtension(file.name);
    let kind: Attachment['kind'] | null = null;
    let mimeType = file.type;

    if (file.type.startsWith('image/')) {
      kind = 'image';
      if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mimeType)) {
        errors.push(`${file.name} uses an unsupported image format. Use PNG, JPEG, WebP, or GIF.`);
        continue;
      }
    } else if (file.type === 'application/pdf' || ext === 'pdf') {
      kind = 'document';
      mimeType = 'application/pdf';
    } else if (file.type.startsWith('text/') || TEXT_EXTENSIONS.has(ext)) {
      kind = 'text';
      mimeType = file.type && file.type.startsWith('text/') ? file.type : 'text/plain';
    } else {
      errors.push(`${file.name} isn't supported. Attach images, PDFs, or text/code files.`);
      continue;
    }

    try {
      const data = await readFileAsBase64(file);
      attachments.push({
        id: crypto.randomUUID(),
        name: file.name,
        mimeType,
        data,
        size: file.size,
        kind,
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : `Failed to load ${file.name}.`);
    }
  }

  return { attachments, errors };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
