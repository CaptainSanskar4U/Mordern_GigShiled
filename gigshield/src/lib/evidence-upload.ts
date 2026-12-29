import type { EvidenceCategory } from './evidence-logic';

export async function computeFileSha256Hex(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface UploadEvidenceBlobResult<TCase = unknown> {
  evidence: {
    id: string;
    fileName: string;
    sha256: string;
    evidenceCategory: EvidenceCategory;
  };
  case: TCase;
}

export function uploadEvidenceBlobWithProgress<TCase = unknown>(params: {
  caseId: string;
  file: File;
  token: string;
  category: EvidenceCategory;
  notes?: string;
  sha256?: string;
  sourceLabel?: string;
  onProgress?: (percent: number) => void;
}): Promise<UploadEvidenceBlobResult<TCase>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/v1/cases/${encodeURIComponent(params.caseId)}/evidence/blob`, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'GigShield');
    if (params.token && params.token !== 'cookie-session') {
      xhr.setRequestHeader('Authorization', `Bearer ${params.token}`);
    }
    xhr.setRequestHeader('Content-Type', params.file.type || 'application/octet-stream');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(params.file.name));
    xhr.setRequestHeader('X-File-Type', encodeURIComponent(params.file.type || 'application/octet-stream'));
    xhr.setRequestHeader('X-Evidence-Category', encodeURIComponent(params.category));
    if (params.notes?.trim()) {
      xhr.setRequestHeader('X-Evidence-Notes', encodeURIComponent(params.notes.trim().slice(0, 400)));
    }
    if (params.sha256) {
      xhr.setRequestHeader('X-File-Sha256', params.sha256);
    }
    if (params.sourceLabel) {
      xhr.setRequestHeader('X-Source-Label', encodeURIComponent(params.sourceLabel));
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
        params.onProgress?.(pct);
      } else {
        params.onProgress?.(40);
      }
    };

    xhr.onload = () => {
      let data: unknown = null;
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        params.onProgress?.(100);
        resolve(data as UploadEvidenceBlobResult<TCase>);
      } else {
        const errMsg =
          (data as { error?: { message?: string } } | null)?.error?.message ||
          `Upload failed (${xhr.status}).`;
        reject(new Error(errMsg));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading file. Check your connection and retry.'));
    xhr.onabort = () => reject(new Error('Upload cancelled.'));
    xhr.send(params.file);
  });
}
