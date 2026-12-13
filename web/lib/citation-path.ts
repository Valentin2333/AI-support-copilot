export function citationPath(docTitle: string, heading: string): string {
  const segments = heading
    .split(">")
    .map((segment) => segment.trim())
    .filter(Boolean);
  if (segments[0] === docTitle.trim()) segments.shift();
  return [docTitle, ...segments].join(" › ");
}
