import type { ExportOptions } from './exportTextFile';

export async function exportTextFile(contents: string, filename: string, options: ExportOptions) {
  const url = URL.createObjectURL(new Blob([contents], { type: `${options.mimeType};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
