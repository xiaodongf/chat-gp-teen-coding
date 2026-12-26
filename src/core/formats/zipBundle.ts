import JSZip from 'jszip';
import type { WorkspaceFile } from '../types';

export async function exportWorkspaceAsZip(
  projectName: string,
  files: Record<string, WorkspaceFile>
): Promise<Blob> {
  const zip = new JSZip();
  const folder = zip.folder(projectName) ?? zip;
  for (const [path, file] of Object.entries(files)) {
    if (file.encoding === 'base64') {
      folder.file(path, file.content, { base64: true });
    } else {
      folder.file(path, file.content);
    }
  }
  return zip.generateAsync({ type: 'blob' });
}

export async function importWorkspaceFromZip(
  file: File
): Promise<{ projectName: string; files: Record<string, WorkspaceFile> }> {
  const zip = await JSZip.loadAsync(file);
  const now = new Date().toISOString();
  const rawEntries: { path: string; entry: JSZip.JSZipObject }[] = [];

  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    if (relativePath.startsWith('__MACOSX/') || relativePath.endsWith('.DS_Store')) return;
    rawEntries.push({ path: relativePath, entry });
  });

  // Strip common top-level wrapper folder if every file shares it
  const firstSegments = new Set(
    rawEntries
      .map((e) => e.path.split('/')[0])
      .filter(Boolean)
  );
  const stripPrefix =
    firstSegments.size === 1 && rawEntries.every((e) => e.path.includes('/'))
      ? `${Array.from(firstSegments)[0]}/`
      : '';

  const files: Record<string, WorkspaceFile> = {};
  for (const { path, entry } of rawEntries) {
    const cleanPath = stripPrefix ? path.slice(stripPrefix.length) : path;
    if (!cleanPath) continue;
    const isBinary = /\.(png|jpg|jpeg|gif|webp|pdf|sqlite|db)$/i.test(cleanPath);
    const content = isBinary
      ? await entry.async('base64')
      : await entry.async('string');
    files[cleanPath] = {
      path: cleanPath,
      content,
      encoding: isBinary ? 'base64' : 'utf-8',
      updatedAt: now,
    };
  }

  const projectName = file.name.replace(/\.zip$/i, '') || 'imported-project';
  return { projectName, files };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
